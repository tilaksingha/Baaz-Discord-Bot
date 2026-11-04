// Baaz ™ multi-webhook logging — shared helpers for the four public owner logs
// (shard-log, error-log, join-log, leave-log).
//
// Design:
//   legacy single webhook URL (from .env) + DB-registered URLs (owner-managed).
//   Union, de-duplicated — never posts twice to the same URL.
//   The eight PRIVATE logs (startup/cmd/payment/noprefix/blacklist/premium/
//   config/invite) are NOT exposed by this utility.
//
// Security: tokens are never logged; list output redacts them.

const { WebhookClient } = require("discord.js");
const LogWebhook = require("../models/LogWebhookSchema.js");

const CATEGORY_KEY = {
  "shard-log": "shardLogWebhook",
  "error-log": "error_log",
  "join-log": "join_log",
  "leave-log": "leave_log",
};

const CATEGORY_LABEL = {
  "shard-log": "Shard log",
  "error-log": "Error log",
  "join-log": "Join log",
  "leave-log": "Leave log",
};

const PRIVATE_GLOBALS = [
  "startupWebhook",
  "cmd_log",
  "paymentLog",
  "noprefixLog",
  "blacklist_log",
  "premium_log",
  "config_log",
  "trialLog", // invite-log routes via server-logs (P4.5 audit) — not a public multi-webhook category
];

function categoryKeys() {
  return Object.keys(CATEGORY_KEY);
}

function isSupportedCategory(category) {
  return Object.prototype.hasOwnProperty.call(CATEGORY_KEY, category);
}

// Discord webhook URLs:
//   https://discord.com/api/webhooks/<id>/<token>   (also canary./ptb. & discord.com)
function isValidWebhook(url) {
  if (!url || typeof url !== "string") return false;
  const re = /^https:\/\/(canary\.|ptb\.)?(discord|discordapp)\.com\/api\/webhooks\/\d{15,25}\/[A-Za-z0-9_.-]{20,}$/i;
  return re.test(url.trim());
}

// Redact the token so IDs stay recognizable but the credential can't leak.
function redactWebhook(url) {
  try {
    const u = new URL(String(url).trim());
    const parts = u.pathname.split("/").filter(Boolean);
    const idx = parts.lastIndexOf("webhooks");
    const id = parts[idx + 1] || "";
    return `${u.origin}/api/webhooks/${id.slice(0, 6)}…/****`;
  } catch {
    return "<invalid url>";
  }
}

function legacyUrl(client, category) {
  const key = CATEGORY_KEY[category];
  return key ? client?.config?.[key] || null : null;
}

// Legacy (env) ∪ DB-registered URLs, de-duplicated. If the DB isn't connected,
// skip it (offline tests / boot-time) and use legacy only.
async function getWebhooks(client, category) {
  if (!isSupportedCategory(category)) throw new Error(`Unsupported log category: ${category}`);
  const urls = [legacyUrl(client, category)];
  try {
    const mongoose = require("mongoose");
    if (mongoose.connection?.readyState !== 1) return [...new Set(urls.filter(Boolean))];
    const doc = await LogWebhook.findOne({ category }).lean();
    if (doc?.webhooks?.length) urls.push(...doc.webhooks);
  } catch { /* DB down → legacy still works; extra DB URLs are skipped */ }
  return [...new Set(urls.filter(Boolean))];
}

function dbConnected() {
  try {
    const mongoose = require("mongoose");
    return mongoose.connection?.readyState === 1;
  } catch {
    return false;
  }
}

async function addWebhook(client, category, url) {
  if (!isSupportedCategory(category)) return { ok: false, reason: "unsupported" };
  const trimmed = String(url || "").trim();
  if (!isValidWebhook(trimmed)) return { ok: false, reason: "invalid" };
  if (!dbConnected()) return { ok: false, reason: "unavailable" };
  let doc = await LogWebhook.findOne({ category }).catch(() => null);
  if (!doc) doc = new LogWebhook({ category, webhooks: [] });
  if (doc.webhooks.includes(trimmed)) return { ok: false, reason: "exists" };
  doc.webhooks.push(trimmed);
  await doc.save();
  return { ok: true };
}

