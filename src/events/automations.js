// Baaz ™ Automations engine — makes autorole / autoresponder / autoreact /
// greet / afk / media / vcrole / notify fire.
// Setup lives in src/commands/Automations/ (prefix-only, no slash slots).
// This file only EXECUTES stored configs:
//   guildMemberAdd → autoroles + greet channel message
//   messageCreate  → autoresponses + autoreacts + AFK + media-only
//   voiceStateUpdate → VC roles add/remove
//   presenceUpdate   → streamer alerts (6h cooldown per streamer)
// All failures are silent/short — automations must never spam logs or crash
// the main command flow (separate listener, like memberjoin.js).

const { EmbedBuilder } = require("discord.js");
const Autorole = require("../models/AutoroleSchema.js");
const Autoresponder = require("../models/AutoresponderSchema.js");
const Autoreact = require("../models/AutoreactSchema.js");
const Greet = require("../models/GreetSchema.js");
const Afk = require("../models/AfkSchema.js");
const Media = require("../models/MediaSchema.js");
const Vcrole = require("../models/VcroleSchema.js");
const Notify = require("../models/NotifySchema.js");
const { renderGreet, streamPlatform, isMediaMessage, NOTIFY_COOLDOWN_MS } = require("../utils/automationHelpers.js");

// Guard against duplicate DMs from concurrent mention events for the same AFK user.
const afkDmGuard = new Set(); // key: `${guildId}:${userId}`

function setupSkipped(message) {
  // Never run automations inside the music setup-request channel.
  return (async () => {
    try {
      const SetupSchema = require("../models/SetupSchema.js");
      const setup = await SetupSchema.findOne({ guildId: message.guild.id }).lean();
      return !!(setup && setup.channelId === message.channel.id);
    } catch { return false; }
  })();
}

