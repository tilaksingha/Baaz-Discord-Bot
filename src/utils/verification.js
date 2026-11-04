// Baaz ™ verification core — shared engine for the prefix command,
// persistent verify buttons/modal and the channel-purge event.
// Methods: button (one-click) · captcha (DM image code) · both.
// No slash here (prefix-only, protects budget).

const {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  PermissionsBitField,
} = require("discord.js");
const { createCanvas } = require("canvas");
const VerificationConfig = require("../models/VerificationConfig.js");
const VerificationLog = require("../models/VerificationLog.js");
const { METHODS } = require("../models/VerificationConfig.js");

const TICK = "<:check:1466333427304497153>";
const CROSS = "<:icons_cross:1466118143301652584>";

// In-memory captcha codes: `${guildId}:${userId}` → { code, expires }.
// 10-minute TTL with lazy sweep (no persistence needed — codes are single-use).
const captchaStore = new Map();
const CAPTCHA_TTL_MS = 10 * 60 * 1000;

function generateCaptchaCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  let out = "";
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function createCaptchaImage(code) {
  const W = 300, H = 120;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  // gradient background
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(1, "#cfe3ff");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  // noise dots
  for (let i = 0; i < 200; i++) {
    ctx.fillStyle = `rgb(${150 + Math.random() * 50 | 0},${150 + Math.random() * 50 | 0},${150 + Math.random() * 50 | 0})`;
    ctx.fillRect(Math.random() * W, Math.random() * H, 2, 2);
  }
  // interference lines
  for (let i = 0; i < 8; i++) {
    ctx.strokeStyle = `rgb(${100 + Math.random() * 50 | 0},${100 + Math.random() * 50 | 0},${100 + Math.random() * 50 | 0})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(Math.random() * W, Math.random() * H);
    ctx.lineTo(Math.random() * W, Math.random() * H);
    ctx.stroke();
  }
  // jittered characters
  ctx.font = "bold 42px sans-serif";
  ctx.textBaseline = "middle";
  const slice = W / (code.length + 1);
  for (let i = 0; i < code.length; i++) {
    const x = slice * (i + 1) + (Math.random() * 16 - 8);
    const y = H / 2 + (Math.random() * 30 - 15);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((Math.random() * 30 - 15) * Math.PI / 180);
    ctx.fillStyle = `rgb(${Math.random() * 100 | 0},${Math.random() * 100 | 0},${Math.random() * 100 | 0})`;
    ctx.fillText(code[i], -14, 0);
    ctx.restore();
  }
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, W - 2, H - 2);
  return canvas.toBuffer("image/png");
}

function putCaptcha(guildId, userId, code) {
  captchaStore.set(`${guildId}:${userId}`, { code, expires: Date.now() + CAPTCHA_TTL_MS });
  setTimeout(() => captchaStore.delete(`${guildId}:${userId}`), CAPTCHA_TTL_MS).unref?.();
  if (captchaStore.size > 1000) {
    const now = Date.now();
    for (const [k, v] of captchaStore) if (v.expires < now) captchaStore.delete(k);
  }
}

function takeCaptcha(guildId, userId) {
  const hit = captchaStore.get(`${guildId}:${userId}`);
  if (hit && hit.expires > Date.now()) return hit.code;
  captchaStore.delete(`${guildId}:${userId}`);
  return null;
}

function peekCaptcha(guildId, userId) {
  const hit = captchaStore.get(`${guildId}:${userId}`);
  return hit && hit.expires > Date.now() ? hit.code : null;
}

// Find or create the Verified role (green, sits just under the bot).
async function getOrCreateVerifiedRole(guild, wantedId) {
  if (wantedId) {
    const hit = guild.roles.cache.get(wantedId) || await guild.roles.fetch(wantedId).catch(() => null);
    if (hit) return { role: hit, created: false };
  }
  const existing = guild.roles.cache.find((r) => r.name === "Verified");
  if (existing) return { role: existing, created: false };
  const role = await guild.roles.create({
    name: "Verified",
    color: 0x23a55a,
    reason: "Baaz verification setup",
    permissions: [
      PermissionsBitField.Flags.ViewChannel,
      PermissionsBitField.Flags.SendMessages,
      PermissionsBitField.Flags.ReadMessageHistory,
      PermissionsBitField.Flags.UseExternalEmojis,
      PermissionsBitField.Flags.AddReactions,
      PermissionsBitField.Flags.AttachFiles,
      PermissionsBitField.Flags.EmbedLinks,
      PermissionsBitField.Flags.Connect,
      PermissionsBitField.Flags.Speak,
      PermissionsBitField.Flags.UseVoiceActivation,
    ],
  });
  // Seat just below the bot's lowest managed role so hierarchy stays valid.
  try {
    const managed = guild.members.me.roles.cache.filter((r) => r.managed);
    if (managed.size) {
      const floor = Math.min(...managed.map((r) => r.position)) - 1;
      await role.setPosition(Math.max(1, floor)).catch(() => {});
    }
  } catch {}
  return { role, created: true };
}

// Lock the server behind verification:
// verify channel → @everyone can view but not send; Verified hidden; bot full.
// Every other text/voice/category → @everyone hidden, Verified visible.
// Returns { fixed, failed }. Sequential on purpose (audit-safe, no 429 burst).
async function applyVerificationLocks(guild, verifyChannel, verifiedRole) {
  let fixed = 0; const failed = [];
  const everyone = guild.id;
  const me = guild.members.me;
  try {
    await verifyChannel.permissionOverwrites.edit(everyone, { ViewChannel: true, SendMessages: false, AddReactions: false }, { reason: "Baaz verification setup" });
    await verifyChannel.permissionOverwrites.edit(verifiedRole.id, { ViewChannel: false }, { reason: "Baaz verification setup" });
    await verifyChannel.permissionOverwrites.edit(me.id, { ViewChannel: true, SendMessages: true, ManageMessages: true, EmbedLinks: true, AttachFiles: true }, { reason: "Baaz verification setup" });
    fixed++;
  } catch { failed.push(verifyChannel.name); }
  for (const [, ch] of guild.channels.cache) {
    if (ch.id === verifyChannel.id) continue;
    if (![ChannelType.GuildText, ChannelType.GuildVoice, ChannelType.GuildCategory, ChannelType.GuildAnnouncement, ChannelType.GuildStageVoice, ChannelType.GuildForum].includes(ch.type)) continue;
    try {
      const cur = ch.permissionOverwrites.cache.get(everyone);
      if (!cur || cur.allow.has(PermissionsBitField.Flags.ViewChannel) || cur.deny.has(PermissionsBitField.Flags.ViewChannel) === false) {
        await ch.permissionOverwrites.edit(everyone, { ViewChannel: false }, { reason: "Baaz verification setup" }).catch(() => {});
      } else if (cur.deny.has(PermissionsBitField.Flags.ViewChannel)) {
        // already locked — still ensure Verified can see it
      }
      await ch.permissionOverwrites.edit(verifiedRole.id, { ViewChannel: true }, { reason: "Baaz verification setup" }).catch(() => {});
      fixed++;
    } catch { failed.push(ch.name); }
  }
  return { fixed, failed };
}

// Best-effort reopen: remove the verification locks (used by disable/reset).
async function removeVerificationLocks(guild, verifyChannel, verifiedRole) {
  const everyone = guild.id;
  const channels = [...guild.channels.cache.values()];
  if (verifyChannel && !channels.find((c) => c.id === verifyChannel.id)) channels.push(verifyChannel);
  for (const ch of channels) {
    try {
      if (verifyChannel && ch.id === verifyChannel.id) {
        await ch.permissionOverwrites.delete(everyone, "Baaz verification disabled").catch(() => {});
        if (verifiedRole) await ch.permissionOverwrites.delete(verifiedRole.id, "Baaz verification disabled").catch(() => {});
      } else if (verifiedRole) {
        await ch.permissionOverwrites.delete(verifiedRole.id, "Baaz verification disabled").catch(() => {});
      }
    } catch {}
  }
  // Re-open every channel to @everyone (mirrors the lock pass, sequential).
  for (const ch of guild.channels.cache.values()) {
    try {
      const cur = ch.permissionOverwrites.cache.get(everyone);
      if (cur?.deny.has(PermissionsBitField.Flags.ViewChannel)) {
        await ch.permissionOverwrites.edit(everyone, { ViewChannel: true }, { reason: "Baaz verification disabled" }).catch(() => {});
      }
    } catch {}
  }
}

function buildVerifyPanel(client, guild, method, config) {
  const cfg = config || {};
  const embed = new EmbedBuilder()
    .setColor(cfg.embedColor || client.color)
    .setTitle(cfg.embedTitle || "Server Verification Required")
    .setDescription(cfg.embedDescription || `**Welcome to ${guild.name}!**\n\nVerify yourself to unlock every channel and feature.`)
    .addFields(
      { name: "What happens after?", value: "• Access to all server channels\n• Chat, react and participate\n• The **Verified** role on your profile", inline: false },
    )
    .setFooter({ text: cfg.embedFooter || client.config.brandFooter || "Baaz ™ is Love" })
    .setTimestamp();
  const row = new ActionRowBuilder();
  if (method === "button" || method === "both") {
    row.addComponents(new ButtonBuilder().setCustomId("verify_btn").setLabel("Verify Now").setStyle(ButtonStyle.Success).setEmoji("✅"));
    embed.addFields({ name: "Quick Verification", value: "One click, instant access.", inline: true });
  }
  if (method === "captcha" || method === "both") {
    row.addComponents(new ButtonBuilder().setCustomId("verify_captcha").setLabel("Verify with CAPTCHA").setStyle(ButtonStyle.Primary).setEmoji("🔒"));
    embed.addFields({ name: "CAPTCHA Verification", value: "Solve an image code sent to your DMs — proves you're human.", inline: true });
  }
  return { embed, rows: row.components.length ? [row] : [] };
}

function captchaDMEmbed(client, guild) {
  return new EmbedBuilder().setColor(client.color)
    .setTitle(`Verify in ${guild.name}`)
    .setDescription("Type the **6-character code** from the image below.\nClick **Enter Code** and paste it into the popup.\n\nThe code expires in **10 minutes**.")
    .setFooter({ text: "Case-sensitive • Never share this code" });
}

async function verifyLog(client, guild, user, method, ok, note) {
  try {
    await VerificationLog.create({ guildId: guild.id, userId: user.id, method }).catch(() => {});
    const cfg = await VerificationConfig.findOne({ guildId: guild.id }).lean().catch(() => null);
    if (!cfg?.logChannelId) return;
    const ch = guild.channels.cache.get(cfg.logChannelId) || await guild.channels.fetch(cfg.logChannelId).catch(() => null);
    if (!ch?.isTextBased()) return;
    await ch.send({
      embeds: [new EmbedBuilder().setColor(ok ? client.color : "Red")
        .setTitle(ok ? "Member Verified" : "Verification Failed")
        .setDescription(`> **User:** <@${user.id}> (\`${user.id}\`)\n> **Method:** \`${method}\`${note ? `\n> **Note:** ${note}` : ""}`)
        .setTimestamp()],
    }).catch(() => {});
  } catch {}
}

// Shared grant: hierarchy-checked role add. Returns { error } on failure.
async function grantVerified(guild, member, role) {
  const me = guild.members.me;
  if (!role) return { error: "Verified role not found — run verification `fix` first." };
  if (member.roles.cache.has(role.id)) return { already: true };
  if (me.roles.highest.position <= role.position) {
    return { error: "My role is below the Verified role — drag my role higher in Server Settings → Roles." };
  }
  try {
    await member.roles.add(role, "Baaz verification");
  } catch {
    return { error: "Couldn't assign the role — check my **Manage Roles** permission." };
  }
  return {};
}

module.exports = {
  TICK, CROSS, METHODS,
  captchaStore, CAPTCHA_TTL_MS,
  generateCaptchaCode, createCaptchaImage, putCaptcha, takeCaptcha, peekCaptcha,
  getOrCreateVerifiedRole, applyVerificationLocks, removeVerificationLocks,
  buildVerifyPanel, captchaDMEmbed, verifyLog, grantVerified,
};
