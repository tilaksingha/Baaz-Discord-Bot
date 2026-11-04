const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const { findGiveaway, endGiveaway } = require("../../utils/giveaways.js");

// Prefix-only. Usage: gend <messageId>  (or reply to the giveaway message)

module.exports = {
  name: "gend",
  aliases: [],
  description: "End a giveaway early and pick winners.",
  category: "Giveaways",
  cooldown: 5,
  userPermissions: [PermissionsBitField.Flags.ManageGuild],

  run: async (client, message, args) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    const messageId = args[0] || message.reference?.messageId;
    if (!messageId) {
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${cross} | Usage: \`gend <messageId>\` (or reply to the giveaway).`)] });
    }
    try {
      const doc = await findGiveaway(message.guild.id, messageId);
      if (!doc) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | No giveaway found for that message.`)] });
      }
      if (doc.ended) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | That giveaway already ended. Use \`greroll\` for new winners.`)] });
      }
      const res = await endGiveaway(client, doc);
      if (!res) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | It just ended — use \`greroll\` for new winners.`)] });
      }
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(res.winners?.length
          ? `${tick} | Ended — **${res.winners.length}** winner(s) picked.`
          : `${tick} | Ended with no valid entries.`)] });
    } catch (err) {
      console.error("[GEND]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Couldn't end it.`)] });
    }
  },
};