module.exports = async (client) => {
  // ---------- autorole on join ----------
  client.on("guildMemberAdd", async (member) => {
    try {
      if (!member?.guild) return;
      const doc = await Autorole.findOne({ guildId: member.guild.id }).lean();
      if (!doc) return;
      const roleIds = member.user.bot ? (doc.bots || []) : (doc.humans || []);
      if (!roleIds.length) return;

      const me = member.guild.members.me;
      if (!me?.permissions.has("ManageRoles")) return;

      for (const roleId of roleIds) {
        try {
          const role = member.guild.roles.cache.get(roleId) || await member.guild.roles.fetch(roleId).catch(() => null);
          if (!role || role.managed) continue;
          if (role.position >= me.roles.highest.position) continue;
          if (member.roles.cache.has(role.id)) continue;
          await member.roles.add(role, "Baaz autorole").catch(() => {});
        } catch {}
      }
    } catch (err) {
      try { require("../console/designerConsole").debug("AUTOMATION", `autorole skipped — ${err?.message || err}`); } catch {}
    }
  });

  // ---------- autoresponder + autoreact on message ----------
  client.on("messageCreate", async (message) => {
    try {
      if (!message?.guild || message.author?.bot || !message.content) return;

      if (await setupSkipped(message)) return;

      const content = message.content.trim();
      const lower = content.toLowerCase();

      // 1. Autoresponder — exact (case-insensitive) match.
      try {
        const hit = await Autoresponder.findOne({ guildId: message.guild.id, name: lower }).lean();
        if (hit?.response) {
          await message.channel.send(hit.response).catch(() => {});
        }
      } catch {}

      // 2. Autoreact — substring (case-insensitive) match.
      try {
        if (message.guild.members.me?.permissionsIn(message.channel)?.has("AddReactions")) {
          const triggers = await Autoreact.find({ guildId: message.guild.id }).lean();
          for (const t of triggers) {
            if (!t?.trigger || !lower.includes(t.trigger)) continue;
            for (const emoji of (t.emojis || []).slice(0, 5)) {
              try { await message.react(emoji); } catch {}
            }
            break; // one trigger per message (first match wins)
          }
        }
      } catch {}
    } catch {}
  });

  // ---------- greet preview target: reuse renderGreet for join messages ----------
  client.on("guildMemberAdd", async (member) => {
    try {
      if (!member?.guild || member.user?.bot) return;
      const doc = await Greet.findOne({ guildId: member.guild.id }).lean().catch(() => null);
      if (!doc?.channelId) return;
      const channel = member.guild.channels.cache.get(doc.channelId)
        || await member.guild.channels.fetch(doc.channelId).catch(() => null);
      if (!channel?.isTextBased()) return;
      const text = renderGreet(doc.message, member).slice(0, 2000);
      const embedColor = doc.embedColor || client.color || "#333337";
      const embed = new EmbedBuilder()
        .setColor(embedColor)
        .setTitle(doc.embedTitle || `Welcome, ${member.user.username}!`)
        .setDescription(doc.embedDescription || text)
        .setThumbnail(member.user.displayAvatarURL());
      await channel.send({ embeds: [embed] }).catch(() => {});
    } catch {}
  });

  // ---------- AFK: auto-clear + mention notices ----------
  client.on("messageCreate", async (message) => {
    try {
      if (!message?.guild || message.author?.bot) return;
      if (await setupSkipped(message)) return;

      // 1. Author back → clear + welcome-back summary.
      let cleared = null;
      try {
        cleared = await Afk.findOneAndUpdate(
          { guildId: message.guild.id, userId: message.author.id, reason: { $exists: true, $ne: null } },
          { $unset: { reason: "", at: "", mentions: "" } },
        ).catch(() => null);
      } catch {}
      if (cleared) {
        const _secs = 0;
        await message.reply(`Welcome back, ${message.author} — AFK cleared.`).catch(() => {});
      }

      // 2. Mentions of AFK users → one notice per message (max 3 shown).
      try {
        const ids = [...new Set(
          [...(message.mentions.users?.values() || [])]
            .map((u) => u.id)
            .filter((id) => id !== message.author.id)
        )].slice(0, 5);
        if (!ids.length) return;
        const afks = await Afk.find({ guildId: message.guild.id, userId: { $in: ids }, reason: { $exists: true, $ne: null } }).lean().catch(() => []);
        if (!afks.length) return;
        await Afk.updateMany(
          { guildId: message.guild.id, userId: { $in: afks.map((a) => a.userId) } },
          { $inc: { mentions: 1 } }
        ).catch(() => {});
        const lines = afks.slice(0, 3).map((a) => {
          const since = Math.floor(new Date(a.at).getTime() / 1000);
          const dmReasonPart = a.dmReason ? ` (DM reason: *${a.dmReason}*)` : "";
          return `> <@${a.userId}> is AFK: **${String(a.reason).slice(0, 100)}** (<t:${since}:R>)` + dmReasonPart;
        });
        await message.reply(lines.join("\n")).catch(() => {});
        // DM opt-in (afk dm on): tell the AFK user who mentioned them.
        try {
          const wantDm = afks.filter((a) => a.dm);
          for (const a of wantDm.slice(0, 3)) {
            const guardKey = `${message.guild.id}:${a.userId}`;
            if (afkDmGuard.has(guardKey)) continue;
            afkDmGuard.add(guardKey);
            const u = await client.users.fetch(a.userId).catch(() => null);
            if (!u) { afkDmGuard.delete(guardKey); continue; }
            await u.send({
              embeds: [new EmbedBuilder().setColor(client.color || "#333337")
                .setTitle(`You were mentioned in ${message.guild.name}`)
                .setDescription(`**${message.author.tag}:** ${String(message.content).slice(0, 300) || "_ _"}\n\n[Jump to message](${message.url})${a.dmReason ? `\n\n*DM notification reason: ${a.dmReason}*` : ""}`)
                .setTimestamp()],
            }).then(() => afkDmGuard.delete(guardKey)).catch(() => afkDmGuard.delete(guardKey));
          }
        } catch {}
      } catch {}
    } catch {}
  });

  // ---------- media-only enforcement ----------
  client.on("messageCreate", async (message) => {
    try {
      if (!message?.guild || message.author?.bot || !message.content && !message.attachments?.size) return;
      if (await setupSkipped(message)) return;
      const doc = await Media.findOne({ guildId: message.guild.id }).lean().catch(() => null);
      if (!doc?.channels?.includes(message.channel.id)) return;
      if (isMediaMessage(message)) return;
      if (doc.bypass?.includes(message.author.id)) return;
      try {
        if (message.member?.permissions?.has("ManageGuild")) return;
      } catch {}
      const me = message.guild.members.me;
      if (!me?.permissionsIn?.(message.channel)?.has("ManageMessages")) return;
      await message.delete().catch(() => {});
      const warn = await message.channel.send(`${message.author} — this channel is **media-only** (attachments/stickers).`).catch(() => null);
      if (warn) setTimeout(() => warn.delete().catch(() => {}), 5000);
    } catch {}
  });

  // ---------- VC roles ----------
  client.on("voiceStateUpdate", async (oldS, newS) => {
    try {
      const member = newS?.member || oldS?.member;
      const guild = newS?.guild || oldS?.guild;
      if (!member || !guild || member.user.bot) return;
      const doc = await Vcrole.findOne({ guildId: guild.id }).lean().catch(() => null);
      if (!doc?.roles?.length) return;
      const me = guild.members.me;
      if (!me?.permissions.has("ManageRoles")) return;

      if (newS?.channelId && !oldS?.channelId) {
        // Joined voice → add missing roles.
        for (const roleId of doc.roles) {
          try {
            if (member.roles.cache.has(roleId)) continue;
            const role = guild.roles.cache.get(roleId) || await guild.roles.fetch(roleId).catch(() => null);
            if (!role || role.managed || role.position >= me.roles.highest.position) continue;
            await member.roles.add(role, "Baaz VC role").catch(() => {});
          } catch {}
        }
      } else if (oldS?.channelId && !newS?.channelId) {
        // Left voice → strip them back.
        for (const roleId of doc.roles) {
          try {
            if (!member.roles.cache.has(roleId)) continue;
            const role = guild.roles.cache.get(roleId);
            if (role && role.position >= me.roles.highest.position) continue;
            await member.roles.remove(roleId, "Baaz VC role left").catch(() => {});
          } catch {}
        }
      }
    } catch {}
  });

  // ---------- streamer alerts (presence) ----------
  client.on("presenceUpdate", async (oldP, newP) => {
    try {
      const member = newP?.member;
      const guild = newP?.guild || member?.guild;
      if (!member || !guild || member.user.bot) return;
      const activity = (newP?.activities || []).find((a) => streamPlatform(a));
      if (!activity) return;
      const platform = streamPlatform(activity);
      const doc = await Notify.findOne({ guildId: guild.id }).catch(() => null);
      const sub = doc?.subs?.find((s) => s.type === platform);
      if (!sub) return;
      const key = `${member.id}:${platform}`;
      const last = doc.cool?.[key] || 0;
      if (Date.now() - last < NOTIFY_COOLDOWN_MS) return;
      const channel = guild.channels.cache.get(sub.channelId)
        || await guild.channels.fetch(sub.channelId).catch(() => null);
      if (!channel?.isTextBased()) return;
      await channel.send({
        content: `<@&${sub.roleId}>`,
        embeds: [new EmbedBuilder().setColor(client.color || "#333337")
          .setTitle(`${member.user.username} is live on ${platform === "twitch" ? "Twitch" : "YouTube"}!`)
          .setURL(activity.url)
          .setThumbnail(member.user.displayAvatarURL())
          .setDescription(`**${activity.details || activity.name || "Streaming now"}**\n${activity.url}`)
          .setTimestamp()],
      }).catch(() => {});
      doc.cool = { ...(doc.cool || {}), [key]: Date.now() };
      await doc.save().catch(() => {});
    } catch {}
  });
};
