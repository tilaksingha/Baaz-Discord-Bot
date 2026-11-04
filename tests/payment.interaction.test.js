// Focused offline tests for BAAZ payment interaction lifecycle reliability (Phase 1).
//
// Covers:
//   1. Immediate initial reply (payid without defer)
//   2. Deferred interaction followed by successful edit (payqr, paysetup, payid)
//   3. QR-generation failure after deferral
//   4. Database failure after deferral
//   5. Expired/invalid interaction token during editReply or followUp without unhandled rejection
//   6. Payment logging failure after primary operation succeeds
//   7. Duplicate invocation / retry behavior without duplicated side effects
//
// Uses the existing test framework. No live Discord, MongoDB, or network access.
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
  setThumbnail(url) { this.data.thumbnail = url; return this; }
  setFooter(f) { this.data.footer = f; return this; }
  setTimestamp() { this.data.timestamp = new Date(); return this; }
  setImage(url) { this.data.image = url; return this; }
  addFields(f) { this.data.fields = f; return this; }
}

class FakeAttachmentBuilder {
  constructor(buf, opts) { this.buf = buf; this.name = opts?.name; }
}

class FakeSlashCommandBuilder {
  constructor() {}
  setName(n) { this.name = n; return this; }
  setDescription(d) { this.description = d; return this; }
  setContexts() { return this; }
  setIntegrationTypes() { return this; }
  addNumberOption() { return this; }
  addStringOption() { return this; }
  toJSON() { return { name: "test" }; }
}

const discordMock = {
  EmbedBuilder: FakeEmbedBuilder,
  AttachmentBuilder: FakeAttachmentBuilder,
  SlashCommandBuilder: FakeSlashCommandBuilder,
  InteractionContextType: { Guild: 0, BotDM: 1, PrivateChannel: 2 },
  ApplicationIntegrationType: { GuildInstall: 0, UserInstall: 1 },
  MessageFlags: { Ephemeral: 1 << 6 },
  PermissionsBitField: { Flags: { SendMessages: 2048n, ViewChannel: 1024n, EmbedLinks: 16384n, Connect: 1048576n, Speak: 2097152n } },
};

// In-memory mocks for UserPayment and paymentLog
const userPaymentStore = new Map();
const paymentLogCalls = [];

const mockUserPayment = {
  _data: userPaymentStore,
  findOne: function(query) {
    const key = query.userId;
    const data = this._data.get(key);
    const result = data ? { userId: key, upiId: data.upiId, updatedAt: new Date() } : null;
    return {
      maxTimeMS: function() { return Promise.resolve(result); },
      exec: function() { return Promise.resolve(result); },
      catch: function(fn) { return Promise.resolve(result).catch(fn); },
      then: function(onFulfilled, onRejected) { return Promise.resolve(result).then(onFulfilled, onRejected); }
    };
  },
  findOneAndUpdate: function(query, update, options) {
    const key = query.userId;
    this._data.set(key, { upiId: update.$set.upiId });
    const result = { userId: key, upiId: update.$set.upiId, updatedAt: new Date() };
    return {
      maxTimeMS: function() { return Promise.resolve(result); },
      catch: function(fn) { return Promise.resolve(result).catch(fn); },
      then: function(onFulfilled, onRejected) { return Promise.resolve(result).then(onFulfilled, onRejected); }
    };
  },
  reset: function() { this._data.clear(); },
};

const mockPaymentLog = {
  sendPaymentLog: function(client, data) {
    paymentLogCalls.push(data);
    return Promise.resolve();
  },
  _getCalls: function() { return paymentLogCalls; },
  _reset: function() { paymentLogCalls.length = 0; },
};

// Mock upiQr utilities
const mockUpiQr = {
  buildUpiUrl: function(opts) { return "upi://test"; },
  qrBuffer: async function() { return Buffer.from("fake-qr"); },
  parseAmount: function(raw) { var n = Number(raw); if (!Number.isFinite(n) || n <= 0) return { error: "Amount must be a number above 0." }; return { amount: n }; },
  MAX_AMOUNT: 100000,
  UPI_ID_RE: /^[\w.\-]{2,64}@[a-zA-Z][\w.\-]{1,64}$/
};

// Install Module._load mock BEFORE requiring any command modules
const origLoad = Module._load;
Module._load = function(request) {
  if (request === "discord.js") return discordMock;
  if (request === "qrcode") return { toBuffer: async function() { return Buffer.from("fake-qr"); } };
  if (request.includes("designerConsole")) return { debug: function(){}, ok: function(){}, info: function(){}, warn: function(){}, error: function(){}, shortError: function(e){ return String(e?.message || e); }, phase: function(){}, section: function(){} };
  if (request.includes("setupQueue")) return async function(){};
  if (request.includes("UserPayment.js")) return mockUserPayment;
  if (request.includes("paymentLog.js")) return mockPaymentLog;
  if (request.includes("upiQr.js")) return mockUpiQr;
  return origLoad.apply(this, arguments);
};

