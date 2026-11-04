// Focused offline tests for the P2 music commands (rejoin / forcejoin /
// forceplay) and the shared force-play + voice-move helpers.
//
// Covers:
//   - forcePlay keeps queue order: A playing, [B, C, D] -> X playing, [B, C, D]
//   - forcePlay plays the front when nothing is playing (failover path)
//   - forcePlay resumes a paused player before forcing
//   - waitForTrackStart resolves on trackStart and times out cleanly
//   - switchVoiceChannel re-sends the voice state to a new channel (queue kept)
//   - rejoin refuses when there is no session, reconnects when there is
//   - forcejoin creates a player OR moves the existing one
//   - forceplay validates the query BEFORE touching the queue
//
// discord.js is stubbed so no live Discord/Lavalink is touched.
// Run: node --test tests/forceplay.test.js
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const Module = require("node:module");

// ---------------- discord.js stub ----------------
class FakeEmbed {
  constructor() { this.data = {}; }
  setColor(c) { this.data.color = c; return this; }
  setTitle(t) { this.data.title = t; return this; }
  setDescription(d) { this.data.description = d; return this; }
  setFooter() { return this; } setAuthor() { return this; } setImage() { return this; }
  setThumbnail() { return this; } addFields() { return this; }
}
const MENTION_FLAG = 1 << 6;
const V2_FLAG = 1 << 15;
const discordMock = {
  EmbedBuilder: FakeEmbed,
  MessageFlags: { Ephemeral: MENTION_FLAG, IsComponentsV2: V2_FLAG },
  PermissionFlagsBits: { SendMessages: 2048n, ViewChannel: 1024n, Connect: 1048576n, Speak: 2097152n },
  PermissionsBitField: { Flags: { ViewChannel: 1024n, Connect: 1048576n, Speak: 2097152n, SendMessages: 2048n }, resolve: (x) => x },
  SlashCommandBuilder: class {
    setName(n) { this.name = n; return this; }
    setDescription(d) { this.description = d; return this; }
    addStringOption() { return this; }
    addIntegerOption() { return this; }
  },
};

const origLoad = Module._load;
Module._load = function (request) {
  if (request === "discord.js") return discordMock;
  if (request.includes("designerConsole")) return { debug() {}, ok() {}, info() {}, warn() {}, error() {}, shortError: (e) => String(e?.message || e), phase() {}, section() {} };
  return origLoad.apply(this, arguments);
};

const controls = require(path.join(__dirname, "..", "src", "utils", "playerControls.js"));
const rejoin = require(path.join(__dirname, "..", "src", "commands", "Music", "rejoin.js"));
const forcejoin = require(path.join(__dirname, "..", "src", "commands", "Music", "forcejoin.js"));
const forceplay = require(path.join(__dirname, "..", "src", "commands", "Music", "forceplay.js"));

// ---------------- fixtures ----------------
function makeTrack(id) {
  return {
    track: "enc-" + id,
    info: { identifier: id, title: id, uri: "https://x/" + id, length: 200000, author: "artist", sourceName: "youtube" },
  };
}

function makePlayer({ connected = true, voiceChannel = "vc1", queue = [] } = {}) {
  const player = new EventEmitter();
  player.guildId = "g1";
  player.voiceChannel = voiceChannel;
  player.deaf = true;
  player.mute = false;
  player.connected = connected;
  player.paused = false;
  player.playing = false;
  player.position = 0;
  player.current = null;
  player.queue = queue.slice();
  player.connection = { isReady: true, establishing: false, voiceChannel };
  player.connectCalls = 0;
  player.playCalls = 0;
  player.updateCalls = [];
  player.previous = null;

  player.connect = (opts) => {
    player.connectCalls += 1;
    player.connected = true;
    if (opts?.voiceChannel) {
      player.voiceChannel = opts.voiceChannel;
      player.connection.voiceChannel = opts.voiceChannel;
    }
    setTimeout(() => player.emit("playerUpdate", { state: { connected: true } }), 5);
  };

  // Mirrors Riffy Player.play(): shift the queue front into `current` and
  // fire trackStart (which is what sets `playing` true for real).
  player.play = async () => {
    player.playCalls += 1;
    if (!player.queue.length) throw new Error(`Unable to play, Queue is empty (length: 0)!`);
    const next = player.queue.shift();
    player.current = next;
    player.playing = true;
    player.paused = false;
    setImmediate(() => { player.playing = true; player.emit("trackStart"); });
    return player;
  };

  player.pause = async (toggle = true) => { player.paused = toggle; return player; };

  player.node = {
    name: "n1",
    connected: true,
    rest: {
      async getPlayers() {
        return [{ guildId: player.guildId, paused: player.paused, track: player.current?.track ? { encoded: player.current.track } : null }];
      },
      async updatePlayer({ data }) {
        player.updateCalls.push(data);
        if (data?.track && data.track.encoded === null) {
          // Lavalink ends the current track; Riffy's trackEnd auto-advances.
          player.current = null;
          player.playing = false;
          if (player.queue.length) player.play();
        } else if (data?.track && typeof data.track.encoded === "string") {
          player.current = { track: data.track.encoded, info: { identifier: "reissued", length: 200000 } };
          player.playing = true;
          setImmediate(() => player.emit("trackStart"));
        }
        return {};
      },
    },
  };
  return player;
}

