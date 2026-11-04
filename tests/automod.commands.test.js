// Focused offline tests for the P3 AutoMod usability redesign:
//   - prefix routing for the friendly aliases (`settings`, `whitelist`, `wlshow`, `manage`)
//   - the new `blword` word-blacklist family
//   - native-vs-custom separation (the word blacklist never touches native rules)
//   - guild isolation, input validation and honest save failures
//   - the redesigned `/automod <enable|disable|config>` slash surface
//
// Reuses the proven guild/model harness from automod.native.test.js so the real
// command + utility code runs; no live Discord/DB is touched.
// Run: node --test tests/automod.commands.test.js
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

// ---------------- model stub (per-guild documents) ----------------
const state = { docs: new Map(), saveError: null };
function Automod(data) { Object.assign(this, data); }
Automod.prototype.save = async function () {
  if (state.saveError) throw Object.assign(new Error(state.saveError.message || "save failed"),
    state.saveError.code ? { code: state.saveError.code } : {});
  state.docs.set(this.guildId, this);
  return this;
};
Automod.findOne = function (q) {
  const doc = state.docs.get(q.guildId) || null;
  const p = Promise.resolve(doc);
  p.lean = () => Promise.resolve(doc);
  return p;
};
Automod.findOneAndUpdate = async function (q, update, opts) {
  const doc = state.docs.get(q.guildId) || new Automod({ guildId: q.guildId });
  Object.assign(doc, update.$set || update);
  if (opts?.upsert) state.docs.set(q.guildId, doc);
  return doc;
};
Automod.deleteOne = async (q) => { state.docs.delete(q.guildId); return { deletedCount: 1 }; };
Automod.EVENTS = ["spam", "caps", "links", "invites", "mentions", "emoji", "words"];
Automod.PUNISHMENTS = ["mute", "kick", "ban", "delete"];

// ---------------- module interception (before requires) ----------------
const origLoad = Module._load;
Module._load = function (request) {
  if (request === "discord.js") return discordMock;
  if (request.includes("AutomodSchema")) return Automod;
  if (request.includes("moderation")) return { dmTarget: async () => {} };
  if (request.includes("designerConsole")) return { debug() {}, ok() {}, phase() {} };
  return origLoad.apply(this, arguments);
};

const A = require(path.join(__dirname, "..", "src", "utils", "automod.js"));
const automod = require(path.join(__dirname, "..", "src", "commands", "Automod", "automod.js"));
const blword = require(path.join(__dirname, "..", "src", "commands", "Automod", "blword.js"));