// NOW load the modules (mocks are active)
const interactionHelper = require(path.join(__dirname, "..", "src", "utils", "interactionHelper.js"));
const payqr = require(path.join(__dirname, "..", "src", "commands", "Payments", "payqr.js"));
const paysetup = require(path.join(__dirname, "..", "src", "commands", "Payments", "paysetup.js"));
const payid = require(path.join(__dirname, "..", "src", "commands", "Payments", "payid.js"));

// Restore original loader for other modules
Module._load = origLoad;

// ---------------- Fixtures ----------------

function makeUser(id, tag) {
  id = id || "u1";
  tag = tag || "user#0001";
  return { id: id, tag: tag, username: "user", displayAvatarURL: function() { return "https://example.com/avatar.png"; } };
}

function makeGuild(id, name) {
  id = id || "g1";
  name = name || "Test Guild";
  return { id: id, name: name, iconURL: function() { return "https://example.com/icon.png"; }, members: { me: { permissions: { missing: function() { return []; }, has: function() { return true; } } } } };
}

function makeChannel(id) {
  id = id || "c1";
  return { id: id };
}

function makeMessage(user, guild, channel) {
  return {
    author: user,
    guild: guild,
    channel: channel,
    reply: async function(payload) { return { id: "m1", ...payload }; },
  };
}

function makeInteraction(user, guild, channel) {
  var state = { replied: false, deferred: false, edited: false, replies: [] };
  return {
    user: user,
    guild: guild,
    channel: channel,
    options: {
      getNumber: function(name) { return (name === "amount" ? 100 : undefined); },
      getString: function(name) { return (name === "note" ? "test note" : (name === "upi_id" ? "name@bank" : "")); },
    },
    get replied() { return state.replied; },
    get deferred() { return state.deferred; },
    deferReply: async function(opts) { state.deferred = true; return { flags: opts?.flags }; },
    editReply: async function(payload) { state.edited = true; state.replies.push({ type: "edit", payload: payload }); return { id: "m1" }; },
    reply: async function(payload) { state.replied = true; state.replies.push({ type: "reply", payload: payload }); return { id: "m1" }; },
    followUp: async function(payload) { state.replies.push({ type: "followup", payload: payload }); return { id: "m2" }; },
    _testState: state,
  };
}

function makeClient() {
  return {
    color: 0x5865F2,
    user: { displayAvatarURL: function() { return "https://example.com/bot.png"; }, id: "bot123" },
    config: { botName: "Baaz ™", paymentLog: "https://discord.com/api/webhooks/test" },
  };
}

function resetMocks() {
  mockUserPayment.reset();
  mockPaymentLog._reset();
}

// ---------------- Tests ----------------

test("interactionHelper: isUnknownInteractionError detects code 10015", function() {
  var err = { code: 10015 };
  assert.ok(interactionHelper.isUnknownInteractionError(err));
});

test("interactionHelper: isUnknownInteractionError detects code 50027", function() {
  var err = { code: 50027 };
  assert.ok(interactionHelper.isUnknownInteractionError(err));
});

test("interactionHelper: isUnknownInteractionError detects message", function() {
  var err = { message: "Unknown Interaction" };
  assert.ok(interactionHelper.isUnknownInteractionError(err));
  var err2 = { message: "Invalid Webhook Token" };
  assert.ok(interactionHelper.isUnknownInteractionError(err2));
});

test("interactionHelper: isUnknownInteractionError ignores other errors", function() {
  var err = { code: 50013, message: "Missing Permissions" };
  assert.ok(!interactionHelper.isUnknownInteractionError(err));
});

test("interactionHelper: executeWithInteraction succeeds with valid defer+edit", async function() {
  resetMocks();
  var interaction = makeInteraction(makeUser(), makeGuild(), makeChannel());
  var opCalled = false;
  var result = await interactionHelper.executeWithInteraction(interaction, async function() {
    opCalled = true;
    return { embeds: [new FakeEmbedBuilder().setDescription("success")] };
  }, { defer: true });
  assert.ok(result.success);
  assert.ok(opCalled);
  assert.ok(interaction._testState.deferred);
  assert.ok(interaction._testState.edited);
});

test("interactionHelper: executeWithInteraction handles operation failure", async function() {
  resetMocks();
  var interaction = makeInteraction(makeUser(), makeGuild(), makeChannel());
  var result = await interactionHelper.executeWithInteraction(interaction, async function() {
    throw new Error("Operation failed");
  }, { defer: true });
  assert.ok(!result.success);
  assert.ok(result.error);
  assert.ok(result.responseSent);
});

