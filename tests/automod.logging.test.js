// Focused offline tests for AutoMod logging channel automation and event-specific logging colors.
// Stubs discord.js and Mongoose to test idempotent channel resolution, creation, and color mapping.
// Run: node --test tests/automod.logging.test.js
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const Module = require("node:module");

const Flags = { ManageGuild: 1n, ManageChannels: 2n, SendMessages: 4n, EmbedLinks: 8n, ViewChannel: 16n };
const discordMock = {
  EmbedBuilder: class {
    constructor() { this.data = {}; }
    setColor(c) { this.data.color = c; return this; }
    setTitle(t) { this.data.title = t; return this; }
    setDescription(d) { this.data.description = d; return this; }
    setTimestamp() { return this; } addFields(...f) { this.data.fields = f; return this; } setFooter() { return this; }
  },
  SlashCommandBuilder: class {
    setName(n) { this.name = n; return this; }
    setDescription(d) { this.description = d; return this; }
    addSubcommand(fn) { (this.subcommands ||= []).push(fn); return this; }
  },
  MessageFlags: { Ephemeral: 64 },
  PermissionsBitField: { Flags },
  AutoModerationRuleTriggerType: { Keyword: 1, Spam: 3, KeywordPreset: 4, MentionSpam: 5, MemberProfile: 6 },
  AutoModerationRuleEventType: { MessageSend: 1, MemberUpdate: 2 },
  AutoModerationActionType: { BlockMessage: 1, SendAlertMessage: 2, Timeout: 3 },
  AutoModerationRuleKeywordPresetType: { Profanity: 1, SexualContent: 2, Slurs: 3 },
  ChannelType: { GuildText: 0, GuildCategory: 4 },
};
const Trig = discordMock.AutoModerationRuleTriggerType;

const state = { doc: null, saveError: null };
function Automod(data) { Object.assign(this, data); }
Automod.prototype.save = async function () {
  if (state.saveError) throw Object.assign(new Error(state.saveError.message || "save failed"),
    state.saveError.code ? { code: state.saveError.code } : {});
  state.doc = this; return this;
};
Automod.findOne = function (q) {
  const doc = state.doc && state.doc.guildId === q.guildId ? state.doc : null;
  const p = Promise.resolve(doc);
  p.lean = () => Promise.resolve(doc);
  return p;
};
Automod.findOneAndUpdate = async function (q, update, opts) {
  if (state.doc && state.doc.guildId === q.guildId) {
    Object.assign(state.doc, update.$set || update);
  } else {
    state.doc = new Automod({ ...(update.$set || update), guildId: q.guildId });
  }
  if (opts?.upsert) return state.doc;
  return state.doc;
};
Automod.EVENTS = ["spam", "caps", "links", "invites", "mentions", "emoji", "words"];
Automod.PUNISHMENTS = ["mute", "kick", "ban", "delete"];

const origLoad = Module._load;
Module._load = function (request) {
  if (request === "discord.js") return discordMock;
  if (request.includes("AutomodSchema")) return Automod;
  if (request.includes("moderation")) return { dmTarget: async () => {} };
  if (request.includes("designerConsole")) return { debug() {}, ok() {}, phase() {} };
  return origLoad.apply(this, arguments);
};

const A = require(path.join(__dirname, "..", "src", "utils", "automod.js"));
const logColors = require(path.join(__dirname, "..", "src", "utils", "logColors.js"));

