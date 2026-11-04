// Focused offline regression tests for BAAZ slash-command reliability.
//
// Covers the shared slash dispatch paths in src/handlers/slashManager.js and
// src/utils/interactionHelper.js:
//   1. Slash guards (blacklist / owner-only) must acknowledge the interaction
//      instead of returning without a reply (indefinite "thinking" state).
//   2. safeSlashError must not throw/silently swallow on an expired interaction.
//   3. executeWithInteraction must bound an operation that never settles
//      (timeout response, no indefinite loading).
//   4. executeWithInteraction must report a rejecting operation.
//   5. executeWithInteraction must succeed via defer + edit.
//
// No live Discord, MongoDB, or network is used.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const Module = require("node:module");

// ---------------- discord.js stub ----------------

class FakeEmbedBuilder {
  constructor() { this.data = {}; }
  setColor(c) { this.data.color = c; return this; }
  setTitle(t) { this.data.title = t; return this; }
  setDescription(d) { this.data.description = d; return this; }
  setThumbnail(u) { this.data.thumbnail = u; return this; }
  addFields(f) { this.data.fields = f; return this; }
}

const discordMock = {
  EmbedBuilder: FakeEmbedBuilder,
  Collection: class { constructor() { this._m = new Map(); } get(k) { return this._m.get(k); } set(k, v) { this._m.set(k, v); return this; } },
  MessageFlags: { Ephemeral: 1 << 6 },
  PermissionsBitField: {
    Flags: { SendMessages: 2048n, ViewChannel: 1024n, EmbedLinks: 16384n, Connect: 1048576n, Speak: 2097152n },
    resolve: (x) => x,
  },
  REST: class {},
  Routes: { applicationCommands: () => "/" },
  WebhookClient: class {},
};

// ---------------- model stubs ----------------

const blacklistUserStore = new Map();
const mockBlacklistUser = {
  findOne: function(query) {
    return Promise.resolve(blacklistUserStore.has(query.userId) ? { userId: query.userId } : null);
  },
  reset: () => blacklistUserStore.clear(),
};
const mockBlacklistServer = {
  findOne: () => Promise.resolve(null),
  reset: () => {},
};
const mockRestriction = { findOne: () => Promise.resolve(null), reset: () => {} };
const mockIgnoreChannel = { findOne: () => Promise.resolve(null), reset: () => {} };

let consoleErrors = [];
const mockConsole = {
  ok() {}, info() {}, warn() {}, debug() {}, phase() {}, section() {},
  shortError: (e) => String(e?.message || e),
  error: (...args) => consoleErrors.push(args.join(" ")),
};

const origLoad = Module._load;
Module._load = function(request) {
  if (request === "discord.js") return discordMock;
  if (request.includes("designerConsole")) return mockConsole;
  if (request.includes("BlacklistUserSchema.js")) return mockBlacklistUser;
  if (request.includes("BlacklistServerSchema.js")) return mockBlacklistServer;
  if (request.includes("RestrictionSchema.js")) return mockRestriction;
  if (request.includes("IgnoreChannelSchema.js")) return mockIgnoreChannel;
  return origLoad.apply(this, arguments);
};

const interactionHelper = require(path.join(__dirname, "..", "src", "utils", "interactionHelper.js"));
const slashManager = require(path.join(__dirname, "..", "src", "handlers", "slashManager.js"));
const { handleChatInput } = slashManager;

// Keep the loader mock active: slashManager requires BlacklistUserSchema / BlacklistServerSchema /
// RestrictionSchema / IgnoreChannelSchema dynamically inside handleChatInput, so they must resolve
// to the stubs even after the top-level requires above have completed.

// ---------------- fixtures ----------------

function makeUser(id, tag) {
  return { id: id || "u1", tag: tag || "user#0001", username: "user" };
}
function makeGuild(id) {
  return { id: id || "g1", name: "Test Guild" };
}
function makeInteraction(user, guild) {
  const state = { replied: false, deferred: false, replies: [] };
  return {
    user,
    guild,
    member: guild ? { permissions: { has: () => true } } : undefined,
    members: { me: { permissions: { missing: () => [] } } },
    channel: { id: "c1" },
    channelId: "c1",
    commandName: "testcmd",
    get replied() { return state.replied; },
    get deferred() { return state.deferred; },
    deferReply: async function() { state.deferred = true; return {}; },
    editReply: async function(p) { state.replies.push({ type: "edit", payload: p }); return {}; },
    reply: async function(p) { state.replied = true; state.replies.push({ type: "reply", payload: p }); return {}; },
    followUp: async function(p) { state.replies.push({ type: "followup", payload: p }); return {}; },
    _testState: state,
  };
}
function makeClient() {
  return {
    slashCommands: new Map(),
    config: { ownerIDS: [], color: "#5865F2" },
  };
}
function responded(interaction) {
  return interaction._testState.replies.length > 0;
}

