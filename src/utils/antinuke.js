// Baaz ™ antinuke core — audit-log guards with auto-recovery.
// Olympus-style protection, Baaz-style plumbing (mongoose, shared mod
// helpers, logging-engine mod channel). Guards cover: ban/kick/bot-add,
// prune bursts, channel create/delete/update, role create/delete/update,
// webhook create/update, @everyone abuse, guild update, integration create,
// dangerous role grants. Unban/emoji/sticker guards intentionally omitted
// (no reliable events — same ones Olympus leaves dead).
//
// Split with automod (deterministic, no shared state):
//   automod mentions → 6–10 mentions, never @everyone/@here literals.
//   antinuke        → @everyone/@here literals, or >10 mentions.

const { EmbedBuilder, PermissionsBitField, ChannelType } = require("discord.js");
const Antinuke = require("../models/AntinukeSchema.js");
const { modLog } = require("./moderation.js");

const EVERYONE_RE = /@everyone|@here/;
const MENTION_NUKE_COUNT = 10;
const PRUNE_BURST = 8;       // leaves within the window to suspect a prune
const PRUNE_WINDOW_MS = 60000;
const AUDIT_WINDOW_MS = 30000; // executor entries older than this are ignored
const AUDIT_RATE_MAX = 5;      // max audit fetches per guild per window
const AUDIT_RATE_WINDOW_MS = 10000;

// Roles that must never be granted by non-bypassed members.
const DANGEROUS_PERMS = [
  PermissionsBitField.Flags.Administrator,
  PermissionsBitField.Flags.ManageGuild,
];

function debug(msg, meta) {
  try { require("../console/designerConsole").debug("ANTINUKE", msg, meta); } catch {}
}

async function getConfig(guildId) {
  return Antinuke.findOne({ guildId }).catch(() => null);
}

async function getOrCreate(guildId) {
  let doc = await Antinuke.findOne({ guildId }).catch(() => null);
  if (!doc) {
    doc = new Antinuke({ guildId });
    await doc.save().catch(() => {});
  }
  return doc;
}

function isOn(doc) {
  return !!(doc && doc.enabled !== false);
}

// ---- bypass: bot owners, guild owner, extra owners, whitelist, self ----
function isBypassed(client, guild, userId, doc) {
  if (!userId) return true;
  if (userId === client.user.id) return true;
  if ((client.config.ownerIDS || []).includes(userId)) return true;
  if (userId === guild.ownerId) return true;
  if (doc?.extraOwners?.includes(userId)) return true;
  if (doc?.whitelist?.includes(userId)) return true;
  return false;
}

// ---- audit executor lookup with rate guard + freshness check ----
const auditHits = new Map(); // guildId -> timestamps[]
function auditAllowed(guildId) {
  const now = Date.now();
  const arr = (auditHits.get(guildId) || []).filter((t) => now - t < AUDIT_RATE_WINDOW_MS);
  if (arr.length >= AUDIT_RATE_MAX) return false;
  arr.push(now);
  auditHits.set(guildId, arr);
  if (auditHits.size > 200) auditHits.clear();
  return true;
}

async function fetchExecutor(guild, actionType, targetId) {
  try {
    if (!guild.members.me?.permissions.has(PermissionsBitField.Flags.ViewAuditLog)) return null;
    if (!auditAllowed(guild.id)) return null;
    const logs = await guild.fetchAuditLogs({ type: actionType, limit: 3 }).catch(() => null);
    const entry = logs?.entries.find((en) =>
      (!targetId || String(en.target?.id || en.targetId) === String(targetId)) &&
      Date.now() - en.createdTimestamp < AUDIT_WINDOW_MS);
    return entry ? { executor: entry.executor, entry } : null;
  } catch { return null; }
}

// ---- punish + report ----
async function punish(client, guild, executorId, context) {
  const doc = await getConfig(guild.id);
  const mode = doc?.punishment === "kick" ? "kick" : "ban";
  const me = guild.members.me;
  try {
    const execMember = await guild.members.fetch(executorId).catch(() => null);
    if (execMember && execMember.roles.highest.position >= me.roles.highest.position) {
      await report(client, guild, context, null, "violator above my role — could not punish");
      return null;
    }
    if (mode === "kick") {
      if (!me.permissions.has(PermissionsBitField.Flags.KickMembers)) {
        await report(client, guild, context, null, "missing Kick Members — could not punish");
        return null;
      }
      if (!execMember) {
        await report(client, guild, context, null, "violator already left — could not kick (use ban punishment for leavers)");
        return null;
      }
      await execMember.kick(`antinuke: ${context}`).catch(() => {});
    } else {
      if (!me.permissions.has(PermissionsBitField.Flags.BanMembers)) {
        await report(client, guild, context, null, "missing Ban Members — could not punish");
        return null;
      }
      await guild.members.ban(executorId, { reason: `antinuke: ${context}`, deleteMessageSeconds: 86400 }).catch(() => {});
    }
    await report(client, guild, context, executorId, null);
    return executorId;
  } catch (err) {
    await report(client, guild, context, null, `punish failed (${String(err?.message || err).slice(0, 80)})`);
    return null;
  }
}

async function report(client, guild, context, executorId, note) {
  try {
    await modLog(client, guild.id, "Antinuke Action",
      `> **Event:** ${context}\n> **Violator:** ${executorId ? `<@${executorId}> (\`${executorId}\`)` : "_unknown_"}` +
      (note ? `\n> **Note:** ${note}` : ""));
  } catch {}
  // Loud security event — DM the server owner too.
  try {
    const owner = await client.users.fetch(guild.ownerId).catch(() => null);
    await owner?.send({
      embeds: [new EmbedBuilder().setColor(client.color || "#ff5555")
        .setTitle(`Antinuke in ${guild.name}`)
        .setDescription(`**Event:** ${context}\n**Violator:** ${executorId ? `<@${executorId}>` : "_unknown_"}${note ? `\n${note}` : ""}`)
        .setTimestamp()],
    }).catch(() => {});
  } catch {}
}

// ---- prune-burst memory ----
const leaveTimes = new Map(); // guildId -> timestamps[]
function pruneBurst(guildId) {
  const now = Date.now();
  const arr = (leaveTimes.get(guildId) || []).filter((t) => now - t < PRUNE_WINDOW_MS);
  arr.push(now);
  leaveTimes.set(guildId, arr);
  if (leaveTimes.size > 200) leaveTimes.clear();
  return arr.length >= PRUNE_BURST;
}

module.exports = {
  EVERYONE_RE,
  MENTION_NUKE_COUNT,
  DANGEROUS_PERMS,
  getConfig,
  getOrCreate,
  isOn,
  isBypassed,
  fetchExecutor,
  punish,
  report,
  pruneBurst,
  debug,
};
