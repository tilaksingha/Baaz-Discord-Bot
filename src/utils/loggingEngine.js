// Baaz ™ logging engine — config + webhook delivery for server logging.
// Delivery is ALWAYS via channel webhooks (bot never posts directly).
// Failures are silent/short: logging must never crash music or commands.

const { ChannelType, EmbedBuilder, PermissionsBitField, WebhookClient } = require("discord.js");
const Logging = require("../models/LoggingSchema.js");

const TYPES = ["message", "member", "voice", "server", "role", "channel", "mod"];
const CHANNEL_NAMES = {
  message: "message-logs",
  member: "member-logs",
  voice: "voice-logs",
  server: "server-logs",
  role: "role-logs",
  channel: "channel-logs",
  mod: "mod-logs",
};
const TYPE_LABEL = {
  message: "Message Logs",
  member: "Member Logs",
  voice: "Voice Logs",
  server: "Server Logs",
  role: "Role Logs",
  channel: "Channel Logs",
  mod: "Mod Logs",
};

// Short-lived config cache (voice/message events fire constantly).
const cache = new Map(); // guildId -> { doc, ts }
const CACHE_MS = 60 * 1000;
const hookClients = new Map(); // webhookUrl -> WebhookClient

function debug(msg, meta) {
  try { require("../console/designerConsole").debug("LOGGING", msg, meta); } catch {}
}

async function getConfig(guildId, fresh = false) {
  const hit = cache.get(guildId);
  if (!fresh && hit && Date.now() - hit.ts < CACHE_MS) return hit.doc;
  const doc = await Logging.findOne({ guildId }).lean().catch(() => null);
  cache.set(guildId, { doc, ts: Date.now() });
  return doc;
}

function dropCache(guildId) {
  cache.delete(guildId);
}

function isTypeOn(doc, type) {
  if (!doc || doc.enabled === false) return false;
  if (doc.types && doc.types[type] === false) return false;
  return true;
}

function hookFor(url) {
  let hook = hookClients.get(url);
  if (!hook) {
    hook = new WebhookClient({ url });
    hookClients.set(url, hook);
    if (hookClients.size > 200) hookClients.clear();
  }
  return hook;
}

// Core delivery: embed -> type's webhook. Recreates the webhook once if it
// was deleted manually, then gives up silently.
async function sendLog(client, guildId, type, embed) {
  try {
    const doc = await getConfig(guildId);
    if (!isTypeOn(doc, type)) return false;
    const channelId = doc.channels?.[type];
    let url = doc.webhooks?.[type];
    if (!channelId || !url) return false;

    try {
      await hookFor(url).send({ embeds: [embed] });
      return true;
    } catch (err) {
      // Unknown webhook (deleted) → recreate once via the channel.
      if (String(err?.code) !== "10015") return false;
      try {
        const guild = client.guilds.cache.get(guildId);
        const channel = guild?.channels.cache.get(channelId) || await guild?.channels.fetch(channelId).catch(() => null);
        if (!channel?.isTextBased()) return false;
        const hook = await channel.createWebhook({ name: "Baaz Logs" }).catch(() => null);
        if (!hook?.url) return false;
        await Logging.updateOne({ guildId }, { $set: { [`webhooks.${type}`]: hook.url } }).catch(() => {});
        dropCache(guildId);
        hookClients.delete(url);
        await hookFor(hook.url).send({ embeds: [embed] }).catch(() => {});
        return true;
      } catch { return false; }
    }
  } catch { return false; }
}

function logEmbed(client, title, description, fields) {
  const e = new EmbedBuilder()
    .setColor(client.color)
    .setTitle(title)
    .setDescription(description)
    .setTimestamp();
  if (fields?.length) e.addFields(fields.slice(0, 10));
  return e;
}

// Best-effort executor lookup ("who did it") via audit log.
async function fetchExecutor(guild, actionType, targetId, msWindow = 8000) {
  try {
    if (!guild.members.me?.permissions.has(PermissionsBitField.Flags.ViewAuditLog)) return null;
    const logs = await guild.fetchAuditLogs({ type: actionType, limit: 3 }).catch(() => null);
    const entry = logs?.entries.find((en) => !targetId || String(en.target?.id || en.targetId) === String(targetId));
    if (!entry || Date.now() - entry.createdTimestamp > msWindow) return null;
    return entry.executor || null;
  } catch { return null; }
}

