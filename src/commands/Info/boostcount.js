// Phase 7 — boostcount (prefix-only). Ported from Olympus extra.py boosts.

const { EmbedBuilder } = require("discord.js");

module.exports = {
  name: "boostcount",
  aliases: ["bc", "boosts"],
  description: "Show the server's boost count and level.",
  category: "Info",
  cooldown: 5,

  run: async (client, message) => {
    try {
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setTitle(`Boosts — ${message.guild.name}`)
        .setThumbnail(message.guild.iconURL() || client.user.displayAvatarURL())
        .setDescription(`🚀 Total **\`${message.guild.premiumSubscriptionCount || 0}\`** boosts · Level **${message.guild.premiumTier}**`)
        .setFooter({ text: `Requested by ${message.author.tag}`, iconURL: message.author.displayAvatarURL() })] });
    } catch (err) {
      console.error("[BOOSTCOUNT]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription("Something went wrong.")] });
    }
  },
};
