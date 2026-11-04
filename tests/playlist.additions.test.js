// Focused offline tests for BAAZ P4.6 playlist additions (addcurrent, addqueue, addplaylist).
// Stubs discord.js and Mongoose to test playlistManager.addSongs and the three command handlers.
// Run: node --test tests/playlist.additions.test.js
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const Module = require("node:module");

// ---------- Mocks ----------
const Flags = { ManageGuild: 1n, SendMessages: 2n, EmbedLinks: 4n, ViewChannel: 8n };
const discordMock = {
  EmbedBuilder: class {
    constructor() { this.data = {}; }
    setColor(c) { this.data.color = c; return this; }
    setTitle(t) { this.data.title = t; return this; }
    setDescription(d) { this.data.description = d; return this; }
    setThumbnail(u) { this.data.thumbnail = { url: u }; return this; }
    setFooter(f) { this.data.footer = f; return this; }
    addFields(...f) { this.data.fields = f; return this; }
  },
  PermissionsBitField: { Flags },
  SlashCommandBuilder: class {
    constructor() { this.data = { name: "", description: "", options: [] }; }
    setName(n) { this.data.name = n; return this; }
    setDescription(d) { this.data.description = d; return this; }
    addStringOption(o) { this.data.options.push(o); return this; }
    toJSON() { return this.data; }
  },
  MessageFlags: { Ephemeral: 1 << 6 },
};

const EmbedBuilder = discordMock.EmbedBuilder;

// Playlist model mock
const playlistState = { docs: new Map(), saveError: null };
function Playlist(data) { Object.assign(this, data); }
Playlist.prototype.save = async function () {
  if (playlistState.saveError) throw Object.assign(new Error(playlistState.saveError.message || "save failed"),
    playlistState.saveError.code ? { code: playlistState.saveError.code } : {});
  playlistState.docs.set(this.guildId, this);
  return this;
};
Playlist.findOne = function (q) {
  const doc = playlistState.docs.get(q.guildId) || null;
  const p = Promise.resolve(doc);
  p.lean = () => Promise.resolve(doc);
  return p;
};
Playlist.findOneAndUpdate = async () => null;
Playlist.deleteOne = async () => null;

// Lavalink / lavalink.js mocks
const lavalinkState = { nodes: [], convertError: null };
function pickNode() { return lavalinkState.nodes[0] || null; }
async function resolveWithFallback(opts) {
  if (lavalinkState.resolveError) throw lavalinkState.resolveError;
  return { tracks: lavalinkState.resolveTracks || [] };
}
async function convertSpotifyCollection() {
  if (lavalinkState.convertError) throw lavalinkState.convertError;
  return lavalinkState.spotifyTracks || { tracks: [], converted: false };
}
function spotifyPlaylistId(url) {
  const m = String(url).match(/spotify\.com\/(?:intl-[a-z-]+\/)?playlist\/([A-Za-z0-9]+)/i);
  return m ? m[1] : null;
}

// Module loading interception
const origLoad = Module._load;
Module._load = function (request) {
  if (request === "discord.js") return discordMock;
  // Intercept only the playlist model file, not command files like addplaylist.js
  // (since "playlist.js" is a substring of "addplaylist.js")
  if (path.basename(request) === "playlist.js") return Playlist;
  if (request.includes("lavalink.js")) return {
    pickNode,
    resolveWithFallback,
    convertSpotifyCollection,
    spotifyPlaylistId,
  };
  if (path.basename(request) === "designerConsole.js") return { debug() {}, ok() {}, phase() {}, info() {}, warn() {}, error() {}, log() {} };
  return origLoad.apply(this, arguments);
};

// Load the module under test AFTER mocks are set up
const manager = require(path.join(__dirname, "..", "src", "utils", "playlistManager.js"));

function resetState() {
  playlistState.docs.clear();
  playlistState.saveError = null;
  lavalinkState.nodes = [{ name: "test-node", connected: true }];
  lavalinkState.resolveError = null;
  lavalinkState.convertError = null;
  lavalinkState.resolveTracks = [];
  lavalinkState.spotifyTracks = { tracks: [], converted: false };
}

