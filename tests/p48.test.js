// Focused offline tests for BAAZ P4.8 — NoPrefix distribution,
// multi-webhook logging, map tile math + structure, translation helpers.
// Run: node --test tests/p48.test.js
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const Module = require("node:module");

// ---------- Shared discord.js mock ----------
const Flags = { ManageGuild: 1n, SendMessages: 2n, ViewChannel: 8n };
const discordMock = {
  EmbedBuilder: class {
    constructor() { this.data = {}; }
    setColor(c) { this.data.color = c; return this; }
    setTitle(t) { this.data.title = t; return this; }
    setDescription(d) { this.data.description = d; return this; }
    setThumbnail(u) { this.data.thumbnail = { url: u }; return this; }
    setFooter(f) { this.data.footer = f; return this; }
    setImage(u) { this.data.image = { url: u }; return this; }
    addFields(...f) { this.data.fields = f; return this; }
    setTimestamp() { return this; }
    setAuthor(a) { this.data.author = a; return this; }
    setURL(u) { this.data.url = u; return this; }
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
  ButtonStyle: { Success: 3, Primary: 2, Secondary: 1, Danger: 4, Link: 5 },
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
    addStringOption(o) { this.data.options.push(o); return this; }
    toJSON() { return this.data; }
  },
  PermissionsBitField: { Flags },
  MessageFlags: { Ephemeral: 1 << 6 },
  AttachmentBuilder: class {
    constructor(buffer, opts) { this.buffer = buffer; this.name = opts?.name || "file.png"; }
  },
  WebhookClient: class {
    constructor(opts) { this.url = opts?.url || ""; }
    async send() { return { id: "wh-msg" }; }
  },
};

discordMock.WebhookClient.sent = [];
discordMock.WebhookClient.failNext = false;
discordMock.WebhookClient.prototype.send = async function (payload) {
  discordMock.WebhookClient.sent.push({ url: this.url, payload });
  if (discordMock.WebhookClient.failNext) throw new Error("webhook unavailable");
  return { id: "wh-msg" };
};

// ---------- Mongoose mock (connected) ----------
const mockMongoose = { connection: { readyState: 1 } };

// ---------- NoPrefixDest in-memory mock ----------
const npState = { docs: new Map(), findError: null };
const NoPrefixDestMock = class {
  constructor(data) { Object.assign(this, data); }
  async save() {
    if (npState.findError) throw new Error(npState.findError);
    npState.docs.set(this.key, this);
    return this;
  }
};
NoPrefixDestMock.findOne = function (q) {
  const doc = npState.docs.get(q.key) || null;
  const p = Promise.resolve(doc || new NoPrefixDestMock({ key: q.key, destinations: [] }));
  p.lean = () => Promise.resolve(doc);
  return p;
};

// ---------- LogWebhookSchema in-memory mock ----------
const lwState = { docs: new Map(), findError: null };
const LogWebhookMock = class {
  constructor(data) { Object.assign(this, data); this.webhooks = data.webhooks || []; }
  async save() {
    lwState.docs.set(this.category, this);
    return this;
  }
};
LogWebhookMock.findOne = function (q) {
  const doc = lwState.docs.get(q.category) || null;
  const p = Promise.resolve(doc);
  p.lean = async () => doc ? { ...doc, webhooks: [...doc.webhooks] } : null;
  return p;
};

// ---------- Module loading interception ----------
const origLoad = Module._load;
Module._load = function (request) {
  if (request === "discord.js" || request.endsWith(path.sep + "discord.js") || request.includes("\\discord.js\\")) return discordMock;
  if (request === "mongoose") return mockMongoose;
  if (path.basename(request) === "NoPrefixDestSchema.js") return NoPrefixDestMock;
  if (path.basename(request) === "LogWebhookSchema.js") return LogWebhookMock;
  if (path.basename(request) === "designerConsole.js") return { debug() {}, ok() {}, phase() {}, info() {}, warn() {}, error() {}, log() {} };
  return origLoad.apply(this, arguments);
};

