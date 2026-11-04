// Phase 6 — Verification (prefix-only: zero slash slots used).
// Button + CAPTCHA (DM image code) member gating, ported from ZyroX and
// rebuilt on Baaz conventions (mongoose, prefix verbs, persistent handler).
// Usage:
//   verification setup [#channel] [@role] [button|captcha|both]
//   verification panel [#channel]        → (re)post the verify panel
//   verification method|channel|role|log|enable|disable|status|fix|reset
//   verification verify @user            → manual grant (staff)

const {
  EmbedBuilder,
  PermissionsBitField,
  SlashCommandBuilder,
} = require("discord.js");
const VerificationConfig = require("../../models/VerificationConfig.js");
const VerificationLog = require("../../models/VerificationLog.js");
const {
  TICK, CROSS, METHODS,
  getOrCreateVerifiedRole, applyVerificationLocks, removeVerificationLocks,
  buildVerifyPanel, verifyLog, grantVerified,
} = require("../../utils/verification.js");

function needManager(member) {
  return member.permissions.has(PermissionsBitField.Flags.ManageGuild);
}

function usageEmbed(client, prefix) {
  return new EmbedBuilder().setColor(client.color).setTitle("Verification — how to use")
    .setDescription(
      `Gate the server behind a **Verified** role (button, CAPTCHA image, or both).\n\n` +
      `**Setup (Manage Server)**\n` +
      `> \`${prefix}verification setup [#channel] [@role] [button|captcha|both]\`\n` +
      `> Omit the channel → current channel · omit the role → auto-create **Verified**\n` +
      `> Setup locks every other channel to verified members only.\n\n` +
      `**Manage**\n` +
      `> \`${prefix}verification panel [#channel]\` — re-post the panel\n` +
      `> \`${prefix}verification method <button|captcha|both>\`\n` +
      `> \`${prefix}verification channel #ch\` · \`role @role\` · \`log [#ch|off]\`\n` +
      `> \`${prefix}verification embed <title|description|color|footer|reset>\`\n` +
      `> \`${prefix}verification enable\` / \`disable\` · \`status\` · \`fix\` (re-apply locks)\n` +
      `> \`${prefix}verification verify @user\` — manual grant\n` +
      `> \`${prefix}verification reset confirm\` — wipe config`
    );
}

async function postPanel(client, message, channel, cfg) {
  const { embed, rows } = buildVerifyPanel(client, message.guild, cfg.method || "both", cfg);
  let msg;
  try {
    msg = await channel.send({ embeds: [embed], components: rows });
  } catch {
    return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
      .setDescription(`${CROSS} | Can't post there — I need **View + Send + Embed Links** in ${channel}.`)] });
  }
  if (cfg.panelMessageId && cfg.panelMessageId !== msg.id) {
    try {
      const oldCh = message.guild.channels.cache.get(cfg.channelId)
        || await message.guild.channels.fetch(cfg.channelId).catch(() => null);
      const oldMsg = oldCh?.isTextBased() && await oldCh.messages.fetch(cfg.panelMessageId).catch(() => null);
      await oldMsg?.delete().catch(() => {});
    } catch {}
  }
  cfg.channelId = channel.id;
  cfg.panelMessageId = msg.id;
  await cfg.save().catch(() => {});
  return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
    .setDescription(`${TICK} | Verify panel posted in ${channel} — method \`${cfg.method}\`.`)] });
}

