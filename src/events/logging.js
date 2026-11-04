// Baaz ™ logging events — server audit delivery to webhook log channels.
// Setup: src/commands/Logging/logging.js (prefix + /logging). Engine:
// src/utils/loggingEngine.js (config cache + webhook send + recreate).
// Every handler is best-effort: logging never throws into other flows.

const { AuditLogEvent } = require("discord.js");
const { sendLog, logEmbed, fetchExecutor, debug } = require("../utils/loggingEngine.js");
const Logging = require("../models/LoggingSchema.js");

const slice = (s, n = 1000) => (s && s.length > n ? s.slice(0, n) + "…" : (s || "_none_"));
const userLine = (u) => (u ? `${u.tag} (<@${u.id}>)` : "_unknown_");

module.exports = async (client) => {
  // ================= MESSAGE LOGS =================
  client.on("messageDelete", async (message) => {
    try {
      if (!message?.guild || message.author?.bot) return;
      const ch = message.channel;
      const ex = await fetchExecutor(message.guild, AuditLogEvent.MessageDelete, message.author.id);
      await sendLog(client, message.guild.id, "message", logEmbed(client, "Message Deleted",
        `> **Author:** ${userLine(message.author)}\n> **Channel:** ${ch} \n> **Deleted by:** ${ex ? userLine(ex) : "_unknown_"}`, [
        { name: "Content", value: slice(message.content, 1000) },
        ...(message.attachments?.size ? [{ name: "Attachments", value: `${message.attachments.size} file(s)` }] : []),
      ]));
    } catch (err) { debug(`messageDelete skipped — ${err?.message || err}`); }
  });

  client.on("messageDeleteBulk", async (messages) => {
    try {
      const first = messages.first();
      if (!first?.guild) return;
      const humans = messages.filter((m) => !m.author?.bot).size;
      await sendLog(client, first.guild.id, "message", logEmbed(client, "Messages Bulk Deleted",
        `> **Channel:** ${first.channel}\n> **Count:** \`${messages.size}\` (incl. ${messages.size - humans} bot)`));
    } catch (err) { debug(`bulkDelete skipped — ${err?.message || err}`); }
  });

  client.on("messageUpdate", async (oldMsg, newMsg) => {
    try {
      if (!newMsg?.guild || newMsg.author?.bot) return;
      if ((oldMsg?.content ?? null) === (newMsg.content ?? null) || !newMsg.content) return;
      await sendLog(client, newMsg.guild.id, "message", logEmbed(client, "Message Edited",
        `> **Author:** ${userLine(newMsg.author)}\n> **Channel:** ${newMsg.channel}\n> [Jump to message](${newMsg.url})`, [
        { name: "Before", value: slice(oldMsg?.content, 500) },
        { name: "After", value: slice(newMsg.content, 500) },
      ]));
    } catch (err) { debug(`messageUpdate skipped — ${err?.message || err}`); }
  });

  client.on("channelPinsUpdate", async (channel) => {
    try {
      if (!channel?.guild) return;
      await sendLog(client, channel.guild.id, "message",
        logEmbed(client, "Channel Pins Updated", `> **Channel:** ${channel}\n> A message was pinned or unpinned.`));
    } catch {}
  });

  client.on("threadCreate", async (thread) => {
    try {
      if (!thread?.guild) return;
      await sendLog(client, thread.guild.id, "message",
        logEmbed(client, "Thread Created", `> **Thread:** ${thread.name}\n> **Parent:** ${thread.parent || "_unknown_"}\n> **Owner:** ${thread.ownerId ? `<@${thread.ownerId}>` : "_unknown_"}`));
    } catch {}
  });

  client.on("threadDelete", async (thread) => {
    try {
      if (!thread?.guild) return;
      await sendLog(client, thread.guild.id, "message",
        logEmbed(client, "Thread Deleted", `> **Thread:** ${thread.name || thread.id}\n> **Parent:** ${thread.parentId ? `<#${thread.parentId}>` : "_unknown_"}`));
    } catch {}
  });

  client.on("threadUpdate", async (oldT, newT) => {
    try {
      if (!newT?.guild) return;
      const changes = [];
      if (oldT?.name !== newT.name) changes.push(`name: \`${oldT?.name}\` → \`${newT.name}\``);
      if (oldT?.archived !== newT.archived) changes.push(newT.archived ? "archived" : "unarchived");
      if (oldT?.locked !== newT.locked) changes.push(newT.locked ? "locked" : "unlocked");
      if (!changes.length) return;
      await sendLog(client, newT.guild.id, "message",
        logEmbed(client, "Thread Updated", `> **Thread:** ${newT.name}\n> ${changes.join(" • ")}`));
    } catch {}
  });

  // ================= MEMBER LOGS =================
  client.on("guildMemberAdd", async (member) => {
    try {
      if (!member?.guild) return;
      const age = Math.floor(member.user.createdTimestamp / 1000);
      await sendLog(client, member.guild.id, "member", logEmbed(client, member.user.bot ? "Bot Added" : "Member Joined",
        `> **User:** ${userLine(member.user)}\n> **Account created:** <t:${age}:R>\n> **Members:** \`${member.guild.memberCount}\``));
    } catch {}
  });

  client.on("guildMemberRemove", async (member) => {
    try {
      if (!member?.guild) return;
      // Kicked? (audit check — ban has its own mod-log event)
      const kick = await fetchExecutor(member.guild, AuditLogEvent.MemberKick, member.id);
      const doc = await Logging.findOne({ guildId: member.guild.id }).lean().catch(() => null);
      const title = doc?.leaveTitle || (member.user?.bot ? "Bot Removed" : kick ? "Member Kicked" : "Member Left");
      const description = doc?.leaveDescription ||
        `> **User:** ${userLine(member.user)}${kick ? `\n> **Moderator:** ${userLine(kick)}` : ""}`;
      const embed = logEmbed(client, title, description);
      if (doc?.leaveColor) embed.setColor(doc.leaveColor);
      await sendLog(client, member.guild.id, "member", embed);
    } catch {}
  });

  client.on("guildMemberUpdate", async (oldM, newM) => {
    try {
      if (!newM?.guild || !oldM) return;
      const gid = newM.guild.id;

      // Nickname
      if (oldM.nickname !== newM.nickname) {
        await sendLog(client, gid, "member", logEmbed(client, "Nickname Updated",
          `> **User:** ${userLine(newM.user)}\n> **Before:** \`${oldM.nickname || "_none_"}\`\n> **After:** \`${newM.nickname || "_none_"}\``));
      }
      // Server avatar
      if (oldM.avatar !== newM.avatar) {
        await sendLog(client, gid, "member", logEmbed(client, "Server Avatar Changed", `> **User:** ${userLine(newM.user)}`));
      }
      // Boost add / remove → server logs
      if (!oldM.premiumSinceTimestamp && newM.premiumSinceTimestamp) {
        const doc = await Logging.findOne({ guildId: gid }).lean().catch(() => null);
        const title = doc?.boostTitle || "Server Boost Added";
        const description = doc?.boostDescription ||
          `> **User:** ${userLine(newM.user)}\n> **Boosts:** \`${newM.guild.premiumSubscriptionCount || 0}\``;
        const embed = logEmbed(client, title, description);
        if (doc?.boostColor) embed.setColor(doc.boostColor);
        await sendLog(client, gid, "server", embed);
      } else if (oldM.premiumSinceTimestamp && !newM.premiumSinceTimestamp) {
        const doc = await Logging.findOne({ guildId: gid }).lean().catch(() => null);
        const title = doc?.boostTitle || "Server Boost Removed";
        const description = doc?.boostDescription || `> **User:** ${userLine(newM.user)}`;
        const embed = logEmbed(client, title, description);
        if (doc?.boostColor) embed.setColor(doc.boostColor);
        await sendLog(client, gid, "server", embed);
      }
      // Timeout add / remove → mod logs
      if (oldM.communicationDisabledUntilTimestamp !== newM.communicationDisabledUntilTimestamp) {
        if (newM.communicationDisabledUntilTimestamp && newM.communicationDisabledUntilTimestamp > Date.now()) {
          const until = Math.floor(newM.communicationDisabledUntilTimestamp / 1000);
          await sendLog(client, gid, "mod", logEmbed(client, "Member Timed Out",
            `> **User:** ${userLine(newM.user)}\n> **Until:** <t:${until}:F> (<t:${until}:R>)`));
        } else {
          await sendLog(client, gid, "mod", logEmbed(client, "Timeout Removed", `> **User:** ${userLine(newM.user)}`));
        }
      }
      // Role add / take → role logs
      const added = newM.roles.cache.filter((r) => !oldM.roles.cache.has(r.id));
      const removed = oldM.roles.cache.filter((r) => !newM.roles.cache.has(r.id));
      if (added.size || removed.size) {
        const lines = [];
        if (added.size) lines.push(`**Added:** ${added.map((r) => `${r}`).join(" ").slice(0, 400)}`);
        if (removed.size) lines.push(`**Taken:** ${removed.map((r) => `${r}`).join(" ").slice(0, 400)}`);
        await sendLog(client, gid, "role", logEmbed(client, added.size && !removed.size ? "Role Added" : !added.size && removed.size ? "Role Taken" : "Roles Updated",
          `> **User:** ${userLine(newM.user)}\n> ${lines.join("\n> ")}`));
      }
    } catch (err) { debug(`memberUpdate skipped — ${err?.message || err}`); }
  });

  // ================= VOICE LOGS =================
  client.on("voiceStateUpdate", async (oldS, newS) => {
    try {
      const guild = newS?.guild || oldS?.guild;
      if (!guild) return;
      const member = newS?.member || oldS?.member;
      const tag = member ? userLine(member.user) : "_unknown_";
      const lines = [];

      if (!oldS?.channelId && newS?.channelId) lines.push(`joined ${newS.channel}`);
      else if (oldS?.channelId && !newS?.channelId) lines.push(`left ${oldS.channel || `<#${oldS.channelId}>`}`);
      else if (oldS?.channelId !== newS?.channelId) lines.push(`moved ${oldS.channel || "…"} → ${newS.channel}`);
      if (oldS?.serverMute !== newS?.serverMute) lines.push(newS.serverMute ? "server muted" : "server unmuted");
      if (oldS?.serverDeaf !== newS?.serverDeaf) lines.push(newS.serverDeaf ? "server deafened" : "server undeafened");
      if (oldS?.selfMute !== newS?.selfMute) lines.push(newS.selfMute ? "self muted" : "self unmuted");
      if (oldS?.selfDeaf !== newS?.selfDeaf) lines.push(newS.selfDeaf ? "self deafened" : "self undeafened");
      if (oldS?.streaming !== newS?.streaming) lines.push(newS.streaming ? "stream started" : "stream ended");
      if (oldS?.selfVideo !== newS?.selfVideo) lines.push(newS.selfVideo ? "video on" : "video off");
      if (!lines.length) return;

      const title = lines[0].startsWith("joined") ? "Voice Channel Join"
        : lines[0].startsWith("left") ? "Voice Channel Leave"
        : lines[0].startsWith("moved") ? "Voice Moved" : "Voice State Updated";
      await sendLog(client, guild.id, "voice", logEmbed(client, title, `> **User:** ${tag}\n> ${lines.join(" • ")}`));
    } catch {}
  });

  // ================= SERVER LOGS =================
  client.on("guildUpdate", async (oldG, newG) => {
    try {
      if (!newG) return;
      const changes = [];
      if (oldG?.name !== newG.name) changes.push(`name: \`${oldG?.name}\` → \`${newG.name}\``);
      if (oldG?.icon !== newG.icon) changes.push("icon updated");
      if (oldG?.banner !== newG.banner) changes.push("banner updated");
      if (oldG?.ownerId !== newG.ownerId) changes.push(`owner: <@${oldG?.ownerId}> → <@${newG.ownerId}>`);
      if (!changes.length) return;
      await sendLog(client, newG.id, "server", logEmbed(client, "Server Modified", `> ${changes.join("\n> ")}`));
    } catch {}
  });

  client.on("inviteCreate", async (invite) => {
    try {
      if (!invite?.guild) return;
      await sendLog(client, invite.guild.id, "server", logEmbed(client, "Invite Created",
        `> **Code:** \`${invite.code}\`\n> **Channel:** ${invite.channel}\n> **By:** ${invite.inviter ? userLine(invite.inviter) : "_unknown_"}\n> **Max uses:** \`${invite.maxUses || "∞"}\``));
    } catch {}
  });

  client.on("inviteDelete", async (invite) => {
    try {
      if (!invite?.guild) return;
      await sendLog(client, invite.guild.id, "server", logEmbed(client, "Invite Deleted",
        `> **Code:** \`${invite.code}\`\n> **Channel:** ${invite.channel || "_unknown_"}`));
    } catch {}
  });

  const emojiLog = (verb) => async (emoji) => {
    try {
      if (!emoji?.guild) return;
      await sendLog(client, emoji.guild.id, "server", logEmbed(client, `Emoji ${verb}`,
        `> **Name:** \`${emoji.name}\`\n> **Animated:** \`${emoji.animated ? "yes" : "no"}\``));
    } catch {}
  };
  client.on("emojiCreate", emojiLog("Created"));
  client.on("emojiUpdate", emojiLog("Updated"));
  client.on("emojiDelete", emojiLog("Deleted"));

  const eventLog = (verb) => async (event) => {
    try {
      if (!event?.guild) return;
      await sendLog(client, event.guild.id, "server", logEmbed(client, `Event ${verb}`, `> **Name:** \`${event.name || event.id}\``));
    } catch {}
  };
  client.on("guildScheduledEventCreate", eventLog("Created"));
  client.on("guildScheduledEventUpdate", eventLog("Updated"));
  client.on("guildScheduledEventDelete", eventLog("Deleted"));

  // ================= ROLE LOGS =================
  client.on("roleCreate", async (role) => {
    try {
      if (!role?.guild) return;
      await sendLog(client, role.guild.id, "role", logEmbed(client, "Role Created", `> **Role:** ${role} (\`${role.id}\`)`));
    } catch {}
  });

  client.on("roleDelete", async (role) => {
    try {
      if (!role?.guild) return;
      await sendLog(client, role.guild.id, "role", logEmbed(client, "Role Deleted", `> **Name:** \`${role.name}\` (\`${role.id}\`)`));
    } catch {}
  });

  client.on("roleUpdate", async (oldR, newR) => {
    try {
      if (!newR?.guild) return;
      const changes = [];
      if (oldR?.name !== newR.name) changes.push(`name: \`${oldR?.name}\` → \`${newR.name}\``);
      if (String(oldR?.color) !== String(newR.color)) changes.push("color updated");
      if (oldR?.hoist !== newR.hoist) changes.push(newR.hoist ? "hoisted" : "unhoisted");
      if (oldR?.mentionable !== newR.mentionable) changes.push(newR.mentionable ? "mentionable" : "not mentionable");
      if (oldR?.icon !== newR.icon) changes.push("icon updated");
      const oldPerms = oldR?.permissions?.toArray() || [];
      const newPerms = newR.permissions?.toArray() || [];
      const gained = newPerms.filter((p) => !oldPerms.includes(p));
      const lost = oldPerms.filter((p) => !newPerms.includes(p));
      if (gained.length || lost.length) {
        changes.push(`permissions updated${gained.length ? ` (+${gained.slice(0, 5).join(", ")}${gained.length > 5 ? ` +${gained.length - 5} more` : ""})` : ""}${lost.length ? ` (-${lost.slice(0, 5).join(", ")})` : ""}`);
      }
      if (!changes.length) return;
      await sendLog(client, newR.guild.id, "role", logEmbed(client, "Role Updated", `> **Role:** ${newR}\n> ${changes.join("\n> ")}`));
    } catch {}
  });

  // ================= CHANNEL LOGS =================
  const channelLog = (verb) => async (channel) => {
    try {
      if (!channel?.guild) return;
      const name = channel.name || channel.id;
      await sendLog(client, channel.guild.id, "channel", logEmbed(client, `Channel ${verb}`,
        `> **Name:** \`#${name}\`\n> **Type:** \`${channel.type}\`${channel.parentId ? `\n> **Category:** <#${channel.parentId}>` : ""}`));
    } catch {}
  };
  client.on("channelCreate", channelLog("Created"));
  client.on("channelDelete", channelLog("Deleted"));

  client.on("channelUpdate", async (oldC, newC) => {
    try {
      if (!newC?.guild) return;
      // Skip routine position-only shuffles.
      if (oldC?.name === newC.name && oldC?.topic === newC.topic && oldC?.parentId === newC.parentId &&
        JSON.stringify(oldC?.permissionOverwrites?.cache?.map((o) => o.id)) === JSON.stringify(newC?.permissionOverwrites?.cache?.map((o) => o.id))) return;
      const changes = [];
      if (oldC?.name !== newC.name) changes.push(`name: \`#${oldC?.name}\` → \`#${newC.name}\``);
      if (oldC?.topic !== newC.topic) changes.push("topic updated");
      if (oldC?.parentId !== newC.parentId) changes.push("moved category");
      changes.push("permissions/settings may have changed");
      await sendLog(client, newC.guild.id, "channel", logEmbed(client, "Channel Updated", `> **Channel:** ${newC}\n> ${changes.join("\n> ")}`));
    } catch {}
  });

  client.on("webhooksUpdate", async (channel) => {
    try {
      if (!channel?.guild) return;
      await sendLog(client, channel.guild.id, "channel",
        logEmbed(client, "Webhooks Updated", `> **Channel:** ${channel}\n> A webhook was created, deleted or modified.`));
    } catch {}
  });

  // ================= MOD LOGS =================
  client.on("guildBanAdd", async (ban) => {
    try {
      if (!ban?.guild) return;
      const ex = await fetchExecutor(ban.guild, AuditLogEvent.MemberBanAdd, ban.user?.id);
      await sendLog(client, ban.guild.id, "mod", logEmbed(client, "Member Banned",
        `> **User:** ${userLine(ban.user)}\n> **By:** ${ex ? userLine(ex) : "_unknown_"}${ban.reason ? "" : ""}`, ban.reason ? [{ name: "Reason", value: slice(ban.reason, 500) }] : []));
    } catch {}
  });

  client.on("guildBanRemove", async (ban) => {
    try {
      if (!ban?.guild) return;
      const ex = await fetchExecutor(ban.guild, AuditLogEvent.MemberBanRemove, ban.user?.id);
      await sendLog(client, ban.guild.id, "mod", logEmbed(client, "Member Unbanned",
        `> **User:** ${userLine(ban.user)}\n> **By:** ${ex ? userLine(ex) : "_unknown_"}`));
    } catch {}
  });

  // Kick + prune have no direct events — audit entry is the source.
  client.on("guildAuditLogEntryCreate", async (entry, guild) => {
    try {
      if (!guild) return;
      if (entry.action === AuditLogEvent.MemberKick) {
        const target = entry.target;
        await sendLog(client, guild.id, "mod", logEmbed(client, "Member Kicked",
          `> **User:** ${target ? `${target.tag || target} (<@${target.id || target}>)` : "_unknown_"}\n> **By:** ${entry.executor ? userLine(entry.executor) : "_unknown_"}`, entry.reason ? [{ name: "Reason", value: slice(entry.reason, 500) }] : []));
      } else if (entry.action === AuditLogEvent.MemberPrune) {
        const count = entry.extra?.removed ?? entry.changes?.find((c) => c.key === "members_removed")?.new ?? "?";
        await sendLog(client, guild.id, "member", logEmbed(client, "Members Pruned",
          `> **Removed:** \`${count}\` inactive member(s)\n> **By:** ${entry.executor ? userLine(entry.executor) : "_unknown_"}`));
      }
    } catch {}
  });
};
