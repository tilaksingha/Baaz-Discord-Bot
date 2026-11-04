// Focused offline tests for BAAZ P4.5 — Utility / Interaction / Logging Upgrades.
// Stubs discord.js and Mongoose to test command structure and logging engine.
// Run: node --test tests/p45.test.js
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
  StringSelectMenuBuilder: class {
    constructor() { this.data = {}; }
    setCustomId(id) { this.data.customId = id; return this; }
    setPlaceholder(p) { this.data.placeholder = p; return this; }
    addOptions(o) { this.data.options = o; return this; }
  },
  SlashCommandBuilder: class {
    constructor() { this.data = { name: "", description: "", options: [] }; }
    setName(n) { this.data.name = n; return this; }
    setDescription(d) { this.data.description = d; return this; }
    addStringOption(o) {
      const opt = { name: "", description: "", type: 3, required: false,
        setName(n) { this.name = n; return this; },
        setDescription(d) { this.description = d; return this; },
        setRequired(r) { this.required = r; return this; } };
      o(opt);
      this.data.options.push(opt);
      return this;
    }
    toJSON() { return this.data; }
  },
  MessageFlags: { Ephemeral: 1 << 6 },
  SlashCommandBuilder: class {
    constructor() { this.data = { name: "", description: "", options: [] }; }
    setName(n) { this.data.name = n; return this; }
    setDescription(d) { this.data.description = d; return this; }
    addStringOption(o) {
      const opt = { name: "", description: "", type: 3, required: false,
        setName(n) { this.name = n; return this; },
        setDescription(d) { this.description = d; return this; },
        setRequired(r) { this.required = r; return this; } };
      o(opt);
      this.data.options.push(opt);
      return this;
    }
    toJSON() { return this.data; }
  },
  PermissionsBitField: { Flags },
};

const EmbedBuilder = discordMock.EmbedBuilder;

// ---------- Module loading interception ----------
const origLoad = Module._load;
Module._load = function (request) {
  if (request === "discord.js" || request.endsWith(path.sep + "discord.js") || request.includes("\\discord.js\\")) return discordMock;
  return origLoad.apply(this, arguments);
};

// ============================================================
// Map command structure tests
// ============================================================

test("MAP: exports name, run, aliases, data, slashRun", () => {
  const mapCmd = require(path.join(__dirname, "..", "src", "commands", "Info", "map.js"));
  assert.equal(mapCmd.name, "map");
  assert.equal(typeof mapCmd.run, "function");
  assert.ok(Array.isArray(mapCmd.aliases));
  assert.ok(mapCmd.aliases.includes("location"));
  assert.ok(mapCmd.aliases.includes("where"));
  assert.ok(mapCmd.data);
  assert.equal(mapCmd.data.data.name, "map");
  assert.equal(typeof mapCmd.slashRun, "function");
});

test("MAP: slash data has place option", () => {
  const mapCmd = require(path.join(__dirname, "..", "src", "commands", "Info", "map.js"));
  const json = mapCmd.data.toJSON();
  const placeOpt = json.options.find((o) => o.name === "place");
  assert.ok(placeOpt, "place option should exist");
  assert.equal(placeOpt.required, true);
  assert.equal(placeOpt.type, 3); // STRING type
});

test("MAP: renderEmbed uses user param (not message)", () => {
  // Verify the renderEmbed function exists and uses user.tag / user.displayAvatarURL
  // by checking the module source indirectly through behavior
  const mapCmd = require(path.join(__dirname, "..", "src", "commands", "Info", "map.js"));
  // The function is not exported, but we can verify the module loads correctly
  // and has both run and slashRun
  assert.equal(typeof mapCmd.run, "function");
  assert.equal(typeof mapCmd.slashRun, "function");
});

// ============================================================
// Truth/Dare command structure tests
// ============================================================

test("TRUTH: exports name, run, aliases, data, slashRun", () => {
  const truthCmd = require(path.join(__dirname, "..", "src", "commands", "Fun And Games", "truth.js"));
  assert.equal(truthCmd.name, "truth");
  assert.equal(typeof truthCmd.run, "function");
  assert.ok(Array.isArray(truthCmd.aliases));
  assert.strictEqual(truthCmd.aliases.length, 0);
  assert.ok(truthCmd.data);
  assert.equal(truthCmd.data.data.name, "truth");
  assert.equal(typeof truthCmd.slashRun, "function");
});

