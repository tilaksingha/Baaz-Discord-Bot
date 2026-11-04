const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const { findGiveaway, rerollGiveaway } = require("../../utils/giveaways.js");

// Prefix-only. Usage: greroll <messageId> [winners]  (or reply to the ended giveaway)

module.exports = {
  name: "greroll",
  aliases: [],
  description: "Re-roll winner(s) for an ended giveaway.",
  category: "Giveaways",
  cooldown: 5,
  userPermissions: [PermissionsBitField.Flags.ManageGuild],

  run: async (client, message, args) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    const messageId = /^\d+$/.test(args[0] || "") ? args[0] : message.reference?.messageId;
    const count = Math.max(1, Math.min(15, parseInt(/^\d+$/.test(args[0] || "") ? args[1] : args[0], 10) || 1));
    if (!messageId) {
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${cross} | Usage: \`greroll <messageId> [winners]\` (or reply to the ended giveaway).`)] });
    }
    try {
      const doc = await findGiveaway(message.guild.id, messageId);
      if (!doc) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | No giveaway found for that message.`)] });
      }
      if (!doc.ended) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | It's still running — use \`gend\` to end it first.`)] });
      }
      const res = await rerollGiveaway(client, doc, count);
      if (res.error) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | ${res.error}`)] });
      }
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${tick} | Re-rolled **${res.winners.length}** new winner(s).`)] });
    } catch (err) {
      console.error("[GREROLL]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Couldn't reroll.`)] });
    }
  },
};
