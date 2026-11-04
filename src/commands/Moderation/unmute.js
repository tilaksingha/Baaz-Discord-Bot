const { EmbedBuilder, MessageFlags, PermissionsBitField, SlashCommandBuilder } = require("discord.js");
const { hierarchyCheck, resolveMember, modLog } = require("../../utils/moderation.js");

// Usage: unmute @user [reason]  (prefix-only; timeout removal)

module.exports = {
  name: "unmute",
  aliases: [],
  description: "Remove a member's timeout.",
  category: "Moderation",
  cooldown: 5,
  userPermissions: [PermissionsBitField.Flags.ModerateMembers],
  botPermissions: [PermissionsBitField.Flags.ModerateMembers],

  run: async (client, message, args) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    if (!args[0]) {
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${cross} | Usage: \`unmute @user [reason]\``)] });
    }
    const reason = args.slice(1).join(" ") || "No reason";
    const target = await resolveMember(message.guild, args[0]);
    if (!target) {
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${cross} | Member not found.`)] });
    }
    const blocked = hierarchyCheck(message.member, target, message.guild.members.me);
    if (blocked) {
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | ${blocked}`)] });
    }
    if (!target.isCommunicationDisabled()) {
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${cross} | That member is not timed out.`)] });
    }
    try {
      await target.timeout(null, `${reason} — by ${message.author.tag}`);
      await modLog(client, message.guild.id, "Timeout Removed",
        `> **User:** ${target.user.tag} (\`${target.id}\`)\n> **By:** ${message.author.tag}\n> **Reason:** ${reason}`);
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${tick} | Removed timeout for **${target.user.tag}**.`)] });
    } catch (err) {
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red")
        .setDescription(`${cross} | Unmute failed: ${err.message?.split("\n")[0]}`)] });
    }
  },
};