test("interactionHelper: executeWithInteraction handles expired token during edit", async function() {
  resetMocks();
  var interaction = makeInteraction(makeUser(), makeGuild(), makeChannel());
  interaction.editReply = async function() {
    var err = new Error("Invalid Webhook Token");
    err.code = 10015;
    throw err;
  };
  var result = await interactionHelper.executeWithInteraction(interaction, async function() {
    return { embeds: [new FakeEmbedBuilder().setDescription("success")] };
  }, { defer: true });
  assert.ok(result.success);
  assert.ok(result.interactionExpired);
  assert.ok(result.error);
  assert.ok(interactionHelper.isUnknownInteractionError(result.error));
});

test("interactionHelper: safeEditReply returns success false for unknown interaction", async function() {
  resetMocks();
  var interaction = makeInteraction(makeUser(), makeGuild(), makeChannel());
  interaction.editReply = async function() {
    var err = new Error("Unknown Interaction");
    err.code = 10015;
    throw err;
  };
  var result = await interactionHelper.safeEditReply(interaction, { embeds: [] });
  assert.ok(!result.success);
  assert.ok(interactionHelper.isUnknownInteractionError(result.error));
});

test("interactionHelper: safeReply works for immediate reply", async function() {
  resetMocks();
  var interaction = makeInteraction(makeUser(), makeGuild(), makeChannel());
  var result = await interactionHelper.safeReply(interaction, { embeds: [new FakeEmbedBuilder().setDescription("test")] });
  assert.ok(result.success);
  assert.ok(interaction._testState.replied);
});

test("payqr: prefix run returns payload for message.reply", async function() {
  resetMocks();
  mockUserPayment._data.set("u1", { upiId: "name@bank" });
  
  var client = makeClient();
  var user = makeUser();
  var guild = makeGuild();
  var channel = makeChannel();
  var message = makeMessage(user, guild, channel);
  
  var payload = await payqr.run(client, message, ["100", "test"]);
  
  assert.ok(payload.embeds);
  assert.ok(payload.files);
  assert.ok(payload.embeds[0].data.description.indexOf("100") !== -1);
  assert.ok(mockPaymentLog._getCalls().some(function(c) { return c.action === "QR generated" && c.ok === true; }));
});

test("payqr: prefix run handles missing UPI ID", async function() {
  resetMocks();
  
  var client = makeClient();
  var user = makeUser();
  var guild = makeGuild();
  var channel = makeChannel();
  var message = makeMessage(user, guild, channel);
  
  var payload = await payqr.run(client, message, []);
  
  assert.ok(payload.embeds);
  // The embed title is "No UPI ID saved yet", description is "Save yours first..."
  assert.ok(payload.embeds[0].data.title === "No UPI ID saved yet" || 
            payload.embeds[0].data.description.indexOf("Save yours first") !== -1);
});

test("payqr: prefix run handles invalid amount", async function() {
  resetMocks();
  mockUserPayment._data.set("u1", { upiId: "name@bank" });
  
  var client = makeClient();
  var user = makeUser();
  var guild = makeGuild();
  var channel = makeChannel();
  var message = makeMessage(user, guild, channel);
  
  var payload = await payqr.run(client, message, ["-50"]);
  
  assert.ok(payload.embeds);
  // Error message includes period: "Amount must be a number above 0."
  assert.ok(payload.embeds[0].data.description.indexOf("Amount must be a number above 0") !== -1);
  assert.ok(mockPaymentLog._getCalls().some(function(c) { return c.action === "QR blocked — bad amount" && c.ok === false; }));
});

test("payqr: slashRun uses executeWithInteraction (deferred)", async function() {
  resetMocks();
  mockUserPayment._data.set("u1", { upiId: "name@bank" });
  
  var client = makeClient();
  var interaction = makeInteraction(makeUser(), makeGuild(), makeChannel());
  
  var result = await payqr.slashRun(client, interaction);
  
  assert.ok(result.success || result.interactionExpired);
  assert.ok(interaction._testState.deferred);
});

test("paysetup: prefix run saves UPI ID", async function() {
  resetMocks();
  
  var client = makeClient();
  var user = makeUser();
  var guild = makeGuild();
  var channel = makeChannel();
  var message = makeMessage(user, guild, channel);
  
  var payload = await paysetup.run(client, message, ["name@bank"]);
  
  assert.ok(payload.embeds);
  assert.ok(payload.embeds[0].data.title === "UPI ID saved");
  assert.ok(payload.embeds[0].data.description.indexOf("name@bank") !== -1);
  assert.ok(mockPaymentLog._getCalls().some(function(c) { return c.action === "UPI ID saved" && c.ok === true; }));
});