async function removeWebhook(client, category, url) {
  if (!isSupportedCategory(category)) return { ok: false, reason: "unsupported" };
  const trimmed = String(url || "").trim();
  if (!isValidWebhook(trimmed)) return { ok: false, reason: "invalid" };
  if (!dbConnected()) return { ok: false, reason: "unavailable" };
  const doc = await LogWebhook.findOne({ category }).catch(() => null);
  if (!doc) return { ok: false, reason: "not-found" };
  const before = doc.webhooks.length;
  doc.webhooks = doc.webhooks.filter((w) => w !== trimmed);
  if (doc.webhooks.length === before) return { ok: false, reason: "not-found" };
  await doc.save();
  return { ok: true };
}

// Owner-facing listing: legacy (labeled "built-in") + registered URLs, redacted.
async function listWebhooks(client, category) {
  const legacy = legacyUrl(client, category);
  let doc = null;
  try {
    if (dbConnected()) doc = await LogWebhook.findOne({ category }).lean();
  } catch { /* treat as empty */ }
  const added = (doc?.webhooks || []).map(redactWebhook);
  return {
    legacy: legacy ? redactWebhook(legacy) : null,
    added,
    legacyCount: legacy ? 1 : 0,
    total: (legacy ? 1 : 0) + added.length,
  };
}

// Send raw text to every registered webhook for a category. Isolates failures.
async function sendText(client, category, content) {
  const urls = await getWebhooks(client, category);
  let sent = 0, failed = 0;
  const text = String(content || "").slice(0, 2000);
  for (const url of urls) {
    try {
      const hook = new WebhookClient({ url });
      await hook.send({ content: text });
      sent++;
    } catch (err) {
      failed++;
      try { require("../console/designerConsole").warn("WEBHOOK", `${category} send failed — ${err?.code || err?.status || "network"}`); } catch {}
    }
  }
  return { sent, failed, attempted: urls.length };
}

// Send embeds to every registered webhook for a category. Isolates failures.
async function sendEmbeds(client, category, embeds, extra = {}) {
  const urls = await getWebhooks(client, category);
  let sent = 0, failed = 0;
  for (const url of urls) {
    try {
      const hook = new WebhookClient({ url });
      await hook.send({ embeds, ...extra });
      sent++;
    } catch (err) {
      failed++;
      try { require("../console/designerConsole").warn("WEBHOOK", `${category} send failed — ${err?.code || err?.status || "network"}`); } catch {}
    }
  }
  return { sent, failed, attempted: urls.length };
}

// Send to every registered URL for the category. Isolates failures:
// one unavailable webhook never blocks the rest. Returns { sent, failed }.
async function sendToCategory(client, category, payload) {
  const urls = await getWebhooks(client, category);
  let sent = 0, failed = 0;
  for (const url of urls) {
    try {
      const hook = new WebhookClient({ url });
      await hook.send(payload);
      sent++;
    } catch (err) {
      failed++;
      try { require("../console/designerConsole").warn("WEBHOOK", `${category} send failed — ${err?.code || err?.status || "network"}`); } catch {}
    }
  }
  return { sent, failed, attempted: urls.length };
}

// P4.8 — the eight private categories are never exposed by this helper by design.
function privateGlobals() {
  return [...PRIVATE_GLOBALS];
}

module.exports = {
  CATEGORY_KEY,
  CATEGORY_LABEL,
  isSupportedCategory,
  categoryKeys,
  isValidWebhook,
  redactWebhook,
  legacyUrl,
  getWebhooks,
  addWebhook,
  removeWebhook,
  listWebhooks,
  sendToCategory,
  privateGlobals,
  sendText,
  sendEmbeds,
};
