// Focused offline tests for BAAZ P4.4 Verification Embed Customization.
// Stubs discord.js and Mongoose to test VerificationConfig schema,
// buildVerifyPanel customization, and command handlers.
// Run: node --test tests/verification_embed.test.js
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const Module = require("node:module");

// ---------- Mocks ----------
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
  ActionRowBuilder: class {
    constructor() { this.components = []; }
    addComponents(...c) { this.components.push(...c); return this; }
  },
  ButtonBuilder: class {
    constructor() { this.data = {}; }
    setCustomId(id) { this.data.customId = id; return this; }
    setLabel(l) { this.data.label = l; return this; }
    setStyle(s) { this.data.style = s; return this; }
    setEmoji(e) { this.data.emoji = e; return this; }
  },
  ButtonStyle: { Success: 3, Primary: 2 },
  SlashCommandBuilder: class {
    constructor() { this.data = { name: "", description: "", options: [] }; }
    setName(n) { this.data.name = n; return this; }
    setDescription(d) { this.data.description = d; return this; }
    addStringOption(o) { this.data.options.push(o); return this; }
    toJSON() { return this.data; }
  },
  PermissionsBitField: { Flags: { ManageGuild: 1n, ManageRoles: 2n, ManageMessages: 4n, ViewChannel: 8n } },
};

const EmbedBuilder = discordMock.EmbedBuilder;

// ---------- VerificationConfig model mock ----------
const vcState = { docs: new Map(), saveError: null };
function VerificationConfig(data) { Object.assign(this, data); }
VerificationConfig.prototype.save = async function () {
  if (vcState.saveError) throw Object.assign(new Error(vcState.saveError.message || "save failed"),
    vcState.saveError.code ? { code: vcState.saveError.code } : {});
  vcState.docs.set(this.guildId, this);
  return this;
};
VerificationConfig.findOne = function (q) {
  const doc = vcState.docs.get(q.guildId) || null;
  const p = Promise.resolve(doc);
  p.lean = () => Promise.resolve(doc);
  return p;
};
VerificationConfig.deleteOne = async (q) => { vcState.docs.delete(q.guildId); return { deletedCount: 1 }; };
VerificationConfig.countDocuments = async (q) => {
  let docs = Array.from(vcState.docs.values());
  if (q && q.guildId) docs = docs.filter(d => d.guildId === q.guildId);
  return docs.length;
};

// ---------- VerificationLog model mock ----------
const vlState = { docs: [], saveError: null };
function VerificationLog(data) { Object.assign(this, data); }
VerificationLog.create = async function (data) {
  if (vlState.saveError) throw Object.assign(new Error(vlState.saveError.message || "save failed"), {});
  vlState.docs.push(data);
  return data;
};
VerificationLog.countDocuments = async (q) => {
  let docs = vlState.docs;
  if (q && q.guildId) docs = docs.filter(d => d.guildId === q.guildId);
  if (q && q.verifiedAt && q.verifiedAt.$gte) docs = docs.filter(d => new Date(d.verifiedAt) >= q.verifiedAt.$gte);
  return docs.length;
};

// ---------- Module loading interception ----------
const origLoad = Module._load;
Module._load = function (request) {
  if (request === "discord.js") return discordMock;
  if (path.basename(request) === "VerificationConfig.js") return VerificationConfig;
  if (path.basename(request) === "VerificationLog.js") return VerificationLog;
  if (path.basename(request) === "designerConsole.js") return { debug() {}, ok() {}, phase() {}, info() {}, warn() {}, error() {}, log() {} };
  return origLoad.apply(this, arguments);
};

function resetState() {
  vcState.docs.clear();
  vcState.saveError = null;
  vlState.docs = [];
  vlState.saveError = null;
}

function makeClient(config = {}) {
  return {
    color: "#333337",
    user: { id: "bot1", username: "Baaz", displayAvatarURL: () => "https://example.com/bot.png" },
    config: {
      botName: "Baaz ™",
      brandFooter: "Baaz ™ is Love",
      supportServer: "https://dsc.gg/test",
      ...config,
    },
    guilds: { cache: new Map() },
    emoji: { tick: "✅", cross: "❌", system: "⚙️", warn: "⚠️" },
  };
}

function makeGuild(id, { memberCount = 100 } = {}) {
  return {
    id, name: "Guild " + id, memberCount,
    iconURL: () => "https://example.com/icon.png",
    channels: {
      cache: new Map(),
      fetch: async () => null,
    },
    roles: { cache: new Map() },
    members: { me: { permissions: { has: () => true } } },
  };
}