// ---------------- Tests: interactionHelper.executeWithInteraction ----------------

test("slash dispatch: executeWithInteraction bounds an operation that never settles", async () => {
  const interaction = makeInteraction(makeUser(), makeGuild());
  const never = new Promise(() => {}); // intentionally never resolves or rejects
  const start = Date.now();
  const result = await interactionHelper.executeWithInteraction(
    interaction,
    () => never,
    { defer: true, operationTimeout: 1000 },
  );
  const elapsed = Date.now() - start;
  assert.ok(elapsed < 5000, "must not wait indefinitely for a never-settling operation");
  assert.ok(interaction._testState.deferred, "interaction must be deferred before the timeout");
  assert.ok(!result.success, "a timeout must be reported as not successful");
  assert.ok(result.error, "a timeout must carry an error");
  assert.ok(
    interaction._testState.replies.some((r) => r.type === "edit"),
    "a timeout must produce an edit reply (bounded response, no indefinite loading)",
  );
});

test("slash dispatch: executeWithInteraction reports a rejecting operation", async () => {
  const interaction = makeInteraction(makeUser(), makeGuild());
  const result = await interactionHelper.executeWithInteraction(
    interaction,
    () => { throw new Error("boom"); },
    { defer: true },
  );
  assert.ok(!result.success);
  assert.ok(result.error);
  assert.ok(result.responseSent);
  assert.ok(interaction._testState.deferred);
  assert.ok(
    interaction._testState.replies.some((r) => r.type === "edit"),
    "a rejected operation must produce an error edit reply",
  );
});

test("slash dispatch: executeWithInteraction succeeds via defer then edit", async () => {
  const interaction = makeInteraction(makeUser(), makeGuild());
  const result = await interactionHelper.executeWithInteraction(
    interaction,
    async () => ({ embeds: [{ description: "ok" }] }),
    { defer: true },
  );
  assert.ok(result.success);
  assert.ok(interaction._testState.deferred);
  assert.ok(
    interaction._testState.replies.some((r) => r.type === "edit"),
    "a successful operation must produce an edit reply",
  );
});

test("slash dispatch: executeWithInteraction does not throw on expired token during edit", async () => {
  const interaction = makeInteraction(makeUser(), makeGuild());
  interaction.editReply = async function() {
    const err = new Error("Invalid Webhook Token");
    err.code = 10015;
    throw err;
  };
  const result = await interactionHelper.executeWithInteraction(
    interaction,
    async () => ({ embeds: [] }),
    { defer: true },
  );
  assert.ok(result.success || result.interactionExpired);
});

// ---------------- Tests: slashManager handleChatInput guards acknowledge ----------------

test("slash dispatch: owner-only guard acknowledges instead of leaving the interaction hanging", async () => {
  consoleErrors = [];
  mockBlacklistUser.reset();
  const client = makeClient();
  let slashRunCalled = false;
  client.slashCommands.set("testcmd", {
    name: "testcmd",
    ownerOnly: true,
    slashRun: async () => { slashRunCalled = true; },
  });
  const interaction = makeInteraction(makeUser("u1"), makeGuild("g1")); // u1 is not an owner (ownerIDS = [])
  await handleChatInput(client, interaction);
  assert.ok(slashRunCalled === false, "slashRun must not run when the owner-only guard blocks");
  assert.ok(responded(interaction), "the owner-only guard must acknowledge the interaction");
});

test("slash dispatch: blacklisted-user guard acknowledges instead of leaving the interaction hanging", async () => {
  mockBlacklistUser.reset();
  const client = makeClient();
  let slashRunCalled = false;
  client.slashCommands.set("testcmd", {
    name: "testcmd",
    slashRun: async () => { slashRunCalled = true; },
  });
  blacklistUserStore.set("u1", {});
  const interaction = makeInteraction(makeUser("u1"), makeGuild("g1"));
  await handleChatInput(client, interaction);
  assert.ok(slashRunCalled === false, "slashRun must not run when the user is blacklisted");
  assert.ok(responded(interaction), "the blacklist guard must acknowledge the interaction");
  mockBlacklistUser.reset();
});

test("slash dispatch: safeSlashError does not throw on an expired interaction", async () => {
  mockBlacklistUser.reset();
  const client = makeClient();
  client.slashCommands.set("testcmd", {
    name: "testcmd",
    slashRun: async (client, interaction) => {
      await interaction.deferReply();
      throw new Error("boom after defer");
    },
  });
  const interaction = makeInteraction(makeUser("u1"), makeGuild("g1"));
  interaction.followUp = async function() {
    const err = new Error("Unknown Interaction");
    err.code = 10015;
    throw err;
  };
  await assert.doesNotReject(() => handleChatInput(client, interaction));
});