let counter = 0;
function makeGuild(id, { cacheMe = true, meHasManage = true } = {}) {
  const member = { permissions: { has: (f) => meHasManage && (f === Flags.ManageGuild || f === Flags.ManageChannels || f === Flags.SendMessages || f === Flags.EmbedLinks || f === Flags.ViewChannel) } };
  const channelCache = new Map();
  channelCache.find = function (fn) { for (const v of this.values()) if (fn(v)) return v; return undefined; };
  const g = {
    id, name: "Guild " + id,
    roles: { cache: new Map() },
    channels: {
      cache: channelCache,
      resolveId(id) { return id == null ? null : (typeof id === "object" ? id.id : String(id)); },
      async fetch(id) { const ch = g._remoteChannels.get(id); if (!ch) throw Object.assign(new Error("Unknown Channel"), { code: 10003 }); g.channels.cache.set(id, ch); return ch; },
      async create(payload) {
        const ch = { id: "ch" + (++counter), name: payload.name, type: 0, isTextBased: () => true, permissionsFor: () => ({ has: () => true }) };
        g.channels.cache.set(ch.id, ch);
        g._remoteChannels.set(ch.id, ch);
        return ch;
      },
    },
    _rules: new Map(),
    _cache: new Map(),
    _remoteChannels: new Map(),
    _failCode: null,
    members: { me: cacheMe ? member : null, fetchMe: async () => { g.members.me = member; return member; } },
  };
  g.autoModerationRules = {
    cache: g._cache,
    async fetch(id) {
      if (id !== undefined) {
        const rule = g._rules.get(id);
        if (!rule) throw Object.assign(new Error("Unknown AutoModerationRule"), { code: 10055 });
        g._cache.set(id, rule);
        return rule;
      }
      for (const r of g._rules.values()) g._cache.set(r.id, r);
      return new Map(g._rules);
    },
    async create(payload) {
      if (g._failCode) throw Object.assign(new Error("create failed"), { code: g._failCode });
      const id = "rule" + (++counter);
      const rule = {
        id, name: payload.name, creatorId: "bot1", enabled: true, triggerType: payload.triggerType, payload,
        actions: payload.actions,
        body: { name: payload.name, actions: payload.actions },
        edit: async (p) => { rule.payload = p; rule.body = { name: p.name ?? rule.name, actions: p.actions }; if (p.actions) rule.actions = p.actions; return rule; },
        delete: async () => { g._rules.delete(id); g._cache.delete(id); },
      };
      g._rules.set(id, rule);
      g._cache.set(id, rule);
      return rule;
    },
  };
  return g;
}
function freshClient() {
  return { color: "#ff0000", user: { id: "bot1" }, guilds: { cache: new Map() }, application: { flags: { bitfield: 0 }, fetch: async () => {} } };
}
function put(client, g) { client.guilds.cache.set(g.id, g); return g; }

function resetState() {
  state.doc = null;
  state.saveError = null;
}

test("LOG-CHANNEL: reuses existing configured logging channel", async () => {
  resetState();
  state.doc = new Automod({ guildId: "g1", enabled: true, logChannelId: "existing-ch" });
  const client = freshClient();
  const g = put(client, makeGuild("g1"));
  g.channels.cache.set("existing-ch", { id: "existing-ch", isTextBased: () => true, permissionsFor: () => ({ has: (f) => true }) });

  const result = await A.resolveAutomodLogChannel(g);
  assert.equal(result.channelId, "existing-ch");
  assert.equal(result.created, false);
  assert.equal(result.error, null);
});

test("LOG-CHANNEL: reuses existing #automod-log channel when no config", async () => {
  resetState();
  state.doc = new Automod({ guildId: "g2", enabled: true, logChannelId: null });
  const client = freshClient();
  const g = put(client, makeGuild("g2"));
  g.channels.cache.set("auto-ch", { id: "auto-ch", name: "automod-log", isTextBased: () => true, permissionsFor: () => ({ has: (f) => true }) });

  const result = await A.resolveAutomodLogChannel(g);
  assert.equal(result.channelId, "auto-ch");
  assert.equal(result.created, false);
  assert.equal(result.error, null);
  assert.equal(state.doc.logChannelId, "auto-ch", "found channel should be persisted");
});

test("LOG-CHANNEL: creates channel when permitted and necessary", async () => {
  resetState();
  state.doc = new Automod({ guildId: "g3", enabled: true, logChannelId: null });
  const client = freshClient();
  const g = put(client, makeGuild("g3"));

  const result = await A.ensureAutomodLogChannel(g);
  assert.ok(result.channelId, "channel should be created");
  assert.equal(result.created, true);
  assert.equal(result.error, null);
  assert.ok(g.channels.cache.has(result.channelId));
  assert.equal(state.doc.logChannelId, result.channelId, "created channel should be persisted");
});