function makeMember(guild, userId = "u1", username = "TestUser") {
  return {
    user: { id: userId, username, tag: `${username}#0001`, displayAvatarURL: () => `https://example.com/${userId}.png` },
    guild,
    id: userId,
    permissions: { has: () => true },
  };
}

// ============================================================
// VerificationConfig schema tests
// ============================================================

test("VC: default config has null custom embed fields", async () => {
  resetState();
  const doc = new VerificationConfig({
    guildId: "g1",
    channelId: "ch1",
    roleId: "role1",
    enabled: true,
  });
  await doc.save();

  const saved = await VerificationConfig.findOne({ guildId: "g1" }).lean();
  assert.ok(!saved.embedTitle);
  assert.ok(!saved.embedDescription);
  assert.ok(!saved.embedColor);
  assert.ok(!saved.embedFooter);
});

test("VC: custom embed fields are stored and retrieved", async () => {
  resetState();
  const doc = new VerificationConfig({
    guildId: "g2",
    channelId: "ch2",
    roleId: "role2",
    enabled: true,
    embedTitle: "Custom Verify",
    embedDescription: "Verify to access {server}!",
    embedColor: "#ffeeff",
    embedFooter: "Custom footer",
  });
  await doc.save();

  const saved = await VerificationConfig.findOne({ guildId: "g2" }).lean();
  assert.equal(saved.embedTitle, "Custom Verify");
  assert.equal(saved.embedDescription, "Verify to access {server}!");
  assert.equal(saved.embedColor, "#ffeeff");
  assert.equal(saved.embedFooter, "Custom footer");
});

// ============================================================
// buildVerifyPanel tests
// ============================================================

test("PANEL: default panel uses hardcoded title and client.color", () => {
  resetState();
  const { buildVerifyPanel } = require(path.join(__dirname, "..", "src", "utils", "verification.js"));
  const client = makeClient();
  const guild = makeGuild("g3");

  const { embed, rows } = buildVerifyPanel(client, guild, "both");
  assert.equal(embed.data.title, "Server Verification Required");
  assert.equal(embed.data.color, client.color);
  assert.ok(embed.data.description.includes("Welcome to Guild g3!"));
  assert.ok(rows.length === 1); // one action row with both buttons
});

test("PANEL: custom title overrides default", () => {
  resetState();
  const { buildVerifyPanel } = require(path.join(__dirname, "..", "src", "utils", "verification.js"));
  const client = makeClient();
  const guild = makeGuild("g4");

  const config = { embedTitle: "Custom Verification Title" };
  const { embed } = buildVerifyPanel(client, guild, "button", config);
  assert.equal(embed.data.title, "Custom Verification Title");
});

test("PANEL: custom color overrides client.color", () => {
  resetState();
  const { buildVerifyPanel } = require(path.join(__dirname, "..", "src", "utils", "verification.js"));
  const client = makeClient();
  const guild = makeGuild("g5");

  const config = { embedColor: "#ff0000" };
  const { embed } = buildVerifyPanel(client, guild, "button", config);
  assert.equal(embed.data.color, "#ff0000");
});

test("PANEL: null custom fields fall back to defaults", () => {
  resetState();
  const { buildVerifyPanel } = require(path.join(__dirname, "..", "src", "utils", "verification.js"));
  const client = makeClient();
  const guild = makeGuild("g6");

  const config = { embedTitle: null, embedDescription: null, embedColor: null, embedFooter: null };
  const { embed } = buildVerifyPanel(client, guild, "both", config);
  assert.equal(embed.data.title, "Server Verification Required");
  assert.equal(embed.data.color, client.color);
  assert.ok(embed.data.description.includes("Welcome to Guild g6!"));
});

test("PANEL: empty object config falls back to defaults", () => {
  resetState();
  const { buildVerifyPanel } = require(path.join(__dirname, "..", "src", "utils", "verification.js"));
  const client = makeClient();
  const guild = makeGuild("g7");

  const { embed } = buildVerifyPanel(client, guild, "both", {});
  assert.equal(embed.data.title, "Server Verification Required");
  assert.equal(embed.data.color, client.color);
});

// ============================================================
// Verification command structure tests
// ============================================================

test("VERIFY: exports name, run, data, slashRun", () => {
  const verifyCmd = require(path.join(__dirname, "..", "src", "commands", "Verification", "verification.js"));
  assert.equal(verifyCmd.name, "verification");
  assert.equal(typeof verifyCmd.run, "function");
  assert.ok(verifyCmd.data);
  assert.equal(typeof verifyCmd.slashRun, "function");
});

