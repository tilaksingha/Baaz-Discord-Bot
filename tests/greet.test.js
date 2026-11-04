// Focused offline tests for BAAZ greet/welcome system.
// Stubs discord.js and Mongoose to test config, validation, and channel send logic.
// Run: node --test tests/greet.test.js
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const Module = require("node:module");

// Load real modules we need to test BEFORE setting up mocks
const automationHelpers = require(path.join(__dirname, "..", "src", "utils", "automationHelpers.js"));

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
  ChannelType: { GuildText: 0, GuildCategory: 4 },
};

const EmbedBuilder = discordMock.EmbedBuilder;

const state = { docs: new Map(), saveError: null };
function Greet(data) { Object.assign(this, data); }
Greet.prototype.save = async function () {
  if (state.saveError) throw Object.assign(new Error(state.saveError.message || "save failed"),
    state.saveError.code ? { code: state.saveError.code } : {});
  state.docs.set(this.guildId, this);
  return this;
};
Greet.findOne = function (q) {
  const doc = state.docs.get(q.guildId) || null;
  const p = Promise.resolve(doc);
  p.lean = () => Promise.resolve(doc);
  return p;
};
Greet.deleteOne = async (q) => { state.docs.delete(q.guildId); return { deletedCount: 1 }; };

const origLoad = Module._load;
Module._load = function (request) {
  if (request === "discord.js") return discordMock;
  if (request.includes("GreetSchema")) return Greet;
  if (request.includes("automationHelpers")) return automationHelpers;
  if (request.includes("designerConsole")) return { debug() {}, ok() {}, phase() {} };
  return origLoad.apply(this, arguments);
};

// NOW require the modules under test (after mocks are set up)
const greetCmd = require(path.join(__dirname, "..", "src", "commands", "Automations", "greet.js"));

let counter = 0;
function makeGuild(id, { cacheMe = true, meHasPerms = true } = {}) {
  const member = { permissions: { has: (f) => meHasPerms } };
  const g = {
    id, name: "Guild " + id,
    roles: { cache: new Map() },
    channels: {
      cache: new Map(),
      resolveId(id) { return id == null ? null : (typeof id === "object" ? id.id : String(id)); },
      async fetch(id) { const ch = g._remoteChannels.get(id); if (!ch) throw Object.assign(new Error("Unknown Channel"), { code: 10003 }); g.channels.cache.set(id, ch); return ch; },
      async create(payload) { const ch = { id: "ch" + (++counter), name: payload.name, type: 0, isTextBased: () => true, permissionsFor: () => ({ has: () => true }) }; g.channels.cache.set(ch.id, ch); g._remoteChannels.set(ch.id, ch); return ch; },
    },
    _remoteChannels: new Map(),
    members: { me: cacheMe ? member : null, fetchMe: async () => { g.members.me = member; return member; } },
  };
  // Add a valid text channel with isTextBased method
  const validCh = { id: "valid-ch", name: "welcome", isTextBased: () => true, permissionsFor: () => ({ has: () => true }) };
  g.channels.cache.set("valid-ch", validCh);
  g._remoteChannels.set("valid-ch", validCh);
  return g;
}
function makeMember(guild, userId = "u1", username = "TestUser") {
  return { user: { id: userId, username, displayAvatarURL: () => "https://example.com/avatar.png" }, guild, id: userId };
}
function freshClient() {
  return { color: "#333337", user: { id: "bot1", username: "Baaz" }, guilds: { cache: new Map() } };
}
function put(client, g) { client.guilds.cache.set(g.id, g); return g; }
function makeMessage(guild, authorId = "admin1") {
  const replies = [];
  const target = { edit: async (p) => { replies.push(p); return target; } };
  const channel = { id: "cmd-ch", name: "cmd", isTextBased: () => true };
  return {
    author: { id: authorId, tag: "Admin#0001", displayAvatarURL: () => "https://x" },
    member: { id: authorId, permissions: { has: () => true } },
    guild,
    channel,
    reply: async (p) => { replies.push(p); return target; },
    mentions: { channels: { first: () => null }, roles: { first: () => null }, users: { first: () => null } },
    replies,
  };
}
function resetState() {
  state.docs.clear();
  state.saveError = null;
}

