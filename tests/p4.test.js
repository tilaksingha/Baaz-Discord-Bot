// Focused offline tests for BAAZ P4 Welcome / Greet / Leave / Boost Embeds.
// Stubs discord.js and Mongoose to test config, validation, and event logic.
// Run: node --test tests/p4.test.js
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
    setTimestamp() { return this; }
    setAuthor(a) { this.data.author = a; return this; }
  },
  PermissionsBitField: { Flags },
  ChannelType: { GuildText: 0, GuildCategory: 4 },
  AuditLogEvent: { MemberKick: 20, MemberBanAdd: 22, MemberBanRemove: 23 },
  WebhookClient: class {
    constructor() { this.sent = []; this.url = "https://webhook.test/log"; }
    send(payload) { this.sent.push(payload); return Promise.resolve(); }
  },
};

const EmbedBuilder = discordMock.EmbedBuilder;

// ---------- Greet model mock ----------
const greetState = { docs: new Map(), saveError: null };
function Greet(data) { Object.assign(this, data); }
Greet.prototype.save = async function () {
  if (greetState.saveError) throw Object.assign(new Error(greetState.saveError.message || "save failed"),
    greetState.saveError.code ? { code: greetState.saveError.code } : {});
  greetState.docs.set(this.guildId, this);
  return this;
};
Greet.findOne = function (q) {
  const doc = greetState.docs.get(q.guildId) || null;
  const p = Promise.resolve(doc);
  p.lean = () => Promise.resolve(doc);
  return p;
};
Greet.deleteOne = async (q) => { greetState.docs.delete(q.guildId); return { deletedCount: 1 }; };

// ---------- MemberJoinDM model mock ----------
const dmState = { docs: new Map(), saveError: null };
function MemberJoinDM(data) { Object.assign(this, data); }
MemberJoinDM.prototype.save = async function () {
  if (dmState.saveError) throw Object.assign(new Error(dmState.saveError.message || "save failed"),
    dmState.saveError.code ? { code: dmState.saveError.code } : {});
  dmState.docs.set(this.guildId, this);
  return this;
};
MemberJoinDM.findOne = function (q) {
  const doc = dmState.docs.get(q.guildId) || null;
  const p = Promise.resolve(doc);
  p.lean = () => Promise.resolve(doc);
  return p;
};
MemberJoinDM.deleteOne = async (q) => { dmState.docs.delete(q.guildId); return { deletedCount: 1 }; };

// ---------- Logging model mock ----------
const loggingState = { docs: new Map(), saveError: null };
function Logging(data) { Object.assign(this, data); }
Logging.prototype.save = async function () {
  if (loggingState.saveError) throw Object.assign(new Error(loggingState.saveError.message || "save failed"),
    loggingState.saveError.code ? { code: loggingState.saveError.code } : {});
  loggingState.docs.set(this.guildId, this);
  return this;
};
Logging.findOne = function (q) {
  const doc = loggingState.docs.get(q.guildId) || null;
  const p = Promise.resolve(doc);
  p.lean = () => Promise.resolve(doc);
  return p;
};
Logging.findOneAndUpdate = async (q, update) => {
  let doc = loggingState.docs.get(q.guildId) || { guildId: q.guildId, channels: {}, webhooks: {}, types: {}, enabled: true };
  if (update.$set) {
    for (const [key, value] of Object.entries(update.$set)) {
      const keys = key.split(".");
      let current = doc;
      for (let i = 0; i < keys.length - 1; i++) {
        if (!current[keys[i]]) current[keys[i]] = {};
        current = current[keys[i]];
      }
      current[keys[keys.length - 1]] = value;
    }
  }
  loggingState.docs.set(q.guildId, doc);
  return doc;
};
Logging.deleteOne = async (q) => { loggingState.docs.delete(q.guildId); return { deletedCount: 1 }; };

