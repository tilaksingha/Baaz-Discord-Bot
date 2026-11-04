// Phase 7 — github (prefix-only). First matching repo for a search.

const { EmbedBuilder } = require("discord.js");
const { githubRepo } = require("../../utils/funapi.js");

module.exports = {
  name: "github",
  aliases: ["gh", "repo"],
  description: "Find the top GitHub repo for a search.",
  category: "Info",
  cooldown: 5,

  run: async (client, message, args, prefix) => {
    const cross = "<:icons_cross:1466118143301652584>";
    try {
      const q = args.join(" ").slice(0, 200);
      if (!q) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Usage: \`${prefix}github music bot\``)] });
      }
      const hit = await githubRepo(q);
      if (!hit) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | No repos found for **${q}**.`)] });
      }
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setTitle(`⭐ ${hit.name} (${hit.stars ?? 0} ★)`.slice(0, 256))
        .setURL(hit.url)
        .setDescription(`${(hit.desc || "_no description_").slice(0, 500)}\n\n${hit.url}`)
        .setFooter({ text: `Requested by ${message.author.tag}`, iconURL: message.author.displayAvatarURL() })] });
    } catch (err) {
      console.error("[GITHUB]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },
};
