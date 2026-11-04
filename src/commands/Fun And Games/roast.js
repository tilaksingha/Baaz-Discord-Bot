// Phase 7 — roast (prefix-only). ZyroX z3. Original Baaz roast lines.

const { EmbedBuilder } = require("discord.js");
const { pickRoast } = require("../../utils/fun.js");

module.exports = {
  name: "roast",
  aliases: ["insult", "burn"],
  description: "Get a random (playful) roast for someone.",
  category: "Fun And Games",
  cooldown: 3,
  run: async (client, message, args) => {
    const id = (args[0] || "").replace(/[<@!>]/g, "");
    const member = id && message.guild.members.cache.get(id);
    const who = member ? `${member}` : args.join(" ").trim().slice(0, 50).replace(/@/g, "") || message.author.username;
    return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
      .setTitle(`🔥 Roast for ${who}`.slice(0, 256))
      .setDescription(pickRoast())
      .setFooter({ text: "All love, no harm • Requested by " + message.author.username, iconURL: message.author.displayAvatarURL() })] });
  },
};