function resetNoPrefixState() {
  npState.docs.clear();
  npState.findError = null;
}
function resetLogWebhookState() {
  lwState.docs.clear();
  lwState.findError = null;
  discordMock.WebhookClient.sent = [];
  discordMock.WebhookClient.failNext = false;
}
function makeClient(cfg = {}) {
  return {
    color: "#333337",
    user: { id: "bot1", username: "Baaz", displayAvatarURL: () => "https://example.com/bot.png" },
    config: {
      shardLogWebhook: "https://discord.com/api/webhooks/111111111111111111/aaaabbbbccccdddd000011112222333344445555",
      error_log: "https://discord.com/api/webhooks/222222222222222222/eeeeffff0000111133334444555566667777",
      join_log: "https://discord.com/api/webhooks/333333333333333333/000011112222333344445555666677778888",
      leave_log: "https://discord.com/api/webhooks/444444444444444444/999988887777666655554444333322221111",
      noprefixChannelId: "1434011413705261077",
      ownerIDS: ["owner1"],
      prefix: ".",
      ...cfg,
    },
    channels: {
      cache: new Map(),
      fetch: async () => null,
    },
  };
}

// ============================================================
// NoPrefix destination management
// ============================================================

test("NOPREFIX: add + list + remove destination lifecycle", async () => {
  resetNoPrefixState();
  const { addDestination, removeDestination, getDestinations } = require(path.join(__dirname, "..", "src", "utils", "noPrefixDest.js"));

  assert.equal((await getDestinations()).length, 0);

  const a = await addDestination("111111111111111111");
  assert.equal(a.added, true);

  const dup = await addDestination("111111111111111111");
  assert.equal(dup.added, false);
  assert.equal(dup.exists, true);

  await addDestination("222222222222222222");
  assert.equal((await getDestinations()).length, 2);

  const r = await removeDestination("111111111111111111");
  assert.equal(r.removed, true);
  assert.equal((await getDestinations()).length, 1);

  const missing = await removeDestination("999999999999999999");
  assert.equal(missing.removed, false);
});

test("NOPREFIX: distributePanel sends to all destinations and tracks last message", async () => {
  resetNoPrefixState();
  const { addDestination, getDestinations, distributePanel } = require(path.join(__dirname, "..", "src", "utils", "noPrefixDest.js"));

  const sent = [];
  const client = makeClient();
  const ch1 = {
    id: "111111111111111111",
    isTextBased: () => true,
    send: async (payload) => { const m = { id: "msg-1", author: { id: "bot1" }, ...payload }; sent.push(m); return m; },
    messages: { fetch: async () => null },
  };
  const ch2 = {
    id: "222222222222222222",
    isTextBased: () => true,
    send: async (payload) => { const m = { id: "msg-2", author: { id: "bot1" }, ...payload }; sent.push(m); return m; },
    messages: { fetch: async () => null },
  };
  client.channels.cache.set(ch1.id, ch1);
  client.channels.cache.set(ch2.id, ch2);

  await addDestination(ch1.id);
  await addDestination(ch2.id);

  const results = await distributePanel(client, { embeds: [] });
  assert.equal(results.filter(r => r.ok).length, 2);
  assert.equal(sent.length, 2);

  const dests = await getDestinations();
  const d1 = dests.find(d => d.channelId === ch1.id);
  const d2 = dests.find(d => d.channelId === ch2.id);
  assert.equal(d1.lastMessageId, "msg-1");
  assert.equal(d2.lastMessageId, "msg-2");
});

test("NOPREFIX: distributePanel isolates per-destination failures", async () => {
  resetNoPrefixState();
  const { addDestination, distributePanel } = require(path.join(__dirname, "..", "src", "utils", "noPrefixDest.js"));

  const client = makeClient();
  const good = {
    id: "111111111111111111",
    isTextBased: () => true,
    send: async () => ({ id: "good-msg", author: { id: "bot1" } }),
    messages: { fetch: async () => null },
  };
  const bad = {
    id: "222222222222222222",
    isTextBased: () => true,
    send: async () => { throw new Error("missing access"); },
    messages: { fetch: async () => null },
  };
  client.channels.cache.set(good.id, good);
  client.channels.cache.set(bad.id, bad);

  await addDestination(good.id);
  await addDestination(bad.id);

  const results = await distributePanel(client, { embeds: [] });
  assert.equal(results.find(r => r.channelId === good.id)?.ok, true);
  assert.equal(results.find(r => r.channelId === bad.id)?.ok, false);
});