module.exports = {
  name: "verification",
  aliases: ["verify", "vf"],
  description: "Button + CAPTCHA member verification with Verified role.",
  category: "Verification",
  cooldown: 5,
  // NOTE: no data/slashRun on purpose — prefix-only, zero slash budget.

  run: async (client, message, args, prefix) => {
    const sub = (args[0] || "").toLowerCase();
    const err = (t) => message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${CROSS} | ${t}`)] });
    const ok = (t) => message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${TICK} | ${t}`)] });

    try {
      if (!sub || sub === "help" || sub === "info") {
        return message.reply({ embeds: [usageEmbed(client, prefix)] });
      }

      // Manual grant — usable by Manage Roles without full Manage Server.
      if (sub === "verify" || sub === "grant" || sub === "approve") {
        if (!message.member.permissions.has(PermissionsBitField.Flags.ManageRoles)) return err(`You need **Manage Roles** to manually verify members.`);
        const target = message.mentions.members.first()
          || (args[1] && await message.guild.members.fetch(String(args[1]).replace(/[<@!>]/g, "")).catch(() => null));
        if (!target) return err(`Usage: \`${prefix}verification verify @user\``);
        const cfg = await VerificationConfig.findOne({ guildId: message.guild.id });
        if (!cfg?.enabled) return err(`Verification isn't set up. Run \`${prefix}verification setup\` first.`);
        const role = message.guild.roles.cache.get(cfg.roleId) || await message.guild.roles.fetch(cfg.roleId).catch(() => null);
        const res = await grantVerified(message.guild, target, role);
        if (res.error) return err(res.error);
        if (res.already) return err(`${target} is already verified.`);
        await verifyLog(client, message.guild, target.user, "manual", true, `by ${message.author.tag}`);
        return ok(`${target} manually verified by <@${message.author.id}>.`);
      }

      if (!needManager(message.member)) return err(`You need **Manage Server** for verification setup.`);

      if (sub === "setup") {
        const channel = message.mentions.channels.first()
          || (args[1] && !args[1].startsWith("<@") && message.guild.channels.cache.get(args[1]))
          || message.channel;
        if (!channel?.isTextBased()) return err(`Pick a text channel: \`${prefix}verification setup [#channel] [@role] [button|captcha|both]\``);
        const roleMention = message.mentions.roles.first()
          || (args.find((a) => /^\d{15,25}$/.test(a.replace(/[<@&>]/g, ""))) && message.guild.roles.cache.get(args.find((a) => /^\d{15,25}$/.test(a.replace(/[<@&>]/g, ""))).replace(/[<@&>]/g, "")));
        const methodRaw = args.find((a) => METHODS.includes(String(a).toLowerCase()));
        const method = (methodRaw || "both").toLowerCase();
        const me = message.guild.members.me;
        for (const [flag, label] of [[PermissionsBitField.Flags.ManageRoles, "Manage Roles"], [PermissionsBitField.Flags.ManageChannels, "Manage Channels"]]) {
          if (!me.permissions.has(flag)) return err(`I need **${label}** to set up verification.`);
        }
        const status = await message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${client.emoji.system} | Setting up verification — creating role + locking channels…`)] }).catch(() => null);

        let role;
        try {
          ({ role } = await getOrCreateVerifiedRole(message.guild, roleMention?.id));
        } catch { return err(`Couldn't create the Verified role — check my permissions and role position.`); }
        if (me.roles.highest.position <= role.position && !roleMention) {
          try { await role.setPosition(Math.max(1, me.roles.highest.position - 1)); } catch {}
        }
        const { fixed, failed } = await applyVerificationLocks(message.guild, channel, role);
        let cfg = await VerificationConfig.findOne({ guildId: message.guild.id });
        if (!cfg) cfg = new VerificationConfig({ guildId: message.guild.id, channelId: channel.id, roleId: role.id });
        cfg.channelId = channel.id;
        cfg.roleId = role.id;
        cfg.method = method;
        cfg.enabled = true;
        await cfg.save().catch(() => {});
        const { embed, rows } = buildVerifyPanel(client, message.guild, method, cfg);
        let panelMsg = null;
        try {
          // Clear the channel first so the panel is the landmark message.
          const recent = await channel.messages.fetch({ limit: 20 }).catch(() => null);
          const mine = recent?.filter((m) => m.author.id === client.user.id);
          if (mine?.size) await channel.bulkDelete(mine).catch(() => {});
          panelMsg = await channel.send({ embeds: [embed], components: rows });
          cfg.panelMessageId = panelMsg.id;
          await cfg.save().catch(() => {});
        } catch {}
        // Non-verify chatter in the verify channel is auto-deleted (see events/verification.js).
        const done = `${TICK} | Verification **live** — ${channel}, role ${role}, method \`${method}\`.\n` +
          `Locked \`${fixed}\` channel(s)${failed.length ? ` — couldn't touch: ${failed.slice(0, 5).join(", ")}${failed.length > 5 ? ` (+${failed.length - 5} more)` : ""} (check channel overwrites)` : ""}.\n` +
          `Chatter in ${channel} is auto-deleted; CAPTCHA codes arrive by DM (10-min expiry).`;
        if (status) await status.edit({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(done)] }).catch(() => {});
        else await ok(done);
        return;
      }

      if (sub === "panel" || sub === "post" || sub === "send" || sub === "repost") {
        const cfg = await VerificationConfig.findOne({ guildId: message.guild.id });
        if (!cfg) return err(`Not set up. Run \`${prefix}verification setup\` first.`);
        const channel = message.mentions.channels.first()
          || (args[1] && message.guild.channels.cache.get(args[1]))
          || message.guild.channels.cache.get(cfg.channelId)
          || message.channel;
        if (!channel?.isTextBased()) return err(`Verification channel is missing — run \`${prefix}verification setup\` again.`);
        return postPanel(client, message, channel, cfg);
      }

      if (sub === "method" || sub === "mode") {
        const m = (args[1] || "").toLowerCase();
        if (!METHODS.includes(m)) return err(`Usage: \`${prefix}verification method <${METHODS.join("|")}>\` (then re-post with \`panel\`)`);
        const cfg = await VerificationConfig.findOne({ guildId: message.guild.id });
        if (!cfg) return err(`Not set up. Run \`${prefix}verification setup\` first.`);
        cfg.method = m;
        await cfg.save().catch(() => {});
        return ok(`Method → \`${m}\`. Re-post with \`${prefix}verification panel\`.`);
      }

      if (sub === "channel") {
        const ch = message.mentions.channels.first() || (args[1] && message.guild.channels.cache.get(args[1]));
        if (!ch?.isTextBased()) return err(`Usage: \`${prefix}verification channel #channel\``);
        const cfg = await VerificationConfig.findOne({ guildId: message.guild.id });
        if (!cfg) return err(`Not set up. Run \`${prefix}verification setup\` first.`);
        cfg.channelId = ch.id;
        await cfg.save().catch(() => {});
        const role = message.guild.roles.cache.get(cfg.roleId);
        if (role) await applyVerificationLocks(message.guild, ch, role).catch(() => {});
        return ok(`Verification channel → ${ch} (locks applied). Re-post with \`${prefix}verification panel\`.`);
      }

      if (sub === "role") {
        const role = message.mentions.roles.first()
          || (args[1] && message.guild.roles.cache.get(String(args[1]).replace(/[<@&>]/g, "")));
        if (!role) return err(`Usage: \`${prefix}verification role @role\``);
        if (role.managed) return err(`That role is managed by an integration — pick a normal role.`);
        if (message.guild.members.me.roles.highest.position <= role.position) return err(`My role is below ${role} — drag my role higher first.`);
        const cfg = await VerificationConfig.findOne({ guildId: message.guild.id });
        if (!cfg) return err(`Not set up. Run \`${prefix}verification setup\` first.`);
        cfg.roleId = role.id;
        await cfg.save().catch(() => {});
        return ok(`Verified role → ${role}.`);
      }

      if (sub === "log" || sub === "logs" || sub === "logging") {
        const cfg = await VerificationConfig.findOne({ guildId: message.guild.id });
        if (!cfg) return err(`Not set up. Run \`${prefix}verification setup\` first.`);
        const off = /^(off|none|remove|clear|disable)$/i.test(args[1] || "");
        if (off) {
          cfg.logChannelId = null;
          await cfg.save().catch(() => {});
          return ok(`Verification logs off.`);
        }
        const ch = message.mentions.channels.first() || (args[1] && message.guild.channels.cache.get(args[1]));
        if (!ch?.isTextBased()) {
          return ok(`Log channel: ${cfg.logChannelId ? `<#${cfg.logChannelId}>` : "_not set_"}. Set with \`${prefix}verification log #channel\` or \`off\`.`);
        }
        cfg.logChannelId = ch.id;
        await cfg.save().catch(() => {});
        return ok(`Verification logs → ${ch}.`);
      }

      if (sub === "embed") {
        const field = (args[1] || "").toLowerCase();
        const value = args.slice(2).join(" ");
        if (!field || !["title", "description", "color", "footer", "reset"].includes(field)) {
          return err(`Usage: \`${prefix}verification embed <title|description|color|footer|reset> [value]\``);
        }
        const cfg = await VerificationConfig.findOne({ guildId: message.guild.id });
        if (!cfg) return err(`Not set up. Run \`${prefix}verification setup\` first.`);
        if (field === "reset") {
          cfg.embedTitle = null;
          cfg.embedDescription = null;
          cfg.embedColor = null;
          cfg.embedFooter = null;
          await cfg.save().catch(() => {});
          return ok(`Verification embed customization reset to defaults.`);
        }
        if (!value) {
          return err(`Provide a value for \`${field}\`.`);
        }
        if (field === "color") {
          if (!/^#[0-9a-fA-F]{6}$/.test(value.trim())) {
            return err(`Color must be a hex code like \`#ffeeff\`.`);
          }
        }
        cfg[`embed${field.charAt(0).toUpperCase() + field.slice(1)}`] = value.trim();
        await cfg.save().catch(() => {});
        return ok(`Verification embed \`${field}\` updated. Re-post with \`${prefix}verification panel\`.`);
      }

      if (sub === "enable" || sub === "disable" || sub === "on" || sub === "off") {
        const on = sub === "enable" || sub === "on";
        const cfg = await VerificationConfig.findOne({ guildId: message.guild.id });
        if (!cfg) return err(`Not set up. Run \`${prefix}verification setup\` first.`);
        cfg.enabled = on;
        await cfg.save().catch(() => {});
        if (!on) {
          const ch = message.guild.channels.cache.get(cfg.channelId);
          const role = message.guild.roles.cache.get(cfg.roleId);
          if (ch?.isTextBased()) await removeVerificationLocks(message.guild, ch, role).catch(() => {});
          return ok(`Verification **disabled** — channels reopened to everyone. Config kept; \`enable\` to turn back on.`);
        }
        return ok(`Verification **enabled**. Re-post the panel if members can't see it: \`${prefix}verification panel\`.`);
      }

      if (sub === "status" || sub === "config" || sub === "show" || sub === "settings" || sub === "stats") {
        const cfg = await VerificationConfig.findOne({ guildId: message.guild.id }).lean().catch(() => null);
        if (!cfg) return err(`Not set up. Run \`${prefix}verification setup\` first.`);
        const ch = message.guild.channels.cache.get(cfg.channelId);
        const role = message.guild.roles.cache.get(cfg.roleId);
        const total = await VerificationLog.countDocuments({ guildId: message.guild.id }).catch(() => 0);
        const dayAgo = new Date(Date.now() - 24 * 3600 * 1000);
        const recent = await VerificationLog.countDocuments({ guildId: message.guild.id, verifiedAt: { $gte: dayAgo } }).catch(() => 0);
        const holding = role ? role.members.size : 0;
        const issues = [];
        if (!ch) issues.push("verification channel deleted");
        if (!role) issues.push("Verified role deleted");
        else if (message.guild.members.me.roles.highest.position <= role.position) issues.push("my role is below the Verified role");
        const embedFields = [
          { name: "Channel", value: ch ? `${ch}` : "_missing_", inline: true },
          { name: "Role", value: role ? `${role}` : "_missing_", inline: true },
          { name: "Method", value: `\`${cfg.method}\``, inline: true },
          { name: "Log channel", value: cfg.logChannelId ? `<#${cfg.logChannelId}>` : "_not set_", inline: true },
          { name: "Verified (24h / total)", value: `\`${recent}\` / \`${total}\``, inline: true },
          { name: "Holding role", value: `\`${holding}\` members`, inline: true },
        ];
        const hasCustom = cfg.embedTitle || cfg.embedDescription || cfg.embedColor || cfg.embedFooter;
        if (hasCustom) {
          embedFields.push(
            { name: "Embed Title", value: cfg.embedTitle || "_default_", inline: true },
            { name: "Embed Description", value: cfg.embedDescription ? cfg.embedDescription.slice(0, 80) : "_default_", inline: true },
            { name: "Embed Color", value: cfg.embedColor || "_default_", inline: true },
            { name: "Embed Footer", value: cfg.embedFooter || "_default_", inline: true },
          );
        }
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setTitle(`Verification — ${cfg.enabled ? "enabled" : "disabled"}${issues.length ? " ⚠️" : ""}`)
          .addFields(...embedFields)
          .setFooter({ text: issues.length ? `Issues: ${issues.join(" · ")}` : client.config.brandFooter || "Baaz ™ is Love" })] });
      }

      if (sub === "fix" || sub === "repair" || sub === "relock") {
        const cfg = await VerificationConfig.findOne({ guildId: message.guild.id });
        if (!cfg) return err(`Not set up. Run \`${prefix}verification setup\` first.`);
        const ch = message.guild.channels.cache.get(cfg.channelId) || await message.guild.channels.fetch(cfg.channelId).catch(() => null);
        let role = message.guild.roles.cache.get(cfg.roleId) || await message.guild.roles.fetch(cfg.roleId).catch(() => null);
        if (!ch?.isTextBased()) return err(`Verification channel is gone — run \`${prefix}verification setup\` again.`);
        if (!role) {
          ({ role } = await getOrCreateVerifiedRole(message.guild, null));
          cfg.roleId = role.id;
          await cfg.save().catch(() => {});
        }
        const { fixed, failed } = await applyVerificationLocks(message.guild, ch, role);
        return ok(`Locks re-applied to \`${fixed}\` channel(s)${failed.length ? ` — failed: ${failed.slice(0, 5).join(", ")}` : ""}. Role: ${role}.`);
      }

      if (sub === "reset") {
        if ((args[1] || "").toLowerCase() !== "confirm") {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${client.emoji.warn} | This wipes the verification config + history and reopens every channel.\nRun \`${prefix}verification reset confirm\` to proceed.`)] });
        }
        const cfg = await VerificationConfig.findOne({ guildId: message.guild.id });
        if (cfg) {
          const ch = message.guild.channels.cache.get(cfg.channelId);
          const role = message.guild.roles.cache.get(cfg.roleId);
          if (ch?.isTextBased()) await removeVerificationLocks(message.guild, ch, role).catch(() => {});
        }
        await VerificationConfig.deleteOne({ guildId: message.guild.id }).catch(() => {});
        await VerificationLog.deleteMany({ guildId: message.guild.id }).catch(() => {});
        return ok(`Verification fully reset — channels reopened. (The Verified role is kept; delete it manually if unwanted.)`);
      }

      return message.reply({ embeds: [usageEmbed(client, prefix)] });
    } catch (e) {
      console.error("[VERIFY]", e?.message || e);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${CROSS} | Something went wrong.`)] }).catch(() => {});
    }
  },

  // ---------- slash path (helper menu only — setup stays prefix-only) ----------
  data: new SlashCommandBuilder()
    .setName("verification")
    .setDescription("How to use verification (setup via prefix)"),

  slashRun: async (client, interaction) => {
    return interaction.reply({ embeds: [usageEmbed(client, "/")] });
  },
};