function makeClient() {
  return {
    color: "#333337",
    manager: {
      players: new Map(),
    },
    config: { prefix: ".", ownerIDS: ["owner1"] },
  };
}

function makePlayer(currentTrack, queueTracks = []) {
  const current = currentTrack
    ? { info: { title: currentTrack.title, uri: currentTrack.url, author: "Test Author", length: 200000 } }
    : null;
  const queue = queueTracks.map((t) => ({ info: { title: t.title, uri: t.url, author: "Test Author", length: 200000 } }));
  return { current, queue };
}

function putPlaylist(guildId, playlists = []) {
  const doc = new Playlist({ guildId, playlists });
  playlistState.docs.set(guildId, doc);
  return doc;
}

// ============================================================
// playlistManager.addSongs unit tests
// ============================================================

test("ADDSONGS: adds new songs to an existing playlist", async () => {
  resetState();
  putPlaylist("g1", [{ name: "MyList", songs: [] }]);

  const result = await manager.addSongs("g1", "MyList", [
    { title: "Song A", url: "https://youtube.com/watch?v=aaa" },
    { title: "Song B", url: "https://youtube.com/watch?v=bbb" },
  ]);

  assert.equal(result.added, 2);
  assert.equal(result.skipped, 0);
  assert.equal(result.total, 2);
  assert.equal(result.error, undefined);

  const doc = playlistState.docs.get("g1");
  const pl = doc.playlists.find((p) => p.name === "MyList");
  assert.equal(pl.songs.length, 2);
});

test("ADDSONGS: skips duplicates by URL", async () => {
  resetState();
  putPlaylist("g1", [{ name: "MyList", songs: [{ title: "Song A", url: "https://youtube.com/watch?v=aaa" }] }]);

  const result = await manager.addSongs("g1", "MyList", [
    { title: "Song A", url: "https://youtube.com/watch?v=aaa" }, // duplicate URL
    { title: "Song C", url: "https://youtube.com/watch?v=ccc" }, // new
  ]);

  assert.equal(result.added, 1);
  assert.equal(result.skipped, 1);
  assert.equal(result.total, 2);

  const doc = playlistState.docs.get("g1");
  const pl = doc.playlists.find((p) => p.name === "MyList");
  assert.equal(pl.songs.length, 2);
});

test("ADDSONGS: skips duplicates by title when URL is unknown", async () => {
  resetState();
  putPlaylist("g1", [{ name: "MyList", songs: [{ title: "Unknown Track", url: "unknown" }] }]);

  const result = await manager.addSongs("g1", "MyList", [
    { title: "Unknown Track", url: "unknown" }, // duplicate by title+url
  ]);

  assert.equal(result.added, 0);
  assert.equal(result.skipped, 1);
  assert.equal(result.total, 1);
});

test("ADDSONGS: preserves insertion order", async () => {
  resetState();
  putPlaylist("g1", [{ name: "MyList", songs: [{ title: "First", url: "https://youtube.com/watch?v=first" }] }]);

  await manager.addSongs("g1", "MyList", [
    { title: "Second", url: "https://youtube.com/watch?v=second" },
    { title: "Third", url: "https://youtube.com/watch?v=third" },
  ]);

  const doc = playlistState.docs.get("g1");
  const pl = doc.playlists.find((p) => p.name === "MyList");
  assert.equal(pl.songs[0].title, "First");
  assert.equal(pl.songs[1].title, "Second");
  assert.equal(pl.songs[2].title, "Third");
});

test("ADDSONGS: returns error when playlist not found", async () => {
  resetState();
  putPlaylist("g1", [{ name: "OtherList", songs: [] }]);

  const result = await manager.addSongs("g1", "MissingList", [
    { title: "Song A", url: "https://youtube.com/watch?v=aaa" },
  ]);

  assert.equal(result.error, "playlistNotFound");
  assert.equal(result.added, 0);
});