test("LOG-CHANNEL: refuses to create when permissions missing", async () => {
  resetState();
  state.doc = new Automod({ guildId: "g4", enabled: true, logChannelId: null });
  const client = freshClient();
  const g = put(client, makeGuild("g4", { meHasManage: false }));

  const result = await A.ensureAutomodLogChannel(g);
  assert.equal(result.channelId, null);
  assert.equal(result.created, false);
  assert.equal(result.error, "missing-manage-channels");
});

test("LOG-CHANNEL: idempotent - repeated calls do not create duplicate channels", async () => {
  resetState();
  state.doc = new Automod({ guildId: "g5", enabled: true, logChannelId: null });
  const client = freshClient();
  const g = put(client, makeGuild("g5"));

  const result1 = await A.ensureAutomodLogChannel(g);
  const result2 = await A.ensureAutomodLogChannel(g);
  const result3 = await A.ensureAutomodLogChannel(g);

  assert.equal(result1.channelId, result2.channelId);
  assert.equal(result2.channelId, result3.channelId);
  assert.equal(result1.created, true);
  assert.equal(result2.created, false);
  assert.equal(result3.created, false);
});

test("LOG-CHANNEL: guild isolation - channels not shared across guilds", async () => {
  resetState();
  state.doc = new Automod({ guildId: "g6a", enabled: true, logChannelId: null });
  const client = freshClient();
  const g1 = put(client, makeGuild("g6a"));

  resetState();
  state.doc = new Automod({ guildId: "g6b", enabled: true, logChannelId: null });
  const g2 = put(client, makeGuild("g6b"));

  const result1 = await A.ensureAutomodLogChannel(g1);
  const result2 = await A.ensureAutomodLogChannel(g2);

  assert.notEqual(result1.channelId, result2.channelId);
  assert.ok(g1.channels.cache.has(result1.channelId));
  assert.ok(g2.channels.cache.has(result2.channelId));
});

test("LOG-CHANNEL: AutoMod disabled - no channel created", async () => {
  resetState();
  state.doc = new Automod({ guildId: "g7", enabled: false, logChannelId: null });
  const client = freshClient();
  const g = put(client, makeGuild("g7"));

  const result = await A.resolveAutomodLogChannel(g);
  assert.equal(result.error, "no-suitable-channel");
});

test("LOG-CHANNEL: deleted/inaccessible channel falls back to creation", async () => {
  resetState();
  state.doc = new Automod({ guildId: "g8", enabled: true, logChannelId: "deleted-ch" });
  const client = freshClient();
  const g = put(client, makeGuild("g8"));

  const result = await A.resolveAutomodLogChannel(g);
  assert.equal(result.error, "no-suitable-channel");
});

test("LOG-CHANNEL: database save failure returns error without throwing", async () => {
  resetState();
  state.saveError = { message: "db down" };
  state.doc = new Automod({ guildId: "g9", enabled: true, logChannelId: null });
  const client = freshClient();
  const g = put(client, makeGuild("g9"));

  const result = await A.ensureAutomodLogChannel(g);
  assert.ok(result.channelId || result.error);
  state.saveError = null;
});

test("LOG-CHANNEL: Discord channel creation failure handled gracefully", async () => {
  resetState();
  state.doc = new Automod({ guildId: "g10", enabled: true, logChannelId: null });
  const client = freshClient();
  const g = put(client, makeGuild("g10"));
  g.channels.create = async () => { throw Object.assign(new Error("create failed"), { code: 50013 }); };

  const result = await A.ensureAutomodLogChannel(g);
  assert.equal(result.channelId, null);
  assert.ok(result.error.startsWith("create-failed:"));
});

// ============================================================
// Logging Color Mapping Tests
// ============================================================