// ============================================================
// embed subcommand tests
// ============================================================

test("VERIFY EMBED: rejects invalid field", async () => {
  resetState();
  const verifyCmd = require(path.join(__dirname, "..", "src", "commands", "Verification", "verification.js"));
  const client = makeClient();
  const g = makeGuild("g8");
  vcState.docs.set("g8", new VerificationConfig({ guildId: "g8", channelId: "ch1", roleId: "role1", enabled: true }));

  const message = {
    guild: g,
    author: { id: "owner1", tag: "Owner#1" },
    member: { id: "owner1", permissions: { has: () => true } },
    reply: async (payload) => { message.lastReply = payload; return payload; },
  };

  await verifyCmd.run(client, message, ["embed", "invalid", "value"], ".");
  assert.ok(message.lastReply.embeds[0].data.description.includes("Usage"));
});

test("VERIFY EMBED: rejects invalid color", async () => {
  resetState();
  const verifyCmd = require(path.join(__dirname, "..", "src", "commands", "Verification", "verification.js"));
  const client = makeClient();
  const g = makeGuild("g9");
  vcState.docs.set("g9", new VerificationConfig({ guildId: "g9", channelId: "ch1", roleId: "role1", enabled: true }));

  const message = {
    guild: g,
    author: { id: "owner1", tag: "Owner#1" },
    member: { id: "owner1", permissions: { has: () => true } },
    reply: async (payload) => { message.lastReply = payload; return payload; },
  };

  await verifyCmd.run(client, message, ["embed", "color", "not-a-color"], ".");
  assert.ok(message.lastReply.embeds[0].data.description.includes("hex code"));
});

test("VERIFY EMBED: saves custom title", async () => {
  resetState();
  const verifyCmd = require(path.join(__dirname, "..", "src", "commands", "Verification", "verification.js"));
  const client = makeClient();
  const g = makeGuild("g10");
  vcState.docs.set("g10", new VerificationConfig({ guildId: "g10", channelId: "ch1", roleId: "role1", enabled: true }));

  const message = {
    guild: g,
    author: { id: "owner1", tag: "Owner#1" },
    member: { id: "owner1", permissions: { has: () => true } },
    reply: async (payload) => { message.lastReply = payload; return payload; },
  };

  await verifyCmd.run(client, message, ["embed", "title", "Custom Verify"], ".");
  assert.ok(message.lastReply.embeds[0].data.description.includes("updated"));

  const doc = await VerificationConfig.findOne({ guildId: "g10" }).lean();
  assert.equal(doc.embedTitle, "Custom Verify");
});

test("VERIFY EMBED: saves custom description", async () => {
  resetState();
  const verifyCmd = require(path.join(__dirname, "..", "src", "commands", "Verification", "verification.js"));
  const client = makeClient();
  const g = makeGuild("g11");
  vcState.docs.set("g11", new VerificationConfig({ guildId: "g11", channelId: "ch1", roleId: "role1", enabled: true }));

  const message = {
    guild: g,
    author: { id: "owner1", tag: "Owner#1" },
    member: { id: "owner1", permissions: { has: () => true } },
    reply: async (payload) => { message.lastReply = payload; return payload; },
  };

  await verifyCmd.run(client, message, ["embed", "description", "Verify to join!"], ".");
  assert.ok(message.lastReply.embeds[0].data.description.includes("updated"));

  const doc = await VerificationConfig.findOne({ guildId: "g11" }).lean();
  assert.equal(doc.embedDescription, "Verify to join!");
});

test("VERIFY EMBED: saves custom footer", async () => {
  resetState();
  const verifyCmd = require(path.join(__dirname, "..", "src", "commands", "Verification", "verification.js"));
  const client = makeClient();
  const g = makeGuild("g12");
  vcState.docs.set("g12", new VerificationConfig({ guildId: "g12", channelId: "ch1", roleId: "role1", enabled: true }));

  const message = {
    guild: g,
    author: { id: "owner1", tag: "Owner#1" },
    member: { id: "owner1", permissions: { has: () => true } },
    reply: async (payload) => { message.lastReply = payload; return payload; },
  };

  await verifyCmd.run(client, message, ["embed", "footer", "Custom footer text"], ".");
  assert.ok(message.lastReply.embeds[0].data.description.includes("updated"));

  const doc = await VerificationConfig.findOne({ guildId: "g12" }).lean();
  assert.equal(doc.embedFooter, "Custom footer text");
});

