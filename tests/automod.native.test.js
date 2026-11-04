// Focused offline tests for the BAAZ native AutoMod helpers.
// Stubs discord.js + the Mongoose model so no live Discord/DB is touched.
// Run: node --test tests/
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const Module = require("node:module");

// ---------------- discord.js stub ----------------
const Flags = { ManageGuild: 1n, ManageMessages: 2n, ModerateMembers: 4n, KickMembers: 8n, BanMembers: 16n };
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
};
const Trig = discordMock.AutoModerationRuleTriggerType;

// ---------------- model stub ----------------
const state = { doc: null, saveError: null };
function Automod(data) { Object.assign(this, data); }
Automod.prototype.save = async function () {
  if (state.saveError) {
    // Model a real driver error shape (e.g. MongoServerError with a code) so the
    // persistence-failure classification can be asserted faithfully.
    throw Object.assign(new Error(state.saveError.message || "save failed"),
      state.saveError.code ? { code: state.saveError.code } : {},
      state.saveError.name ? { name: state.saveError.name } : {});
  }
  state.doc = this; return this;
};
// Mirrors Mongoose's chainable read: the native-log listener reads through
// `.lean()`, which a plain promise-based stub must therefore also provide.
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
// Mirrors the real schema module exports, so command-level validation
// (`EVENTS.includes(...)`) behaves exactly as it does in production.
Automod.EVENTS = ["spam", "caps", "links", "invites", "mentions", "emoji", "words"];
Automod.PUNISHMENTS = ["mute", "kick", "ban", "delete"];

// ---------------- module interception (must precede the util require) ----------------
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "discord.js") return discordMock;
  if (request.includes("AutomodSchema")) return Automod;
  if (request.includes("moderation")) return { dmTarget: async () => {} };
  if (request.includes("designerConsole")) return { debug() {}, ok() {}, phase() {} };
  return origLoad.apply(this, arguments);
};

const A = require(path.join(__dirname, "..", "src", "utils", "automod.js"));
const command = require(path.join(__dirname, "..", "src", "commands", "Automod", "automod.js"));

// ---------------- test fixtures ----------------
let counter = 0;
function makeGuild(id, { cacheMe = true, meHasManage = true } = {}) {
  const member = { permissions: { has: (f) => meHasManage && f === Flags.ManageGuild } };
  const g = {
    id, name: "Guild " + id,
    roles: { cache: new Map() },
    // `channels.cache` is the client-side view; `_remoteChannels` is what a
    // channels.fetch() can still reach, so a channel missing from the cache is
    // resolved through fetch() — or fails, when it is not seeded there either.
    channels: {
      cache: new Map(),
      // Mirrors discord.js Resolvable -> snowflake: a channel object yields its
      // id and a snowflake string is returned unchanged (null stays null). Used
      // by the action serializer below to build the real REST `channel_id`.
      resolveId(id) {
        if (id == null) return null;
        return typeof id === "object" ? id.id : String(id);
      },
      async fetch(id) {
        const ch = g._remoteChannels.get(id);
        if (!ch) throw Object.assign(new Error("Unknown Channel"), { code: 10003 });
        g.channels.cache.set(id, ch);
        return ch;
      },
      async create(payload) {
        const ch = { id: "ch" + (++counter), name: payload.name, type: 0, isTextBased: () => true, permissionsFor: () => ({ has: () => true }) };
        g.channels.cache.set(ch.id, ch);
        g._remoteChannels.set(ch.id, ch);
        return ch;
      },
    },
    // discord.js keeps the manager cache and the server-side rule list separate: a
    // rule can exist on Discord while the client cache is cold. `_rules` is the
    // server side, `_cache` is what the gateway listener reads.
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
        // API-shaped body exactly as discord.js 14.x serializes it, so tests can
        // assert the real REST shape (metadata.channel -> channel_id) rather than
        // the input options alone.
        body: { name: payload.name, actions: serializeActions(g, payload.actions) },
        edit: async (p) => { rule.payload = p; rule.body = { name: p.name ?? rule.name, actions: serializeActions(g, p.actions) }; if (p.actions) rule.actions = p.actions; return rule; },
        delete: async () => { g._rules.delete(id); g._cache.delete(id); },
      };
      g._rules.set(id, rule);
      g._cache.set(id, rule);
      return rule;
    },
  };
  return g;
}
function addRule(g, { id, name, creatorId, triggerType, actions = [] }) {
  const rule = { id, name, creatorId, enabled: true, triggerType, actions,
    body: { name, actions: serializeActions(g, actions) },
    edit: async (p) => { rule.payload = p; rule.body = { name: p.name ?? rule.name, actions: serializeActions(g, p.actions) }; if (p.actions) rule.actions = p.actions; return rule; },
    delete: async () => { g._rules.delete(id); g._cache.delete(id); } };
  g._rules.set(id, rule);
  // A rule the client has already seen is cached exactly like one it fetched, so
  // a test that wants a cold cache clears `autoModerationRules.cache` explicitly
  // while leaving the rule present on Discord.
  g._cache.set(id, rule);
  return rule;
}
function freshClient() {
  return { user: { id: "bot1" }, guilds: { cache: new Map() }, application: { flags: { bitfield: 0 }, fetch: async () => {} } };
}
function put(client, g) { client.guilds.cache.set(g.id, g); return g; }

// Mirrors the discord.js 14.x AutoModerationRuleManager create/edit action
// serialization: `action.metadata.channel` (a GuildTextChannelResolvable) becomes
// the REST `channel_id` via channels.resolveId; the other metadata keys are
// camelCase inputs mapped to snake_case. Lets tests assert the real REST body
// shape rather than the raw input options.
function serializeActions(g, actions) {
  return (actions || []).map((action) => ({
    type: action.type,
    metadata: {
      duration_seconds: action.metadata?.durationSeconds,
      channel_id: action.metadata?.channel && g.channels.resolveId(action.metadata.channel),
      custom_message: action.metadata?.customMessage,
    },
  }));
}

// Drives the real `automod native off` command handler and returns the
// description of the reply embed, so the tests exercise response composition
// rather than a formatter in isolation.
async function runNativeOff(client, guild) {
  const replies = [];
  const message = {
    guild,
    mentions: { channels: { first: () => null }, roles: { first: () => null }, users: { first: () => null } },
    reply: async (payload) => { replies.push(payload); return payload; },
  };
  await command.run(client, message, ["native", "off"], "!");
  const last = replies[replies.length - 1];
  return last?.embeds?.[0]?.data?.description ?? "";
}

// Drives any real `automod` command invocation and returns the reply embed
// description, so tests exercise response composition rather than a formatter.
async function runAutomod(client, guild, args) {
  const replies = [];
  const message = {
    guild,
    mentions: { channels: { first: () => null }, roles: { first: () => null }, users: { first: () => null } },
    reply: async (payload) => { replies.push(payload); return payload; },
  };
  await command.run(client, message, args, "!");
  const last = replies[replies.length - 1];
  return last?.embeds?.[0]?.data?.description ?? "";
}

// Registers the native-log listener against a throwaway client and returns its
// handlers, so tests drive the real gateway callback rather than a copy.
async function registerNativeLog() {
  const listeners = {};
  const client = { color: "#ff0000", on: (ev, fn) => { listeners[ev] = fn; } };
  const handler = require(path.join(__dirname, "..", "src", "events", "automodNativeLog.js"));
  await handler(client);
  return listeners;
}

// Minimal AutoModerationActionExecution shape: Discord delivers one action per
// execution, so a block+alert rule can produce a block execution with no alert id.
function nativeExec(guild, type, ruleId, extra = {}) {
  return { action: { type }, guild, userId: "u1", channelId: "c1", ruleId, ...extra };
}

// ============================================================
test("core creation is idempotent (no duplicates on rerun)", async () => {
  state.doc = null;
  const client = freshClient();
  const g = put(client, makeGuild("g-idem"));

  let r = await A.ensureNativeDefaults(client, g, { extended: false });
  assert.deepEqual(r.created, ["Baaz · Spam", A.MENTIONS_RULE]);
  assert.equal(g._rules.size, 2);

  r = await A.ensureNativeDefaults(client, g, { extended: false });
  assert.equal(r.created.length, 0);
  assert.deepEqual(r.existing, ["Baaz · Spam", A.MENTIONS_RULE]);
  assert.equal(g._rules.size, 2);
});

test("dry-run reports cap-blocked rules and creates nothing", async () => {
  state.doc = null;
  const client = freshClient();
  const g = put(client, makeGuild("g-cap"));
  addRule(g, { id: "x1", name: "Admin Spam Filter", creatorId: "admin9", triggerType: Trig.Spam });

  const r = await A.ensureNativeDefaults(client, g, { extended: false, dryRun: true });
  assert.deepEqual(r.wouldFail, ["Baaz · Spam"]);
  assert.deepEqual(r.wouldCreate, [A.MENTIONS_RULE]);
  assert.ok(r.skipped.includes("spam:rule-limit"));
  assert.equal(g._rules.size, 1, "dry-run must not create rules");
});

test("live capacity pre-check skips the API call instead of failing on it", async () => {
  state.doc = null;
  const client = freshClient();
  const g = put(client, makeGuild("g-livecap"));
  addRule(g, { id: "s1", name: "Admin Spam", creatorId: "admin9", triggerType: Trig.Spam });

  let createCalls = 0;
  const orig = g.autoModerationRules.create.bind(g.autoModerationRules);
  g.autoModerationRules.create = async (p) => { createCalls++; return orig(p); };

  const r = await A.ensureNativeDefaults(client, g, { extended: false });
  assert.ok(r.skipped.includes("spam:rule-limit"));
  assert.deepEqual(r.created, [A.MENTIONS_RULE]);
  assert.equal(createCalls, 1, "spam create must be skipped, only mention created");
});

test("permission diagnostics hydrate an uncached bot member", async () => {
  state.doc = null;
  const client = freshClient();
  const g = put(client, makeGuild("g-cache", { cacheMe: false, meHasManage: true }));
  addRule(g, { id: "y1", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam });

  const c = await A.countNativeRules(client, { fetch: true, pause: 0 });
  assert.equal(c.skipped.length, 0, "must not be misclassified as no-permission");
  assert.equal(c.checked, 1);
  assert.equal(c.total, 1);
});

test("ensureNativeDefaults hydrates an uncached bot member before gating", async () => {
  state.doc = null;
  const client = freshClient();
  const g = put(client, makeGuild("g-cache2", { cacheMe: false, meHasManage: true }));

  const r = await A.ensureNativeDefaults(client, g, { extended: false });
  assert.equal(r.created.length, 2);
  assert.equal(r.capable, true);
});

test("foreign same-named rule is a conflict, not claimed or duplicated", async () => {
  state.doc = null;
  const client = freshClient();
  const g = put(client, makeGuild("g-own"));
  addRule(g, { id: "z1", name: "Baaz · Spam", creatorId: null, triggerType: Trig.Spam });

  const r = await A.ensureNativeDefaults(client, g, { extended: false, dryRun: true });
  assert.equal(r.conflicts.length, 1);
  assert.equal(r.conflicts[0].rule, "Baaz · Spam");
  assert.ok(!r.wouldCreate.includes("Baaz · Spam"));
  assert.ok(r.wouldCreate.includes(A.MENTIONS_RULE));

  const c = await A.countNativeRules(client, { fetch: true, pause: 0 });
  assert.equal(c.total, 0, "unverified creator must not be counted as ours");
});

test("rules created by the bot are counted regardless of name", async () => {
  state.doc = null;
  const client = freshClient();
  const g = put(client, makeGuild("g-owned-diff-name"));
  addRule(g, { id: "w1", name: "Some Bot Rule", creatorId: "bot1", triggerType: Trig.Keyword });

  const c = await A.countNativeRules(client, { fetch: true, pause: 0 });
  assert.equal(c.total, 1);

  const r = await A.ensureNativeDefaults(client, g, { extended: false, dryRun: true });
  assert.equal(r.existing.length, 0);
  assert.deepEqual(r.wouldCreate, ["Baaz · Spam", A.MENTIONS_RULE]);
});

test("opt-out is respected unless forced", async () => {
  state.doc = new Automod({ guildId: "g-opt", nativeOptOut: true, nativeRuleIds: {} });
  const client = freshClient();
  const g = put(client, makeGuild("g-opt"));

  const r = await A.ensureNativeDefaults(client, g, { extended: false });
  assert.equal(r.reason, "opted-out");
  assert.equal(g._rules.size, 0);

  const forced = await A.ensureNativeDefaults(client, g, { extended: false, force: true });
  assert.equal(forced.created.length, 2);
  assert.equal(state.doc.nativeOptOut, false, "force clears the opt-out on success");
});

test("unknown create errors are reported, not swallowed", async () => {
  state.doc = null;
  const client = freshClient();
  const g = put(client, makeGuild("g-err"));
  g._failCode = 50099; // unknown -> api-error

  const r = await A.ensureNativeDefaults(client, g, { extended: false });
  assert.equal(r.created.length, 0);
  assert.deepEqual(r.skipped, ["spam:api-error", "mentions:api-error"]);
  assert.equal(r.errors.length, 2);
  assert.ok(r.errors.every((e) => e.reason === "api-error"));
});

test("missing Manage Server is reported and creates nothing", async () => {
  state.doc = null;
  const client = freshClient();
  const g = put(client, makeGuild("g-noperm", { meHasManage: false }));

  const r = await A.ensureNativeDefaults(client, g, { extended: false });
  assert.equal(r.reason, "no-permission");
  assert.equal(g._rules.size, 0);
});

test("reset deletes only verified-owned rules and reports conflicts", async () => {
  state.doc = new Automod({ guildId: "g-reset", nativeRuleIds: {} });
  const client = freshClient();
  const g = put(client, makeGuild("g-reset"));
  addRule(g, { id: "own1", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam });
  addRule(g, { id: "foreign1", name: "Baaz · Spam", creatorId: null, triggerType: Trig.MentionSpam });
  addRule(g, { id: "admin1", name: "Admin Rule", creatorId: "admin9", triggerType: Trig.Keyword });

  const r = await A.deleteNativeRules(client, g);
  assert.deepEqual(r.deleted, ["Baaz · Spam"]);
  assert.equal(r.conflicts.length, 1);
  assert.equal(g._rules.size, 2, "foreign + admin rules must remain");
});

test("deleteNativeDefaults removes owned rules, records opt-out, flags conflicts", async () => {
  state.doc = new Automod({ guildId: "g-off", nativeRuleIds: {} });
  const client = freshClient();
  const g = put(client, makeGuild("g-off"));
  addRule(g, { id: "o1", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam });
  addRule(g, { id: "f1", name: A.MENTIONS_RULE, creatorId: null, triggerType: Trig.MentionSpam });

  const r = await A.deleteNativeDefaults(client, g);
  assert.deepEqual(r.deleted, ["Baaz · Spam"]);
  assert.equal(r.conflicts.length, 1);
  assert.equal(state.doc.nativeOptOut, true);
  assert.equal(state.doc.nativeDefaultRules, false);
  assert.equal(g._rules.size, 1, "foreign rule must remain");
});

test("badge flag is read-only and correctly decoded", async () => {
  const client = freshClient();
  client.application.flags = { bitfield: 1 << 6 };
  assert.equal((await A.getBadgeFlag(client)).hasBadge, true);
  client.application.flags = { bitfield: 0 };
  assert.equal((await A.getBadgeFlag(client)).hasBadge, false);
  const none = await A.getBadgeFlag({});
  assert.equal(none.known, false);
});

test("countNativeRules reports skipped and inaccessible separately", async () => {
  state.doc = null;
  const client = freshClient();
  const ok = put(client, makeGuild("c-ok"));
  addRule(ok, { id: "k1", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam });
  put(client, makeGuild("c-noperm", { meHasManage: false }));
  const bad = put(client, makeGuild("c-bad"));
  bad.autoModerationRules.fetch = async () => { throw new Error("503"); };

  const c = await A.countNativeRules(client, { fetch: true, pause: 0 });
  assert.equal(c.total, 1);
  assert.equal(c.skipped.length, 1);
  assert.equal(c.inaccessible.length, 1);
  assert.equal(c.complete, false);
});