// Create "Server Logs" category (admins-only) + 7 channels + webhooks.
async function autoSetup(client, guild) {
  const me = guild.members.me;
  if (!me?.permissions.has(PermissionsBitField.Flags.ManageChannels)) {
    throw new Error("I need **Manage Channels** permission.");
  }
  if (!me?.permissions.has(PermissionsBitField.Flags.ManageWebhooks)) {
    throw new Error("I need **Manage Webhooks** permission.");
  }

  const existing = await Logging.findOne({ guildId: guild.id });
  if (existing?.channels && Object.keys(existing.channels).length) {
    throw new Error("Logging is already set up. Use `logging config` to view or `logging reset confirm` to redo.");
  }

  // Admins-only overwrites: deny @everyone, allow Administrator roles + the bot.
  const adminRoles = guild.roles.cache.filter((r) => !r.managed && r.id !== guild.id && r.permissions.has(PermissionsBitField.Flags.Administrator));
  const overwrites = [
    { id: guild.id, deny: [PermissionsBitField.Flags.ViewChannel] },
    { id: client.user.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ManageWebhooks] },
    ...adminRoles.map((r) => ({ id: r.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.ReadMessageHistory] })),
  ];

  const category = await guild.channels.create({
    name: "Server Logs",
    type: ChannelType.GuildCategory,
    permissionOverwrites: overwrites,
    reason: "Baaz logging auto setup",
  });

  const channels = {};
  const webhooks = {};
  for (const type of TYPES) {
    const channel = await guild.channels.create({
      name: CHANNEL_NAMES[type],
      type: ChannelType.GuildText,
      parent: category.id,
      permissionOverwrites: overwrites,
      topic: `Baaz ${TYPE_LABEL[type]} — automated logs via webhook`,
      reason: "Baaz logging auto setup",
    });
    const hook = await channel.createWebhook({ name: "Baaz Logs", reason: "Baaz logging auto setup" });
    channels[type] = channel.id;
    webhooks[type] = hook.url;
  }

  await Logging.findOneAndUpdate(
    { guildId: guild.id },
    {
      guildId: guild.id,
      enabled: true,
      types: { message: true, member: true, voice: true, server: true, role: true, channel: true, mod: true },
      autoCreated: true,
      categoryId: category.id,
      channels,
      webhooks,
    },
    { upsert: true }
  );
  dropCache(guild.id);
  return { category, channels };
}

// Manual wiring: `logging setup <type> #channel` (creates webhook, enables type).
// Reuses existing webhook for the same channel/type if one exists.
async function manualSetup(client, guild, type, channel) {
  if (!TYPES.includes(type)) throw new Error(`Unknown log type. Choose: ${TYPES.join(", ")}`);
  if (!channel?.isTextBased()) throw new Error("Provide a valid text channel.");
  if (!guild.members.me?.permissions.has(PermissionsBitField.Flags.ManageWebhooks)) {
    throw new Error("I need **Manage Webhooks** permission.");
  }

  // Check for existing webhook in this channel for this type
  const existingDoc = await Logging.findOne({ guildId: guild.id }).lean().catch(() => null);
  const existingWebhookUrl = existingDoc?.webhooks?.[type];
  let hook;

  if (existingWebhookUrl) {
    // Try to reuse existing webhook by fetching it
    try {
      const existingHook = new WebhookClient({ url: existingWebhookUrl });
      // Test if webhook is still valid
      await existingHook.send({ content: "." }).catch(() => {});
      hook = existingHook;
    } catch {
      // Webhook invalid/deleted, will create new one below
      hook = null;
    }
  }

  if (!hook) {
    hook = await channel.createWebhook({ name: "Baaz Logs", reason: `Baaz logging setup (${type})` });
  }

  await Logging.findOneAndUpdate(
    { guildId: guild.id },
    {
      $set: {
        [`channels.${type}`]: channel.id,
        [`webhooks.${type}`]: hook.url,
        [`types.${type}`]: true,
        enabled: true,
      },
    },
    { upsert: true }
  );
  dropCache(guild.id);
  return hook;
}

// Reset: clear DB config + delete auto-created category (channels + webhooks die with it).
async function resetLogging(client, guild) {
  const doc = await Logging.findOne({ guildId: guild.id });
  if (!doc) return { cleared: false };
  if (doc.autoCreated && doc.categoryId) {
    try {
      const cat = guild.channels.cache.get(doc.categoryId) || await guild.channels.fetch(doc.categoryId).catch(() => null);
      if (cat) await cat.delete("Baaz logging reset").catch(() => {});
    } catch {}
  }
  try {
    await Logging.deleteOne({ guildId: guild.id });
  } catch (err) {
    // DB delete failed - don't report success
    return { cleared: false, error: err?.message || "delete failed" };
  }
  dropCache(guild.id);
  return { cleared: true };
}

module.exports = {
  TYPES,
  CHANNEL_NAMES,
  TYPE_LABEL,
  getConfig,
  dropCache,
  isTypeOn,
  sendLog,
  logEmbed,
  fetchExecutor,
  autoSetup,
  manualSetup,
  resetLogging,
  debug,
};
