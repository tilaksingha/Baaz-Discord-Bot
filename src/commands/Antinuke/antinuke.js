const { EmbedBuilder, MessageFlags, PermissionsBitField, SlashCommandBuilder } = require("discord.js");
const { getConfig, getOrCreate, isOn } = require("../../utils/antinuke.js");

// Prefix: full suite. Slash: /antinuke info only.
// Usage:
//   antinuke                 → status panel
//   antinuke enable|disable  → master switch
//   antinuke punishment <ban|kick>
//   antinuke config          → status panel

const GUARDS = [
  "mass ban", "mass kick", "unauthorized bot add", "member prune bursts",
  "channel create / delete / update", "role create / delete / update",
  "webhook create / update", "mass pings", "server rename",
  "integration create", "dangerous role grants",
].join("\n> ");

module.exports = {
  name: "antinuke",
  aliases: [],
  description: "Audit-log raid protection with auto-recovery.",
  category: "Antinuke",
  cooldown: 5,
  userPermissions: [PermissionsBitField.Flags.ManageGuild],
  botPermissions: [PermissionsBitField.Flags.ViewAuditLog],

  run: async (client, message, args, prefix) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    const sub = (args[0] || "").toLowerCase();

    const status = async () => {
      const doc = await getConfig(message.guild.id);
      const on = isOn(doc);
      const wl = doc?.whitelist?.length || 0;
      const eo = doc?.extraOwners?.length || 0;
      const me = message.guild.members.me;
      const perms = [
        ["View Audit Log", me?.permissions.has(PermissionsBitField.Flags.ViewAuditLog)],
        ["Ban Members", me?.permissions.has(PermissionsBitField.Flags.BanMembers)],
        ["Manage Channels", me?.permissions.has(PermissionsBitField.Flags.ManageChannels)],
        ["Manage Roles", me?.permissions.has(PermissionsBitField.Flags.ManageRoles)],
      ].map(([n, ok]) => `${ok ? "🟢" : "🔴"} ${n}`).join("\n> ");
      return new EmbedBuilder()
        .setColor(client.color)
        .setTitle(`Antinuke — ${on ? "enabled" : "disabled"}`)
        .setDescription(`> **Punishment:** \`${doc?.punishment || "ban"}\`\n> **Whitelisted:** \`${wl}\`\n> **Extra owners:** \`${eo}\``)
        .addFields(
          { name: "Guards", value: `> ${GUARDS}` },
          { name: "My permissions", value: `> ${perms}` },
        )
        .setFooter({ text: "Bypass: bot owners • server owner • extra owners • whitelist" });
    };

    try {
      if (!sub || sub === "config" || sub === "show" || sub === "info") {
        return message.reply({ embeds: [await status()] });
      }

      if (sub === "enable" || sub === "disable") {
        const on = sub === "enable";
        const doc = await getOrCreate(message.guild.id);
        doc.enabled = on;
        await doc.save().catch(() => {});
        const me = message.guild.members.me;
        const missing = [];
        if (!me?.permissions.has(PermissionsBitField.Flags.ViewAuditLog)) missing.push("View Audit Log");
        if (!me?.permissions.has(PermissionsBitField.Flags.BanMembers)) missing.push("Ban Members");
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${tick} | Antinuke **${on ? "enabled" : "disabled"}**.${missing.length ? `\n${client.emoji.warn} For full protection grant me: **${missing.join(", ")}**.` : ""}`)] });
      }

      if (sub === "punishment" || sub === "punish") {
        const mode = (args[1] || "").toLowerCase();
        if (!["ban", "kick"].includes(mode)) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${cross} | Usage: \`${prefix}antinuke punishment <ban|kick>\``)] });
        }
        const doc = await getOrCreate(message.guild.id);
        doc.punishment = mode;
        await doc.save().catch(() => {});
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${tick} | Antinuke punishment → \`${mode}\`.`)] });
      }

      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${cross} | Usage: \`${prefix}antinuke <enable|disable|punishment|config>\` — see also \`whitelist\` and \`extraowner\`.`)] });
    } catch (err) {
      console.error("[ANTINUKE]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },

  // ---------- slash path (info only) ----------
  data: new SlashCommandBuilder()
    .setName("antinuke")
    .setDescription("How to use antinuke (setup via prefix)"),

  slashRun: async (client, interaction) => {
    return interaction.reply({
      embeds: [new EmbedBuilder()
        .setColor(client.color)
        .setTitle("Antinuke — how to use")
        .setDescription(
          `Audit-log raid protection with auto-recovery. Setup uses **prefix commands**:\n\n` +
          `\`.antinuke enable\` — arm all guards\n` +
          `\`.antinuke punishment <ban|kick>\` — violator fate\n` +
          `\`.whitelist add @user\` — bypass list\n` +
          `\`.extraowner add @user\` — trusted admins\n` +
          `\`.antinuke config\` — status`
        )],
    });
  },
};