// ============================================================
// Targeted safety fixes (D1–D4)

test("D1: a stored id is a hint only — a foreign rule is never claimed or deleted", async () => {
  state.doc = new Automod({ guildId: "g-stored", nativeRuleIds: { spam: "frn1" }, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("g-stored"));
  // Stored id points at a rule we did NOT create, with an unrelated name.
  addRule(g, { id: "frn1", name: "Not A Baaz Rule", creatorId: "admin9", triggerType: Trig.Keyword });

  const r = await A.ensureNativeDefaults(client, g, { extended: false, dryRun: true });
  assert.deepEqual(r.existing, [], "foreign stored id must not count as existing");
  assert.deepEqual(r.created, []);
  assert.deepEqual(r.wouldCreate, ["Baaz · Spam", A.MENTIONS_RULE], "the real rules are still wanted");

  const del = await A.deleteNativeDefaults(client, g);
  assert.ok(!del.deleted.includes("Not A Baaz Rule"), "foreign rule must not be deleted");
  assert.ok(g._rules.has("frn1"), "foreign rule must survive opt-out");
});

test("D1: a stored id pointing at a same-named foreign rule is reported as a conflict", async () => {
  state.doc = new Automod({ guildId: "g-stored2", nativeRuleIds: { spam: "x9" }, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("g-stored2"));
  addRule(g, { id: "x9", name: "Baaz · Spam", creatorId: "admin9", triggerType: Trig.Spam });

  const r = await A.ensureNativeDefaults(client, g, { extended: false, dryRun: true });
  assert.deepEqual(r.existing, [], "unverified stored id must not count as existing");
  assert.equal(r.conflicts.length, 1);
  assert.equal(r.conflicts[0].existingId, "x9");
  assert.ok(!r.wouldCreate.includes("Baaz · Spam"));
  assert.ok(r.skipped.includes("spam:name-conflict"));

  const del = await A.deleteNativeDefaults(client, g);
  assert.ok(!del.deleted.includes("Baaz · Spam"), "unverified same-named rule must not be deleted");
  assert.ok(g._rules.has("x9"));
});

test("D2: mention-spam configuration does not drift between create and sync", async () => {
  state.doc = new Automod({ guildId: "g-drift", enabled: true, events: { mentions: true, words: false },
    words: [], nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("g-drift"));

  await A.ensureNativeDefaults(client, g, { extended: true, force: true });
  const created = [...g._rules.values()].find((r) => r.name === A.MENTIONS_RULE);
  assert.deepEqual(created.payload.triggerMetadata, A.MENTION_SPAM_METADATA);
  assert.equal(created.payload.triggerMetadata.mentionTotalLimit, 5);
  assert.equal(created.payload.triggerMetadata.mentionRaidProtectionEnabled, true);

  // Prove sync actually performs the edit (not merely that the payload already
  // matched): count edits and blank the payload first.
  let edits = 0;
  const origEdit = created.edit;
  created.edit = async (p) => { edits++; return origEdit(p); };
  created.payload = undefined;

  await A.syncNativeRules(client, g);
  assert.equal(edits, 1, "sync must perform exactly one edit on the mention rule");
  const after = [...g._rules.values()].find((r) => r.name === A.MENTIONS_RULE);
  assert.deepEqual(after.payload.triggerMetadata, A.MENTION_SPAM_METADATA, "sync must keep raid protection + limit 5");
  assert.equal(g._rules.size, 3, "sync must not duplicate native rules");
});

test("D3: sync refreshes only owned default rules, keeping trigger-specific fields intact", async () => {
  state.doc = new Automod({ guildId: "g-sync", enabled: true, events: { words: false, mentions: false },
    words: [], nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [], logChannelId: null });
  const client = freshClient();
  const g = put(client, makeGuild("g-sync"));
  g.channels.cache.set("logch", { id: "logch", isTextBased: () => true });

  await A.ensureNativeDefaults(client, g, { extended: true, force: true });

  state.doc.logChannelId = "logch";
  const res = await A.syncNativeRules(client, g);
  const spam = [...g._rules.values()].find((r) => r.name === "Baaz · Spam");
  const prof = [...g._rules.values()].find((r) => r.name === "Baaz · Profanity");

  assert.equal(res.defaults, "spam:synced profanity:synced");
  // Baaz-managed rules carry a BLOCK action (the enforcement itself) plus
  // Discord's own SEND_ALERT_MESSAGE into the configured log channel, which keeps
  // an incident recorded even while the bot is offline. The gateway listener
  // defers to that alert, so the pair never produces a duplicate entry.
  for (const [rule, label] of [[spam, "spam"], [prof, "profanity"]]) {
    assert.deepEqual(rule.body.actions.map((a) => a.type), [1, 2], `${label} blocks then alerts`);
    assert.equal(rule.body.actions[1].metadata.channel_id, "logch",
      `${label} alerts into the configured log channel`);
  }
  assert.equal(prof.payload.actions[0].metadata.customMessage, "Please keep the language clean here.", "block notice preserved");
  assert.equal(spam.payload.triggerMetadata, undefined, "spam rule has no trigger metadata to corrupt");
  assert.equal(prof.payload.triggerMetadata, undefined, "preset metadata is not resent");

  // An unverified same-named rule must never be edited.
  addRule(g, { id: "for2", name: "Baaz · Spam", creatorId: null, triggerType: Trig.Keyword });
  await A.syncNativeRules(client, g);
  assert.equal(g._rules.get("for2").payload, undefined, "foreign rule must not be edited");
});

test("D4: opt-out is durable across later synchronization and reversible only by force", async () => {
  state.doc = new Automod({ guildId: "g-dur", enabled: true, events: { words: true, mentions: true },
    words: ["badword"], nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("g-dur"));

  await A.ensureNativeDefaults(client, g, { extended: true, force: true });
  assert.equal(g._rules.size, 3);

  const off = await A.deleteNativeDefaults(client, g);
  assert.equal(off.ok, true);
  assert.equal(state.doc.nativeOptOut, true);
  assert.equal(g._rules.size, 0, "opt-out removes the Baaz rules");

  const res = await A.syncNativeRules(client, g);
  assert.equal(g._rules.size, 0, "a normal config sync must not recreate rules");
  assert.equal(res.words, "skipped:opted-out");
  assert.equal(res.mentions, "skipped:opted-out");
  assert.equal(res.defaults, "skipped:opted-out");
  assert.equal(state.doc.nativeOptOut, true, "sync must not clear the opt-out");

  const blocked = await A.ensureNativeDefaults(client, g, { extended: true });
  assert.equal(blocked.reason, "opted-out");
  assert.equal(g._rules.size, 0);

  const forced = await A.ensureNativeDefaults(client, g, { extended: true, force: true });
  assert.equal(forced.created.length, 3, "explicit force still re-opts-in");
  assert.equal(state.doc.nativeOptOut, false);
});

// ============================================================
// D5 — native off must remove the Words rule; D6 — honest reporting

test("D5: reset never deletes a foreign rule referenced by a persisted id", async () => {
  state.doc = new Automod({ guildId: "g-reset-id", nativeRuleIds: { spam: "fz" } });
  const client = freshClient();
  const g = put(client, makeGuild("g-reset-id"));
  addRule(g, { id: "fz", name: "Not Ours", creatorId: "admin9", triggerType: Trig.Spam });

  const r = await A.deleteNativeRules(client, g);
  assert.ok(!r.deleted.includes("Not Ours"));
  assert.ok(g._rules.has("fz"), "foreign rule referenced by a stored id must survive reset");
  assert.equal(r.conflicts.length, 1, "unverified stored id is reported as a conflict");
});

test("D5: native off removes the sync-created Words rule, keeps foreigners, and reports partial failure", async () => {
  state.doc = new Automod({ guildId: "g-words", enabled: true, events: { words: true, mentions: true },
    words: ["badword"], nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("g-words"));

  // Create Baaz · Words through the real sync path (not ensureNativeDefaults).
  await A.syncNativeRules(client, g);
  const ownedWords = [...g._rules.values()].find((r) => r.name === A.WORDS_RULE);
  assert.ok(ownedWords, "sync path must create Baaz · Words");

  // A foreign, unverified same-named rule must survive.
  addRule(g, { id: "fw", name: A.WORDS_RULE, creatorId: null, triggerType: Trig.Keyword });

  // Pass 1: force the owned Words deletion to fail -> honest partial failure.
  const realDelete = ownedWords.delete;
  ownedWords.delete = async () => { throw Object.assign(new Error("boom"), { code: 50013 }); };
  const partial = await A.deleteNativeDefaults(client, g);
  assert.ok(partial.deleted.includes(A.MENTIONS_RULE), "mentions rule removed");
  assert.ok(!partial.deleted.includes(A.WORDS_RULE), "failed deletion must not be reported as removed");
  assert.equal(partial.errors.length, 1, "partial failure must be surfaced");
  assert.equal(partial.failed, 1);
  assert.equal(partial.ok, false, "partial failure must not report overall success");
  assert.ok(g._rules.has(ownedWords.id), "failed rule remains on the server");
  assert.ok(g._rules.has("fw"), "foreign rule must remain");

  // Pass 2: deletion succeeds -> no owned managed rules remain, foreign survives.
  ownedWords.delete = realDelete;
  const full = await A.deleteNativeDefaults(client, g);
  assert.deepEqual(full.errors, []);
  assert.ok(full.deleted.includes(A.WORDS_RULE), "Words rule removed on the successful pass");
  assert.equal([...g._rules.values()].filter((r) => r.creatorId === "bot1").length, 0, "no owned managed rules remain");
  assert.ok(g._rules.has("fw"), "foreign rule still survives");
  assert.equal(state.doc.nativeOptOut, true, "opt-out preserved");

  // A later ordinary sync must recreate nothing.
  const after = await A.syncNativeRules(client, g);
  assert.equal([...g._rules.values()].filter((r) => r.creatorId === "bot1").length, 0, "sync must not recreate rules");
  assert.equal(after.words, "skipped:opted-out");
  assert.equal(after.mentions, "skipped:opted-out");
  assert.equal(after.defaults, "skipped:opted-out");
});

test("D6: describeNativeSync distinguishes success, opted-out, no-permission and partial failure", () => {
  assert.match(A.describeNativeSync({ words: "live", mentions: "live", defaults: "spam:synced profanity:synced" }), /re-synced/);
  assert.match(A.describeNativeSync({ words: "skipped:opted-out", mentions: "skipped:opted-out", defaults: "skipped:opted-out" }), /opted out/);
  assert.match(A.describeNativeSync({ words: "skipped:no-permission", mentions: "skipped:no-permission", defaults: "skipped:no-permission" }), /Manage Server/);
  assert.match(A.describeNativeSync({ words: "deleted", mentions: "deleted", defaults: "spam:absent profanity:absent" }), /No native rules active/);

  const partial = A.describeNativeSync({ words: "live", mentions: "deleted", defaults: "spam:error:api-error profanity:synced" });
  assert.match(partial, /incomplete/i);
  assert.match(partial, /spam/);
  assert.doesNotMatch(partial, /re-synced\.\s*$/);

  const conflict = A.describeNativeSync({ words: "skipped:name-conflict", mentions: "live", defaults: "spam:synced profanity:synced" });
  assert.match(conflict, /incomplete/i);
  assert.match(conflict, /words/);
});

test("D6: describeNativeOff never presents a partial failure as complete cleanup", () => {
  const ok = A.describeNativeOff({ deleted: ["Baaz · Words"], conflicts: [], errors: [] });
  assert.match(ok, /Removed/);
  assert.doesNotMatch(ok, /could not remove/i);

  const bad = A.describeNativeOff({ deleted: ["Baaz · Mention Spam"], conflicts: [{ rule: "Baaz · Words" }], errors: [{ rule: "Baaz · Spam" }] });
  assert.match(bad, /could not remove 1 rule/i);
  assert.match(bad, /Baaz · Spam/);
  assert.match(bad, /Left untouched/);

  // A persistence error carries no rule name; it must never be rendered as an
  // "could not remove unknown rule" deletion failure.
  const legacyPersistOnly = A.describeNativeOff({ deleted: [], conflicts: [], errors: [{ type: "persistence", message: "db down" }] });
  assert.doesNotMatch(legacyPersistOnly, /could not remove/i);
  assert.doesNotMatch(legacyPersistOnly, /unknown/);
});

// ============================================================
// C1–C3 — honest opt-out persistence reporting (real command response)

test("C1: a rejected doc.save() is reported as unpersisted, never as a recorded opt-out", async () => {
  state.saveError = { message: "write concern failed" };
  try {
    // Result shape from the real helper.
    state.doc = new Automod({ guildId: "c1-direct", nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
    const clientA = freshClient();
    const gA = put(clientA, makeGuild("c1-direct"));
    addRule(gA, { id: "c1a", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam });

    const res = await A.deleteNativeDefaults(clientA, gA);
    assert.deepEqual(res.deleted, ["Baaz · Spam"], "the rule removal itself succeeded");
    assert.deepEqual(res.deletionErrors, [], "a save failure is not a rule-deletion failure");
    assert.ok(res.persistError, "the save failure is surfaced as a persistence error");
    assert.equal(res.persisted, false, "opt-out must not be marked persisted");
    assert.equal(res.ok, false, "an incomplete operation must not report overall success");
    assert.equal(res.failed, 0, "no rule deletion actually failed");

    // Real command response composition.
    state.doc = new Automod({ guildId: "c1-cmd", nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
    const clientB = freshClient();
    const gB = put(clientB, makeGuild("c1-cmd"));
    addRule(gB, { id: "c1b", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam });

    const description = await runNativeOff(clientB, gB);
    assert.match(description, /Removed `Baaz · Spam`/);
    assert.doesNotMatch(description, /Opt-out recorded/i, "must not claim the opt-out was recorded");
    assert.doesNotMatch(description, /backfill will skip/i, "must not promise backfill will skip the guild");
    assert.match(description, /could \*\*not\*\* save the opt-out/i, "must state the opt-out was not saved");
  } finally {
    state.saveError = null;
  }
});

test("C2: mixed deletion + persistence failures are distinguished, not merged", async () => {
  state.saveError = { message: "db write failed" };
  try {
    state.doc = new Automod({ guildId: "c2-direct", nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
    const clientA = freshClient();
    const gA = put(clientA, makeGuild("c2-direct"));
    addRule(gA, { id: "c2spam", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam });
    const profA = addRule(gA, { id: "c2prof", name: "Baaz · Profanity", creatorId: "bot1", triggerType: Trig.KeywordPreset });
    profA.delete = async () => { throw Object.assign(new Error("boom"), { code: 50013 }); };

    const res = await A.deleteNativeDefaults(clientA, gA);
    assert.ok(res.deleted.includes("Baaz · Spam"), "the healthy rule was removed");
    assert.equal(res.deletionErrors.length, 1, "the failed removal is tracked as a deletion error");
    assert.equal(res.deletionErrors[0].rule, "Baaz · Profanity", "the affected rule is named");
    assert.equal(res.failed, 1);
    assert.ok(res.persistError, "the save failure is tracked separately");
    assert.equal(res.persisted, false);
    assert.equal(res.ok, false, "both failures together must not report success");

    // Real command response for the same mixed scenario (fresh guild/doc).
    state.doc = new Automod({ guildId: "c2-cmd", nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
    const clientB = freshClient();
    const gB = put(clientB, makeGuild("c2-cmd"));
    addRule(gB, { id: "c2b1", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam });
    const profB = addRule(gB, { id: "c2b2", name: "Baaz · Profanity", creatorId: "bot1", triggerType: Trig.KeywordPreset });
    profB.delete = async () => { throw Object.assign(new Error("boom"), { code: 50013 }); };

    const description = await runNativeOff(clientB, gB);
    assert.match(description, /Removed `Baaz · Spam`/, "successful deletion reported");
    assert.match(description, /Could not remove 1 rule\(s\): `Baaz · Profanity`/, "deletion failure names the rule");
    assert.doesNotMatch(description, /unknown/, "persistence failure must not be labelled an unknown rule");
    assert.doesNotMatch(description, /Opt-out recorded/i);
    assert.match(description, /could \*\*not\*\* save the opt-out/i, "persistence failure reported separately");
  } finally {
    state.saveError = null;
  }
});

test("C3: a missing/unobtainable document never yields an 'Opt-out recorded' claim", async () => {
  state.doc = null;
  state.saveError = { message: "db down" };
  try {
    const client = freshClient();
    const g = put(client, makeGuild("c3"));
    addRule(g, { id: "c3a", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam });

    const description = await runNativeOff(client, g);
    assert.match(description, /Removed `Baaz · Spam`/, "rules can still be removed");
    assert.doesNotMatch(description, /Opt-out recorded/i, "must not claim an opt-out that was never saved");
    assert.doesNotMatch(description, /backfill will skip/i);
    assert.match(description, /could \*\*not\*\* save the opt-out/i);
    assert.equal(state.doc, null, "no config document was actually written");

    // Direct confirmation on a second guild.
    const client2 = freshClient();
    const g2 = put(client2, makeGuild("c3b"));
    addRule(g2, { id: "c3b1", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam });
    const res = await A.deleteNativeDefaults(client2, g2);
    assert.ok(res.deleted.includes("Baaz · Spam"));
    assert.deepEqual(res.deletionErrors, []);
    assert.ok(res.persistError, "unobtainable document is surfaced as a persistence error");
    assert.equal(res.persisted, false);
    assert.equal(res.ok, false);
  } finally {
    state.saveError = null;
  }
});

test("C4: a normal successful native off persists the opt-out with sensible wording", async () => {
  state.saveError = null;

  state.doc = new Automod({ guildId: "c4-direct", nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const clientA = freshClient();
  const gA = put(clientA, makeGuild("c4-direct"));
  addRule(gA, { id: "c4a", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam });

  const res = await A.deleteNativeDefaults(clientA, gA);
  assert.equal(res.ok, true);
  assert.equal(res.persisted, true, "a successful save must set persisted");
  assert.equal(res.persistError, null);
  assert.deepEqual(res.deletionErrors, []);
  assert.equal(state.doc.nativeOptOut, true);
  assert.equal(state.doc.nativeDefaultRules, false);

  // Real command response for a successful opt-out (fresh guild/doc).
  state.doc = new Automod({ guildId: "c4-cmd", nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const clientB = freshClient();
  const gB = put(clientB, makeGuild("c4-cmd"));
  addRule(gB, { id: "c4b", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam });

  const description = await runNativeOff(clientB, gB);
  assert.match(description, /Removed `Baaz · Spam`/);
  assert.match(description, /Opt-out recorded/, "success path keeps the recorded opt-out wording");
  assert.doesNotMatch(description, /could \*\*not\*\* save/i);
  assert.equal(state.doc.nativeOptOut, true);
});

// ============================================================
// E1–E3 — unavailable rule list must not masquerade as "no rules present"

test("E1: a successful fetch returning zero rules reports no rules present and persists the opt-out", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "e1-cmd", nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("e1-cmd")); // no rules added -> fetch resolves an empty Map

  const description = await runNativeOff(client, g);
  assert.match(description, /No native rules were present/, "an empty fetch is genuinely no rules");
  assert.doesNotMatch(description, /fetch failed/i);
  assert.doesNotMatch(description, /cleanup is unconfirmed/i);
  assert.match(description, /Opt-out recorded/);
  assert.ok(description.startsWith("<:check:"), "empty fetch with a saved opt-out is a success outcome");
  assert.equal(state.doc.nativeOptOut, true);

  // Helper-level: an empty list is distinguishable from a failed fetch.
  const res = await A.deleteNativeDefaults(client, g);
  assert.equal(res.fetchFailed, false);
  assert.equal(res.ok, true);
  assert.equal(res.persisted, true);
  assert.deepEqual(res.deleted, []);
});

test("E2: an unavailable rule list is reported as unconfirmed cleanup, never 'no rules present'", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "e2-cmd", nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("e2-cmd"));
  // An owned rule exists on the server, but the fetch fails: it must not be
  // touched and cleanup must not be reported as complete.
  addRule(g, { id: "e2a", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam });
  g.autoModerationRules.fetch = async () => { throw new Error("503"); };

  const description = await runNativeOff(client, g);
  assert.match(description, /fetch failed/i);
  assert.doesNotMatch(description, /No native rules were present/, "unknown state must not read as no rules");
  assert.doesNotMatch(description, /Removed/, "cleanup must not be claimed");
  assert.ok(description.startsWith("<:icons_cross:"), "unavailable rule list is not a success outcome");
  // Persistence is truthful and reported separately from the unconfirmed cleanup.
  assert.match(description, /Opt-out recorded/);
  assert.ok(g._rules.has("e2a"), "deletions must not be attempted against an unavailable list");
  assert.equal(state.doc.nativeOptOut, true, "opt-out was persisted");

  // Helper-level status.
  const res = await A.deleteNativeDefaults(client, g);
  assert.equal(res.reason, "fetch-failed");
  assert.equal(res.fetchFailed, true);
  assert.equal(res.ok, false, "an unknown rule state must not report success");
  assert.equal(res.persisted, true, "persistence outcome is preserved independently");
  assert.deepEqual(res.deleted, []);
  assert.deepEqual(res.deletionErrors, []);
  assert.ok(g._rules.has("e2a"), "rule untouched while the list is unavailable");
});

test("E3: fetch failure plus a failed save reports both outcomes honestly", async () => {
  state.saveError = { message: "db down" };
  try {
    state.doc = null;
    const client = freshClient();
    const g = put(client, makeGuild("e3-cmd"));
    addRule(g, { id: "e3a", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam });
    g.autoModerationRules.fetch = async () => { throw new Error("503"); };

    const description = await runNativeOff(client, g);
    assert.match(description, /fetch failed/i);
    assert.doesNotMatch(description, /No native rules were present/);
    assert.doesNotMatch(description, /Opt-out recorded/i, "a failed save still cannot claim an opt-out");
    assert.match(description, /could \*\*not\*\* save the opt-out/i);
    assert.ok(g._rules.has("e3a"), "no deletion attempted without a rule list");
  } finally {
    state.saveError = null;
  }
});

// ============================================================
// F1 — a failed rule fetch must abort sync (never treated as an empty list)

test("F1: a failed rule fetch aborts sync without creating, editing or deleting rules", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "f1", enabled: true, events: { words: true, mentions: true },
    words: ["badword"], nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("f1"));

  // An existing owned rule that must not be touched by a failed-fetch sync.
  const owned = addRule(g, { id: "f1-words", name: A.WORDS_RULE, creatorId: "bot1", triggerType: Trig.Keyword });
  let edits = 0;
  let deletes = 0;
  const origEdit = owned.edit;
  owned.edit = async (p) => { edits++; return origEdit(p); };
  owned.delete = async () => { deletes++; };
  const sizeBefore = g._rules.size;

  // Rule fetch fails: the real rule state is unknown.
  g.autoModerationRules.fetch = async () => { throw new Error("503"); };

  const res = await A.syncNativeRules(client, g);

  assert.equal(res.words, "skipped:fetch-failed");
  assert.equal(res.mentions, "skipped:fetch-failed");
  assert.equal(res.defaults, "skipped:fetch-failed");
  assert.equal(g._rules.size, sizeBefore, "no rules created or deleted");
  assert.equal(g._rules.get("f1-words"), owned, "existing rule preserved");
  assert.equal(edits, 0, "no existing rule edited");
  assert.equal(deletes, 0, "no rule deleted");

  const note = A.describeNativeSync(res);
  assert.match(note, /incomplete/i, "formatter must report an incomplete sync");
  assert.doesNotMatch(note, /re-synced/i);
  assert.doesNotMatch(note, /No native rules active/i);
});

// ============================================================
// G1–G9 — master switch, per-event independence, native-only stability

test("G1: bare enable provisions the native defaults and enables the custom engine", async () => {
  state.saveError = null;
  state.doc = null;
  const client = freshClient();
  const g = put(client, makeGuild("g1"));

  const description = await runAutomod(client, g, ["enable"]);

  assert.deepEqual([...g._rules.values()].map((r) => r.name).sort(),
    ["Baaz · Mention Spam", "Baaz · Profanity", "Baaz · Spam"].sort());
  assert.equal(state.doc.guildId, "g1");
  assert.equal(state.doc.enabled, true, "the custom engine is on");
  assert.equal(state.doc.nativeDefaultRules, true);
  assert.equal(state.doc.nativeOptOut, false);
  assert.equal(state.doc.events.caps, true, "all guards are enabled");
  assert.equal(state.doc.events.words, true);
  assert.match(description, /Baaz · Spam/, "the reply names what was created");
  assert.doesNotMatch(description, /badge/i, "no badge promise");
});

test("G2: repeated bare enable is idempotent", async () => {
  state.saveError = null;
  state.doc = null;
  const client = freshClient();
  const g = put(client, makeGuild("g2"));

  await runAutomod(client, g, ["enable"]);
  const afterFirst = [...g._rules.values()].map((r) => r.name).sort();
  const creations = counter;

  await runAutomod(client, g, ["enable"]);

  assert.deepEqual([...g._rules.values()].map((r) => r.name).sort(), afterFirst, "no duplicates");
  assert.equal(counter, creations, "the second run created no rule at all");
  assert.equal(state.doc.nativeDefaultRules, true);
});

test("G3: an opted-out guild is not provisioned by bare enable", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "g3", enabled: false, nativeOptOut: true,
    nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("g3"));

  const description = await runAutomod(client, g, ["enable"]);

  assert.equal(g._rules.size, 0, "no native rule may be created");
  assert.equal(state.doc.enabled, true, "the custom engine still enables");
  assert.equal(state.doc.nativeOptOut, true, "the explicit opt-out is preserved");
  assert.match(description, /opted out/i, "the reply explains the skip");
});

test("G4: bare enable without Manage Server reports honestly and creates nothing", async () => {
  state.saveError = null;
  state.doc = null;
  const client = freshClient();
  const g = put(client, makeGuild("g4", { meHasManage: false }));

  const description = await runAutomod(client, g, ["enable"]);

  assert.equal(g._rules.size, 0);
  assert.equal(state.doc.enabled, true, "custom guards still enable");
  assert.match(description, /Manage Server/);
  assert.doesNotMatch(description, /Created:/, "nothing may be claimed as created");
  assert.doesNotMatch(description, /Already live:/, "nothing may be claimed as live");
});

test("G5: bare disable removes only verified BAAZ-owned rules and does not opt out", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "g5", enabled: true, nativeDefaultRules: true, nativeOptOut: false,
    nativeRuleIds: { spam: "o5" }, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("g5"));
  addRule(g, { id: "o5", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam });
  addRule(g, { id: "o5b", name: "Baaz · Profanity", creatorId: "bot1", triggerType: Trig.KeywordPreset });
  addRule(g, { id: "o5c", name: A.WORDS_RULE, creatorId: "bot1", triggerType: Trig.Keyword });
  addRule(g, { id: "f5", name: "Baaz · Spam", creatorId: null, triggerType: Trig.Spam });
  addRule(g, { id: "a5", name: "Admin Rule", creatorId: "admin9", triggerType: Trig.Keyword });

  const description = await runAutomod(client, g, ["disable"]);

  assert.equal([...g._rules.values()].filter((r) => r.creatorId === "bot1").length, 0, "owned rules removed");
  assert.ok(g._rules.has("f5"), "unverified same-named rule survives");
  assert.ok(g._rules.has("a5"), "foreign rule survives");
  assert.equal(state.doc.enabled, false);
  assert.equal(state.doc.nativeDefaultRules, false);
  assert.equal(state.doc.nativeOptOut, false, "bare disable must not opt out");
  assert.deepEqual(state.doc.nativeRuleIds, {});
  assert.equal(state.doc.nativeWordsRuleId, null);
  assert.equal(state.doc.nativeMentionsRuleId, null);
  assert.match(description, /Removed/);
  assert.match(description, /Left untouched/, "conflicts are reported");
  assert.match(description, /automod enable/, "the restore path is explained");
  assert.doesNotMatch(description, /Opt-out recorded/i);
});

test("G6: configuration changes after bare disable cannot recreate native enforcement", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "g6", enabled: true, nativeDefaultRules: true,
    events: { words: true, mentions: true }, nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("g6"));
  g.channels.cache.set("logch6", { id: "logch6", isTextBased: () => true });
  addRule(g, { id: "o6", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam });
  addRule(g, { id: "f6", name: A.WORDS_RULE, creatorId: null, triggerType: Trig.Keyword });

  await runAutomod(client, g, ["disable"]);
  assert.equal([...g._rules.values()].filter((r) => r.creatorId === "bot1").length, 0);
  assert.ok(g._rules.has("f6"), "the unverified rule survives the disable");

  await runAutomod(client, g, ["words", "add", "badword"]);
  await runAutomod(client, g, ["logging", "logch6"]);
  await runAutomod(client, g, ["ignore", "add", "logch6"]);

  assert.equal([...g._rules.values()].filter((r) => r.creatorId === "bot1").length, 0,
    "no native rule may be recreated while the master switch is off");
  assert.equal(state.doc.enabled, false, "the master switch stays off");
  assert.ok(g._rules.has("f6"), "the unverified rule is still untouched");
  assert.ok((state.doc.words || []).includes("badword"), "the word-list change itself was saved");
  assert.ok((state.doc.ignoredChannels || []).includes("logch6"), "the exemption change itself was saved");
});

test("G7: per-event enable while the master switch is off changes only that flag", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "g7", enabled: false, events: {},
    nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("g7"));

  const description = await runAutomod(client, g, ["enable", "caps"]);

  assert.equal(state.doc.enabled, false, "the master switch must stay off");
  assert.equal(state.doc.events.caps, true);
  assert.equal(state.doc.events.spam, undefined, "other guards are untouched");
  assert.equal(g._rules.size, 0, "per-event enable provisions nothing");
  assert.match(description, /disabled/i, "the reply states overall AutoMod is off");
});

test("G8: per-event disable leaves the master switch and unrelated rules alone", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "g8", enabled: true, events: { mentions: true, words: false },
    words: [], nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("g8"));
  addRule(g, { id: "m8", name: A.MENTIONS_RULE, creatorId: "bot1", triggerType: Trig.MentionSpam });
  addRule(g, { id: "s8", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam });
  addRule(g, { id: "f8", name: A.MENTIONS_RULE, creatorId: null, triggerType: Trig.MentionSpam });

  await runAutomod(client, g, ["disable", "mentions"]);

  assert.equal(state.doc.enabled, true, "the master switch is untouched");
  assert.equal(state.doc.events.mentions, false);
  assert.ok(!g._rules.has("m8"), "the owned mention rule is removed");
  assert.ok(g._rules.has("s8"), "the spam rule is untouched");
  assert.ok(g._rules.has("f8"), "the unverified mention rule is untouched");
});

test("G9: native on works while disabled, clears the opt-out, and survives a config sync", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "g9", enabled: false, nativeOptOut: true,
    events: { words: true, mentions: true }, words: ["badword"],
    nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("g9"));
  g.channels.cache.set("logch9", { id: "logch9", isTextBased: () => true });

  await runAutomod(client, g, ["native", "on"]);

  assert.equal(state.doc.nativeOptOut, false, "the explicit path clears the opt-out");
  assert.equal(state.doc.enabled, false, "native on must not enable the custom engine");
  assert.equal(state.doc.nativeDefaultRules, true);
  assert.deepEqual([...g._rules.values()].map((r) => r.name).sort(),
    ["Baaz · Mention Spam", "Baaz · Profanity", "Baaz · Spam"].sort());

  // This config sync used to delete the mention rule purely because the custom
  // engine is off. It must now keep the explicitly provisioned native rules.
  await runAutomod(client, g, ["logging", "logch9"]);

  const names = [...g._rules.values()].map((r) => r.name);
  assert.ok(names.includes(A.MENTIONS_RULE), "the mention rule survives a config sync");
  assert.ok(names.includes(A.WORDS_RULE), "the words rule is created from the word list");
  assert.equal(new Set(names).size, names.length, "no duplicate native rules");
  assert.equal(state.doc.enabled, false, "the custom engine stays off");
});

