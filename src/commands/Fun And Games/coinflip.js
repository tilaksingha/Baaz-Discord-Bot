// Phase 7 — coinflip (prefix-only). ZyroX z1.

const { EmbedBuilder } = require("discord.js");

module.exports = {
  name: "coinflip",
  aliases: ["flip", "toss", "cf"],
  description: "Flip a coin — heads or tails.",
  category: "Fun And Games",
  cooldown: 3,
  run: async (client, message) => {
    const heads = Math.random() < 0.5;
    return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
      .setTitle("🪙 Coinflip")
      .setDescription(`The coin lands on… **${heads ? "Heads" : "Tails"}** ${heads ? "🌕" : "🌑"}`)
      .setFooter({ text: `Flipped by ${message.author.username}`, iconURL: message.author.displayAvatarURL() })] });
  },
};