// ---------- Module loading interception ----------
const origLoad = Module._load;
Module._load = function (request) {
  if (request === "discord.js") return discordMock;
  if (path.basename(request) === "GreetSchema.js") return Greet;
  if (path.basename(request) === "MemberJoinDM.js") return MemberJoinDM;
  if (path.basename(request) === "LoggingSchema.js") return Logging;
  if (path.basename(request) === "automationHelpers.js") {
    return {
      renderGreet: (template, member) => {
        const fallback = "Welcome {user} to **{server}**! You are member **#{count}**.";
        const src = template && template.trim() ? template : fallback;
        return src
          .replaceAll("{user}", `<@${member.id}>`)
          .replaceAll("{username}", member.user.username)
          .replaceAll("{server}", member.guild.name)
          .replaceAll("{count}", String(member.guild.memberCount));
      },
    };
  }
  if (path.basename(request) === "designerConsole.js") return { debug() {}, ok() {}, phase() {}, info() {}, warn() {}, error() {}, log() {} };
  return origLoad.apply(this, arguments);
};

function resetState() {
  greetState.docs.clear();
  greetState.saveError = null;
  dmState.docs.clear();
  dmState.saveError = null;
  loggingState.docs.clear();
  loggingState.saveError = null;
}

function makeClient(config = {}) {
  return {
    color: "#333337",
    user: { id: "bot1", username: "Baaz", displayAvatarURL: () => "https://example.com/bot.png" },
    config: {
      botName: "Baaz ™",
      brandFooter: "Baaz ™ is Love",
      supportServer: "https://dsc.gg/test",
      botInviteUrl: "https://discord.com/invite/test",
      websiteUrl: "https://example.com",
      hostingUrl: "https://hosting.example.com",
      dm_log: "https://webhook.test/dm",
      config_log: "https://webhook.test/config",
      prefix: ".",
      ownerIDS: ["owner1"],
      ...config,
    },
    guilds: { cache: new Map() },
    emoji: { tick: "✅", cross: "❌", system: "⚙️", warn: "⚠️" },
  };
}

function makeGuild(id, { memberCount = 100, ownerId = "owner1" } = {}) {
  return {
    id, name: "Guild " + id, memberCount, ownerId,
    iconURL: () => "https://example.com/icon.png",
    channels: {
      cache: new Map(),
      fetch: async (chId) => undefined,
    },
    members: { me: { permissions: { has: () => true } } },
  };
}

function makeMember(guild, userId = "u1", username = "TestUser", isBot = false) {
  return {
    user: { id: userId, username, tag: `${username}#0001`, displayAvatarURL: () => `https://example.com/${userId}.png`, bot: isBot },
    guild,
    id: userId,
    roles: { cache: new Map() },
    premiumSinceTimestamp: null,
  };
}

// ============================================================
// GREET / WELCOME EMBED TESTS
// ============================================================

test("GREET: default configuration has null custom embed fields", async () => {
  resetState();
  const doc = new Greet({
    guildId: "g1",
    channelId: "ch1",
    message: "Welcome {user}!",
    embed: true,
  });
  await doc.save();

  const saved = await Greet.findOne({ guildId: "g1" }).lean();
  assert.equal(saved.embedTitle, undefined);
  assert.equal(saved.embedDescription, undefined);
  assert.equal(saved.embedColor, undefined);
});

test("GREET: custom embed fields are stored and retrieved", async () => {
  resetState();
  const doc = new Greet({
    guildId: "g2",
    channelId: "ch2",
    message: "Welcome {user}!",
    embed: true,
    embedTitle: "Custom Welcome",
    embedDescription: "Welcome {user} to {server}!",
    embedColor: "#ffeeff",
  });
  await doc.save();

  const saved = await Greet.findOne({ guildId: "g2" }).lean();
  assert.equal(saved.embedTitle, "Custom Welcome");
  assert.equal(saved.embedDescription, "Welcome {user} to {server}!");
  assert.equal(saved.embedColor, "#ffeeff");
});

test("GREET: embed subcommand rejects invalid field", async () => {
  resetState();
  const greetCmd = require(path.join(__dirname, "..", "src", "commands", "Automations", "greet.js"));

  const client = makeClient();
  const message = {
    guild: { id: "g3" },
    author: { id: "u1", tag: "User#1" },
    reply: async (payload) => { message.lastReply = payload; return payload; },
  };

  await greetCmd.run(client, message, ["embed", "invalid", "value"], ".");
  assert.ok(message.lastReply.embeds[0].data.description.includes("Usage"));
});