// ---- H1-H4: regression tests for the final reporting fixes ----

test("H1: per-event toggles in native-only mode never flip the master switch", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "h1", enabled: false, nativeDefaultRules: true, nativeOptOut: false,
    events: { mentions: true, words: true }, words: ["badword"],
    nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("h1"));
  addRule(g, { id: "m1", name: A.MENTIONS_RULE, creatorId: "bot1", triggerType: Trig.MentionSpam });
  addRule(g, { id: "s1", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam });
  addRule(g, { id: "f1", name: A.MENTIONS_RULE, creatorId: null, triggerType: Trig.MentionSpam });
  addRule(g, { id: "a1", name: "Admin Rule", creatorId: "admin9", triggerType: Trig.Keyword });

  // In this state native rules are still wanted, so the same reply can report a
  // live native sync. It must not claim the guard is categorically inactive.
  const enabledReply = await runAutomod(client, g, ["enable", "mentions"]);

  assert.equal(state.doc.enabled, false, "the master switch stays off");
  assert.equal(state.doc.events.mentions, true);
  assert.ok(g._rules.has("m1"), "the owned mention rule remains present");
  assert.doesNotMatch(enabledReply, /stays inactive/i,
    "the reply must not claim the guard categorically stays inactive");
  assert.match(enabledReply, /custom guards are/i, "the warning is scoped to BAAZ's own guards");
  assert.match(enabledReply, /unaffected/i, "no claim is made about the native rules' state");
  assert.ok(g._rules.has("f1"), "the unverified mention rule is untouched");
  assert.ok(g._rules.has("a1"), "the foreign rule is untouched");

  // The per-event sync semantics still apply: disabling the guard removes the
  // owned native rule for that guard only.
  await runAutomod(client, g, ["disable", "mentions"]);

  assert.equal(state.doc.enabled, false, "the master switch is still untouched");
  assert.equal(state.doc.events.mentions, false);
  assert.ok(!g._rules.has("m1"), "the owned mention rule is removed by the per-event sync");
  assert.ok(g._rules.has("s1"), "the unrelated owned spam rule is untouched");
  assert.ok(g._rules.has("f1"), "the unverified mention rule is still untouched");
  assert.ok(g._rules.has("a1"), "the foreign rule is still untouched");
});

