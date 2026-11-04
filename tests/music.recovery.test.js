// Focused offline tests for the BAAZ music reliability fixes (P0).
//
// Covers:
//   - the historic `player is not defined` crash in the play command catch block
//   - playWithFailover refusing to run on an empty queue (Riffy throws internally)
//   - voice-link rebuild before play (no "connection is not initiated" dead-end)
//   - no false success when playback never actually starts
//   - shouldStartPlayback ignoring a stale local `playing` flag
//
// discord.js is stubbed so no live Discord/Lavalink is touched.
// Run: node --test tests/music.recovery.test.js
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const Module = require("node:module");

// ---------------- discord.js stub ----------------
class FakeContainer {
  constructor() { this.items = []; }
  addTextDisplayComponents(...c) { this.items.push(...c); return this; }
  addSeparatorComponents(...c) { this.items.push(...c); return this; }
  addActionRowComponents(...c) { this.items.push(...c); return this; }
}
class FakeTextDisplay { setContent(c) { this.content = c; return this; } }
class FakeSlashCommandBuilder {
  setName(n) { this.name = n; return this; }
  setDescription(d) { this.description = d; return this; }
  addStringOption() { return this; }
  addSubcommand() { return this; }
}
const discordMock = {
  ContainerBuilder: FakeContainer,
  TextDisplayBuilder: FakeTextDisplay,
  SeparatorBuilder: class { setSpacing() { return this; } setDivider() { return this; } },
  SeparatorSpacingSize: { Small: 1, Large: 2 },
  ActionRowBuilder: class { addComponents(...c) { this.components = c; return this; } },
  ButtonBuilder: class { setCustomId(){return this;} setLabel(){return this;} setStyle(){return this;} setEmoji(){return this;} },
  ButtonStyle: { Primary: 1, Secondary: 2, Success: 3, Danger: 4 },
  EmbedBuilder: class {
    constructor() { this.data = {}; }
    setColor(c) { this.data.color = c; return this; }
    setTitle(t) { this.data.title = t; return this; }
    setDescription(d) { this.data.description = d; return this; }
    setFooter() { return this; } setAuthor() { return this; } setImage() { return this; }
    setThumbnail() { return this; } addFields() { return this; }
  },
  MessageFlags: { IsComponentsV2: 1 << 15, Ephemeral: 1 << 6 },
  SlashCommandBuilder: FakeSlashCommandBuilder,
  StringSelectMenuBuilder: class { setCustomId(){return this;} setPlaceholder(){return this;} addOptions(){return this;} },
  PermissionsBitField: { Flags: { ManageMessages: 2n, SendMessages: 2048n } },
};

const origLoad = Module._load;
Module._load = function (request) {
  if (request === "discord.js") return discordMock;
  if (request.includes("designerConsole")) return { debug() {}, ok() {}, info() {}, warn() {}, error() {}, shortError: (e) => String(e?.message || e), phase() {}, section() {} };
  if (request.includes("setupQueue")) return async () => {};
  return origLoad.apply(this, arguments);
};

const lavalink = require(path.join(__dirname, "..", "src", "utils", "lavalink.js"));
const playCommand = require(path.join(__dirname, "..", "src", "commands", "Music", "play_with queue playlist.js"));

// ---------------- fixtures ----------------
function makeNode(state) {
  return {
    name: "node1",
    connected: true,
    rest: {
      async getPlayers() {
        return state.holds
          ? [{ guildId: "g1", track: { encoded: "enc" } }]
          : [{ guildId: "g1", track: null }];
      },
      async updatePlayer() { return {}; },
    },
  };
}

function makePlayer({ connected = true, voiceChannel = "vc1", queueSize = 1 } = {}) {
  const player = new EventEmitter();
  player.guildId = "g1";
  player.voiceChannel = voiceChannel;
  player.deaf = true;
  player.mute = false;
  player.connected = connected;
  player.paused = false;
  player.playing = false;
  player.current = null;
  player.queue = new Array(queueSize).fill({});
  player.connection = { isReady: true, establishing: false, voiceChannel };
  player.connectCalls = 0;
  // Real Discord/Lavalink confirmation is asynchronous — never synchronous.
  player.connect = () => {
    player.connectCalls += 1;
    player.connected = true;
    setTimeout(() => player.emit("playerUpdate", { state: { connected: true } }), 5);
  };
  player.playCalls = 0;
  player.play = async () => {
    player.playCalls += 1;
    if (player.queue.length) player.queue.shift();
    player.current = { track: "enc", info: { length: 200000 } };
    player.playing = true;
    return player;
  };
  return player;
}