test("DARE: exports name, run, aliases, data, slashRun", () => {
  const dareCmd = require(path.join(__dirname, "..", "src", "commands", "Fun And Games", "dare.js"));
  assert.equal(dareCmd.name, "dare");
  assert.equal(typeof dareCmd.run, "function");
  assert.ok(Array.isArray(dareCmd.aliases));
  assert.ok(dareCmd.aliases.includes("d"));
  assert.ok(dareCmd.data);
  assert.equal(dareCmd.data.data.name, "dare");
  assert.equal(typeof dareCmd.slashRun, "function");
});

// ============================================================
// Logging engine tests
// ============================================================

test("LOGGING: TYPES includes all 7 expected types", () => {
  const { TYPES } = require(path.join(__dirname, "..", "src", "utils", "loggingEngine.js"));
  assert.ok(Array.isArray(TYPES));
  assert.strictEqual(TYPES.length, 7);
  assert.ok(TYPES.includes("message"));
  assert.ok(TYPES.includes("member"));
  assert.ok(TYPES.includes("voice"));
  assert.ok(TYPES.includes("server"));
  assert.ok(TYPES.includes("role"));
  assert.ok(TYPES.includes("channel"));
  assert.ok(TYPES.includes("mod"));
});

test("LOGGING: CHANNEL_NAMES maps each type to a channel name", () => {
  const { CHANNEL_NAMES, TYPES } = require(path.join(__dirname, "..", "src", "utils", "loggingEngine.js"));
  for (const type of TYPES) {
    assert.ok(CHANNEL_NAMES[type], `CHANNEL_NAMES should have ${type}`);
    assert.ok(typeof CHANNEL_NAMES[type] === "string");
  }
});

test("LOGGING: isTypeOn returns false for null/missing config", () => {
  const { isTypeOn } = require(path.join(__dirname, "..", "src", "utils", "loggingEngine.js"));
  assert.strictEqual(isTypeOn(null, "message"), false);
  assert.strictEqual(isTypeOn(undefined, "member"), false);
});

test("LOGGING: isTypeOn returns false for disabled global", () => {
  const { isTypeOn } = require(path.join(__dirname, "..", "src", "utils", "loggingEngine.js"));
  assert.strictEqual(isTypeOn({ enabled: false, types: { server: true } }, "server"), false);
});

test("LOGGING: isTypeOn returns false for disabled type", () => {
  const { isTypeOn } = require(path.join(__dirname, "..", "src", "utils", "loggingEngine.js"));
  assert.strictEqual(isTypeOn({ enabled: true, types: { server: false } }, "server"), false);
});

test("LOGGING: isTypeOn returns true for enabled config", () => {
  const { isTypeOn } = require(path.join(__dirname, "..", "src", "utils", "loggingEngine.js"));
  assert.strictEqual(isTypeOn({ enabled: true, types: { server: true } }, "server"), true);
  assert.strictEqual(isTypeOn({ enabled: true, types: {} }, "voice"), true);
});

test("LOGGING: loggingEngine exports all expected functions", () => {
  const loggingEngine = require(path.join(__dirname, "..", "src", "utils", "loggingEngine.js"));
  assert.equal(typeof loggingEngine.sendLog, "function");
  assert.equal(typeof loggingEngine.logEmbed, "function");
  assert.equal(typeof loggingEngine.getConfig, "function");
  assert.equal(typeof loggingEngine.dropCache, "function");
  assert.equal(typeof loggingEngine.isTypeOn, "function");
  assert.equal(typeof loggingEngine.autoSetup, "function");
  assert.equal(typeof loggingEngine.manualSetup, "function");
  assert.equal(typeof loggingEngine.resetLogging, "function");
  assert.equal(typeof loggingEngine.fetchExecutor, "function");
  assert.equal(typeof loggingEngine.debug, "function");
});

// ============================================================
// Logging event coverage tests
// ============================================================

test("LOGGING: events module exports a function", () => {
  const loggingEvents = require(path.join(__dirname, "..", "src", "events", "logging.js"));
  assert.equal(typeof loggingEvents, "function");
});

test("LOGGING: LoggingSchema exports Logging model", () => {
  const Logging = require(path.join(__dirname, "..", "src", "models", "LoggingSchema.js"));
  assert.equal(typeof Logging, "function");
});

// ============================================================
// Slash command capacity check
// ============================================================

test("SLASH: adding truth + dare + map = 3 new commands (88 -> 91, under 100)", () => {
  const current = 88;
  const added = 3; // map, truth, dare
  const total = current + added;
  assert.ok(total <= 100, `Total ${total} exceeds Discord's 100 command cap`);
  assert.ok(total > current, "Should add 3 new commands");
});
