const { EmbedBuilder, MessageFlags, PermissionsBitField, SlashCommandBuilder } = require("discord.js");
const { hierarchyCheck, resolveMember, modLog, addWarn, listWarns, clearWarns } = require("../../utils/moderation.js");

// Usage:
//   warn @user [reason]   → add a warning (default)
//   warn list @user       → show warnings
//   warn clear @user      → clear all warnings

module.exports = {
  name: "warn",
  aliases: [],
  description: "Warn members, list or clear warnings.",
  category: "Moderation",
  cooldown: 5,
  userPermissions: [PermissionsBitField.Flags.ModerateMembers],
  botPermissions: [PermissionsBitField.Flags.ModerateMembers],

  run: async (client, message, args, prefix) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    const sub = (args[0] || "").toLowerCase();

    const usage = new EmbedBuilder().setColor(client.color).setDescription(
      `${cross} | Usage:\n\`${prefix}warn @user [reason]\` — warn\n\`${prefix}warn list @user\` — show warnings\n\`${prefix}warn clear @user\` — clear warnings`);

    try {
      if (sub === "list") {
        const target = await resolveMember(message.guild, args[1]);
        if (!target) return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Member not found.`)] });
        const warns = await listWarns(message.guild.id, target.id);
        if (!warns.length) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${tick} | **${target.user.tag}** has no warnings.`)] });
        }
        const lines = warns.slice(0, 10).map((w, i) =>
          `> \`${i + 1}.\` ${w.reason} — <@${w.moderatorId}> (<t:${Math.floor(new Date(w.at).getTime() / 1000)}:R>)`);
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setTitle(`Warnings — ${target.user.tag} (${warns.length})`)
          .setDescription(lines.join("\n") + (warns.length > 10 ? `\n> …and ${warns.length - 10} more` : ""))] });
      }

      if (sub === "clear") {
        const target = await resolveMember(message.guild, args[1]);
        if (!target) return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Member not found.`)] });
        const had = await clearWarns(message.guild.id, target.id);
        await modLog(client, message.guild.id, "Warnings Cleared",
          `> **User:** ${target.user.tag} (\`${target.id}\`)\n> **By:** ${message.author.tag}`);
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(had ? `${tick} | Cleared warnings for **${target.user.tag}**.` : `${cross} | **${target.user.tag}** had no warnings.`)] });
      }

      // add (default): warn @user [reason]
      const target = await resolveMember(message.guild, args[0]);
      if (!target) return message.reply({ embeds: [usage] });
      const blocked = hierarchyCheck(message.member, target, message.guild.members.me);
      if (blocked) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | ${blocked}`)] });
      }
      const reason = args.slice(1).join(" ") || "No reason";
      const count = await addWarn(message.guild.id, target.id, message.author.id, reason);
      await modLog(client, message.guild.id, "Member Warned",
        `> **User:** ${target.user.tag} (\`${target.id}\`)\n> **By:** ${message.author.tag}\n> **Reason:** ${reason}\n> **Total:** \`${count}\``);
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${tick} | Warned **${target.user.tag}** (warning \`${count}\`).\n**Reason:** ${reason}`)] });
    } catch (err) {
      console.error("[WARN]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },

  data: new SlashCommandBuilder()
    .setName("warn")
    .setDescription("Warn a member, or list warnings")
    .addSubcommand((s) => s.setName("add").setDescription("Warn a member")
      .addUserOption((o) => o.setName("user").setDescription("Member to warn").setRequired(true))
      .addStringOption((o) => o.setName("reason").setDescription("Warn reason")))
    .addSubcommand((s) => s.setName("list").setDescription("Show a member's warnings")
      .addUserOption((o) => o.setName("user").setDescription("Member to check").setRequired(true))),

  slashRun: async (client, interaction) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    const sub = interaction.options.getSubcommand();
    try {
      const target = interaction.options.getMember("user");
      if (!target) {
        return interaction.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | Member not found in this server.`)], flags: MessageFlags.Ephemeral });
      }
      if (sub === "list") {
        const warns = await listWarns(interaction.guild.id, target.id);
        if (!warns.length) {
          return interaction.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${tick} | **${target.user.tag}** has no warnings.`)] });
        }
        const lines = warns.slice(0, 10).map((w, i) =>
          `> \`${i + 1}.\` ${w.reason} — <@${w.moderatorId}> (<t:${Math.floor(new Date(w.at).getTime() / 1000)}:R>)`);
        return interaction.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setTitle(`Warnings — ${target.user.tag} (${warns.length})`)
          .setDescription(lines.join("\n") + (warns.length > 10 ? `\n> …and ${warns.length - 10} more` : ""))] });
      }
      // add
      const blocked = hierarchyCheck(interaction.member, target, interaction.guild.members.me);
      if (blocked) {
        return interaction.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | ${blocked}`)], flags: MessageFlags.Ephemeral });
      }
      const reason = interaction.options.getString("reason") || "No reason";
      const count = await addWarn(interaction.guild.id, target.id, interaction.user.id, reason);
      await modLog(client, interaction.guild.id, "Member Warned",
        `> **User:** ${target.user.tag} (\`${target.id}\`)\n> **By:** ${interaction.user.tag}\n> **Reason:** ${reason}\n> **Total:** \`${count}\``);
      return interaction.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${tick} | Warned **${target.user.tag}** (warning \`${count}\`).\n**Reason:** ${reason}`)] });
    } catch (err) {
      console.error("[WARN]", err?.message || err);
      return interaction.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] }).catch(() => {});
    }
  },
};