test("VERIFY EMBED: reset clears all custom fields", async () => {
  resetState();
  const verifyCmd = require(path.join(__dirname, "..", "src", "commands", "Verification", "verification.js"));
  const client = makeClient();
  const g = makeGuild("g13");
  vcState.docs.set("g13", new VerificationConfig({
    guildId: "g13", channelId: "ch1", roleId: "role1", enabled: true,
    embedTitle: "Old Title", embedDescription: "Old Desc", embedColor: "#ff0000", embedFooter: "Old Footer",
  }));

  const message = {
    guild: g,
    author: { id: "owner1", tag: "Owner#1" },
    member: { id: "owner1", permissions: { has: () => true } },
    reply: async (payload) => { message.lastReply = payload; return payload; },
  };

  await verifyCmd.run(client, message, ["embed", "reset", "confirm"], ".");
  assert.ok(message.lastReply.embeds[0].data.description.includes("reset"));

  const doc = await VerificationConfig.findOne({ guildId: "g13" }).lean();
  assert.equal(doc.embedTitle, null);
  assert.equal(doc.embedDescription, null);
  assert.equal(doc.embedColor, null);
  assert.equal(doc.embedFooter, null);
});

test("VERIFY EMBED: rejects missing value", async () => {
  resetState();
  const verifyCmd = require(path.join(__dirname, "..", "src", "commands", "Verification", "verification.js"));
  const client = makeClient();
  const g = makeGuild("g14");
  vcState.docs.set("g14", new VerificationConfig({ guildId: "g14", channelId: "ch1", roleId: "role1", enabled: true }));

  const message = {
    guild: g,
    author: { id: "owner1", tag: "Owner#1" },
    member: { id: "owner1", permissions: { has: () => true } },
    reply: async (payload) => { message.lastReply = payload; return payload; },
  };

  await verifyCmd.run(client, message, ["embed", "title"], ".");
  assert.ok(message.lastReply.embeds[0].data.description.includes("Provide a value"));
});

test("VERIFY EMBED: requires setup first", async () => {
  resetState();
  const verifyCmd = require(path.join(__dirname, "..", "src", "commands", "Verification", "verification.js"));
  const client = makeClient();
  const g = makeGuild("g15");

  const message = {
    guild: g,
    author: { id: "owner1", tag: "Owner#1" },
    member: { id: "owner1", permissions: { has: () => true } },
    reply: async (payload) => { message.lastReply = payload; return payload; },
  };

  await verifyCmd.run(client, message, ["embed", "title", "Custom"], ".");
  assert.ok(message.lastReply.embeds[0].data.description.includes("Not set up"));
});

// ============================================================
// Status output includes customization fields
// ============================================================

test("VERIFY STATUS: shows custom embed fields when configured", async () => {
  resetState();
  const verifyCmd = require(path.join(__dirname, "..", "src", "commands", "Verification", "verification.js"));
  const client = makeClient();
  const g = makeGuild("g16");
  vcState.docs.set("g16", new VerificationConfig({
    guildId: "g16", channelId: "ch1", roleId: "role1", enabled: true,
    embedTitle: "Custom Title", embedColor: "#ffeeff", embedFooter: "Custom Footer",
  }));

  const message = {
    guild: g,
    author: { id: "owner1", tag: "Owner#1" },
    member: { id: "owner1", permissions: { has: () => true } },
    reply: async (payload) => { message.lastReply = payload; return payload; },
  };

  await verifyCmd.run(client, message, ["status"], ".");
  const desc = message.lastReply.embeds[0].data.description || "";
  const fields = message.lastReply.embeds[0].data.fields || [];
  const titles = fields.map(f => f.name);
  assert.ok(titles.includes("Embed Title"));
  assert.ok(titles.includes("Embed Color"));
  assert.ok(titles.includes("Embed Footer"));
});

test("VERIFY STATUS: does not show embed fields when not configured", async () => {
  resetState();
  const verifyCmd = require(path.join(__dirname, "..", "src", "commands", "Verification", "verification.js"));
  const client = makeClient();
  const g = makeGuild("g17");
  vcState.docs.set("g17", new VerificationConfig({ guildId: "g17", channelId: "ch1", roleId: "role1", enabled: true }));

  const message = {
    guild: g,
    author: { id: "owner1", tag: "Owner#1" },
    member: { id: "owner1", permissions: { has: () => true } },
    reply: async (payload) => { message.lastReply = payload; return payload; },
  };

  await verifyCmd.run(client, message, ["status"], ".");
  const fields = message.lastReply.embeds[0].data.fields || [];
  const titles = fields.map(f => f.name);
  assert.ok(!titles.includes("Embed Title"));
  assert.ok(!titles.includes("Embed Color"));
});