test("ADDSONGS: returns error when guild not found", async () => {
  resetState();

  const result = await manager.addSongs("g999", "MyList", [
    { title: "Song A", url: "https://youtube.com/watch?v=aaa" },
  ]);

  assert.equal(result.error, "guildNotFound");
  assert.equal(result.added, 0);
});

test("ADDSONGS: normalizes legacy string entries before dedup", async () => {
  resetState();
  putPlaylist("g1", [{ name: "MyList", songs: ["https://youtube.com/watch?v=legacy"] }]);

  const result = await manager.addSongs("g1", "MyList", [
    { title: "Legacy Song", url: "https://youtube.com/watch?v=legacy" }, // same URL as legacy entry
  ]);

  assert.equal(result.added, 0);
  assert.equal(result.skipped, 1);

  const doc = playlistState.docs.get("g1");
  const pl = doc.playlists.find((p) => p.name === "MyList");
  // Legacy entry should be normalized to object format
  assert.equal(typeof pl.songs[0], "object");
  assert.equal(pl.songs[0].url, "https://youtube.com/watch?v=legacy");
});

// ============================================================
// addcurrent command tests
// ============================================================

test("ADDCURRENT: adds current track to playlist successfully", async () => {
  resetState();
  putPlaylist("g1", [{ name: "MyList", songs: [] }]);

  const client = makeClient();
  client.manager.players.set("g1", makePlayer({ title: "Current Song", url: "https://youtube.com/watch?v=current" }));

  const addcurrent = require(path.join(__dirname, "..", "src", "commands", "Playlist", "addcurrent.js"));

  const message = {
    guild: { id: "g1" },
    author: { id: "u1", tag: "User#1" },
    reply: async (payload) => { message.lastReply = payload; return payload; },
  };

  await addcurrent.execute(client, message, ["MyList"]);

  const embed = message.lastReply.embeds[0];
  assert.ok(embed.data.description.includes("Added"));
  assert.ok(embed.data.description.includes("Current Song"));
  assert.ok(embed.data.description.includes("MyList"));

  const doc = playlistState.docs.get("g1");
  const pl = doc.playlists.find((p) => p.name === "MyList");
  assert.equal(pl.songs.length, 1);
  assert.equal(pl.songs[0].title, "Current Song");
});

test("ADDCURRENT: no active player returns error", async () => {
  resetState();
  putPlaylist("g1", [{ name: "MyList", songs: [] }]);

  const client = makeClient();
  // No player set

  const addcurrent = require(path.join(__dirname, "..", "src", "commands", "Playlist", "addcurrent.js"));

  const message = {
    guild: { id: "g1" },
    author: { id: "u1", tag: "User#1" },
    reply: async (payload) => { message.lastReply = payload; return payload; },
  };

  await addcurrent.execute(client, message, ["MyList"]);

  assert.ok(message.lastReply.embeds[0].data.description.includes("No track is currently playing"));
});

test("ADDCURRENT: player exists but no current track returns error", async () => {
  resetState();
  putPlaylist("g1", [{ name: "MyList", songs: [] }]);

  const client = makeClient();
  client.manager.players.set("g1", makePlayer(null)); // no current track

  const addcurrent = require(path.join(__dirname, "..", "src", "commands", "Playlist", "addcurrent.js"));

  const message = {
    guild: { id: "g1" },
    author: { id: "u1", tag: "User#1" },
    reply: async (payload) => { message.lastReply = payload; return payload; },
  };

  await addcurrent.execute(client, message, ["MyList"]);

  assert.ok(message.lastReply.embeds[0].data.description.includes("No track is currently playing"));
});

test("ADDCURRENT: playlist not found returns error", async () => {
  resetState();
  putPlaylist("g1", [{ name: "OtherList", songs: [] }]);

  const client = makeClient();
  client.manager.players.set("g1", makePlayer({ title: "Song", url: "https://youtube.com/watch?v=xyz" }));

  const addcurrent = require(path.join(__dirname, "..", "src", "commands", "Playlist", "addcurrent.js"));

  const message = {
    guild: { id: "g1" },
    author: { id: "u1", tag: "User#1" },
    reply: async (payload) => { message.lastReply = payload; return payload; },
  };

  await addcurrent.execute(client, message, ["MissingList"]);

  assert.ok(message.lastReply.embeds[0].data.description.includes("Playlist not found"));
});

