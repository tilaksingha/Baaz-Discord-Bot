// Baaz ™ antinuke listeners — audit-log guards with auto-recovery.
// Setup: src/commands/Antinuke/*. Core: src/utils/antinuke.js.
// Every guard: config on? → executor via audit (fresh + rate-guarded) →
// bypass? → punish → revert. All best-effort, never throws into other flows.

const { AuditLogEvent, PermissionsBitField } = require("discord.js");
const {
  EVERYONE_RE,
  MENTION_NUKE_COUNT,
  DANGEROUS_PERMS,
  getConfig,
  isOn,
  isBypassed,
  fetchExecutor,
  punish,
  pruneBurst,
  debug,
} = require("../utils/antinuke.js");

async function guard(client, guild, actionType, targetId, context, recover) {
  let doc = null;
  try {
    doc = await getConfig(guild.id);
  } catch { return; }
  if (!isOn(doc)) return;
  const found = await fetchExecutor(guild, actionType, targetId);
  if (!found) return; // no fresh audit entry — don't guess
  const executorId = found.executor?.id;
  if (!executorId || isBypassed(client, guild, executorId, doc)) return;
  await punish(client, guild, executorId, context);
  if (recover) {
    try { await recover(); } catch (err) { debug(`recovery failed (${context}) — ${err?.message || err}`); }
  }
}

function overwriteSnapshot(channel) {
  try {
    return [...(channel.permissionOverwrites?.cache?.values() || [])].map((o) => ({
      id: o.id, allow: o.allow, deny: o.deny,
    }));
  } catch { return []; }
}