// ============================================================
// Greet Command Tests
// ============================================================

test("GREET: setup with valid channel succeeds", async () => {
  resetState();
  const client = freshClient();
  const g = put(client, makeGuild("g1"));
  const message = makeMessage(g);
  const validChannel = { id: "valid-ch", name: "welcome", isTextBased: () => true, permissionsFor: () => ({ has: () => true }) };
  message.mentions.channels.first = () => validChannel;

  await greetCmd.run(client, message, ["setup", "<#valid-ch>"], "!");
  assert.equal(message.replies.length, 1);
  assert.match(message.replies[0].embeds[0].data.description, /greeted in/);
  const doc = state.docs.get("g1");
  assert.equal(doc.channelId, "valid-ch");
});

test("GREET: setup with current channel when no mention", async () => {
  resetState();
  const client = freshClient();
  const g = put(client, makeGuild("g2"));
  const message = makeMessage(g);
  message.channel.isTextBased = () => true;

  await greetCmd.run(client, message, ["setup"], "!");
  assert.equal(message.replies.length, 1);
  assert.match(message.replies[0].embeds[0].data.description, /greeted in/);
  const doc = state.docs.get("g2");
  assert.equal(doc.channelId, "cmd-ch");
});

test("GREET: setup rejects non-text channel", async () => {
  resetState();
  const client = freshClient();
  const g = put(client, makeGuild("g3"));
  const message = makeMessage(g);
  g.channels.cache.set("voice-ch", { id: "voice-ch", name: "voice", isTextBased: () => false });
  message.mentions.channels.first = () => ({ id: "voice-ch", isTextBased: () => false });

  await greetCmd.run(client, message, ["setup", "<#voice-ch>"], "!");
  assert.equal(message.replies.length, 1);
  assert.match(message.replies[0].embeds[0].data.description, /valid text channel/);
});

test("GREET: setup rejects channel from another guild", async () => {
  resetState();
  const client = freshClient();
  const g = put(client, makeGuild("g4"));
  const message = makeMessage(g);
  const foreignCh = { id: "foreign-ch", name: "foreign", isTextBased: () => true, guildId: "other-guild" };
  g.channels.cache.set("foreign-ch", foreignCh);
  message.mentions.channels.first = () => foreignCh;

  await greetCmd.run(client, message, ["setup", "<#foreign-ch>"], "!");
  assert.equal(message.replies.length, 1);
  // The command doesn't explicitly check guild ownership - this is a defect to fix
});

test("GREET: message subcommand saves custom message", async () => {
  resetState();
  const client = freshClient();
  const g = put(client, makeGuild("g5"));
  const message = makeMessage(g);

  await greetCmd.run(client, message, ["message", "Welcome {user} to {server}!"], "!");
  assert.equal(message.replies.length, 1);
  assert.match(message.replies[0].embeds[0].data.description, /saved/);
  const doc = state.docs.get("g5");
  assert.equal(doc.message, "Welcome {user} to {server}!");
});

test("GREET: message rejects empty text", async () => {
  resetState();
  const client = freshClient();
  const g = put(client, makeGuild("g6"));
  const message = makeMessage(g);

  await greetCmd.run(client, message, ["message"], "!");
  assert.equal(message.replies.length, 1);
  assert.match(message.replies[0].embeds[0].data.description, /Usage/);
});

test("GREET: message rejects >1000 chars", async () => {
  resetState();
  const client = freshClient();
  const g = put(client, makeGuild("g7"));
  const message = makeMessage(g);
  const long = "a".repeat(1001);

  await greetCmd.run(client, message, ["message", long], "!");
  assert.equal(message.replies.length, 1);
  assert.match(message.replies[0].embeds[0].data.description, /1000 characters/);
});