test("ADDCURRENT: duplicate track is skipped", async () => {
  resetState();
  putPlaylist("g1", [{ name: "MyList", songs: [{ title: "Current Song", url: "https://youtube.com/watch?v=current" }] }]);

  const client = makeClient();
  client.manager.players.set("g1", makePlayer({ title: "Current Song", url: "https://youtube.com/watch?v=current" }));

  const addcurrent = require(path.join(__dirname, "..", "src", "commands", "Playlist", "addcurrent.js"));

  const message = {
    guild: { id: "g1" },
    author: { id: "u1", tag: "User#1" },
    reply: async (payload) => { message.lastReply = payload; return payload; },
  };

  await addcurrent.execute(client, message, ["MyList"]);

  assert.ok(message.lastReply.embeds[0].data.description.includes("already in playlist"));

  const doc = playlistState.docs.get("g1");
  const pl = doc.playlists.find((p) => p.name === "MyList");
  assert.equal(pl.songs.length, 1); // no duplicate added
});

test("ADDCURRENT: missing playlist name returns usage", async () => {
  resetState();

  const client = makeClient();

  const addcurrent = require(path.join(__dirname, "..", "src", "commands", "Playlist", "addcurrent.js"));

  const message = {
    reply: async (payload) => { message.lastReply = payload; return payload; },
  };

  await addcurrent.execute(client, message, []);

  assert.ok(message.lastReply.embeds[0].data.description.includes("Usage"));
});

// ============================================================
// addqueue command tests
// ============================================================

test("ADDQUEUE: adds current track + queue to playlist", async () => {
  resetState();
  putPlaylist("g1", [{ name: "MyList", songs: [] }]);

  const client = makeClient();
  client.manager.players.set("g1", makePlayer(
    { title: "Now Playing", url: "https://youtube.com/watch?v=current" },
    [
      { title: "Queued 1", url: "https://youtube.com/watch?v=q1" },
      { title: "Queued 2", url: "https://youtube.com/watch?v=q2" },
    ]
  ));

  const addqueue = require(path.join(__dirname, "..", "src", "commands", "Playlist", "addqueue.js"));

  const message = {
    guild: { id: "g1" },
    author: { id: "u1", tag: "User#1" },
    reply: async (payload) => { message.lastReply = payload; return payload; },
  };

  await addqueue.execute(client, message, ["MyList"]);

  const embed = message.lastReply.embeds[0];
  assert.ok(embed.data.description.includes("Added **3** track(s)"));

  const doc = playlistState.docs.get("g1");
  const pl = doc.playlists.find((p) => p.name === "MyList");
  assert.equal(pl.songs.length, 3);
  assert.equal(pl.songs[0].title, "Now Playing");
  assert.equal(pl.songs[1].title, "Queued 1");
  assert.equal(pl.songs[2].title, "Queued 2");
});

test("ADDQUEUE: empty queue returns error", async () => {
  resetState();
  putPlaylist("g1", [{ name: "MyList", songs: [] }]);

  const client = makeClient();
  client.manager.players.set("g1", makePlayer(null, [])); // no current, no queue

  const addqueue = require(path.join(__dirname, "..", "src", "commands", "Playlist", "addqueue.js"));

  const message = {
    guild: { id: "g1" },
    author: { id: "u1", tag: "User#1" },
    reply: async (payload) => { message.lastReply = payload; return payload; },
  };

  await addqueue.execute(client, message, ["MyList"]);

  assert.ok(message.lastReply.embeds[0].data.description.includes("Queue is empty"));
});