test("H2: bare disable in an opted-out server does not promise a native revival", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "h2", enabled: true, nativeOptOut: true,
    nativeDefaultRules: false, nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("h2"));
  addRule(g, { id: "f2", name: "Baaz · Spam", creatorId: null, triggerType: Trig.Spam });
  addRule(g, { id: "a2", name: "Admin Rule", creatorId: "admin9", triggerType: Trig.Keyword });

  const description = await runAutomod(client, g, ["disable"]);

  assert.equal(state.doc.nativeOptOut, true, "bare disable must preserve the opt-out");
  assert.equal(state.doc.enabled, false);
  assert.match(description, /automod native on/, "the native path is named explicitly");
  assert.doesNotMatch(description, /native rules back on/i,
    "a plain enable will not restore native rules for an opted-out server");
  assert.ok(g._rules.has("f2"), "the unverified rule is not deleted");
  assert.ok(g._rules.has("a2"), "the foreign rule is not deleted");
});

test("H3: database read failure during enable is handled safely", async () => {
  state.saveError = null;
  state.doc = null;

  const client = freshClient();
  // cacheMe:false is REQUIRED: provisioning caches its capability result from
  // the (missing) bot member before its database read, which is the exact path
  // that used to misreport a database failure as a permission problem.
  const g = put(client, makeGuild("h3", { cacheMe: false }));

  const origFindOne = Automod.findOne;
  const rejections = [];
  const onRejection = (reason) => rejections.push(reason);

  // Fails the database read for provisioning AND for the later synchronization.
  Automod.findOne = async () => { throw new Error("db down"); };
  process.on("unhandledRejection", onRejection);

  let description;
  try {
    description = await runAutomod(client, g, ["enable"]);
    await new Promise((resolve) => setImmediate(resolve));
  } finally {
    Automod.findOne = origFindOne;
    process.off("unhandledRejection", onRejection);
  }

  assert.deepEqual(rejections, [], "a database read failure must not produce an unhandled rejection");
  assert.doesNotMatch(description, /Something went wrong/);

  // The custom AutoMod setting is still reported truthfully and was persisted.
  assert.match(description, /Custom guards.*enabled/i);
  assert.equal(state.doc.enabled, true);
  assert.equal(state.doc.guildId, "h3");

  // The database failure is named as such, and nothing native is claimed.
  assert.match(description, /could not be read/i);
  assert.doesNotMatch(description, /Manage Server/i, "a database failure is not a permission problem");
  assert.doesNotMatch(description, /Created:|Already live:|re-synced|No native rules active/i);
  assert.equal(g._rules.size, 0);
});

test("H4: bare disable reports a failed save without claiming an opt-out", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "h4", enabled: true, nativeDefaultRules: true, nativeOptOut: false,
    nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("h4"));

  let description;
  state.saveError = { message: "db down" };
  try {
    description = await runAutomod(client, g, ["disable"]);
  } finally {
    state.saveError = null;
  }

  assert.match(description, /could .*not.* save this change/i, "the failed save is reported");
  assert.doesNotMatch(description, /opt-out recorded/i, "a failed save cannot record an opt-out");
  assert.equal(state.doc.nativeOptOut, false, "no opt-out may be introduced by a bare disable");
});

// ============================================================
// Full-audit regression tests.
// Every test drives the real implementation through the shared harness above
// (no assertion-only / mock-only tests).
// ============================================================

// Returns the whole reply embed data (title + description + fields) for tests
// that must inspect more than the description.
async function runAutomodReply(client, guild, args, overrides = {}) {
  const replies = [];
  const message = {
    guild,
    mentions: { channels: { first: () => null }, roles: { first: () => null }, users: { first: () => null } },
    reply: async (payload) => { replies.push(payload); return payload; },
    ...overrides,
  };
  await command.run(client, message, args, "!");
  return replies[replies.length - 1]?.embeds?.[0]?.data ?? {};
}
function fieldValue(data, name) {
  const f = (data.fields || []).find((x) => x.name === name);
  return f ? f.value : "";
}
function badgeField(data) { return fieldValue(data, "Discord badge"); }

// ---- A. duplicate native/custom logging ----

test("LOG1: Baaz native rules block and let Discord post the durable alert when a log channel is set", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "log1", enabled: true, events: { words: true, mentions: true },
    words: ["badword"], nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [], logChannelId: "log1ch" });
  const client = freshClient();
  const g = put(client, makeGuild("log1"));
  g.channels.cache.set("log1ch", { id: "log1ch", isTextBased: () => true });

  await A.ensureNativeDefaults(client, g, { extended: true, force: true });
  await A.syncNativeRules(client, g);

  assert.ok(g._rules.size >= 4, "spam, profanity, mentions and words rules all exist");
  for (const rule of g._rules.values()) {
    assert.equal(rule.body.actions.length, 2, `${rule.name} blocks and alerts`);
    assert.equal(rule.body.actions[0].type, 1, `${rule.name} blocks the message`);
    assert.equal(rule.body.actions[1].type, 2, `${rule.name} asks Discord to post its own alert`);
    assert.equal(rule.body.actions[1].metadata.channel_id, "log1ch",
      `${rule.name} points the alert at the configured log channel`);
  }
});

test("LOG1b: without a resolvable log channel the rules stay block-only", async () => {
  state.saveError = null;
  // No log channel configured at all.
  state.doc = new Automod({ guildId: "log1b", enabled: true, events: { words: false, mentions: true },
    words: [], nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("log1b"));
  await A.ensureNativeDefaults(client, g, { extended: true, force: true });
  for (const rule of g._rules.values()) {
    assert.equal(rule.payload.actions.length, 1, `${rule.name} is block-only without a log channel`);
    assert.equal(rule.payload.actions[0].type, 1);
  }

  // A configured channel that no longer resolves must not be attached: Discord
  // would reject the whole create/edit with 50035 and the block would be lost.
  state.doc = new Automod({ guildId: "log1b2", enabled: true, events: { words: false, mentions: true },
    words: [], nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [], logChannelId: "deleted-channel" });
  const g2 = put(client, makeGuild("log1b2"));
  g2.channels.cache.set("other", { id: "other", isTextBased: () => true });
  const res = await A.ensureNativeDefaults(client, g2, { extended: true, force: true });
  assert.equal(res.created.length, 3, "provisioning still succeeds with a stale channel id");
  for (const rule of g2._rules.values()) {
    assert.deepEqual(rule.payload.actions.map((a) => a.type), [1], `${rule.name} never carries a broken alert`);
  }
});

test("LOG2: the native log listener logs only incidents Discord did not already log", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "log2", logChannelId: "log2ch" });

  const sent = [];
  const g = makeGuild("log2");
  g.channels.cache.set("log2ch", { id: "log2ch", isTextBased: () => true, send: async (p) => { sent.push(p); } });

  const listeners = {};
  const client = { color: "#ff0000", on: (ev, fn) => { listeners[ev] = fn; } };
  const automodNativeLog = require(path.join(__dirname, "..", "src", "events", "automodNativeLog.js"));
  await automodNativeLog(client);
  assert.equal(typeof listeners.autoModerationActionExecution, "function", "the listener is registered");

  // The listener reads the config through `.lean()`, which the shared stub does
  // not model — override for this test and restore it in `finally`.
  const origFindOne = Automod.findOne;
  Automod.findOne = (q) => {
    const doc = state.doc && state.doc.guildId === q.guildId ? state.doc : null;
    const p = Promise.resolve(doc);
    p.lean = () => Promise.resolve(doc);
    return p;
  };

  const exec = (type, ruleId, extra = {}) => ({ action: { type }, guild: g, userId: "u1", channelId: "c1", ruleId, ...extra });
  try {
    // A rule with no alert action (a foreign rule): its block is its own incident.
    addRule(g, { id: "noalert", name: "Other Bot Rule", creatorId: "other", triggerType: Trig.Keyword, actions: [{ type: 1 }] });
    await listeners.autoModerationActionExecution(exec(1, "noalert", { matchedContent: "buy now" }));
    assert.equal(sent.length, 1, "a block from a rule with no alert is logged once");
    assert.equal(sent[0].embeds[0].data.title, "Automod — native");

    // The alert execution of the same incident is the alert itself, not a second
    // incident, and never adds an entry.
    await listeners.autoModerationActionExecution(exec(2, "noalert", { alertSystemMessageId: "al1" }));
    assert.equal(sent.length, 1, "an alert-only execution adds no second entry");

    // A rule that carries its own alert action: Discord already logged the
    // incident, so the BLOCK execution — which can arrive without an alert id —
    // must not duplicate it.
    addRule(g, { id: "withalert", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam,
      actions: [{ type: 1 }, { type: 2, metadata: { channelId: "log2ch" } }] });
    await listeners.autoModerationActionExecution(exec(1, "withalert"));
    assert.equal(sent.length, 1, "an incident Discord already alerted is not logged twice");

    // Cold cache: Baaz's own recorded rule id is enough to know Discord alerted.
    state.doc.nativeRuleIds = { spam: "withalert" };
    g.autoModerationRules.cache.clear();
    await listeners.autoModerationActionExecution(exec(1, "withalert"));
    assert.equal(sent.length, 1, "own rules are not duplicated when the rule cache is cold");
    state.doc.nativeRuleIds = {};

    // An explicit alert id always wins, even for an unknown/foreign rule.
    await listeners.autoModerationActionExecution(exec(3, "foreign", { alertSystemMessageId: "al9" }));
    assert.equal(sent.length, 1, "a supplied alert message id suppresses the duplicate entry");

    // A real foreign timeout with no alert is its own incident.
    addRule(g, { id: "tmo", name: "Other Timeout", creatorId: "other", triggerType: Trig.Keyword, actions: [{ type: 3 }] });
    await listeners.autoModerationActionExecution(exec(3, "tmo"));
    assert.equal(sent.length, 2, "a foreign timeout is logged once, as its own incident");

    await listeners.autoModerationActionExecution({ action: null, guild: g });
    assert.equal(sent.length, 2, "an execution with no action is ignored");
  } finally {
    Automod.findOne = origFindOne;
  }
});

test("LOG3: a custom-engine incident writes exactly one log entry", async () => {
  state.saveError = null;
  const doc = new Automod({ guildId: "log3", enabled: true, events: { invites: true },
    punishments: { invites: "delete" }, logChannelId: "log3ch", ignoredRoles: [], ignoredChannels: [], bypassUsers: [] });

  const deleted = [];
  const logSent = [];
  const notices = [];
  const g = put(freshClient(), makeGuild("log3"));
  g.channels.cache.set("log3ch", { id: "log3ch", isTextBased: () => true, send: async (p) => { logSent.push(p); } });
  g.members.me = { permissions: { has: (f) => f === Flags.ManageMessages }, roles: { highest: { position: 99 } } };

  const message = {
    guild: g,
    author: { id: "u1", tag: "u1#0001", bot: false },
    member: { roles: { cache: new Map(), highest: { position: 1 } } },
    content: "join discord.gg/abcdef now",
    channel: { id: "c1", send: async (p) => { notices.push(p); return null; }, toString: () => "#c1" },
    delete: async () => { deleted.push(true); },
    mentions: { users: new Map(), roles: new Map(), everyone: false },
  };

  const hit = A.detect(doc, message);
  assert.equal(hit?.event, "invites", "the custom detector recognizes the invite");
  await A.enforce(freshClient(), message, doc, hit);

  assert.equal(logSent.length, 1, "one custom incident writes exactly one audit entry");
  assert.equal(logSent[0].embeds[0].data.title, "Automod — invites");
  assert.equal(notices.length, 1, "one in-channel notice");
  assert.equal(deleted.length, 1, "the offending message is deleted once");
});

// ---- B. exemption parity ----

test("EX1: a long ignored-role list never starves the Manage-Server exemption", async () => {
  const g = put(freshClient(), makeGuild("ex1"));
  g.roles.cache.set("adminrole", { id: "adminrole", permissions: { has: (f) => f === Flags.ManageGuild } });
  const ignored = [];
  for (let i = 0; i < 25; i++) { const id = "ir" + i; g.roles.cache.set(id, { id, permissions: { has: () => false } }); ignored.push(id); }

  const doc = new Automod({ guildId: "ex1", ignoredRoles: ignored, ignoredChannels: [] });
  const plan = A.nativeExemptionPlan(doc, g);

  assert.equal(plan.exemptRoles.length, 20, "capped at Discord's 20-role limit");
  assert.equal(plan.exemptRoles[0], "adminrole", "the Manage-Server role is applied first and never starved");
  assert.equal(plan.droppedRoles, 6, "26 candidate roles, 20 applied");
});

test("EX2: Words and Mention Spam rules share one exemption policy", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "ex2", enabled: true, events: { words: true, mentions: true },
    words: ["badword"], nativeRuleIds: {}, ignoredRoles: ["ir1"], ignoredChannels: ["ic1"] });
  const client = freshClient();
  const g = put(client, makeGuild("ex2"));
  g.roles.cache.set("adminrole", { id: "adminrole", permissions: { has: (f) => f === Flags.ManageGuild } });
  g.roles.cache.set("ir1", { id: "ir1", permissions: { has: () => false } });
  g.channels.cache.set("ic1", { id: "ic1", isTextBased: () => true });

  await A.ensureNativeDefaults(client, g, { extended: true, force: true });
  await A.syncNativeRules(client, g);

  const words = [...g._rules.values()].find((r) => r.name === A.WORDS_RULE);
  const mentions = [...g._rules.values()].find((r) => r.name === A.MENTIONS_RULE);
  for (const [rule, label] of [[words, "Words"], [mentions, "Mention Spam"]]) {
    assert.ok(rule, `${label} rule exists`);
    assert.ok(rule.payload.exemptRoles.includes("ir1"), `${label} exempts the configured ignored role`);
    assert.ok(rule.payload.exemptRoles.includes("adminrole"),
      `${label} exempts Manage-Server roles exactly like the custom engine`);
    assert.ok(rule.payload.exemptChannels.includes("ic1"), `${label} exempts the configured ignored channel`);
  }
});