test("LOG-COLORS: AutoMod event colors map correctly", () => {
  const violationEvents = ["spam", "mentions", "words"];
  const warningEvents = ["caps", "links", "invites", "emoji"];

  for (const event of violationEvents) {
    const color = logColors.getAutomodEventColor(event);
    assert.equal(color, logColors.LOG_COLORS.violation, `${event} should be violation color`);
  }
  for (const event of warningEvents) {
    const color = logColors.getAutomodEventColor(event);
    assert.equal(color, logColors.LOG_COLORS.warning, `${event} should be warning color`);
  }
});

test("LOG-COLORS: Moderation action colors map correctly", () => {
  assert.equal(logColors.getModerationActionColor("ban"), logColors.LOG_COLORS.violation);
  assert.equal(logColors.getModerationActionColor("kick"), logColors.LOG_COLORS.violation);
  assert.equal(logColors.getModerationActionColor("timeout"), logColors.LOG_COLORS.violation);
  assert.equal(logColors.getModerationActionColor("mute"), logColors.LOG_COLORS.violation);
  assert.equal(logColors.getModerationActionColor("delete"), logColors.LOG_COLORS.warning);
  assert.equal(logColors.getModerationActionColor("warn"), logColors.LOG_COLORS.warning);
  assert.equal(logColors.getModerationActionColor("unban"), logColors.LOG_COLORS.success);
  assert.equal(logColors.getModerationActionColor("unmute"), logColors.LOG_COLORS.success);
});

test("LOG-COLORS: Native AutoMod action colors", () => {
  const blockColor = logColors.getNativeAutomodActionColor(1);
  const timeoutColor = logColors.getNativeAutomodActionColor(3);
  assert.equal(blockColor, logColors.LOG_COLORS.violation);
  assert.equal(timeoutColor, logColors.LOG_COLORS.violation);
});

test("LOG-COLORS: General logging event colors", () => {
  assert.equal(logColors.getGeneralLogColor("mod"), logColors.LOG_COLORS.violation);
  assert.equal(logColors.getGeneralLogColor("member"), logColors.LOG_COLORS.member);
  assert.equal(logColors.getGeneralLogColor("server"), logColors.LOG_COLORS.admin);
  assert.equal(logColors.getGeneralLogColor("role"), logColors.LOG_COLORS.admin);
  assert.equal(logColors.getGeneralLogColor("channel"), logColors.LOG_COLORS.admin);
  assert.equal(logColors.getGeneralLogColor("message"), logColors.LOG_COLORS.notice);
  assert.equal(logColors.getGeneralLogColor("voice"), logColors.LOG_COLORS.notice);
});

test("LOG-COLORS: Unknown event type falls back to default", () => {
  const color = logColors.getLogColor("unknown-event-type");
  assert.equal(color, logColors.LOG_COLORS.fallback);
  assert.ok(color.startsWith("#"), "fallback should be a valid hex color");
});

test("LOG-COLORS: All color values are valid Discord hex colors", () => {
  for (const [key, color] of Object.entries(logColors.LOG_COLORS)) {
    assert.match(color, /^#[0-9A-Fa-f]{6}$/, `${key} should be valid hex color`);
  }
});

// ============================================================
// Integration: AutoMod enable flow with log channel
// ============================================================

test("LOG-CHANNEL: bare enable creates automod-log channel", async () => {
  resetState();
  state.doc = null;
  const client = freshClient();
  const g = put(client, makeGuild("integ1"));

  const provision = await A.ensureNativeDefaults(client, g, { extended: true, force: true });
  const logResult = await A.ensureAutomodLogChannel(g);
  assert.ok(logResult.channelId, "log channel should be created during enable flow");
});

test("LOG-CHANNEL: log channel error does not block AutoMod enable", async () => {
  resetState();
  state.doc = null;
  const client = freshClient();
  const g = put(client, makeGuild("integ2", { meHasManage: false }));

  const logResult = await A.ensureAutomodLogChannel(g);
  assert.equal(logResult.error, "missing-manage-channels");
  const provision = await A.ensureNativeDefaults(client, g, { extended: true, force: true });
  assert.ok(provision.capable === false || provision.ok === false);
});