test("ADDQUEUE: preserves live queue (no mutation)", async () => {
  resetState();
  putPlaylist("g1", [{ name: "MyList", songs: [] }]);

  const client = makeClient();
  const queueTracks = [
    { title: "Q1", url: "https://youtube.com/watch?v=q1" },
    { title: "Q2", url: "https://youtube.com/watch?v=q2" },
  ];
  const player = makePlayer(
    { title: "Current", url: "https://youtube.com/watch?v=current" },
    queueTracks
  );
  client.manager.players.set("g1", player);

  const addqueue = require(path.join(__dirname, "..", "src", "commands", "Playlist", "addqueue.js"));

  const message = {
    guild: { id: "g1" },
    author: { id: "u1", tag: "User#1" },
    reply: async (payload) => { message.lastReply = payload; return payload; },
  };

  await addqueue.execute(client, message, ["MyList"]);

  // Queue should be unchanged
  assert.equal(player.queue.length, 2);
  assert.equal(player.current.info.title, "Current");
});

test("ADDQUEUE: skips duplicates already in playlist", async () => {
  resetState();
  putPlaylist("g1", [{ name: "MyList", songs: [{ title: "Queued 1", url: "https://youtube.com/watch?v=q1" }] }]);

  const client = makeClient();
  client.manager.players.set("g1", makePlayer(
    { title: "Current", url: "https://youtube.com/watch?v=current" },
    [
      { title: "Queued 1", url: "https://youtube.com/watch?v=q1" }, // duplicate
      { title: "Queued 2", url: "https://youtube.com/watch?v=q2" }, // new
    ]
  ));

  const addqueue = require(path.join(__dirname, "..", "src", "commands", "Playlist", "addqueue.js"));

  const message = {
    guild: { id: "g1" },
    author: { id: "u1", tag: "User#1" },
    reply: async (payload) => { message.lastReply = payload; return payload; },
  };

  await addqueue.execute(client, message, ["MyList"]);

  assert.ok(message.lastReply.embeds[0].data.description.includes("skipped as duplicates"));

  const doc = playlistState.docs.get("g1");
  const pl = doc.playlists.find((p) => p.name === "MyList");
  assert.equal(pl.songs.length, 3); // original (Q1) + Current (new) + Q2 (new), Q1 duplicate skipped
});

// ============================================================
// addplaylist command tests
// ============================================================

test("ADDPLAYLIST: resolves YouTube playlist URL and adds tracks", async () => {
  resetState();
  putPlaylist("g1", [{ name: "MyList", songs: [] }]);

  const client = makeClient();
  lavalinkState.resolveTracks = [
    { info: { title: "YT Track 1", uri: "https://youtube.com/watch?v=yt1", author: "Author 1" } },
    { info: { title: "YT Track 2", uri: "https://youtube.com/watch?v=yt2", author: "Author 2" } },
  ];

  const addplaylist = require(path.join(__dirname, "..", "src", "commands", "Playlist", "addplaylist.js"));

  const message = {
    guild: { id: "g1" },
    author: { id: "u1", tag: "User#1" },
    reply: async (payload) => { message.lastReply = payload; return payload; },
  };

  await addplaylist.execute(client, message, ["https://youtube.com/playlist?list=abc", "MyList"]);

  assert.ok(message.lastReply.embeds[0].data.description.includes("Added **2** track(s)"));

  const doc = playlistState.docs.get("g1");
  const pl = doc.playlists.find((p) => p.name === "MyList");
  assert.equal(pl.songs.length, 2);
  assert.equal(pl.songs[0].title, "YT Track 1");
  assert.equal(pl.songs[1].title, "YT Track 2");
});

test("ADDPLAYLIST: resolves Spotify playlist via convertSpotifyCollection", async () => {
  resetState();
  putPlaylist("g1", [{ name: "MyList", songs: [] }]);

  const client = makeClient();
  lavalinkState.spotifyTracks = {
    tracks: [
      { info: { title: "Spotify Track 1", uri: "https://youtube.com/watch?v=sp1", author: "Artist 1" } },
    ],
    converted: true,
    name: "My Spotify Playlist",
  };

  const addplaylist = require(path.join(__dirname, "..", "src", "commands", "Playlist", "addplaylist.js"));

  const message = {
    guild: { id: "g1" },
    author: { id: "u1", tag: "User#1" },
    reply: async (payload) => { message.lastReply = payload; return payload; },
  };

  await addplaylist.execute(client, message, ["https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M", "MyList"]);

  assert.ok(message.lastReply.embeds[0].data.description.includes("Spotify playlist"));

  const doc = playlistState.docs.get("g1");
  const pl = doc.playlists.find((p) => p.name === "MyList");
  assert.equal(pl.songs.length, 1);
  assert.equal(pl.songs[0].title, "Spotify Track 1");
});