module.exports = async (client) => {
  // ---- ban / kick ----
  client.on("guildBanAdd", async (ban) => {
    try {
      if (!ban?.guild) return;
      const uid = ban.user?.id;
      await guard(client, ban.guild, AuditLogEvent.MemberBanAdd, uid, `member banned (${ban.user?.tag || uid})`, async () => {
        await ban.guild.members.unban(uid, "antinuke recovery").catch(() => {});
      });
    } catch {}
  });

  client.on("guildMemberRemove", async (member) => {
    try {
      if (!member?.guild) return;
      // Kick: audit entry names the kicker.
      const kick = await fetchExecutor(member.guild, AuditLogEvent.MemberKick, member.id);
      if (kick?.executor?.id) {
        const doc = await getConfig(member.guild.id);
        if (isOn(doc) && !isBypassed(client, member.guild, kick.executor.id, doc)) {
          await punish(client, member.guild, kick.executor.id, `member kicked (${member.user?.tag || member.id})`);
          return;
        }
      }
      // Prune: burst of leaves + a recent prune audit entry.
      if (pruneBurst(member.guild.id)) {
        const prune = await fetchExecutor(member.guild, AuditLogEvent.MemberPrune, null);
        if (prune?.executor?.id) {
          const doc = await getConfig(member.guild.id);
          if (isOn(doc) && !isBypassed(client, member.guild, prune.executor.id, doc)) {
            await punish(client, member.guild, prune.executor.id, "members pruned");
          }
        }
      }
    } catch {}
  });

  // ---- bot added: ban the bot, punish the inviter ----
  client.on("guildMemberAdd", async (member) => {
    try {
      if (!member?.guild || !member.user?.bot) return;
      const doc = await getConfig(member.guild.id);
      if (!isOn(doc)) return;
      const found = await fetchExecutor(member.guild, AuditLogEvent.BotAdd, member.id);
      const inviterId = found?.executor?.id;
      if (inviterId && !isBypassed(client, member.guild, inviterId, doc)) {
        await member.ban({ reason: "antinuke: unauthorized bot", deleteMessageSeconds: 0 }).catch(() => {});
        await punish(client, member.guild, inviterId, `unauthorized bot added (${member.user.tag})`);
      }
    } catch {}
  });

  // ---- channels ----
  client.on("channelCreate", async (channel) => {
    try {
      if (!channel?.guild) return;
      await guard(client, channel.guild, AuditLogEvent.ChannelCreate, channel.id, `channel created (#${channel.name})`, async () => {
        await channel.delete("antinuke recovery").catch(() => {});
      });
    } catch {}
  });

  client.on("channelDelete", async (channel) => {
    try {
      if (!channel?.guild) return;
      const snap = {
        name: channel.name, type: channel.type, parentId: channel.parentId,
        position: channel.position, topic: channel.topic, nsfw: channel.nsfw,
        rateLimitPerUser: channel.rateLimitPerUser, bitrate: channel.bitrate,
        userLimit: channel.userLimit, overwrites: overwriteSnapshot(channel),
      };
      await guard(client, channel.guild, AuditLogEvent.ChannelDelete, channel.id, `channel deleted (#${snap.name})`, async () => {
        const created = await channel.guild.channels.create({
          name: snap.name, type: snap.type, parent: snap.parentId,
          topic: snap.topic ?? undefined, nsfw: snap.nsfw ?? undefined,
          rateLimitPerUser: snap.rateLimitPerUser ?? undefined,
          bitrate: snap.bitrate ?? undefined, userLimit: snap.userLimit ?? undefined,
          permissionOverwrites: snap.overwrites,
          reason: "antinuke recovery",
        }).catch(() => null);
        if (created && typeof snap.position === "number") await created.setPosition(snap.position).catch(() => {});
      });
    } catch {}
  });

  client.on("channelUpdate", async (oldCh, newCh) => {
    try {
      if (!newCh?.guild) return;
      const damaged = oldCh?.name !== newCh.name || oldCh?.topic !== newCh.topic ||
        JSON.stringify(overwriteSnapshot(oldCh)) !== JSON.stringify(overwriteSnapshot(newCh));
      if (!damaged) return; // position/parent shuffles alone are ignored
      await guard(client, newCh.guild, AuditLogEvent.ChannelUpdate, newCh.id, `channel updated (#${newCh.name})`, async () => {
        if (oldCh?.name !== newCh.name) await newCh.setName(oldCh.name, "antinuke recovery").catch(() => {});
        if (oldCh?.topic !== newCh.topic && "setTopic" in newCh) await newCh.setTopic(oldCh.topic, "antinuke recovery").catch(() => {});
        try {
          if (JSON.stringify(overwriteSnapshot(oldCh)) !== JSON.stringify(overwriteSnapshot(newCh))) {
            await newCh.permissionOverwrites.set(overwriteSnapshot(oldCh)).catch(() => {});
          }
        } catch {}
      });
    } catch {}
  });

  // ---- roles ----
  client.on("roleCreate", async (role) => {
    try {
      if (!role?.guild) return;
      await guard(client, role.guild, AuditLogEvent.RoleCreate, role.id, `role created (@${role.name})`, async () => {
        await role.delete("antinuke recovery").catch(() => {});
      });
    } catch {}
  });

  client.on("roleDelete", async (role) => {
    try {
      if (!role?.guild) return;
      const snap = { name: role.name, color: role.color, hoist: role.hoist, permissions: role.permissions, mentionable: role.mentionable, position: role.rawPosition };
      await guard(client, role.guild, AuditLogEvent.RoleDelete, role.id, `role deleted (@${snap.name})`, async () => {
        const created = await role.guild.roles.create({
          name: snap.name, color: snap.color, hoist: snap.hoist,
          permissions: snap.permissions, mentionable: snap.mentionable,
          reason: "antinuke recovery",
        }).catch(() => null);
        if (created && typeof snap.position === "number") await created.setPosition(snap.position).catch(() => {});
      });
    } catch {}
  });

  client.on("roleUpdate", async (oldR, newR) => {
    try {
      if (!newR?.guild) return;
      const damaged = oldR?.name !== newR.name || oldR?.color !== newR.color ||
        oldR?.hoist !== newR.hoist || oldR?.mentionable !== newR.mentionable ||
        String(oldR?.permissions?.bitfield) !== String(newR?.permissions?.bitfield);
      if (!damaged) return;
      await guard(client, newR.guild, AuditLogEvent.RoleUpdate, newR.id, `role updated (@${newR.name})`, async () => {
        await newR.edit({
          name: oldR.name, color: oldR.color, hoist: oldR.hoist,
          permissions: oldR.permissions, mentionable: oldR.mentionable,
        }, "antinuke recovery").catch(() => {});
      });
    } catch {}
  });

  // ---- webhooks (only WebhooksUpdate exists in discord.js) ----
  client.on("webhooksUpdate", async (channel) => {
    try {
      if (!channel?.guild) return;
      for (const action of [AuditLogEvent.WebhookCreate, AuditLogEvent.WebhookUpdate, AuditLogEvent.WebhookDelete]) {
        const found = await fetchExecutor(channel.guild, action, null);
        if (!found?.executor?.id) continue;
        const doc = await getConfig(channel.guild.id);
        if (!isOn(doc) || isBypassed(client, channel.guild, found.executor.id, doc)) return;
        if (action === AuditLogEvent.WebhookCreate && found.entry?.targetId) {
          try {
            const hooks = await channel.fetchWebhooks().catch(() => null);
            await hooks?.get(found.entry.targetId)?.delete("antinuke recovery").catch(() => {});
          } catch {}
        }
        await punish(client, channel.guild, found.executor.id, `webhook ${action === AuditLogEvent.WebhookCreate ? "created" : action === AuditLogEvent.WebhookDelete ? "deleted" : "updated"} (#${channel.name})`);
        return;
      }
    } catch {}
  });

  // ---- @everyone abuse (message-based; automod handles 6–10 mentions, never literals) ----
  client.on("messageCreate", async (message) => {
    try {
      if (!message?.guild || message.author?.bot || !message.content) return;
      const count = message.mentions.users.size + message.mentions.roles.size;
      const nukePing = EVERYONE_RE.test(message.content) || count > MENTION_NUKE_COUNT;
      if (!nukePing) return;
      const doc = await getConfig(message.guild.id);
      if (!isOn(doc) || isBypassed(client, message.guild, message.author.id, doc)) return;
      // Server admins announcing are never nuked for a ping.
      try {
        if (message.member?.permissions?.has(PermissionsBitField.Flags.ManageGuild)) return;
      } catch {}
      await message.delete().catch(() => {});
      const member = message.member || await message.guild.members.fetch(message.author.id).catch(() => null);
      const me = message.guild.members.me;
      if (member && me?.permissions.has(PermissionsBitField.Flags.ModerateMembers) &&
        member.roles.highest.position < me.roles.highest.position) {
        await member.timeout(3600000, "antinuke: mass ping").catch(() => {});
      }
      const { modLog } = require("../utils/moderation.js");
      await modLog(client, message.guild.id, "Antinuke Action",
        `> **Event:** mass ping (${count} mentions)\n> **Violator:** <@${message.author.id}> (\`${message.author.id}\`)\n> **Action:** message deleted + 1h timeout`).catch(() => {});
    } catch {}
  });

  // ---- guild update (name revert; icon/banner need bytes — logged only) ----
  client.on("guildUpdate", async (oldG, newG) => {
    try {
      if (!newG) return;
      if (oldG?.name === newG.name) return;
      await guard(client, newG, AuditLogEvent.GuildUpdate, newG.id, "server renamed", async () => {
        await newG.setName(oldG.name, "antinuke recovery").catch(() => {});
      });
    } catch {}
  });

  // ---- integrations (event carries no detail — resolve via audit) ----
  client.on("guildIntegrationsUpdate", async (guild) => {
    try {
      if (!guild) return;
      const found = await fetchExecutor(guild, AuditLogEvent.IntegrationCreate, null);
      if (!found?.executor?.id) return;
      const doc = await getConfig(guild.id);
      if (!isOn(doc) || isBypassed(client, guild, found.executor.id, doc)) return;
      if (found.entry?.targetId) {
        try {
          const integrations = await guild.fetchIntegrations().catch(() => null);
          const it = integrations?.get(found.entry.targetId);
          if (it && typeof it.delete === "function") await it.delete("antinuke recovery").catch(() => {});
        } catch {}
      }
      await punish(client, guild, found.executor.id, "integration created");
    } catch {}
  });

  // ---- dangerous role granted to a member ----
  client.on("guildMemberUpdate", async (oldM, newM) => {
    try {
      if (!newM?.guild || !oldM) return;
      const gained = newM.roles.cache.filter((r) => !oldM.roles.cache.has(r.id));
      const dangerous = gained.filter((r) => DANGEROUS_PERMS.some((f) => r.permissions.has(f)));
      if (!dangerous.size) return;
      const doc = await getConfig(newM.guild.id);
      if (!isOn(doc)) return;
      const found = await fetchExecutor(newM.guild, AuditLogEvent.MemberRoleUpdate, newM.id);
      const granterId = found?.executor?.id;
      if (!granterId || granterId === newM.id || isBypassed(client, newM.guild, granterId, doc)) return;
      for (const [, role] of dangerous) {
        await newM.roles.remove(role, "antinuke recovery").catch(() => {});
      }
      await punish(client, newM.guild, granterId, `dangerous role granted to ${newM.user?.tag || newM.id}`);
    } catch {}
  });
};