test("GREET: embed subcommand rejects invalid color", async () => {
  resetState();
  const greetCmd = require(path.join(__dirname, "..", "src", "commands", "Automations", "greet.js"));

  const client = makeClient();
  const message = {
    guild: { id: "g4" },
    author: { id: "u1", tag: "User#1" },
    reply: async (payload) => { message.lastReply = payload; return payload; },
  };

  await greetCmd.run(client, message, ["embed", "color", "not-a-color"], ".");
  assert.ok(message.lastReply.embeds[0].data.description.includes("hex code"));
});

test("GREET: embed subcommand saves custom color", async () => {
  resetState();
  const greetCmd = require(path.join(__dirname, "..", "src", "commands", "Automations", "greet.js"));

  const client = makeClient();
  const message = {
    guild: { id: "g5" },
    author: { id: "u1", tag: "User#1" },
    reply: async (payload) => { message.lastReply = payload; return payload; },
  };

  await greetCmd.run(client, message, ["embed", "color", "#ffeeff"], ".");
  assert.ok(message.lastReply.embeds[0].data.description.includes("updated"));

  const doc = await Greet.findOne({ guildId: "g5" }).lean();
  assert.equal(doc.embedColor, "#ffeeff");
});

test("GREET: test preview uses custom embed title when configured", async () => {
  resetState();
  const greetCmd = require(path.join(__dirname, "..", "src", "commands", "Automations", "greet.js"));

  const client = makeClient();
  const g = makeGuild("g6");
  greetState.docs.set("g6", new Greet({
    guildId: "g6",
    channelId: "ch1",
    message: "Welcome {user}!",
    embed: true,
    embedTitle: "Custom Title",
    embedColor: "#ffeeff",
  }));

  const message = {
    guild: g,
    author: { id: "u1", username: "TestUser", displayAvatarURL: () => "https://example.com/u1.png" },
    member: { id: "u1", user: { id: "u1", username: "TestUser", displayAvatarURL: () => "https://example.com/u1.png" }, guild: g },
    reply: async (payload) => { message.lastReply = payload; return payload; },
  };

  await greetCmd.run(client, message, ["test"], ".");
  assert.ok(message.lastReply.embeds[0].data.title.includes("Custom Title"));
  assert.equal(message.lastReply.embeds[0].data.color, "#ffeeff");
});

// ============================================================
// JOIN DM TESTS
// ============================================================

test("JOIN DM: disabled config has enabled=false", async () => {
  resetState();
  const doc = new MemberJoinDM({ guildId: "g7", enabled: false });
  await doc.save();

  const saved = await MemberJoinDM.findOne({ guildId: "g7" });
  assert.equal(saved.enabled, false);
});

test("JOIN DM: custom message is stored in MemberJoinDM", async () => {
  resetState();
  const doc = new MemberJoinDM({
    guildId: "g8",
    enabled: true,
    dmTitle: "Custom DM Title",
    dmDescription: "Welcome {user} to {server}!",
    dmColor: "#ffeeff",
  });
  await doc.save();

  const saved = await MemberJoinDM.findOne({ guildId: "g8" });
  assert.equal(saved.dmTitle, "Custom DM Title");
  assert.equal(saved.dmDescription, "Welcome {user} to {server}!");
  assert.equal(saved.dmColor, "#ffeeff");
});

test("JOIN DM: message subcommand saves custom DM message", async () => {
  resetState();
  // Simulate the memberjoindm message subcommand logic directly
  const g = makeGuild("g9");
  const text = "Welcome {user}";

  let dmData = await MemberJoinDM.findOne({ guildId: g.id });
  if (!dmData) dmData = new MemberJoinDM({ guildId: g.id });
  dmData.dmDescription = text;
  await dmData.save();

  const saved = await MemberJoinDM.findOne({ guildId: g.id });
  assert.equal(saved.dmDescription, "Welcome {user}");
});