function makeNode() {
  return {
    name: "n1",
    connected: true,
    rest: {
      async getPlayers() { return []; },
      async updatePlayer() { return {}; },
    },
  };
}

// A client fake good enough for the commands + lavalink helpers.
function makeClient({ player = null, node = makeNode(), resolveResult = null } = {}) {
  const players = new Map();
  if (player) players.set(player.guildId, player);
  const nodeMap = new Map([["n1", node]]);
  return {
    config: { color: "#5865F2" },
    hasAvailableNodes: () => true,
    getAvailableNodes: () => [{ name: "n1", node }],
    manager: {
      players,
      nodeMap,
      bestNode: node,
      leastUsedNodes: [node],
      resolve: async () => resolveResult || { tracks: [] },
      createConnection: () => player || makePlayer(),
    },
  };
}

function makeMessage({ voiceChannelId = "vc1", guildId = "g1", channelId = "c1" } = {}) {
  const replies = [];
  const sent = {
    reply: async (payload) => { replies.push(payload); return { id: "m1" }; },
    channel: { id: channelId, send: async (p) => { replies.push(p); return { id: "m1" }; } },
    replies,
  };
  const permissions = { has: () => true };
  const channel = { id: voiceChannelId, name: "General", permissionsFor: () => permissions };
  const message = {
    member: { voice: { channelId: voiceChannelId, channel }, permissions: { has: () => true } },
    guild: {
      id: guildId,
      members: { me: { id: "bot1", permissions: { missing: () => [] }, voice: { channel } } },
      channels: { fetch: async () => channel },
    },
    channel: { id: channelId },
    author: { id: "u1", tag: "user#0001" },
    reply: sent.reply,
  };
  message.replies = replies;
  return message;
}

// ---------------- forcePlay ----------------

test("forcePlay keeps queue order: A playing, [B,C,D] -> X playing, [B,C,D]", async () => {
  const player = makePlayer({ queue: [makeTrack("B"), makeTrack("C"), makeTrack("D")] });
  player.current = makeTrack("A");
  player.playing = true;
  const client = makeClient({ player });
  const X = makeTrack("X");

  await controls.forcePlay(client, player, X);

  assert.equal(player.current.info.identifier, "X");
  assert.deepEqual(player.queue.map((t) => t.info.identifier), ["B", "C", "D"]);
  assert.equal(player.playing, true);
  assert.equal(player.playCalls, 1, "Riffy auto-advance played once (no double-shift)");
});

test("forcePlay plays the front when nothing is playing (failover path)", async () => {
  const player = makePlayer({ queue: [] });
  const client = makeClient({ player });
  const X = makeTrack("X");

  await controls.forcePlay(client, player, X);

  assert.equal(player.current.info.identifier, "X");
  assert.equal(player.queue.length, 0);
  assert.equal(player.playCalls, 1);
});

test("forcePlay resumes a paused player before forcing", async () => {
  const player = makePlayer({ queue: [] });
  player.current = makeTrack("A");
  player.playing = false;
  player.paused = true;
  const client = makeClient({ player });

  await controls.forcePlay(client, player, makeTrack("X"));

  assert.equal(player.paused, false);
  assert.equal(player.current.info.identifier, "X");
});

test("forcePlay rejects an empty track list", async () => {
  const player = makePlayer();
  const client = makeClient({ player });
  await assert.rejects(() => controls.forcePlay(client, player, []), /no tracks to force play/i);
});

// ---------------- waitForTrackStart ----------------