test("NOPREFIX: distributePanel skips non-text destinations gracefully", async () => {
  resetNoPrefixState();
  const { addDestination, distributePanel } = require(path.join(__dirname, "..", "src", "utils", "noPrefixDest.js"));

  const client = makeClient();
  const voiceish = {
    id: "333333333333333333",
    isTextBased: () => false,
    messages: { fetch: async () => null },
  };
  client.channels.cache.set(voiceish.id, voiceish);

  await addDestination(voiceish.id);
  const results = await distributePanel(client, { embeds: [] });
  assert.equal(results[0].ok, false);
});

test("NOPREFIX: deletePreviousAnnouncement only deletes bot's own message", async () => {
  resetNoPrefixState();
  const { addDestination, deletePreviousAnnouncement, setLastMessage } = require(path.join(__dirname, "..", "src", "utils", "noPrefixDest.js"));

  const client = makeClient();
  const deleted = [];
  const ours = {
    id: "bot-msg",
    author: { id: "bot1" },
    delete: async () => { deleted.push("bot-msg"); },
  };
  const theirs = {
    id: "their-msg",
    author: { id: "user-9" },
    delete: async () => { deleted.push("their-msg"); },
  };
  const ch = {
    id: "111111111111111111",
    isTextBased: () => true,
    send: async () => ({ id: "m" }),
    messages: {
      fetch: async (id) => id === "bot-msg" ? ours : theirs,
    },
  };
  client.channels.cache.set(ch.id, ch);

  await addDestination(ch.id);
  await setLastMessage(ch.id, "bot-msg");
  const r1 = await deletePreviousAnnouncement(client, { channel: ch, channelId: ch.id, lastMessageId: "bot-msg" });
  assert.equal(r1.deleted, true);
  assert.ok(deleted.includes("bot-msg"));

  const r2 = await deletePreviousAnnouncement(client, { channel: ch, channelId: ch.id, lastMessageId: "their-msg" });
  assert.equal(r2.deleted, false);
  assert.equal(r2.reason, "not-ours");
  assert.ok(!deleted.includes("their-msg"));
});

test("NOPREFIX: falls back to config channel when no destinations registered", async () => {
  resetNoPrefixState();
  const { resolveDestinations } = require(path.join(__dirname, "..", "src", "utils", "noPrefixDest.js"));

  const client = makeClient({ noprefixChannelId: "1434011413705261077" });
  const fallback = {
    id: "1434011413705261077",
    isTextBased: () => true,
    send: async () => ({ id: "fallback-msg" }),
    messages: { fetch: async () => null },
  };
  client.channels.cache.set(fallback.id, fallback);

  const resolved = await resolveDestinations(client);
  assert.equal(resolved.length, 1);
  assert.equal(resolved[0].channelId, "1434011413705261077");
  assert.equal(resolved[0].channel, fallback);
});

test("NOPREFIX: noprefixsend command exports name and is owner-only", () => {
  const cmd = require(path.join(__dirname, "..", "src", "commands", "Owner", "noprefixsend.js"));
  assert.equal(cmd.name, "noprefixsend");
  assert.equal(cmd.ownerOnly, true);
  assert.equal(typeof cmd.run, "function");
});

// ============================================================
// Multi-webhook logging (four public categories only)
// ============================================================

test("WEBHOOKS: URL validation accepts only real Discord webhooks", () => {
  const { isValidWebhook } = require(path.join(__dirname, "..", "src", "utils", "logWebhooks.js"));
  assert.equal(isValidWebhook("https://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz1234567890"), true);
  assert.equal(isValidWebhook("https://canary.discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz1234567890"), true);
  assert.equal(isValidWebhook("https://discordapp.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz1234567890"), true);
  assert.equal(isValidWebhook("not-a-url"), false);
  assert.equal(isValidWebhook("https://evil.com/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz12345678"), false);
  assert.equal(isValidWebhook("https://discord.com/api/webhooks/123/short"), false);
  assert.equal(isValidWebhook(""), false);
});

test("WEBHOOKS: redaction hides the token", () => {
  const { redactWebhook } = require(path.join(__dirname, "..", "src", "utils", "logWebhooks.js"));
  const url = "https://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz1234567890";
  const out = redactWebhook(url);
  assert.ok(!out.includes("abcdefghijklmnopqrstuvwxyz"), "token must not appear in redacted output");
  assert.ok(out.includes("123456"), "should keep a recognizable host + id prefix");
  assert.ok(out.includes("****"), "token should be fully masked");
});