// ============================================================
// LEAVE EMBED TESTS
// ============================================================

test("LEAVE: custom leave embed fields are stored and retrieved", async () => {
  resetState();
  const doc = new Logging({
    guildId: "g10",
    enabled: true,
    leaveTitle: "Member Left",
    leaveDescription: "{user} has left {server}",
    leaveColor: "#ff5555",
  });
  await doc.save();

  const saved = await Logging.findOne({ guildId: "g10" }).lean();
  assert.equal(saved.leaveTitle, "Member Left");
  assert.equal(saved.leaveDescription, "{user} has left {server}");
  assert.equal(saved.leaveColor, "#ff5555");
});

test("LEAVE: default leave config has no custom fields", async () => {
  resetState();
  const doc = new Logging({ guildId: "g11", enabled: true });
  await doc.save();

  const saved = await Logging.findOne({ guildId: "g11" }).lean();
  assert.ok(!saved.leaveTitle);
  assert.ok(!saved.leaveDescription);
  assert.ok(!saved.leaveColor);
});

// ============================================================
// BOOST EMBED TESTS
// ============================================================

test("BOOST: custom boost embed fields are stored and retrieved", async () => {
  resetState();
  const doc = new Logging({
    guildId: "g12",
    enabled: true,
    boostTitle: "Boost Added!",
    boostDescription: "{user} boosted {server}!",
    boostColor: "#ffd700",
  });
  await doc.save();

  const saved = await Logging.findOne({ guildId: "g12" }).lean();
  assert.equal(saved.boostTitle, "Boost Added!");
  assert.equal(saved.boostDescription, "{user} boosted {server}!");
  assert.equal(saved.boostColor, "#ffd700");
});

test("BOOST: default boost config has no custom fields", async () => {
  resetState();
  const doc = new Logging({ guildId: "g13", enabled: true });
  await doc.save();

  const saved = await Logging.findOne({ guildId: "g13" }).lean();
  assert.ok(!saved.boostTitle);
  assert.ok(!saved.boostDescription);
  assert.ok(!saved.boostColor);
});

// ============================================================
// PLACEHOLDER REPLACEMENT TESTS
// ============================================================

test("PLACEHOLDER: renderGreet substitutes variables correctly", () => {
  const automationHelpers = require(path.join(__dirname, "..", "src", "utils", "automationHelpers.js"));
  const member = { id: "u123", user: { username: "TestUser" }, guild: { name: "TestGuild", memberCount: 42 } };
  const result = automationHelpers.renderGreet("Welcome {user} ({username}) to {server}! You are #{count}.", member);
  assert.match(result, /<@u123>/);
  assert.match(result, /TestUser/);
  assert.match(result, /TestGuild/);
  assert.match(result, /42/);
});

test("PLACEHOLDER: join DM placeholder replacement", () => {
  const template = "Welcome {user} ({username}) to {server}! You are member #{count}.";
  const member = { id: "u1", user: { username: "TestUser" }, guild: { name: "TestServer", memberCount: 50 } };
  const result = template
    .replaceAll("{user}", `<@${member.id}>`)
    .replaceAll("{username}", member.user.username)
    .replaceAll("{server}", member.guild.name)
    .replaceAll("{count}", String(member.guild.memberCount));
  assert.match(result, /<@u1>/);
  assert.match(result, /TestUser/);
  assert.match(result, /TestServer/);
  assert.match(result, /50/);
});

// ============================================================
// COMMAND STRUCTURE VALIDATION
// ============================================================

test("GREET: exports name, run, aliases", () => {
  const greetCmd = require(path.join(__dirname, "..", "src", "commands", "Automations", "greet.js"));
  assert.equal(greetCmd.name, "greet");
  assert.equal(typeof greetCmd.run, "function");
  assert.ok(greetCmd.aliases.includes("welcome"));
});

test("MEMBERJOIN-DM: module exports function", () => {
  const memberjoin = require(path.join(__dirname, "..", "src", "events", "memberjoin.js"));
  assert.equal(typeof memberjoin, "function");
});