function makeClient(player, node) {
  if (player && node) player.node = node;
  return {
    manager: {
      players: new Map(player ? [["g1", player]] : []),
      bestNode: node || null,
      leastUsedNodes: [],
      nodeMap: new Map(),
    },
  };
}

// ---------------- tests ----------------

test("REGRESSION: play command catch block never throws 'player is not defined'", async () => {
  const node = makeNode({ holds: false });
  const player = makePlayer();
  const client = makeClient(player, node);
  // getCandidateNodes walks bestNode -> resolveWithFallback tries it -> resolve throws.
  client.manager.resolve = async () => { throw new Error("boom"); };
  client.hasAvailableNodes = () => true;
  client.getAvailableNodes = () => [{ name: "node1", node }];
  client.manager.createConnection = () => player;

  const replies = [];
  const message = {
    member: { voice: { channel: { id: "vc1" } } },
    guild: { id: "g1" },
    channel: { id: "c1" },
    author: { id: "u1", tag: "user#0001" },
    reply: async (payload) => { replies.push(payload); return { id: "m1" }; },
  };

  // Pre-fix this rejected with `ReferenceError: player is not defined`
  // (the catch block referenced a try-scoped const).
  await assert.doesNotReject(() => playCommand.run(client, message, ["some", "song"], "!"));

  assert.equal(replies.length, 1, "an error reply is sent instead of crashing");
  assert.ok(Array.isArray(replies[0].components) && replies[0].components.length > 0);
});

test("playWithFailover refuses to play an empty queue", async () => {
  const node = makeNode({ holds: true });
  const player = makePlayer({ queueSize: 0 });
  const client = makeClient(player, node);
  await assert.rejects(() => lavalink.playWithFailover(client, player), /no tracks queued/i);
});

test("playWithFailover rebuilds a lost voice link, then plays", async () => {
  const state = { holds: true };
  const node = makeNode(state);
  const player = makePlayer({ connected: false });
  const client = makeClient(player, node);

  assert.equal(lavalink.isConnectionLost(player), true);
  await lavalink.playWithFailover(client, player);

  assert.equal(player.connectCalls, 1, "voice state was re-sent once");
  assert.equal(player.playCalls, 1, "playback was started");
  assert.equal(player.connected, true);
});

test("playWithFailover throws instead of reporting false success", async () => {
  const state = { holds: false }; // Lavalink never confirms a track
  const node = makeNode(state);
  const player = makePlayer({ connected: true });
  const client = makeClient(player, node);

  await assert.rejects(() => lavalink.playWithFailover(client, player), /Playback did not start/i);
});

test("ensurePlayerConnection rejects when the bot has no voice channel", async () => {
  const player = makePlayer({ connected: false, voiceChannel: null });
  player.connection.voiceChannel = null;
  const client = makeClient(player, makeNode({ holds: true }));
  await assert.rejects(() => lavalink.ensurePlayerConnection(client, player), /not connected to a voice channel/i);
});

test("shouldStartPlayback ignores a stale local playing flag", async () => {
  const state = { holds: false };
  const node = makeNode(state);
  const player = makePlayer({ connected: true });
  player.node = node;
  player.playing = true; // stale: no track actually plays server-side
  player.current = { track: "enc", info: { length: 200000 } };

  assert.equal(await lavalink.shouldStartPlayback(player), true);

  state.holds = true; // Lavalink really holds a track -> do not restart
  assert.equal(await lavalink.shouldStartPlayback(player), false);
});

test("shouldStartPlayback starts playback when the voice link is gone", async () => {
  const player = makePlayer({ connected: false });
  player.playing = true;
  const client = makeClient(player, makeNode({ holds: true }));
  assert.equal(await lavalink.shouldStartPlayback(player, client), true);
});