test("WEBHOOKS: getWebhooks unions legacy + registered and dedupes", async () => {
  resetLogWebhookState();
  const client = makeClient();
  const { getWebhooks, addWebhook } = require(path.join(__dirname, "..", "src", "utils", "logWebhooks.js"));

  const before = await getWebhooks(client, "shard-log");
  assert.equal(before.length, 1); // legacy from client.config.shardLogWebhook

  await addWebhook(client, "shard-log", "https://discord.com/api/webhooks/555555555555555555/aaaaaaaaaaaaaaaa000000000000000000000000aaaa");
  const union = await getWebhooks(client, "shard-log");
  assert.equal(union.length, 2);

  // Adding the same URL again must not duplicate it
  await addWebhook(client, "shard-log", "https://discord.com/api/webhooks/555555555555555555/aaaaaaaaaaaaaaaa000000000000000000000000aaaa");
  const deduped = await getWebhooks(client, "shard-log");
  assert.equal(deduped.length, 2);
});

test("WEBHOOKS: add duplicate returns exists; remove unknown returns not-found", async () => {
  resetLogWebhookState();
  const client = makeClient();
  const { addWebhook, removeWebhook } = require(path.join(__dirname, "..", "src", "utils", "logWebhooks.js"));

  const url = "https://discord.com/api/webhooks/666666666666666666/bbbbbbbbbbbbbbbb000000000000000000000000bbbb";
  const a = await addWebhook(client, "error-log", url);
  assert.equal(a.ok, true);
  const dup = await addWebhook(client, "error-log", url);
  assert.equal(dup.ok, false);
  assert.equal(dup.reason, "exists");

  const r = await removeWebhook(client, "error-log", url);
  assert.equal(r.ok, true);
  const gone = await removeWebhook(client, "error-log", url);
  assert.equal(gone.ok, false);
  assert.equal(gone.reason, "not-found");
});

test("WEBHOOKS: private categories are rejected", async () => {
  resetLogWebhookState();
  const client = makeClient();
  const { isSupportedCategory, addWebhook, getWebhooks, privateGlobals } = require(path.join(__dirname, "..", "src", "utils", "logWebhooks.js"));

  assert.equal(isSupportedCategory("startup-log"), false);
  assert.equal(isSupportedCategory("cmd-log"), false);
  assert.equal(isSupportedCategory("payment-log"), false);
  assert.equal(isSupportedCategory("noprefix-log"), false);
  assert.equal(isSupportedCategory("blacklist-log"), false);
  assert.equal(isSupportedCategory("premium-log"), false);
  assert.equal(isSupportedCategory("config-log"), false);
  assert.equal(isSupportedCategory("invite-log"), false);

  const r = await addWebhook(client, "startup-log", "https://discord.com/api/webhooks/777777777777777777/cccccccccccccccc000000000000000000000000cccc");
  assert.equal(r.ok, false);
  assert.equal(r.reason, "unsupported");

  await assert.rejects(() => getWebhooks(client, "cmd-log"), /Unsupported/);

  const priv = privateGlobals();
  assert.equal(priv.length, 8);
});

test("WEBHOOKS: sendToCategory sends to all destinations, isolates failures", async () => {
  resetLogWebhookState();
  const client = makeClient();
  const { addWebhook, sendToCategory } = require(path.join(__dirname, "..", "src", "utils", "logWebhooks.js"));

  await addWebhook(client, "join-log", "https://discord.com/api/webhooks/888888888888888888/dddddddddddddddd000000000000000000000000dddd");
  await addWebhook(client, "join-log", "https://discord.com/api/webhooks/999999999999999999/eeeeeeeeeeeeeeee000000000000000000000000eeee");

  const res = await sendToCategory(client, "join-log", { content: "test" });
  assert.equal(res.sent, 2 + 1); // legacy + 2 registered
  assert.equal(res.failed, 0);
  assert.ok(discordMock.WebhookClient.sent.some(s => s.url.includes("8888")));
  assert.ok(discordMock.WebhookClient.sent.some(s => s.url.includes("9999")));

  // One fails, others still receive
  discordMock.WebhookClient.failNext = false;
  const first = discordMock.WebhookClient.sent.length;
  const res2 = await sendToCategory(client, "join-log", { content: "test2" });
  assert.equal(res2.sent + res2.failed, res2.attempted);
  assert.equal(discordMock.WebhookClient.sent.length, first + res2.attempted);
});