// ---------------- guild / client harness (mirrors automod.native.test.js) ----------------
let counter = 0;
function makeGuild(id, { cacheMe = true, meHasManage = true } = {}) {
  const member = { permissions: { has: (f) => meHasManage && f === Flags.ManageGuild } };
  const g = {
    id, name: "Guild " + id,
    roles: { cache: new Map() },
    channels: {
      cache: new Map(),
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
  g._cache.set(id, rule);
  return rule;
}
function freshClient() {
  return { color: "#ff0000", user: { id: "bot1" }, guilds: { cache: new Map() }, application: { flags: { bitfield: 0 }, fetch: async () => {} } };
}
function put(client, g) { client.guilds.cache.set(g.id, g); return g; }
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

// Drives the real prefix command and returns the last reply embed data.
async function runCmd(client, guild, args, overrides = {}) {
  const replies = [];
  const message = {
    guild,
    channel: { id: "c1", name: "general" },
    author: { id: "admin1", tag: "admin#0001" },
    mentions: { channels: { first: () => null }, roles: { first: () => null }, users: { first: () => null } },
    reply: async (payload) => { replies.push(payload); return payload; },
    ...overrides,
  };
  await automod.run(client, message, args, "!");
  const last = replies[replies.length - 1];
  return last?.embeds?.[0]?.data ?? {};
}
async function runBlword(client, guild, args) {
  const replies = [];
  const message = {
    guild,
    channel: { id: "c1" },
    author: { id: "admin1", tag: "admin#0001" },
    reply: async (payload) => { replies.push(payload); return payload; },
  };
  await blword.run(client, message, args, "!");
  const last = replies[replies.length - 1];
  return last?.embeds?.[0]?.data ?? {};
}
function makeInteraction(guild, sub) {
  const interaction = {
    guild,
    channel: { id: "c1", name: "general" },
    user: { id: "admin1", tag: "admin#0001" },
    member: { id: "admin1" },
    deferred: false,
    edited: [],
    options: { getSubcommand: () => sub },
    deferReply: async () => { interaction.deferred = true; },
    editReply: async (payload) => { interaction.edited.push(payload); return payload; },
  };
  return interaction;
}
function docData(guildId) { return state.docs.get(guildId); }

// ============================================================
// Prefix routing — friendly aliases

test("P3: `automod settings` shows the status panel", async () => {
  state.saveError = null;
  state.docs = new Map();
  state.docs.set("s1", new Automod({ guildId: "s1", enabled: true, events: {}, nativeRuleIds: {} }));
  const client = freshClient();
  const g = put(client, makeGuild("s1"));

  const data = await runCmd(client, g, ["settings"]);
  assert.equal(data.title, "Automod — enabled");
});

test("P3: `automod manage` shows the management hub without changing state", async () => {
  state.saveError = null;
  state.docs = new Map();
  const client = freshClient();
  const g = put(client, makeGuild("m1"));

  const data = await runCmd(client, g, ["manage"]);
  assert.equal(data.title, "Automod — manage");
  assert.ok((data.fields || []).some((f) => /blword/.test(f.value)), "the hub points at the blword family");
  assert.equal(state.docs.size, 0, "manage is read-only and persists nothing");
});

test("P3: `automod wlshow` and `automod whitelist` show the exemption list", async () => {
  state.saveError = null;
  state.docs = new Map();
  state.docs.set("w1", new Automod({ guildId: "w1", ignoredRoles: ["r1"], ignoredChannels: ["c1"], bypassUsers: [] }));
  const client = freshClient();
  const g = put(client, makeGuild("w1"));

  for (const args of [["wlshow"], ["whitelist"]]) {
    const data = await runCmd(client, g, args);
    assert.equal(data.title, "Automod exemptions", `args: ${args.join(" ")}`);
    assert.ok((data.fields || []).some((f) => f.value.includes("<@&r1>")), "configured role is listed");
  }
});

test("P3: `automod whitelist add|remove` edits the exemptions like `ignore`", async () => {
  state.saveError = null;
  state.docs = new Map();
  state.docs.set("w2", new Automod({ guildId: "w2", ignoredRoles: [], ignoredChannels: [], bypassUsers: [], nativeRuleIds: {} }));
  const client = freshClient();
  const g = put(client, makeGuild("w2"));
  const withRole = { mentions: { channels: { first: () => null }, roles: { first: () => ({ id: "role9" }) }, users: { first: () => null } } };

  await runCmd(client, g, ["whitelist", "add"], withRole);
  assert.ok(docData("w2").ignoredRoles.includes("role9"), "role exemption added");

  await runCmd(client, g, ["whitelist", "remove"], withRole);
  assert.ok(!docData("w2").ignoredRoles.includes("role9"), "role exemption removed");
});

// ============================================================
// blword family

test("P3: `blword` and `blword guide` show the guide", async () => {
  const client = freshClient();
  const g = put(client, makeGuild("b-guide"));
  state.docs = new Map();

  for (const args of [[], ["guide"]]) {
    const data = await runBlword(client, g, args);
    assert.match(data.title, /Word blacklist/);
  }
  // The guide is read-only.
  assert.equal(state.docs.size, 0);
});

test("P3: `blword show` lists the current words", async () => {
  state.docs = new Map();
  state.docs.set("b1", new Automod({ guildId: "b1", words: ["bad", "evil"] }));
  const client = freshClient();
  const g = put(client, makeGuild("b1"));

  const data = await runBlword(client, g, ["show"]);
  assert.match(data.title, /Blacklisted words \(2\)/);
  assert.match(data.description, /`bad`/);
  assert.match(data.description, /`evil`/);
});

test("P3: `blword add` normalizes, dedupes and persists", async () => {
  state.docs = new Map();
  state.docs.set("b2", new Automod({ guildId: "b2", words: ["bad"] }));
  const client = freshClient();
  const g = put(client, makeGuild("b2"));

  const data = await runBlword(client, g, ["add", "BAD", "Evil", "evil"]);
  assert.match(data.description, /Added:/);
  assert.deepEqual(docData("b2").words, ["bad", "evil"], "lower-cased and de-duplicated");

  const again = await runBlword(client, g, ["add", "evil"]);
  assert.match(again.description, /Already blacklisted/);
});

test("P3: `blword remove` reports what was and was not present", async () => {
  state.docs = new Map();
  state.docs.set("b3", new Automod({ guildId: "b3", words: ["bad", "evil"] }));
  const client = freshClient();
  const g = put(client, makeGuild("b3"));

  const data = await runBlword(client, g, ["remove", "bad", "ghost"]);
  assert.match(data.description, /Removed: `bad`/);
  assert.match(data.description, /Not found: `ghost`/);
  assert.deepEqual(docData("b3").words, ["evil"]);

  const none = await runBlword(client, g, ["remove", "nothing"]);
  assert.match(none.description, /Not in the list/);
});

test("P3: `blword reset` clears the list", async () => {
  state.docs = new Map();
  state.docs.set("b4", new Automod({ guildId: "b4", words: ["a", "b", "c"] }));
  const client = freshClient();
  const g = put(client, makeGuild("b4"));

  const data = await runBlword(client, g, ["reset"]);
  assert.match(data.description, /Cleared \*\*3\*\* word/);
  assert.deepEqual(docData("b4").words, []);

  const empty = await runBlword(client, g, ["reset"]);
  assert.match(empty.description, /already empty/);
});

test("P3: `blword add` with no words is a usage error", async () => {
  state.docs = new Map();
  state.docs.set("b5", new Automod({ guildId: "b5", words: [] }));
  const client = freshClient();
  const g = put(client, makeGuild("b5"));

  const data = await runBlword(client, g, ["add"]);
  assert.match(data.description, /Usage: `!blword add/);
});

test("P3: `blword` warns when AutoMod (or the words guard) is off", async () => {
  state.docs = new Map();
  state.docs.set("b6", new Automod({ guildId: "b6", enabled: false, words: [] }));
  const client = freshClient();
  const g = put(client, makeGuild("b6"));

  const data = await runBlword(client, g, ["add", "bad"]);
  assert.match(data.description, /AutoMod is \*\*off\*\*/);
});

test("P3: a failed save on `blword add` is reported and never claimed as added", async () => {
  state.docs = new Map();
  state.docs.set("b7", new Automod({ guildId: "b7", words: [] }));
  const client = freshClient();
  const g = put(client, makeGuild("b7"));

  state.saveError = { message: "db down" };
  let data;
  try {
    data = await runBlword(client, g, ["add", "bad"]);
  } finally {
    state.saveError = null;
  }
  assert.match(data.description, /could \*\*not\*\* save the word list/);
  assert.doesNotMatch(data.description, /Added:/);
});

// ============================================================
// Native vs custom separation + guild isolation

test("P3: `blword add` never creates or edits a native AutoMod rule", async () => {
  state.docs = new Map();
  state.docs.set("sep1", new Automod({ guildId: "sep1", enabled: true, words: [], nativeRuleIds: {} }));
  const client = freshClient();
  const g = put(client, makeGuild("sep1"));

  let nativeCalls = 0;
  const realCreate = g.autoModerationRules.create.bind(g.autoModerationRules);
  g.autoModerationRules.create = async (p) => { nativeCalls++; return realCreate(p); };
  const realFetch = g.autoModerationRules.fetch.bind(g.autoModerationRules);
  g.autoModerationRules.fetch = async (...a) => { nativeCalls++; return realFetch(...a); };

  await runBlword(client, g, ["add", "evil"]);

  assert.ok(docData("sep1").words.includes("evil"), "the custom word list is updated");
  assert.equal(nativeCalls, 0, "no native rule was created, fetched or edited");
  assert.equal(g._rules.size, 0, "no native rule was added to the guild");
  assert.equal(docData("sep1").nativeWordsRuleId ?? null, null, "no native word rule id is recorded");
});

test("P3: the word blacklist is isolated per guild", async () => {
  state.docs = new Map();
  state.docs.set("iso1", new Automod({ guildId: "iso1", words: [] }));
  state.docs.set("iso2", new Automod({ guildId: "iso2", words: [] }));
  const client = freshClient();
  const g1 = put(client, makeGuild("iso1"));
  const g2 = put(client, makeGuild("iso2"));

  await runBlword(client, g1, ["add", "secret"]);
  assert.ok(docData("iso1").words.includes("secret"));
  assert.deepEqual(docData("iso2").words, [], "another guild's list is untouched");
});

// ============================================================
// Permissions (module-level flag enforced by both routers)

test("P3: both automod commands require Manage Server", () => {
  for (const cmd of [automod, blword]) {
    assert.ok(Array.isArray(cmd.userPermissions), `${cmd.name} declares userPermissions`);
    assert.ok(cmd.userPermissions.includes(Flags.ManageGuild), `${cmd.name} requires ManageGuild`);
  }
});

// ============================================================
// Slash redesign — /automod <enable|disable|config>

test("P3: /automod config replies ephemerally with the status panel", async () => {
  state.docs = new Map();
  state.docs.set("sl1", new Automod({ guildId: "sl1", enabled: true, events: {}, nativeRuleIds: {} }));
  const client = freshClient();
  const g = put(client, makeGuild("sl1"));
  const interaction = makeInteraction(g, "config");

  await automod.slashRun(client, interaction);

  assert.equal(interaction.deferred, true, "deferred ephemerally");
  assert.equal(interaction.edited.length, 1);
  assert.equal(interaction.edited[0].embeds[0].data.title, "Automod — enabled");
});

test("P3: /automod enable provisions the native defaults and turns the custom engine on", async () => {
  state.docs = new Map();
  const client = freshClient();
  const g = put(client, makeGuild("sl2"));
  const interaction = makeInteraction(g, "enable");

  await automod.slashRun(client, interaction);

  assert.equal(interaction.deferred, true);
  assert.deepEqual([...g._rules.values()].map((r) => r.name).sort(),
    ["Baaz · Mention Spam", "Baaz · Profanity", "Baaz · Spam"].sort());
  assert.equal(docData("sl2").enabled, true);
  assert.match(interaction.edited[0].embeds[0].data.description, /Custom guards \*\*enabled\*\*/);
});

test("P3: /automod disable removes owned rules and never touches foreign ones", async () => {
  state.docs = new Map();
  state.docs.set("sl3", new Automod({ guildId: "sl3", enabled: true, nativeDefaultRules: true, nativeRuleIds: {}, ignoredRoles: [], ignoredChannels: [] }));
  const client = freshClient();
  const g = put(client, makeGuild("sl3"));
  addRule(g, { id: "own1", name: "Baaz · Spam", creatorId: "bot1", triggerType: Trig.Spam });
  addRule(g, { id: "foreign1", name: "Admin Rule", creatorId: "admin9", triggerType: Trig.Keyword });
  const interaction = makeInteraction(g, "disable");

  await automod.slashRun(client, interaction);

  assert.equal([...g._rules.values()].filter((r) => r.creatorId === "bot1").length, 0, "owned rule removed");
  assert.ok(g._rules.has("foreign1"), "foreign rule survives");
  assert.equal(docData("sl3").enabled, false);
});

test("P3: /automod slash dispatch only accepts the three designed subcommands", () => {
  // The slash definition carries exactly enable / disable / config.
  assert.equal(typeof automod.data.addSubcommand, "function");
  assert.equal(automod.data.subcommands?.length, 3, "three subcommands were registered");
});