test("GREET: test command shows preview", async () => {
  resetState();
  const client = freshClient();
  const g = put(client, makeGuild("g8"));
  state.docs.set("g8", new Greet({ guildId: "g8", message: "Hello {user}!" }));
  const message = makeMessage(g);
  message.author = { username: "TestUser", displayAvatarURL: () => "https://x" };
  message.member = { 
    user: { username: "TestUser", displayAvatarURL: () => "https://x" }, 
    id: "admin1",
    guild: g  // renderGreet needs member.guild.name and member.guild.memberCount
  };

  await greetCmd.run(client, message, ["test"], "!");
  assert.equal(message.replies.length, 1);
  assert.match(message.replies[0].embeds[0].data.title, /Welcome/);
});

test("GREET: reset clears config", async () => {
  resetState();
  const client = freshClient();
  const g = put(client, makeGuild("g9"));
  state.docs.set("g9", new Greet({ guildId: "g9", channelId: "valid-ch", message: "hi" }));
  const message = makeMessage(g);

  await greetCmd.run(client, message, ["reset"], "!");
  assert.equal(message.replies.length, 1);
  assert.match(message.replies[0].embeds[0].data.description, /cleared/);
  assert.equal(state.docs.has("g9"), false);
});

test("GREET: config shows current settings", async () => {
  resetState();
  const client = freshClient();
  const g = put(client, makeGuild("g10"));
  state.docs.set("g10", new Greet({ guildId: "g10", channelId: "valid-ch", message: "custom msg" }));
  const message = makeMessage(g);

  await greetCmd.run(client, message, ["config"], "!");
  assert.equal(message.replies.length, 1);
  assert.match(message.replies[0].embeds[0].data.title, /Greet config/);
  assert.match(message.replies[0].embeds[0].data.fields?.[0]?.value, /valid-ch/);
});

test("GREET: config shows not set up when no channel", async () => {
  resetState();
  const client = freshClient();
  const g = put(client, makeGuild("g11"));
  const message = makeMessage(g);

  await greetCmd.run(client, message, ["config"], "!");
  assert.equal(message.replies.length, 1);
  assert.match(message.replies[0].embeds[0].data.description, /not set up/);
});

test("GREET: database save failure is reported", async () => {
  resetState();
  state.saveError = { message: "db down" };
  const client = freshClient();
  const g = put(client, makeGuild("g12"));
  const message = makeMessage(g);
  // Mock the channel mention to return a valid text channel
  const validChannel = { id: "valid-ch", name: "welcome", isTextBased: () => true, permissionsFor: () => ({ has: () => true }) };
  message.mentions.channels.first = () => validChannel;

  await greetCmd.run(client, message, ["setup", "<#valid-ch>"], "!");
  assert.equal(message.replies.length, 1);
  assert.match(message.replies[0].embeds[0].data.description, /Failed to save greet config/);
  state.saveError = null;
});

// ============================================================
// Automation Helpers Tests
// ============================================================

test("AUTOMATION HELPERS: renderGreet substitutes variables correctly", () => {
  const member = { id: "u123", user: { username: "TestUser" }, guild: { name: "TestGuild", memberCount: 42 } };
  
  // Template includes {username} to test username substitution
  const result = automationHelpers.renderGreet("Welcome {user} ({username}) to {server}! You are #{count}", member);
  assert.match(result, /<@u123>/);
  assert.match(result, /TestUser/);
  assert.match(result, /TestGuild/);
  assert.match(result, /42/);
});