test("ADDPLAYLIST: invalid URL with no tracks returns error", async () => {
  resetState();
  putPlaylist("g1", [{ name: "MyList", songs: [] }]);

  const client = makeClient();
  lavalinkState.resolveTracks = [];

  const addplaylist = require(path.join(__dirname, "..", "src", "commands", "Playlist", "addplaylist.js"));

  const message = {
    guild: { id: "g1" },
    author: { id: "u1", tag: "User#1" },
    reply: async (payload) => { message.lastReply = payload; return payload; },
  };

  await addplaylist.execute(client, message, ["https://example.com/not-a-playlist", "MyList"]);

  assert.ok(message.lastReply.embeds[0].data.description.includes("No tracks found"));
});

test("ADDPLAYLIST: missing args returns usage", async () => {
  resetState();

  const client = makeClient();

  const addplaylist = require(path.join(__dirname, "..", "src", "commands", "Playlist", "addplaylist.js"));

  const message = {
    reply: async (payload) => { message.lastReply = payload; return payload; },
  };

  await addplaylist.execute(client, message, []);

  assert.ok(message.lastReply.embeds[0].data.description.includes("Usage"));
});

test("ADDPLAYLIST: preserves existing playlist contents (appends, does not overwrite)", async () => {
  resetState();
  putPlaylist("g1", [{ name: "MyList", songs: [{ title: "Existing", url: "https://youtube.com/watch?v=existing" }] }]);

  const client = makeClient();
  lavalinkState.resolveTracks = [
    { info: { title: "New Track", uri: "https://youtube.com/watch?v=new", author: "Author" } },
  ];

  const addplaylist = require(path.join(__dirname, "..", "src", "commands", "Playlist", "addplaylist.js"));

  const message = {
    guild: { id: "g1" },
    author: { id: "u1", tag: "User#1" },
    reply: async (payload) => { message.lastReply = payload; return payload; },
  };

  await addplaylist.execute(client, message, ["https://youtube.com/playlist?list=xyz", "MyList"]);

  const doc = playlistState.docs.get("g1");
  const pl = doc.playlists.find((p) => p.name === "MyList");
  assert.equal(pl.songs.length, 2);
  assert.equal(pl.songs[0].title, "Existing");
  assert.equal(pl.songs[1].title, "New Track");
});

// ============================================================
// Command structure validation
// ============================================================

test("ADDCURRENT: exports name, execute, data, slashRun", () => {
  const addcurrent = require(path.join(__dirname, "..", "src", "commands", "Playlist", "addcurrent.js"));
  assert.equal(addcurrent.name, "addcurrent");
  assert.equal(typeof addcurrent.execute, "function");
  assert.ok(addcurrent.data);
  assert.equal(typeof addcurrent.slashRun, "function");
});

test("ADDQUEUE: exports name, execute, data, slashRun", () => {
  const addqueue = require(path.join(__dirname, "..", "src", "commands", "Playlist", "addqueue.js"));
  assert.equal(addqueue.name, "addqueue");
  assert.equal(typeof addqueue.execute, "function");
  assert.ok(addqueue.data);
  assert.equal(typeof addqueue.slashRun, "function");
});

test("ADDPLAYLIST: exports name, execute, data, slashRun", () => {
  const addplaylist = require(path.join(__dirname, "..", "src", "commands", "Playlist", "addplaylist.js"));
  assert.equal(addplaylist.name, "addplaylist");
  assert.equal(typeof addplaylist.execute, "function");
  assert.ok(addplaylist.data);
  assert.equal(typeof addplaylist.slashRun, "function");
});