test("EX3: exemptions native rules cannot represent are reported, not silently dropped", async () => {
  const g = put(freshClient(), makeGuild("ex3"));
  const ignored = [];
  const channels = [];
  for (let i = 0; i < 25; i++) { const id = "r" + i; g.roles.cache.set(id, { id, permissions: { has: () => false } }); ignored.push(id); }
  for (let i = 0; i < 55; i++) { const id = "c" + i; g.channels.cache.set(id, { id, isTextBased: () => true }); channels.push(id); }
  const doc = new Automod({ guildId: "ex3", ignoredRoles: ignored, ignoredChannels: channels, bypassUsers: ["u1", "u2"] });

  const plan = A.nativeExemptionPlan(doc, g);
  assert.equal(plan.exemptRoles.length, 20);
  assert.equal(plan.droppedRoles, 5);
  assert.equal(plan.exemptChannels.length, 50);
  assert.equal(plan.droppedChannels, 5);
  assert.deepEqual(plan.unrepresentableUsers, ["u1", "u2"]);

  const gaps = A.describeNativeExemptionGaps(doc, g);
  assert.match(gaps, /5 role\(s\) beyond Discord's 20-role cap/);
  assert.match(gaps, /5 channel\(s\) beyond Discord's 50-channel cap/);
  assert.match(gaps, /2 user exemption\(s\)/);

  // Unknown ids cannot be exempted natively and are not counted as cap-drops.
  const ghost = new Automod({ guildId: "ex3b", ignoredRoles: ["ghost"], ignoredChannels: ["ghostch"], bypassUsers: [] });
  const ghostPlan = A.nativeExemptionPlan(ghost, g);
  assert.deepEqual(ghostPlan.exemptRoles, []);
  assert.deepEqual(ghostPlan.exemptChannels, []);
  assert.equal(ghostPlan.droppedRoles, 0);
  assert.equal(A.describeNativeExemptionGaps(ghost, g), "");
});

test("EX4: the status panel and the ignore command disclose unrepresentable exemptions", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "ex4", enabled: true, nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [], bypassUsers: ["u1"] });
  const client = freshClient();
  const g = put(client, makeGuild("ex4"));

  const data = await runAutomodReply(client, g, ["native", "status"]);
  assert.match(data.description || "", /1 user exemption\(s\)/,
    "the status panel names the exemption native rules cannot apply");

  const withUser = { mentions: { channels: { first: () => null }, roles: { first: () => null }, users: { first: () => ({ id: "u2" }) } } };
  const reply = await runAutomodReply(client, g, ["ignore", "add"], withUser);
  assert.match(reply.description || "", /native rules can only exempt \*\*roles\*\* and \*\*channels\*\*/i,
    "adding a user exemption warns that native rules ignore it");
  assert.equal(state.doc.bypassUsers.includes("u2"), true, "the exemption is still saved for the custom engine");
});

// ---- C / I. mention threshold + the @everyone detector bug ----

test("DET1: the mention guard triggers above 5 unique mentions, matching Discord's native limit", () => {
  const doc = new Automod({ enabled: true, events: { mentions: true } });
  let who = 0;
  const mk = (users, roles = 0, everyone = false) => ({
    guild: { id: "d1" },
    content: "hi",
    author: { id: "u" + (++who) },
    mentions: {
      users: new Map(users.map((u) => [u, {}])),
      roles: new Map(Array.from({ length: roles }, (_, i) => ["role" + i, {}])),
      everyone,
    },
  });

  assert.equal(A.MENTION_SPAM_METADATA.mentionTotalLimit, 5,
    "native 'unique role and user mentions allowed per message' is 5, i.e. it triggers at 6");
  assert.equal(A.detect(doc, mk(["1", "2", "3", "4", "5"])), null, "5 unique mentions is allowed");
  assert.equal(A.detect(doc, mk(["1", "2", "3", "4", "5", "6"]))?.event, "mentions", "6 unique mentions triggers");
  assert.equal(A.detect(doc, mk(["1", "2", "3", "4", "5", "6"]))?.detail, "6 mentions");
  assert.equal(A.detect(doc, mk(["1", "2", "3", "4"], 1)), null, "4 users + 1 role = 5 allowed");
  assert.equal(A.detect(doc, mk(["1", "2", "3", "4"], 2))?.event, "mentions", "4 users + 2 roles = 6 triggers");
  assert.equal(A.detect(doc, mk(["1", "2", "3"], 3))?.event, "mentions", "roles count the same as users");
});

test("DET2: @everyone skips only the mention guard, not the other detectors", () => {
  const doc = new Automod({ enabled: true, events: { mentions: true, caps: true, invites: true, links: true } });
  const base = { guild: { id: "d2" }, author: { id: "d2user" }, mentions: { users: new Map(), roles: new Map(), everyone: true } };

  // @everyone alone still belongs to antinuke — the mention guard stays off.
  assert.equal(A.detect(doc, { ...base, content: "@everyone hello everyone" }), null);
  // ...but a caps violation in the same message must still be caught.
  assert.equal(A.detect(doc, { ...base, content: "@everyone THIS IS ALL CAPS SHOUTING" })?.event, "caps");
  // ...and so must an invite link.
  assert.equal(A.detect(doc, { ...base, content: "@everyone join discord.gg/abcdef" })?.event, "invites");
});

// ---- D. failed-save honesty ----

test("SAVE1: a failed save on bare enable changes nothing and creates no native rules", async () => {
  state.doc = null;
  const client = freshClient();
  const g = put(client, makeGuild("save1"));

  let description;
  state.saveError = { message: "db down" };
  try {
    description = await runAutomod(client, g, ["enable"]);
  } finally {
    state.saveError = null;
  }

  assert.match(description, /could \*\*not\*\* save the AutoMod settings/i);
  assert.doesNotMatch(description, /Custom guards \*\*enabled\*\*/i, "a failed save is not presented as enabled");
  assert.equal(g._rules.size, 0, "no native rule is created when the intent was not persisted");
  assert.equal(state.doc, null, "nothing was persisted");
});

test("SAVE2: a failed save on a per-event toggle is reported and syncs nothing", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "save2", enabled: true, nativeDefaultRules: true, events: { mentions: true },
    words: [], nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("save2"));
  const rule = addRule(g, { id: "m2", name: A.MENTIONS_RULE, creatorId: "bot1", triggerType: Trig.MentionSpam });

  let description;
  state.saveError = { message: "db down" };
  try {
    description = await runAutomod(client, g, ["disable", "mentions"]);
  } finally {
    state.saveError = null;
  }

  assert.match(description, /could \*\*not\*\* save the `mentions` guard setting/i);
  assert.equal(rule.payload, undefined, "no native sync runs when the change did not persist");
  assert.ok(g._rules.has("m2"), "the native rule is untouched");
});

test("SAVE3: every other config command reports a failed save instead of claiming success", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "save3", enabled: true, events: {}, words: [], punishments: {},
    nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("save3"));
  g.channels.cache.set("save3ch", { id: "save3ch", isTextBased: () => true });
  g.roles.cache.set("save3role", { id: "save3role", permissions: { has: () => false } });

  const cases = [
    { args: ["punishment", "caps", "kick"], match: /could \*\*not\*\* save the punishment for \*\*caps\*\*/i },
    { args: ["words", "add", "bad"], match: /could \*\*not\*\* save the word list change/i },
    { args: ["ignore", "add"], match: /could \*\*not\*\* save the exemption change/i,
      overrides: { mentions: { channels: { first: () => null }, roles: { first: () => ({ id: "save3role" }) }, users: { first: () => null } } } },
    { args: ["logging", "save3ch"], match: /could \*\*not\*\* save the log channel change/i },
  ];

  state.saveError = { message: "db down" };
  try {
    for (const c of cases) {
      const data = await runAutomodReply(client, g, c.args, c.overrides || {});
      assert.match(data.description || "", c.match, `args: ${c.args.join(" ")}`);
      assert.ok(!/Punishment for|Words \*\*added\*\*|Exemption \*\*added\*\*|Automod logs →|Word list cleared/.test(data.description || ""),
        `no success claim for: ${c.args.join(" ")}`);
    }
  } finally {
    state.saveError = null;
  }
});

test("SAVE4: a failed save yields no unconditional 'disabled' or 'enabled' claim", async () => {
  // Bare disable: the guard setting did not persist, but the rule deletion did.
  state.saveError = null;
  state.doc = new Automod({ guildId: "save4a", enabled: true, nativeDefaultRules: true, nativeOptOut: false,
    nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("save4a"));
  addRule(g, { id: "s4", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam });

  let description;
  state.saveError = { message: "db down" };
  try {
    description = await runAutomod(client, g, ["disable"]);
  } finally {
    state.saveError = null;
  }
  assert.doesNotMatch(description, /^\S+ \| Custom guards disabled\./, "no unconditional disabled claim");
  assert.match(description, /was \*\*not\*\* saved/);
  assert.match(description, /Removed `Baaz · Spam`\./, "the deletion that did succeed is still reported");
  assert.ok(!g._rules.has("s4"));

  // Native on: rules were really created, but the opt-in was not recorded.
  state.doc = new Automod({ guildId: "save4b", enabled: false, nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const clientB = freshClient();
  const gB = put(clientB, makeGuild("save4b"));

  let data;
  state.saveError = { message: "db down" };
  try {
    data = await runAutomodReply(clientB, gB, ["native", "on"]);
  } finally {
    state.saveError = null;
  }
  assert.notEqual(data.title, "Native AutoMod enabled", "a failed opt-in save is not presented as enabled");
  assert.match(data.description || "", /could \*\*not\*\* be saved/);
  assert.match(data.description || "", /Created:/, "the rules that were created are still reported");
  assert.ok(gB._rules.size >= 2, "creation is not hidden");
});

// ---- E. provisioning result descriptions ----

test("PROV1: provisioning reasons stay distinct and are never misattributed", () => {
  const db = A.describeNativeProvision({ ok: false, reason: "db-error", capable: true });
  assert.match(db, /could not be read/i);
  assert.doesNotMatch(db, /Manage Server/i, "a database error is not a permission problem");

  assert.match(A.describeNativeProvision({ ok: false, reason: "no-permission", capable: false }), /Manage Server/i);

  const fetchFail = A.describeNativeProvision({ ok: false, reason: "fetch-failed", capable: true });
  assert.match(fetchFail, /fetch failed/i);
  assert.doesNotMatch(fetchFail, /Manage Server/i);

  const unsupported = A.describeNativeProvision({ ok: false, reason: "unsupported-guild", capable: false });
  assert.match(unsupported, /not available/i);
  assert.doesNotMatch(unsupported, /Manage Server/i, "an unsupported guild is not a permission problem");

  assert.match(A.describeNativeProvision({ ok: false, reason: "opted-out", capable: true }), /opted out/i);

  // The generic fallback (no explicit reason) may still name the permission.
  assert.match(A.describeNativeProvision({ ok: false, reason: null, capable: false, created: [], existing: [] }), /Manage Server/i);

  // Partial outcomes are itemised, never rounded up to full success.
  const partial = A.describeNativeProvision({ ok: true, capable: true,
    created: ["Baaz · Spam"], skipped: ["profanity:rule-limit"], conflicts: [{ rule: "Baaz · Profanity" }] });
  assert.match(partial, /Created: `Baaz · Spam`/);
  assert.match(partial, /profanity:rule-limit/);
  assert.match(partial, /Left untouched \(unverified\)/);

  // An unpersisted opt-in is disclosed even when rules were created.
  assert.match(A.describeNativeProvision({ ok: true, capable: true, created: ["Baaz · Spam"], persistError: { reason: "api-error" } }),
    /could \*\*not\*\* be saved/);
});

// ---- F. status truthfulness ----

test("STATUS1: the status panel reports live rules, 'none found' or unknown — never a blanket 'not synced'", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "st1", enabled: true, nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("st1"));

  let data = await runAutomodReply(client, g, ["config"]);
  assert.equal(data.title, "Automod — enabled");
  assert.match(badgeField(data), /none found/i);
  assert.doesNotMatch(badgeField(data), /not synced/i);

  addRule(g, { id: "st1a", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam });
  data = await runAutomodReply(client, g, ["config"]);
  assert.match(badgeField(data), /native rules: `1` live/);
  assert.match(badgeField(data), /Baaz · Spam/);
  assert.doesNotMatch(badgeField(data), /not synced/i);

  // A failed read is "unknown", never "none".
  g.autoModerationRules.fetch = async () => { throw new Error("no access"); };
  data = await runAutomodReply(client, g, ["config"]);
  assert.match(badgeField(data), /unknown/i);
  assert.match(badgeField(data), /could not be read/i);
  assert.doesNotMatch(badgeField(data), /none found/i);

  // A guild with no config document is not reported as enabled.
  state.doc = null;
  data = await runAutomodReply(client, g, ["config"]);
  assert.equal(data.title, "Automod — disabled");
});

test("STATUS2: 'native status' never renders an unreadable rule list as empty and refreshes the badge flag", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "st2", nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  let refreshed = 0;
  client.application.fetch = async () => { refreshed++; };
  const g = put(client, makeGuild("st2"));

  let data = await runAutomodReply(client, g, ["native", "status"]);
  assert.match(data.description || "", /_none_/, "a readable empty list is 'none'");
  assert.equal(fieldValue(data, "Badge flag (1<<6)"), "not set");
  assert.ok(refreshed >= 1, "the badge flag is refreshed rather than read from a possibly-stale cache");

  g.autoModerationRules.fetch = async () => { throw new Error("no access"); };
  data = await runAutomodReply(client, g, ["native", "status"]);
  assert.match(data.description || "", /unknown/i);
  assert.doesNotMatch(data.description || "", /_none_/, "an unreadable list is not reported as empty");
});

// ---- G / H. capacity, dry-run and partial-failure accounting ----

test("CAP1: dry-run planning matches the live result and a failed fetch fabricates no plan", async () => {
  state.saveError = null;
  state.doc = null;
  const client = freshClient();

  const gDry = put(client, makeGuild("cap1a"));
  addRule(gDry, { id: "d1", name: "Admin Spam Filter", creatorId: "admin9", triggerType: Trig.Spam });
  const dry = await A.ensureNativeDefaults(client, gDry, { extended: true, dryRun: true });

  assert.deepEqual(dry.wouldCreate, [A.MENTIONS_RULE, "Baaz · Profanity"]);
  assert.deepEqual(dry.wouldFail, ["Baaz · Spam"], "the foreign spam rule consumes the 1-rule spam cap");
  assert.equal(gDry._rules.size, 1, "a dry run creates nothing");

  const gLive = put(client, makeGuild("cap1b"));
  addRule(gLive, { id: "d2", name: "Admin Spam Filter", creatorId: "admin9", triggerType: Trig.Spam });
  const live = await A.ensureNativeDefaults(client, gLive, { extended: true, force: true });

  assert.deepEqual(live.created, dry.wouldCreate, "the dry-run plan matches what is actually created");
  assert.deepEqual(live.skipped.filter((s) => s.endsWith(":rule-limit")), ["spam:rule-limit"],
    "the cap-blocked rule is reported live too");

  // A failed fetch must not produce a fabricated plan.
  const gFail = put(client, makeGuild("cap1c"));
  gFail.autoModerationRules.fetch = async () => { throw new Error("down"); };
  const failed = await A.ensureNativeDefaults(client, gFail, { extended: true, dryRun: true });
  assert.equal(failed.ok, false);
  assert.equal(failed.reason, "fetch-failed");
  assert.deepEqual(failed.created, []);
  assert.deepEqual(failed.wouldCreate, []);
  assert.deepEqual(failed.wouldFail, []);
  assert.equal(gFail._rules.size, 0);
});