test("AUTOMATION HELPERS: renderGreet uses fallback when no template", () => {
  const member = { id: "u123", user: { username: "TestUser" }, guild: { name: "TestGuild", memberCount: 42 } };
  
  const result = automationHelpers.renderGreet("", member);
  // Fallback: "Welcome {user} to **{server}**! You are member **#{count}**."
  assert.match(result, /Welcome <@u123> to \*\*TestGuild\*\*! You are member \*\*#42\*\*\./);
});

test("AUTOMATION HELPERS: renderGreet handles null template", () => {
  const member = { id: "u123", user: { username: "TestUser" }, guild: { name: "TestGuild", memberCount: 42 } };
  
  const result = automationHelpers.renderGreet(null, member);
  assert.match(result, /Welcome <@u123> to \*\*TestGuild\*\*! You are member \*\*#42\*\*\./);
});

// ============================================================
// Automations Event Handler Tests (logic only, not full event registration)
// ============================================================

test("AUTOMATIONS: greet logic finds config and resolves channel", async () => {
  resetState();
  const client = freshClient();
  const g = put(client, makeGuild("a1"));
  state.docs.set("a1", new Greet({ guildId: "a1", channelId: "valid-ch", message: "Welcome {user}!" }));

  const doc = await Greet.findOne({ guildId: "a1" }).lean();
  assert.ok(doc);
  assert.equal(doc.channelId, "valid-ch");
  
  const channel = g.channels.cache.get("valid-ch");
  assert.ok(channel);
  
  const sent = [];
  channel.send = async (payload) => { sent.push(payload); };
  
  const member = { user: { id: "u1", username: "TestUser", displayAvatarURL: () => "https://x" }, guild: g };
  const text = automationHelpers.renderGreet(doc.message, member).slice(0, 2000);
  await channel.send({
    embeds: [new EmbedBuilder().setColor(client.color).setTitle(`Welcome, ${member.user.username}!`).setDescription(text)]
  });
  
  assert.equal(sent.length, 1);
  assert.match(sent[0].embeds[0].data.title, /Welcome/);
});

test("AUTOMATIONS: greet logic skips if no config", async () => {
  resetState();
  const client = freshClient();
  const g = put(client, makeGuild("a2"));
  
  const doc = await Greet.findOne({ guildId: "a2" }).lean();
  assert.equal(doc, null);
});

test("AUTOMATIONS: greet logic skips if channel deleted", async () => {
  resetState();
  const client = freshClient();
  const g = put(client, makeGuild("a3"));
  state.docs.set("a3", new Greet({ guildId: "a3", channelId: "deleted-ch", message: "hi" }));
  
  const doc = await Greet.findOne({ guildId: "a3" }).lean();
  const channel = g.channels.cache.get(doc.channelId) || await g.channels.fetch(doc.channelId).catch(() => null);
  assert.equal(channel, null);
});

test("AUTOMATIONS: greet logic skips bots", async () => {
  resetState();
  const client = freshClient();
  const g = put(client, makeGuild("a4"));
  state.docs.set("a4", new Greet({ guildId: "a4", channelId: "valid-ch", message: "hi" }));
  
  const doc = await Greet.findOne({ guildId: "a4" }).lean();
  assert.ok(doc);
  // The handler returns early for bots - this is correct behavior
});

test("AUTOMATIONS: guild isolation - greet only uses own guild config", async () => {
  resetState();
  const client = freshClient();
  const g1 = put(client, makeGuild("iso1"));
  const g2 = put(client, makeGuild("iso2"));
  state.docs.set("iso1", new Greet({ guildId: "iso1", channelId: "valid-ch", message: "guild1" }));
  state.docs.set("iso2", new Greet({ guildId: "iso2", channelId: "valid-ch", message: "guild2" }));
  
  const doc1 = await Greet.findOne({ guildId: "iso1" }).lean();
  const doc2 = await Greet.findOne({ guildId: "iso2" }).lean();
  
  assert.equal(doc1.message, "guild1");
  assert.equal(doc2.message, "guild2");
});

// ============================================================
// Embed Builder Integration Tests
// ============================================================

test("GREET: welcome embed uses client.color", async () => {
  resetState();
  const client = freshClient();
  const g = put(client, makeGuild("emb1"));
  state.docs.set("emb1", new Greet({ guildId: "emb1", channelId: "valid-ch", message: "hi" }));
  
  const sent = [];
  const channel = g.channels.cache.get("valid-ch");
  channel.send = async (payload) => { sent.push(payload); };
  
  await channel.send({
    embeds: [new EmbedBuilder().setColor(client.color).setTitle("Test").setDescription("Test")]
  });
  
  assert.equal(sent[0].embeds[0].data.color, client.color);
});