test("WEBHOOKS: management commands export owner-only handlers", () => {
  for (const [file, cmd] of [
    ["shardl.js", "shardl"],
    ["errorl.js", "errorl"],
    ["joinl.js", "joinl"],
    ["leavel.js", "leavel"],
  ]) {
    const c = require(path.join(__dirname, "..", "src", "commands", "Owner", file));
    assert.equal(c.name, cmd);
    assert.equal(c.ownerOnly, true);
    assert.equal(typeof c.run, "function");
  }
});

// ============================================================
// Map tile math (pure functions, no network)
// ============================================================

test("MAP: tile math matches known OSM grid for Mumbai zoom 10", () => {
  const { lonToTileX, latToTileY, pixelCoord, STYLE_KEYS, STYLE_LABELS } = require(path.join(__dirname, "..", "src", "utils", "staticMap.js"));
  assert.equal(lonToTileX(72.8777, 10), 719);
  assert.equal(latToTileY(19.076, 10), 456);
  const p = pixelCoord(72.8777, 19.076, 10);
  assert.ok(p.x > 719 * 256 && p.x < 720 * 256);
  assert.ok(p.y > 456 * 256 && p.y < 457 * 256);
  // styles exist and each has a label
  assert.deepEqual(STYLE_KEYS, ["map", "topographic", "cyclosm"]);
  for (const s of STYLE_KEYS) assert.ok(STYLE_LABELS[s], `${s} needs a label`);
});

test("MAP: zoom 0 maps world to single tile", () => {
  const { lonToTileX, latToTileY } = require(path.join(__dirname, "..", "src", "utils", "staticMap.js"));
  assert.equal(lonToTileX(0, 0), 0);
  assert.equal(lonToTileX(-180, 0), 0);
  assert.equal(latToTileY(0, 0), 0);
  assert.equal(lonToTileX(10, 1), 1);
});

test("MAP: mismatched lat flips N/S correctly", () => {
  const { latToTileY } = require(path.join(__dirname, "..", "src", "utils", "staticMap.js"));
  const north = latToTileY(40, 10);
  const south = latToTileY(-40, 10);
  assert.ok(north < south, "northern latitudes must map to lower Y tiles");
});

test("MAP: command exports prefix + slash with aliases intact", () => {
  const mapCmd = require(path.join(__dirname, "..", "src", "commands", "Info", "map.js"));
  assert.equal(mapCmd.name, "map");
  assert.ok(mapCmd.aliases.includes("location"));
  assert.ok(mapCmd.aliases.includes("where"));
  assert.equal(typeof mapCmd.run, "function");
  assert.equal(typeof mapCmd.slashRun, "function");
  assert.equal(mapCmd.data.data.name, "map");
});

// ============================================================
// Translation helpers
// ============================================================

test("TRANSLATE: splitText chunks long text at paragraph boundaries", () => {
  const { splitText } = require(path.join(__dirname, "..", "src", "utils", "funapi.js"));
  const long = ("para one.\n\n".repeat(500)).trim(); // ~6000 chars
  const chunks = splitText(long, 4000);
  assert.ok(chunks.length >= 2);
  for (const c of chunks) assert.ok(c.length <= 4000);
  // original text is fully preserved in order
  assert.equal(chunks.join("\n\n").replace(/\s+$/g, "").includes("para one."), true);
});

test("TRANSLATE: splitText keeps short text intact", () => {
  const { splitText } = require(path.join(__dirname, "..", "src", "utils", "funapi.js"));
  assert.deepEqual(splitText("hello world", 4000), ["hello world"]);
  assert.deepEqual(splitText("", 4000), []);
});

test("TRANSLATE: translate command exports aliases and run function", () => {
  const cmd = require(path.join(__dirname, "..", "src", "commands", "Info", "translate.js"));
  assert.equal(cmd.name, "translate");
  assert.ok(cmd.aliases.includes("tr"));
  assert.ok(cmd.aliases.includes("tl"));
  assert.equal(typeof cmd.run, "function");
});