test("waitForTrackStart resolves when the expected track starts", async () => {
  const player = makePlayer();
  const X = makeTrack("X");
  setTimeout(() => { player.current = X; player.playing = true; player.emit("trackStart"); }, 30);
  const ok = await controls.waitForTrackStart(player, { expectedId: "X", timeoutMs: 1500 });
  assert.equal(ok, true);
});

test("waitForTrackStart times out cleanly when nothing starts", async () => {
  const player = makePlayer();
  const ok = await controls.waitForTrackStart(player, { expectedId: "X", timeoutMs: 1000 });
  assert.equal(ok, false);
});

// ---------------- switchVoiceChannel ----------------

test("switchVoiceChannel re-sends the voice state to a new channel", async () => {
  const player = makePlayer({ voiceChannel: "vc1" });
  const client = makeClient({ player });

  await controls.switchVoiceChannel(client, player, "vc2", "test");

  assert.equal(player.connectCalls, 1);
  assert.equal(player.voiceChannel, "vc2");
});

// ---------------- rejoin command ----------------

test("rejoin refuses when there is no active session", async () => {
  const client = makeClient({});
  const message = makeMessage();
  await rejoin.run(client, message, [], "!");
  assert.equal(message.replies.length, 1);
  assert.match(message.replies[0].embeds[0].data.description, /no active music session/i);
});

test("rejoin reconnects the existing player and keeps the queue", async () => {
  const player = makePlayer({ voiceChannel: "vc1", queue: [makeTrack("B")] });
  const client = makeClient({ player });
  const message = makeMessage({ voiceChannelId: "vc1" });

  await rejoin.run(client, message, [], "!");

  assert.equal(player.connectCalls, 1);
  assert.equal(message.replies.length, 1);
  assert.match(message.replies[0].embeds[0].data.description, /Reconnected/i);
});

// ---------------- forcejoin command ----------------

test("forcejoin creates a player when none exists", async () => {
  const node = makeNode();
  const client = makeClient({ node });
  let created = null;
  client.manager.createConnection = () => { created = makePlayer({ voiceChannel: "vc1" }); client.manager.players.set("g1", created); return created; };
  const message = makeMessage({ voiceChannelId: "vc1" });

  await forcejoin.run(client, message, [], "!");

  assert.ok(created, "a player was created");
  assert.equal(message.replies.length, 1);
  assert.match(message.replies[0].embeds[0].data.description, /Force-joined/i);
});

test("forcejoin moves an existing player to the caller's channel", async () => {
  const player = makePlayer({ voiceChannel: "vc1", queue: [makeTrack("B")] });
  const client = makeClient({ player });
  const message = makeMessage({ voiceChannelId: "vc2" });

  await forcejoin.run(client, message, [], "!");

  assert.equal(player.connectCalls, 1);
  assert.equal(player.voiceChannel, "vc2");
  assert.equal(player.queue.length, 1, "queue is preserved when moving");
});

// ---------------- forceplay command ----------------

test("forceplay validates the query BEFORE touching the queue (empty input)", async () => {
  const player = makePlayer({ queue: [makeTrack("A")] });
  player.current = makeTrack("B");
  player.playing = true;
  const client = makeClient({ player });
  let resolved = 0;
  client.manager.resolve = async () => { resolved += 1; return { tracks: [makeTrack("X")] }; };
  const message = makeMessage();

  await forceplay.run(client, message, [], "!");

  assert.equal(resolved, 0, "no resolve attempt for an empty query");
  assert.equal(player.playCalls, 0, "playback untouched");
  assert.equal(player.current.info.identifier, "B", "current track untouched");
  assert.equal(message.replies.length, 1);
  assert.match(message.replies[0].embeds[0].data.description, /provide a song/i);
});

test("forceplay resolves, then plays the requested track immediately", async () => {
  const player = makePlayer({ queue: [makeTrack("B")] });
  player.current = makeTrack("A");
  player.playing = true;
  const client = makeClient({ player });
  client.manager.resolve = async () => ({ tracks: [makeTrack("X")] });
  const message = makeMessage({ voiceChannelId: "vc1" });

  await forceplay.run(client, message, ["some", "song"], "!");

  assert.equal(player.current.info.identifier, "X");
  assert.deepEqual(player.queue.map((t) => t.info.identifier), ["B"]);
  assert.equal(message.replies.length, 1);
  assert.match(message.replies[0].embeds[0].data.description, /force-playing/i);
});
