// Baaz ™ moderation core — shared guards + helpers for every moderation
// action across prefix, slash and (later) buttons. Single source of truth:
// role-hierarchy checks, timeout duration parsing, warn store access,
// snipe cache, and best-effort mod-log delivery (via the logging engine).

const Warn = require("../models/WarnSchema.js");
const { sendLog, logEmbed } = require("./loggingEngine.js");

// Parse "10s / 5m / 2h / 7d / 1w" → ms. Discord timeout cap: 28 days.
function parseDuration(input) {
  const m = String(input || "").trim().match(/^(\d+)\s*(s|sec|secs|m|min|mins|h|hour|hours|d|day|days|w|week|weeks)$/i);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  const unit = m[2].toLowerCase()[0];
  const mult = { s: 1000, m: 60 * 1000, h: 3600 * 1000, d: 86400 * 1000, w: 7 * 86400 * 1000 }[unit];
  const ms = n * mult;
  if (ms <= 0 || ms > 28 * 86400 * 1000) return null;
  return ms;
}

function formatDuration(ms) {
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

// Hierarchy guard. Returns an error string, or null when allowed.
function hierarchyCheck(invoker, target, me) {
  if (!target) return "Member not found in this server.";
  if (target.id === invoker.id) return "You can't moderate yourself.";
  if (target.id === me.id) return "I can't moderate myself.";
  if (target.id === invoker.guild.ownerId) return "You can't moderate the server owner.";
  if (invoker.id !== invoker.guild.ownerId &&
    target.roles.highest.position >= invoker.roles.highest.position) {
    return "Target has an equal or higher role than you.";
  }
  if (target.roles.highest.position >= me.roles.highest.position) {
    return "Target is above my highest role — move my role higher first.";
  }
  return null;
}

// Resolve a guild member from mention or ID (no fetch spam — cache first).
async function resolveMember(guild, input) {
  if (!input) return null;
  const id = String(input).replace(/[<@!>]/g, "");
  return guild.members.cache.get(id) || await guild.members.fetch(id).catch(() => null);
}

// Best-effort DM to the target (closed DMs must never fail the command).
async function dmTarget(target, embed) {
  try {
    await target.send({ embeds: [embed] }).catch(() => {});
  } catch {}
}

// Best-effort mod-log delivery (silent when logging isn't set up).
async function modLog(client, guildId, title, description, fields) {
  try {
    await sendLog(client, guildId, "mod", logEmbed(client, title, description, fields));
  } catch {}
}

// ---- warn store ----
async function addWarn(guildId, userId, moderatorId, reason) {
  let doc = await Warn.findOne({ guildId, userId });
  if (!doc) doc = new Warn({ guildId, userId, warns: [] });
  doc.warns.push({ moderatorId, reason: reason || "No reason", at: new Date() });
  await doc.save();
  return doc.warns.length;
}

async function listWarns(guildId, userId) {
  const doc = await Warn.findOne({ guildId, userId }).lean().catch(() => null);
  return doc?.warns || [];
}

async function clearWarns(guildId, userId) {
  const res = await Warn.findOneAndDelete({ guildId, userId }).catch(() => null);
  return !!res;
}

// ---- snipe cache (in-memory, per channel, capped) ----
const snipeCache = new Map(); // `${guildId}:${channelId}` -> [{authorTag, authorId, content, attachments, at}]
const SNIPE_CAP = 20;

function snipeKey(guildId, channelId) {
  return `${guildId}:${channelId}`;
}

function recordSnipe(message) {
  try {
    if (!message?.guild || message.author?.bot || !message.content && !message.attachments?.size) return;
    if (!message.content && message.attachments?.size) {
      // image-only deletes are still worth sniping
    } else if (!message.content) return;
    const key = snipeKey(message.guild.id, message.channel.id);
    const arr = snipeCache.get(key) || [];
    arr.push({
      authorTag: message.author.tag,
      authorId: message.author.id,
      content: message.content || "",
      attachments: message.attachments?.size || 0,
      at: Date.now(),
    });
    while (arr.length > SNIPE_CAP) arr.shift();
    snipeCache.set(key, arr);
    if (snipeCache.size > 500) {
      const first = snipeCache.keys().next().value;
      snipeCache.delete(first);
    }
  } catch {}
}

function clearSnipe(guildId, channelId) {
  snipeCache.delete(snipeKey(guildId, channelId));
}

function getSnipe(guildId, channelId) {
  const arr = snipeCache.get(snipeKey(guildId, channelId)) || [];
  return arr.length ? arr[arr.length - 1] : null;
}

module.exports = {
  parseDuration,
  formatDuration,
  hierarchyCheck,
  resolveMember,
  dmTarget,
  modLog,
  addWarn,
  listWarns,
  clearWarns,
  recordSnipe,
  clearSnipe,
  getSnipe,
};