test("PART1: rules created while the opt-in could not be saved are reported as unpersisted", async () => {
  state.doc = null;
  const client = freshClient();
  const g = put(client, makeGuild("part1"));

  let res;
  state.saveError = { message: "db down" };
  try {
    res = await A.ensureNativeDefaults(client, g, { extended: false, persist: true });
  } finally {
    state.saveError = null;
  }

  assert.equal(res.created.length, 2, "the rules really were created on Discord");
  assert.equal(g._rules.size, 2);
  assert.equal(res.persisted, false, "the opt-in was not recorded");
  assert.equal(res.persistError?.type, "persistence");
  assert.equal(res.ok, true, "rule creation itself succeeded");
  const text = A.describeNativeProvision(res);
  assert.match(text, /could \*\*not\*\* be saved/);
  assert.match(text, /Created:/);
  assert.doesNotMatch(text, /Manage Server/);
});

// ---- reset honesty ----

test("RESET1: reset reports the real outcome, including a failed wipe and an unconfirmed cleanup", async () => {
  state.saveError = null;
  const stub = require(path.join(__dirname, "..", "src", "models", "AutomodSchema.js"));
  const origDeleteOne = stub.deleteOne;

  // (a) clean reset: the owned rule is removed and the config is cleared.
  state.doc = new Automod({ guildId: "reset1a", enabled: true, nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const clientA = freshClient();
  const gA = put(clientA, makeGuild("reset1a"));
  addRule(gA, { id: "rr1", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam });
  let descA;
  stub.deleteOne = async () => ({ deletedCount: 1 });
  try {
    descA = await runAutomod(clientA, gA, ["reset", "confirm"]);
  } finally {
    stub.deleteOne = origDeleteOne;
  }
  assert.match(descA, /Automod reset/i);
  assert.match(descA, /Removed `Baaz · Spam`\./);
  assert.ok(!gA._rules.has("rr1"), "the owned rule is deleted");
  assert.doesNotMatch(descA, /could \*\*not\*\* be cleared/i);

  // (b) the rule list could not be read AND the config wipe failed.
  state.doc = new Automod({ guildId: "reset1b", enabled: true, nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const clientB = freshClient();
  const gB = put(clientB, makeGuild("reset1b"));
  addRule(gB, { id: "rr2", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam });
  gB.autoModerationRules.fetch = async () => { throw new Error("down"); };
  let descB;
  stub.deleteOne = async () => { throw new Error("db down"); };
  try {
    descB = await runAutomod(clientB, gB, ["reset", "confirm"]);
  } finally {
    stub.deleteOne = origDeleteOne;
  }
  assert.match(descB, /Could not check for native rules/i, "an unconfirmed cleanup is reported");
  assert.match(descB, /could \*\*not\*\* be cleared/i, "a failed config wipe is reported");
  assert.doesNotMatch(descB, /fully reset/i);
  assert.ok(gB._rules.has("rr2"), "no deletion is attempted against an unavailable list");
});

// ============================================================
// Residual closure — provisioning concurrency + create recovery (issue 2)

test("LOCK1: two overlapping provisions in one process never duplicate rules", async () => {
  state.saveError = null;
  state.doc = null;
  const client = freshClient();
  const g = put(client, makeGuild("lock1"));

  const [a, b] = await Promise.all([
    A.ensureNativeDefaults(client, g, { extended: true }),
    A.ensureNativeDefaults(client, g, { extended: true }),
  ]);

  assert.equal(g._rules.size, 3, "exactly one rule per trigger type — no duplicates");
  assert.equal(a.created.length + b.created.length, 3, "each rule is created exactly once across both calls");
  assert.equal(a.existing.length + b.existing.length, 3, "the later call sees the earlier call's rules");
  assert.deepEqual([...g._rules.values()].map((r) => r.name).sort(),
    ["Baaz · Mention Spam", "Baaz · Profanity", "Baaz · Spam"].sort());
});

test("LOCK2: the lock is per guild, so a second guild is not blocked behind the first", async () => {
  state.saveError = null;
  state.doc = null;
  const client = freshClient();
  const g1 = put(client, makeGuild("lock2a"));
  const g2 = put(client, makeGuild("lock2b"));

  // Hold guild 1's first create open. While it is, guild 2 must still provision:
  // a global (or wrongly keyed) lock would leave guild 2 waiting forever.
  let releaseCreate;
  let entered;
  const gate = new Promise((resolve) => { releaseCreate = resolve; });
  const enteredCreate = new Promise((resolve) => { entered = resolve; });
  const realCreate = g1.autoModerationRules.create.bind(g1.autoModerationRules);
  g1.autoModerationRules.create = async (payload) => { entered(); await gate; return realCreate(payload); };

  const p1 = A.ensureNativeDefaults(client, g1, { extended: true });
  await enteredCreate;
  const timeout = new Promise((_, reject) => {
    const t = setTimeout(() => reject(new Error("guild 2 was blocked behind guild 1's lock")), 3000);
    // Do not hold the test runner open once the race is decided.
    if (typeof t.unref === "function") t.unref();
  });
  const r2 = await Promise.race([
    A.ensureNativeDefaults(client, g2, { extended: true }),
    timeout,
  ]);
  assert.equal(r2.created.length, 3, "a second guild provisions while the first is mid-create");
  assert.equal(g2._rules.size, 3);
  assert.equal(g1._rules.size, 0, "guild 1 is still inside its create");
  releaseCreate();
  await p1;
  assert.equal(g1._rules.size, 3, "guild 1 finishes once its create is released");
});

test("RECOVER1: an uncertain create whose rule exists on Discord is adopted, not duplicated", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "rec1", nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("rec1"));

  // Discord accepts every create but the response never arrives (socket reset),
  // so each call throws although the rule now exists on the server.
  let creates = 0;
  const realCreate = g.autoModerationRules.create.bind(g.autoModerationRules);
  g.autoModerationRules.create = async (payload) => { creates++; await realCreate(payload); throw new Error("socket hang up"); };

  const res = await A.ensureNativeDefaults(client, g, { extended: true });
  assert.equal(creates, 3, "each create is attempted once");
  assert.deepEqual(res.recovered.slice().sort(),
    ["Baaz · Mention Spam", "Baaz · Profanity", "Baaz · Spam"].sort(), "the already-created rules are adopted");
  assert.deepEqual(res.created, [], "nothing is claimed as an observed create");
  assert.deepEqual(res.errors, [], "an adopted rule is not reported as a failure");
  assert.equal(g._rules.size, 3, "no duplicate rule was created");
  assert.ok(state.doc.nativeRuleIds.spam && g._rules.has(state.doc.nativeRuleIds.spam),
    "the adopted rule id is recorded for later lookups");
  assert.equal(state.doc.nativeDefaultRules, true, "adopted rules count as provisioned defaults");
  assert.match(A.describeNativeProvision(res), /Recovered after an uncertain create/);

  const again = await A.ensureNativeDefaults(client, g, { extended: true });
  assert.equal(again.created.length, 0, "a later run creates nothing");
  assert.equal(again.existing.length, 3, "the adopted rules are reported as existing");
  assert.equal(g._rules.size, 3);
});

test("RECOVER2: an uncertain create never adopts a foreign same-named rule", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "rec2", nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("rec2"));

  // A same-named FOREIGN rule appears while our create is failing, so the
  // recovery re-read sees it and must leave it alone instead of adopting it.
  let n = 0;
  g.autoModerationRules.create = async (payload) => {
    n++;
    addRule(g, { id: "foreign" + n, name: payload.name, creatorId: "admin9", triggerType: payload.triggerType });
    throw new Error("socket hang up");
  };

  const res = await A.ensureNativeDefaults(client, g, { extended: false });
  assert.deepEqual(res.recovered, [], "a rule this bot did not create is never adopted");
  assert.deepEqual(res.skipped, ["spam:api-error", "mentions:api-error"], "the failure is still reported");
  assert.equal(state.doc.nativeRuleIds.spam, undefined, "no foreign id is recorded as ours");
  assert.ok(g._rules.has("foreign1") && g._rules.has("foreign2"), "the foreign rules are untouched");
  assert.deepEqual(res.conflicts, [], "they did not exist at plan time, so nothing is claimed as a conflict");
});

test("RECOVER3: a failed re-read after an uncertain create is never read as 'no rule'", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "rec3", nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("rec3"));
  let fetches = 0;
  g.autoModerationRules.fetch = async () => { fetches++; if (fetches === 1) return new Map(); throw new Error("503"); };
  g._failCode = 50099;

  const res = await A.ensureNativeDefaults(client, g, { extended: false });
  assert.deepEqual(res.recovered, [], "an unavailable rule list cannot prove a rule exists");
  assert.deepEqual(res.skipped, ["spam:api-error", "mentions:api-error"]);
  assert.equal(g._rules.size, 0, "nothing is claimed to exist either");
});

test("RECOVER4: a documented rejection is not chased with a speculative re-read", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "rec4", nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("rec4"));
  let fetches = 0;
  const realFetch = g.autoModerationRules.fetch.bind(g.autoModerationRules);
  g.autoModerationRules.fetch = async () => { fetches++; return realFetch(); };
  g._failCode = 50013; // missing permission: Discord created nothing

  const res = await A.ensureNativeDefaults(client, g, { extended: false });
  assert.equal(fetches, 1, "a permission rejection cannot have created anything, so the rules are read once");
  assert.equal(res.reason, "no-permission");
  assert.deepEqual(res.recovered, []);
});

// ============================================================
// Residual closure — exemption limits (issue 3)

test("EX5: a bypass user is reported, never silently over-exempted by role", async () => {
  const g = put(freshClient(), makeGuild("ex5"));
  g.roles.cache.set("vip", { id: "vip", permissions: { has: () => false } }); // a role the bypass user holds
  g.roles.cache.set("adminrole", { id: "adminrole", permissions: { has: (f) => f === Flags.ManageGuild } });
  const doc = new Automod({ guildId: "ex5", ignoredRoles: [], ignoredChannels: [], bypassUsers: ["u1"] });

  const plan = A.nativeExemptionPlan(doc, g);
  assert.deepEqual(plan.unrepresentableUsers, ["u1"], "the user exemption is reported, not dropped silently");
  assert.ok(!plan.exemptRoles.includes("vip"),
    "Baaz never exempts every holder of a bypass user's role — that would silently disable protection for others");
  assert.deepEqual(plan.exemptRoles, ["adminrole"], "only the documented policy is applied (Manage-Server roles + ignored roles)");
  assert.match(A.describeNativeExemptionGaps(doc, g), /1 user exemption\(s\)/);
});