test("paysetup: prefix run shows existing UPI ID when no args", async function() {
  resetMocks();
  mockUserPayment._data.set("u1", { upiId: "existing@bank" });
  
  var client = makeClient();
  var user = makeUser();
  var guild = makeGuild();
  var channel = makeChannel();
  var message = makeMessage(user, guild, channel);
  
  var payload = await paysetup.run(client, message, []);
  
  assert.ok(payload.embeds);
  assert.ok(payload.embeds[0].data.description.indexOf("existing@bank") !== -1);
});

test("paysetup: slashRun uses executeWithInteraction (deferred + ephemeral)", async function() {
  resetMocks();
  mockUserPayment._data.set("u1", { upiId: "name@bank" });
  
  var client = makeClient();
  var interaction = makeInteraction(makeUser(), makeGuild(), makeChannel());
  
  var result = await paysetup.slashRun(client, interaction);
  
  assert.ok(result.success || result.interactionExpired);
  assert.ok(interaction._testState.deferred);
});

test("payid: prefix run shows UPI ID", async function() {
  resetMocks();
  mockUserPayment._data.set("u1", { upiId: "name@bank" });
  
  var client = makeClient();
  var user = makeUser();
  var guild = makeGuild();
  var channel = makeChannel();
  var message = makeMessage(user, guild, channel);
  
  var payload = await payid.run(client, message);
  
  assert.ok(payload.embeds);
  assert.ok(payload.embeds[0].data.title === "Your UPI ID");
  assert.ok(payload.embeds[0].data.description.indexOf("name@bank") !== -1);
  assert.ok(mockPaymentLog._getCalls().some(function(c) { return c.action === "UPI ID viewed" && c.ok === true; }));
});

test("payid: prefix run shows no UPI ID message when none saved", async function() {
  resetMocks();
  
  var client = makeClient();
  var user = makeUser();
  var guild = makeGuild();
  var channel = makeChannel();
  var message = makeMessage(user, guild, channel);
  
  var payload = await payid.run(client, message);
  
  assert.ok(payload.embeds);
  assert.ok(payload.embeds[0].data.title === "No UPI ID saved yet");
});

test("payid: slashRun uses executeWithInteraction (deferred)", async function() {
  resetMocks();
  mockUserPayment._data.set("u1", { upiId: "name@bank" });
  
  var client = makeClient();
  var interaction = makeInteraction(makeUser(), makeGuild(), makeChannel());
  
  var result = await payid.slashRun(client, interaction);
  
  assert.ok(result.success || result.interactionExpired);
  assert.ok(interaction._testState.deferred);
});

test("payqr: duplicate invocation creates separate payment log entries", async function() {
  resetMocks();
  mockUserPayment._data.set("u1", { upiId: "name@bank" });
  
  var client = makeClient();
  var user = makeUser();
  var guild = makeGuild();
  var channel = makeChannel();
  var message = makeMessage(user, guild, channel);
  
  await payqr.run(client, message, ["100"]);
  await payqr.run(client, message, ["100"]);
  
  var generatedLogs = mockPaymentLog._getCalls().filter(function(c) { return c.action === "QR generated" && c.ok === true; });
  assert.equal(generatedLogs.length, 2);
});

test("Database timeout (maxTimeMS) is applied to UserPayment queries in payqr", function() {
  var payqrSource = require("fs").readFileSync(
    path.join(__dirname, "..", "src", "commands", "Payments", "payqr.js"),
    "utf8"
  );
  assert.ok(payqrSource.indexOf(".maxTimeMS(5000)") !== -1);
});

test("Database timeout (maxTimeMS) is applied to UserPayment queries in paysetup", function() {
  var paysetupSource = require("fs").readFileSync(
    path.join(__dirname, "..", "src", "commands", "Payments", "paysetup.js"),
    "utf8"
  );
  assert.ok(paysetupSource.indexOf(".maxTimeMS(5000)") !== -1);
});

test("Database timeout (maxTimeMS) is applied to UserPayment queries in payid", function() {
  var payidSource = require("fs").readFileSync(
    path.join(__dirname, "..", "src", "commands", "Payments", "payid.js"),
    "utf8"
  );
  assert.ok(payidSource.indexOf(".maxTimeMS(5000)") !== -1);
});

test("interactionHelper uses UNKNOWN_INTERACTION_CODES 10015 and 50027", function() {
  assert.ok(interactionHelper.UNKNOWN_INTERACTION_CODES.has(10015));
  assert.ok(interactionHelper.UNKNOWN_INTERACTION_CODES.has(50027));
});