test("EX6: the role cap is applied and reported accurately, admin roles included", async () => {
  const g = put(freshClient(), makeGuild("ex6"));
  for (let i = 0; i < 25; i++) g.roles.cache.set("a" + i, { id: "a" + i, permissions: { has: (f) => f === Flags.ManageGuild } });
  const doc = new Automod({ guildId: "ex6", ignoredRoles: [], ignoredChannels: [], bypassUsers: [] });

  const plan = A.nativeExemptionPlan(doc, g);
  assert.equal(plan.exemptRoles.length, 20, "Discord accepts at most 20 exempt roles");
  assert.equal(plan.droppedRoles, 5, "roles that could not be applied are counted, not hidden");
  assert.match(A.describeNativeExemptionGaps(doc, g), /5 role\(s\) beyond Discord's 20-role cap/);
});

test("EX7: the owner/admin exemption gap is reported from the real engine and engine policy", async () => {
  const g = put(freshClient(), makeGuild("ex7"));
  g.roles.cache.set("adminrole", { id: "adminrole", permissions: { has: (f) => f === Flags.ManageGuild } });
  const doc = new Automod({ guildId: "ex7", ignoredRoles: [], ignoredChannels: [], bypassUsers: [] });

  // Premise: the custom engine exempts anyone with Manage Server (which the guild
  // owner implicitly holds) and a plain member is not exempt.
  const member = (perms) => ({ permissions: { has: perms }, roles: { cache: new Map() } });
  assert.equal(A.exempt(doc, { guild: g, author: { id: "u1" }, channel: { id: "c1" }, member: member((f) => f === Flags.ManageGuild) }), true);
  assert.equal(A.exempt(doc, { guild: g, author: { id: "u2" }, channel: { id: "c1" }, member: member(() => false) }), false);

  // The owner is not a role, so native rules cannot exempt them unless they hold
  // an exempt role — reported when the bot can see the owner's roles.
  g.ownerId = "owner1";
  g.members.cache = new Map([["owner1", { id: "owner1", roles: { cache: new Map([["everyone", { id: "everyone" }]]) } }]]);
  assert.match(A.describeNativeExemptionGaps(doc, g), /server owner holds no exempt role/);

  g.members.cache.get("owner1").roles.cache.set("adminrole", { id: "adminrole" });
  assert.doesNotMatch(A.describeNativeExemptionGaps(doc, g), /server owner/, "an exempt owner is not a gap");

  g.members.cache = new Map();
  assert.doesNotMatch(A.describeNativeExemptionGaps(doc, g), /server owner/, "an uncached owner is unknown, never claimed");
});

test("EX8: an Administrator role is exempt from native rules, like the custom engine", async () => {
  const g = put(freshClient(), makeGuild("ex8"));
  // discord.js: PermissionsBitField#has() answers true for anything once the
  // ADMINISTRATOR bit is present, so an admin role satisfies has(ManageGuild).
  g.roles.cache.set("adm", { id: "adm", permissions: { has: () => true } });
  g.roles.cache.set("plain", { id: "plain", permissions: { has: () => false } });
  const doc = new Automod({ guildId: "ex8", ignoredRoles: [], ignoredChannels: [], bypassUsers: [] });

  const plan = A.nativeExemptionPlan(doc, g);
  assert.ok(plan.exemptRoles.includes("adm"), "administrators stay exempt, exactly like the custom engine");
  assert.ok(!plan.exemptRoles.includes("plain"), "an ordinary role is not exempted");
});

// ============================================================
// Residual closure — mention enforcement consistency (issue 4)

test("DET3: @everyone keeps the custom mention guard off while unrelated guards run", () => {
  const doc = new Automod({ enabled: true, events: { mentions: true, caps: true } });
  const mk = (everyone, content) => ({
    guild: { id: "d3" }, content, author: { id: "d3u" },
    mentions: { users: new Map(["1", "2", "3", "4", "5", "6"].map((u) => [u, {}])), roles: new Map(), everyone },
  });

  // The custom engine deliberately leaves @everyone/@here to antinuke — even with
  // six unique mentions, which is exactly where Discord's native MENTION_SPAM
  // rule (limit 5) would block. That difference is unavoidable: the native rule
  // cannot exclude the literal mass-mention, so it is the stricter of the two.
  assert.equal(A.detect(doc, mk(true, "@everyone raid now")), null);
  assert.equal(A.detect(doc, mk(false, "raid now"))?.event, "mentions");
  assert.equal(A.detect(doc, mk(true, "@everyone THIS IS ALL CAPS SHOUTING"))?.event, "caps",
    "an unrelated guard still fires on an @everyone message");
  assert.equal(A.MENTION_SPAM_METADATA.mentionTotalLimit, 5, "the verified native threshold is unchanged");
  assert.equal(A.MENTION_SPAM_METADATA.mentionRaidProtectionEnabled, true);
});

// ============================================================
// Residual closure — persistence error classification (issue 5)

test("PART2: a database save failure is classified as a persistence failure, never an API error", async () => {
  const client = freshClient();
  state.saveError = { message: "db down", name: "MongoServerError", code: 91 };
  try {
    state.doc = new Automod({ guildId: "part2", enabled: true, events: { words: false, mentions: true },
      words: [], nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
    const g = put(client, makeGuild("part2"));

    const res = await A.ensureNativeDefaults(client, g, { extended: false });
    assert.equal(res.created.length, 2, "the rules really were created on Discord");
    assert.equal(g._rules.size, 2, "partial success is preserved, not rolled back");
    assert.equal(res.persisted, false, "the opt-in was not recorded");
    assert.equal(res.persistError?.type, "persistence");
    assert.equal(res.persistError?.reason, "db-error", "a local database failure is not a Discord API error");
    assert.equal(res.persistError?.code, 91, "the driver code is preserved for diagnostics");
    assert.equal(res.persistError?.driver, "MongoServerError", "the driver error name is preserved");
    assert.equal(res.persistError?.message, "db down");

    const text = A.describeNativeProvision(res);
    assert.match(text, /could \*\*not\*\* be saved/);
    assert.match(text, /Created:/, "rules that already exist are still reported");
    assert.doesNotMatch(text, /Discord API/i, "a save failure is never described as a Discord API problem");
    assert.doesNotMatch(text, /rolled? ?back|reverted|undone/i, "no false rollback promise is made");
  } finally {
    state.saveError = null;
  }

  // A rule-API failure keeps its own classification, so the two cannot be mixed.
  state.doc = new Automod({ guildId: "part2b", enabled: true, events: { words: false, mentions: true },
    words: [], nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const g2 = put(client, makeGuild("part2b"));
  g2._failCode = 50099;
  const res2 = await A.ensureNativeDefaults(client, g2, { extended: false });
  assert.deepEqual(res2.errors.map((e) => e.reason), ["api-error", "api-error"],
    "a Discord rule failure is never classified as a persistence failure");
  assert.equal(res2.persistError, null, "no persistence failure occurred");
});

// ============================================================
// Residual closure — sync removal honesty

test("SYNCDEL1: a failed native rule removal is never reported as deleted", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "syncdel", enabled: true, events: { words: false, mentions: false },
    words: [], nativeRuleIds: {}, nativeWordsRuleId: "w1", nativeMentionsRuleId: "m1",
    ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("syncdel"));
  const w = addRule(g, { id: "w1", name: A.WORDS_RULE, creatorId: "bot1", triggerType: Trig.Keyword });
  addRule(g, { id: "m1", name: A.MENTIONS_RULE, creatorId: "bot1", triggerType: Trig.MentionSpam });
  w.delete = async () => { throw Object.assign(new Error("boom"), { code: 50099 }); };

  const res = await A.syncNativeRules(client, g);
  assert.equal(res.words, "skipped:api-error", "a removal that failed is never reported as deleted");
  assert.ok(g._rules.has("w1"), "the rule really is still on Discord");
  assert.equal(state.doc.nativeWordsRuleId, "w1", "a rule that still exists is not forgotten");
  assert.equal(res.mentions, "deleted", "a removal that really happened is reported as deleted");
  assert.ok(!g._rules.has("m1"));
  assert.equal(state.doc.nativeMentionsRuleId, null, "the removed rule's id is cleared");
  assert.match(A.describeNativeSync(res), /incomplete/i, "the failed removal is surfaced to the user");
});

// ============================================================
// Residual closure — the offline-durability promise in the reply

test("PROV2: 'native on' promises offline logging only with a usable log channel", async () => {
  state.saveError = null;

  state.doc = new Automod({ guildId: "prov2a", nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [], logChannelId: null });
  const client = freshClient();
  const gA = put(client, makeGuild("prov2a"));
  const noChannel = await runAutomodReply(client, gA, ["native", "on"]);
  assert.match(noChannel.description || "", /set an automod log channel/i,
    "without a channel the reply does not promise Discord-side logging");

  state.doc = new Automod({ guildId: "prov2b", nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [], logChannelId: "logch" });
  const gB = put(client, makeGuild("prov2b"));
  gB.channels.cache.set("logch", { id: "logch", isTextBased: () => true });
  const withChannel = await runAutomodReply(client, gB, ["native", "on"]);
  assert.match(withChannel.description || "", /even while I am offline/i,
    "with a usable channel the reply promises Discord-side durable logging");
  for (const rule of gB._rules.values()) {
    assert.equal(rule.body.actions.length, 2, "the rules really do carry the durable alert");
    assert.equal(rule.body.actions[1].metadata.channel_id, "logch", "and the serialized alert carries the resolved log channel id");
  }

  // A configured but unresolvable channel cannot receive an alert, so the reply
  // must not promise offline logging either.
  state.doc = new Automod({ guildId: "prov2c", nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [], logChannelId: "gone" });
  const gC = put(client, makeGuild("prov2c"));
  const staleChannel = await runAutomodReply(client, gC, ["native", "on"]);
  assert.match(staleChannel.description || "", /set an automod log channel/i,
    "a deleted log channel removes the offline-logging promise");
  for (const rule of gC._rules.values()) {
    assert.deepEqual(rule.payload.actions.map((a) => a.type), [1], "and no broken alert is attached");
  }
});

// ============================================================
// Residual closure — a failed edit must never become a duplicate rule

test("DUPE1: a failed edit never creates a second rule for the same guard", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "dupe1", enabled: true, events: { words: true, mentions: true },
    words: ["badword"], nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("dupe1"));

  // Create the rules through the real sync path, then make every Words edit fail.
  await A.syncNativeRules(client, g);
  const words = [...g._rules.values()].find((r) => r.name === A.WORDS_RULE);
  assert.ok(words, "the Words rule exists");
  const before = g._rules.size;
  words.edit = async () => { throw Object.assign(new Error("boom"), { code: 50099 }); };

  const res = await A.syncNativeRules(client, g);
  assert.equal(res.words, "skipped:api-error", "the failed edit is reported");
  assert.equal(g._rules.size, before, "no second Words rule was created");
  assert.equal([...g._rules.values()].filter((r) => r.name === A.WORDS_RULE).length, 1, "exactly one Words rule");

  // A rule that really vanished between the fetch and the edit is recreated.
  state.doc = new Automod({ guildId: "dupe1b", enabled: true, events: { words: true, mentions: false },
    words: ["badword"], nativeRuleIds: {}, nativeWordsRuleId: "gw", ignoredRoles: [], ignoredChannels: [] });
  const gGone = put(client, makeGuild("dupe1b"));
  const gone = addRule(gGone, { id: "gw", name: A.WORDS_RULE, creatorId: "bot1", triggerType: Trig.Keyword });
  gone.edit = async () => {
    gGone._rules.delete("gw");
    throw Object.assign(new Error("Unknown AutoModerationRule"), { code: 10008 });
  };

  const res2 = await A.syncNativeRules(client, gGone);
  assert.equal(res2.words, "live", "a rule that vanished mid-edit is recreated");
  assert.equal([...gGone._rules.values()].filter((r) => r.name === A.WORDS_RULE).length, 1, "exactly one Words rule again");
});

// ============================================================
// F1 — an incident is never suppressed on bookkeeping alone

test("F1a: a cold-cache Baaz rule with BLOCK only is logged, not silently dropped", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "f1a", logChannelId: "f1ach", nativeRuleIds: { spam: "s1" } });
  const sent = [];
  const g = makeGuild("f1a");
  g.channels.cache.set("f1ach", { id: "f1ach", isTextBased: () => true, send: async (p) => { sent.push(p); } });
  // Owned by Baaz and recorded — but it carries BLOCK only, so Discord posted no
  // alert and suppressing the entry here would lose the incident entirely.
  addRule(g, { id: "s1", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam, actions: [{ type: 1 }] });
  g.autoModerationRules.cache.clear(); // cold client cache; the rule is still on Discord

  const listeners = await registerNativeLog();
  await listeners.autoModerationActionExecution(nativeExec(g, 1, "s1", { matchedContent: "buy now" }));

  assert.equal(sent.length, 1, "a recorded id plus a log channel is NOT proof of an alert");
  assert.equal(sent[0].embeds[0].data.title, "Automod — native");
});

test("F1b: a cold-cache rule that really carries the alert is not duplicated", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "f1b", logChannelId: "f1bch", nativeRuleIds: { spam: "s2" } });
  const sent = [];
  const g = makeGuild("f1b");
  g.channels.cache.set("f1bch", { id: "f1bch", isTextBased: () => true, send: async (p) => { sent.push(p); } });
  addRule(g, { id: "s2", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam,
    actions: [{ type: 1 }, { type: 2, metadata: { channelId: "f1bch" } }] });
  g.autoModerationRules.cache.clear();

  const listeners = await registerNativeLog();
  // The BLOCK execution of an incident Discord alerted must not add a second line.
  await listeners.autoModerationActionExecution(nativeExec(g, 1, "s2"));
  assert.equal(sent.length, 0, "the fetched rule proves Discord already logged it");
  // The alert execution of the same incident is the alert itself, not an incident.
  await listeners.autoModerationActionExecution(nativeExec(g, 2, "s2", { alertSystemMessageId: "al" }));
  assert.equal(sent.length, 0, "an alert-only execution never becomes a second entry");
});

test("F1c: an unverifiable cold-cache rule fails open instead of losing the entry", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "f1c", logChannelId: "f1cch", nativeRuleIds: { spam: "s3" } });
  const sent = [];
  const g = makeGuild("f1c");
  g.channels.cache.set("f1cch", { id: "f1cch", isTextBased: () => true, send: async (p) => { sent.push(p); } });
  const listeners = await registerNativeLog();

  // A failed re-fetch must not be read as "Discord already logged it".
  g.autoModerationRules.fetch = async () => { throw new Error("503"); };
  await listeners.autoModerationActionExecution(nativeExec(g, 1, "s3"));
  assert.equal(sent.length, 1, "a failed rule fetch logs the incident instead of dropping it");

  // A rule that no longer exists (Unknown Rule) is logged too, and never throws.
  g.autoModerationRules.fetch = async () => { throw Object.assign(new Error("Unknown AutoModerationRule"), { code: 10055 }); };
  await listeners.autoModerationActionExecution(nativeExec(g, 1, "s4"));
  assert.equal(sent.length, 2, "an unknown rule is logged, never treated as already alerted");
});

test("LCHAN1: the log channel resolves through fetch(), and a fetch failure logs nothing", async () => {
  state.saveError = null;
  const listeners = await registerNativeLog();
  const sent = [];

  // Missing from the client channel cache, but reachable through channels.fetch().
  state.doc = new Automod({ guildId: "lchan1", logChannelId: "remote1" });
  const g = makeGuild("lchan1");
  g._remoteChannels.set("remote1", { id: "remote1", isTextBased: () => true, send: async (p) => { sent.push(p); } });
  addRule(g, { id: "fr1", name: "Other Bot Rule", creatorId: "other", triggerType: Trig.Keyword, actions: [{ type: 1 }] });
  await listeners.autoModerationActionExecution(nativeExec(g, 1, "fr1"));
  assert.equal(sent.length, 1, "a channel only reachable through fetch() still receives the entry");

  // A channel that cannot be fetched at all: no entry, and no thrown error.
  state.doc = new Automod({ guildId: "lchan2", logChannelId: "gone" });
  const g2 = makeGuild("lchan2");
  addRule(g2, { id: "fr2", name: "Other Bot Rule", creatorId: "other", triggerType: Trig.Keyword, actions: [{ type: 1 }] });
  await listeners.autoModerationActionExecution(nativeExec(g2, 1, "fr2"));
  assert.equal(sent.length, 1, "an unresolvable log channel produces no entry and no error");
});

// ============================================================
// lock release after a rejection

test("LOCK3: a rejected operation releases the lock for the next one", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "lock3", nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("lock3"));
  // The first capability check throws, so the whole wrapped operation rejects.
  let hasCalls = 0;
  g.members.me.permissions.has = (f) => {
    hasCalls++;
    if (hasCalls === 1) throw new Error("boom");
    return f === Flags.ManageGuild;
  };

  const order = [];
  const first = A.ensureNativeDefaults(client, g)
    .then(() => order.push("first-resolved"), () => order.push("first-rejected"));
  const second = A.ensureNativeDefaults(client, g)
    .then((r) => { order.push("second-resolved"); return r; });

  const guard = new Promise((_, reject) => {
    const t = setTimeout(() => reject(new Error("the lock never released after a rejection")), 3000);
    if (typeof t.unref === "function") t.unref();
  });
  await first;
  const res = await Promise.race([second, guard]);

  assert.deepEqual(order, ["first-rejected", "second-resolved"],
    "the next operation runs, and only after the rejected one settled");
  assert.equal(res.ok, true, "the second operation is not failed by the first");
  assert.equal(g._rules.size, 2, "and it provisions normally");
});

// ============================================================
// F2 — incomplete cleanup never forgets a surviving rule

test("F2a: a failed removal keeps the surviving rule ids recorded", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "f2a", nativeRuleIds: { spam: "sp1" }, nativeWordsRuleId: "w1",
    ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("f2a"));
  const rule = addRule(g, { id: "sp1", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam });
  rule.delete = async () => { throw Object.assign(new Error("boom"), { code: 50013 }); };

  const res = await A.deleteNativeDefaults(client, g);

  assert.equal(res.deleted.length, 0);
  assert.equal(res.deletionErrors.length, 1, "the removal really failed");
  assert.equal(res.persisted, true, "the opt-out itself is still recorded");
  assert.ok(g._rules.has("sp1"), "the rule really is still on Discord");
  assert.equal(state.doc.nativeRuleIds.spam, "sp1", "a rule that still exists must not be forgotten");
  assert.equal(state.doc.nativeWordsRuleId, "w1", "an unverified target is not forgotten either");
});

test("F2b: a failed rule fetch keeps the ids, because cleanup is unconfirmed", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "f2b", nativeRuleIds: { spam: "sp2" }, nativeWordsRuleId: "w2",
    ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("f2b"));
  g.autoModerationRules.fetch = async () => { throw new Error("down"); };

  const res = await A.deleteNativeDefaults(client, g);

  assert.equal(res.reason, "fetch-failed");
  assert.equal(res.fetchFailed, true);
  assert.equal(res.persisted, true);
  assert.equal(state.doc.nativeRuleIds.spam, "sp2", "nothing was even attempted, so nothing is forgotten");
  assert.equal(state.doc.nativeWordsRuleId, "w2");
});

test("F2c: confirmed complete cleanup still clears the recorded ids", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "f2c", nativeRuleIds: { spam: "sp3" }, nativeWordsRuleId: "w3",
    nativeMentionsRuleId: "m3", ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("f2c"));
  addRule(g, { id: "sp3", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam });
  addRule(g, { id: "w3", name: A.WORDS_RULE, creatorId: "bot1", triggerType: Trig.Keyword });

  const res = await A.deleteNativeDefaults(client, g);

  assert.equal(res.deletionErrors.length, 0);
  assert.equal(res.persisted, true);
  assert.equal(g._rules.size, 0, "every owned rule really is gone");
  assert.deepEqual(state.doc.nativeRuleIds, {}, "the ids are cleared only once nothing survives");
  assert.equal(state.doc.nativeWordsRuleId, null);
  assert.equal(state.doc.nativeMentionsRuleId, null);
});

test("F2d: bare disable keeps the ids on a failed removal and clears them on success", async () => {
  state.saveError = null;
  const client = freshClient();

  // Failed removal: the rule survives, so it must stay recorded.
  state.doc = new Automod({ guildId: "f2d1", nativeRuleIds: { spam: "sp4" }, nativeWordsRuleId: "w4",
    ignoredRoles: [], ignoredChannels: [] });
  const g1 = put(client, makeGuild("f2d1"));
  const r1 = addRule(g1, { id: "sp4", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam });
  r1.delete = async () => { throw Object.assign(new Error("boom"), { code: 50013 }); };

  const failed = await runAutomod(client, g1, ["disable"]);
  assert.match(failed, /Could not remove 1 rule\(s\)/i, "the failed removal is reported");
  assert.doesNotMatch(failed, /No native rules were present/i, "a failed removal must not read as 'no rules present'");
  assert.ok(g1._rules.has("sp4"));
  assert.equal(state.doc.nativeRuleIds.spam, "sp4", "the command must not forget a rule it could not remove");
  assert.equal(state.doc.nativeWordsRuleId, "w4");

  // Complete cleanup: nothing survives, so the ids are cleared.
  state.doc = new Automod({ guildId: "f2d2", nativeRuleIds: { spam: "sp5" }, nativeWordsRuleId: "w5",
    ignoredRoles: [], ignoredChannels: [] });
  const g2 = put(client, makeGuild("f2d2"));
  addRule(g2, { id: "sp5", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam });
  addRule(g2, { id: "w5", name: A.WORDS_RULE, creatorId: "bot1", triggerType: Trig.Keyword });

  await runAutomod(client, g2, ["disable"]);
  assert.equal(g2._rules.size, 0);
  assert.deepEqual(state.doc.nativeRuleIds, {}, "confirmed cleanup clears the ids");
  assert.equal(state.doc.nativeWordsRuleId, null);
});

// ============================================================
// F3 — a database failure is never reported as an API failure

test("F3a: a database read failure is classified as a persistence failure", async () => {
  state.saveError = null;
  const client = freshClient();
  const g = put(client, makeGuild("f3a"));
  const origFindOne = Automod.findOne;
  Automod.findOne = () => { throw Object.assign(new Error("db down"), { name: "MongoServerError" }); };
  try {
    const res = await A.ensureNativeDefaults(client, g);
    assert.equal(res.reason, "db-error");
    assert.equal(res.errors.length, 1);
    assert.equal(res.errors[0].type, "persistence", "a DB read is not an API error");
    assert.equal(res.errors[0].reason, "db-error");
    assert.equal(res.errors[0].driver, "MongoServerError", "the driver name is preserved");
    assert.equal(g._rules.size, 0, "nothing is created when the config cannot be read");
  } finally {
    Automod.findOne = origFindOne;
  }
});

test("F3b: a database failure while loading the config is a persistence failure", async () => {
  state.doc = null;
  state.saveError = null;
  const client = freshClient();
  const g = put(client, makeGuild("f3b"));
  // getOrCreate() only rejects when the model layer throws synchronously (an async
  // save rejection is swallowed inside it), so model that directly to reach the
  // ensureNativeDefaults catch for a failed config load.
  const origSave = Automod.prototype.save;
  Automod.prototype.save = function () { throw Object.assign(new Error("db down"), { name: "MongoServerError" }); };
  try {
    const res = await A.ensureNativeDefaults(client, g);
    const dbErrors = res.errors.filter((e) => e.reason === "db-error");
    assert.ok(dbErrors.length >= 1, "the failed config load is reported");
    assert.equal(dbErrors[0].type, "persistence", "it is a persistence failure, not an API failure");
    assert.equal(dbErrors[0].driver, "MongoServerError", "the driver name is preserved");
    assert.ok(res.errors.every((e) => e.reason !== "api-error"),
      "a database failure is never labelled api-error");
    assert.equal(res.persisted, false);
  } finally {
    Automod.prototype.save = origSave;
  }
});

test("F3c: a real Discord rule-API failure stays an API error", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "f3c", nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("f3c"));
  g._failCode = 50099; // unknown create outcome -> api-error

  const res = await A.ensureNativeDefaults(client, g);

  assert.deepEqual(res.skipped, ["spam:api-error", "mentions:api-error"]);
  assert.ok(res.errors.every((e) => e.reason === "api-error" && e.type !== "persistence"),
    "rule-API failures are never described as persistence failures");
});

// ============================================================
// Sanitized native-rule failure diagnostics
// ============================================================

// A synthetic discord.js DiscordAPIError shape. Never a real request, token or
// secret — just enough structure to exercise the sanitizer.
function fakeDiscordError({ code = 50035, status = 400, name = "DiscordAPIError", message = "Invalid Form Body", rawError, requestBody } = {}) {
  const err = new Error(message);
  err.code = code;
  err.status = status;
  err.name = name;
  if (rawError !== undefined) err.rawError = rawError;
  if (requestBody !== undefined) err.requestBody = requestBody;
  return err;
}
function throwOnCreate(g, err) {
  g.autoModerationRules.create = async () => { throw err; };
}

test("DIAG1: a 50035 rejection surfaces the sanitized field-validation detail", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "diag1", nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("diag1"));
  throwOnCreate(g, fakeDiscordError({
    rawError: {
      code: 50035, message: "Invalid Form Body",
      errors: {
        trigger_metadata: { presets: { "0": { _errors: [{ code: "BASE_TYPE_CHOICES", message: "Value must be one of the choices." }] } } },
        exempt_roles: { "0": { _errors: [{ code: "BASE_TYPE_INVALID", message: "Invalid snowflake." }] } },
      },
    },
  }));

  const res = await A.ensureNativeDefaults(client, g, { extended: true, force: true });

  assert.deepEqual(res.skipped, ["spam:invalid-payload", "mentions:invalid-payload", "profanity:invalid-payload"]);
  assert.equal(res.errors.length, 3);
  assert.ok(res.errors.every((e) => e.code === 50035 && e.status === 400 && e.name === "DiscordAPIError"));
  const flat = res.errors[0].fieldErrors;
  assert.ok(flat.some((f) => f.path === "trigger_metadata.presets.0" && /one of the choices/.test(f.message)));
  assert.ok(flat.some((f) => f.path === "exempt_roles.0" && /Invalid snowflake/.test(f.message)));

  const text = A.describeNativeProvision(res);
  assert.match(text, /Skipped: spam:invalid-payload/, "the existing skipped summary is preserved");
  assert.match(text, /Failed:/, "the diagnostic is shown even when skipped is non-empty");
  assert.match(text, /`spam`: code `50035`, HTTP `400`/);
  assert.match(text, /`trigger_metadata\.presets\.0`: Value must be one of the choices\./);
  assert.match(text, /`exempt_roles\.0`: Invalid snowflake\./);
});

test("DIAG2: an error without rawError.errors still reports code/status and never throws", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "diag2", nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("diag2"));
  throwOnCreate(g, fakeDiscordError({ code: 50035, status: 400 }));

  const res = await A.ensureNativeDefaults(client, g, { extended: false });
  assert.deepEqual(res.errors[0].fieldErrors, [], "no validation map -> empty, never invented");

  const text = A.describeNativeProvision(res);
  assert.match(text, /`spam`: code `50035`, HTTP `400`/);
  assert.doesNotMatch(text, /—/, "no phantom field detail is appended");
});

test("DIAG3: malformed or unexpected validation shapes never throw and add nothing", async () => {
  const cyc = {};
  cyc.self = cyc; // must not recurse forever (the depth cap stops it)
  const cases = [
    fakeDiscordError({ rawError: { errors: "not-an-object" } }),
    fakeDiscordError({ rawError: { errors: { a: "string", b: 42, c: null } } }),
    fakeDiscordError({ rawError: { errors: { list: { _errors: "not-an-array" } } } }),
    fakeDiscordError({ rawError: null }),
    fakeDiscordError({ rawError: { errors: cyc } }),
  ];
  for (let i = 0; i < cases.length; i++) {
    state.doc = new Automod({ guildId: "diag3-" + i, nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
    const client = freshClient();
    const g = put(client, makeGuild("diag3-" + i));
    throwOnCreate(g, cases[i]);
    const res = await A.ensureNativeDefaults(client, g, { extended: false });
    assert.deepEqual(res.errors[0].fieldErrors, [], "unusable shapes yield no field entries");
    assert.doesNotMatch(A.describeNativeProvision(res), /undefined|\[object Object\]/, "no internals leak");
  }

  // A non-object throw is still classified, and still never rendered as internals.
  state.doc = new Automod({ guildId: "diag3-str", nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("diag3-str"));
  g.autoModerationRules.create = async () => { throw "boom-string"; };
  const res = await A.ensureNativeDefaults(client, g, { extended: false });
  assert.ok(res.errors.every((e) => e.reason === "api-error"));
  assert.doesNotMatch(A.describeNativeProvision(res), /undefined|\[object Object\]/);
});

test("DIAG5: mixed errors/skipped still show diagnostics; output is capped and sanitized", async () => {
  const longMessage = "x".repeat(400);
  const many = {};
  for (let i = 0; i < 8; i++) {
    many["field" + i] = { _errors: [{ code: "C" + i, message: i === 0 ? longMessage : "msg" + i }] };
  }

  // (a) formatter-level: `errors` and `skipped` together still render a diagnostic.
  const text = A.describeNativeProvision({
    ok: true, capable: true, created: [], skipped: ["spam:invalid-payload"],
    errors: [{ rule: "Baaz · Spam", reason: "invalid-payload", code: 50035, status: 400,
      fieldErrors: [{ path: "exempt_roles.0", message: "Invalid snowflake." }] }],
  });
  assert.match(text, /Skipped: spam:invalid-payload/, "existing skipped output is preserved");
  assert.match(text, /Failed:/);
  assert.match(text, /`exempt_roles\.0`: Invalid snowflake\./);

  // (b) capping, truncation and sanitization through the real classifier.
  state.doc = new Automod({ guildId: "diag5", nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("diag5"));
  throwOnCreate(g, fakeDiscordError({
    rawError: { errors: many },
    requestBody: { json: { words: ["zzyzx-blacklist-secret"] }, headers: { Authorization: "Bearer topsecret" } },
  }));
  const res = await A.ensureNativeDefaults(client, g, { extended: false });
  assert.equal(res.errors[0].fieldErrors.length, 5, "validation entries are capped");
  assert.ok(res.errors[0].fieldErrors.every((f) => f.message.length <= 120), "messages are truncated");

  const out = A.describeNativeProvision(res);
  assert.ok(!out.includes("zzyzx-blacklist-secret"), "request body content is never exposed");
  assert.ok(!out.includes("topsecret"), "authorization is never exposed");
  assert.ok(!/requestBody|Authorization|rawError/.test(out), "no internal field names leak");
});

test("DIAG6: an API rejection stays distinguishable from a persistence failure", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "diag6a", nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("diag6a"));
  throwOnCreate(g, fakeDiscordError({ code: 50035, status: 400 }));
  const api = await A.ensureNativeDefaults(client, g, { extended: false });
  assert.ok(api.errors.every((e) => e.reason === "invalid-payload" && e.type !== "persistence"));
  assert.equal(api.persistError, null);

  state.doc = new Automod({ guildId: "diag6b", enabled: true, nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const g2 = put(client, makeGuild("diag6b"));
  state.saveError = { message: "db down", name: "MongoServerError", code: 91 };
  try {
    const p = await A.ensureNativeDefaults(client, g2, { extended: false });
    assert.equal(p.persistError?.type, "persistence");
    assert.equal(p.persistError?.reason, "db-error");
    assert.notEqual(p.persistError?.reason, "invalid-payload");
    const text = A.describeNativeProvision(p);
    assert.match(text, /could \*\*not\*\* be saved/);
    assert.doesNotMatch(text, /Failed:/, "a persistence failure is not an API diagnostic");
  } finally {
    state.saveError = null;
  }
});

test("DIAG7: the native on reply shows the sanitized rejection, not just invalid-payload", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "diag7", enabled: true, nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] });
  const client = freshClient();
  const g = put(client, makeGuild("diag7"));
  throwOnCreate(g, fakeDiscordError({
    rawError: { errors: { actions: { "0": { _errors: [{ code: "BASE_TYPE_REQUIRED", message: "This field is required" }] } } } },
  }));

  const description = await runAutomod(client, g, ["native", "on"]);
  assert.match(description, /Skipped: spam:invalid-payload/);
  assert.match(description, /Failed:/);
  assert.match(description, /`spam`: code `50035`, HTTP `400`/);
  assert.match(description, /`actions\.0`: This field is required/);
});

// ============================================================
// Native AutoMod alert-action payload (Discord 50035 channel_id regression)
// ============================================================

test("ALERT1: the create payload uses discord.js's supported metadata.channel input", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "alert1", nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [], logChannelId: "alertch" });
  const client = freshClient();
  const g = put(client, makeGuild("alert1"));
  g.channels.cache.set("alertch", { id: "alertch", isTextBased: () => true });

  const res = await A.ensureNativeDefaults(client, g, { extended: true, force: true });
  assert.equal(res.created.length, 3, "spam, mentions and profanity are created");

  for (const rule of g._rules.values()) {
    assert.equal(rule.payload.actions[1].type, 2, `${rule.name} carries the alert action`);
    assert.equal(rule.payload.actions[1].metadata.channel, "alertch",
      `${rule.name} passes the log channel under the supported \`channel\` key`);
    assert.equal(rule.payload.actions[1].metadata.channelId, undefined,
      `${rule.name} must not use the write-ignored \`channelId\` key`);
  }
});

test("ALERT2: the serialized REST body contains the required alert channel_id for all three rules", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "alert2", nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [], logChannelId: "alertch" });
  const client = freshClient();
  const g = put(client, makeGuild("alert2"));
  g.channels.cache.set("alertch", { id: "alertch", isTextBased: () => true });

  await A.ensureNativeDefaults(client, g, { extended: true, force: true });

  const byName = new Map([...g._rules.values()].map((r) => [r.name, r]));
  for (const name of ["Baaz · Spam", A.MENTIONS_RULE, "Baaz · Profanity"]) {
    const rule = byName.get(name);
    assert.ok(rule, `${name} exists`);
    assert.equal(rule.body.actions[0].type, 1, `${name} keeps the block action`);
    assert.equal(rule.body.actions[1].type, 2, `${name} keeps the alert action`);
    assert.equal(rule.body.actions[1].metadata.channel_id, "alertch",
      `${name} serializes the alert channel_id Discord requires`);
    // Survives the exact JSON the REST layer sends (an undefined value would vanish).
    const wire = JSON.parse(JSON.stringify(rule.body));
    assert.equal(wire.actions[1].metadata.channel_id, "alertch",
      `${name} keeps channel_id through JSON serialization`);
  }
});

test("ALERT3: a missing or stale log channel yields a block-only rule and no malformed request", async () => {
  state.saveError = null;

  // (a) No channel configured at all.
  state.doc = new Automod({ guildId: "alert3a", nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [], logChannelId: null });
  const client = freshClient();
  const gA = put(client, makeGuild("alert3a"));
  const resA = await A.ensureNativeDefaults(client, gA, { extended: true, force: true });
  assert.equal(resA.created.length, 3, "provisioning still succeeds without a log channel");
  for (const rule of gA._rules.values()) {
    assert.deepEqual(rule.body.actions.map((a) => a.type), [1], `${rule.name} serializes block only`);
  }

  // (b) A configured channel that no longer resolves must not be attached.
  state.doc = new Automod({ guildId: "alert3b", nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [], logChannelId: "deleted-channel" });
  const gB = put(client, makeGuild("alert3b"));
  gB.channels.cache.set("other", { id: "other", isTextBased: () => true });
  const resB = await A.ensureNativeDefaults(client, gB, { extended: true, force: true });
  assert.equal(resB.created.length, 3, "provisioning still succeeds with a stale channel id");
  for (const rule of gB._rules.values()) {
    assert.equal(rule.body.actions.find((a) => a.type === 2), undefined,
      `${rule.name} attaches no unusable alert action`);
    assert.ok(rule.body.actions.every((a) => a.metadata.channel_id === undefined),
      `${rule.name} serializes no alert channel_id without a usable channel`);
  }
});

test("ALERT4: Spam, Mention Spam and Profanity share the fix and keep their trigger settings", async () => {
  state.saveError = null;
  state.doc = new Automod({ guildId: "alert4", nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [], logChannelId: "alertch" });
  const client = freshClient();
  const g = put(client, makeGuild("alert4"));
  g.channels.cache.set("alertch", { id: "alertch", isTextBased: () => true });

  await A.ensureNativeDefaults(client, g, { extended: true, force: true });
  const byName = new Map([...g._rules.values()].map((r) => [r.name, r]));
  const spam = byName.get("Baaz · Spam");
  const mentions = byName.get(A.MENTIONS_RULE);
  const profanity = byName.get("Baaz · Profanity");

  assert.equal(spam.triggerType, Trig.Spam);
  assert.equal(mentions.triggerType, Trig.MentionSpam);
  assert.equal(profanity.triggerType, Trig.KeywordPreset);
  assert.deepEqual(mentions.payload.triggerMetadata, A.MENTION_SPAM_METADATA, "mention settings preserved");
  assert.deepEqual(profanity.payload.triggerMetadata, { presets: [1] }, "profanity preset preserved");
  assert.equal(profanity.payload.actions[0].metadata.customMessage, "Please keep the language clean here.", "custom block message preserved");
  assert.equal(profanity.body.actions[0].metadata.custom_message, "Please keep the language clean here.", "custom message survives serialization");

  for (const rule of [spam, mentions, profanity]) {
    assert.equal(rule.payload.actions[1].metadata.channel, "alertch", `${rule.name} shares the corrected input shape`);
    assert.equal(rule.body.actions[1].metadata.channel_id, "alertch", `${rule.name} shares the corrected serialization`);
  }
});
