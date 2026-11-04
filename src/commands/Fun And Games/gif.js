// Phase 7 — gif (prefix-only). Olympus 34. Key comes from config
// (GIPHY_API_KEY env, public demo key fallback). If the key is dead,
// the user gets a plain-English note — paste a fresh key, no code change.

const { EmbedBuilder } = require("discord.js");
const { giphySearch } = require("../../utils/funapi.js");

module.exports = {
  name: "gif",
  aliases: ["gifs", "giphy"],
  description: "Search a random GIF for any word.",
  category: "Fun And Games",
  cooldown: 5,
  run: async (client, message, args, prefix) => {
    const cross = "<:icons_cross:1466118143301652584>";
    try {
      const q = args.join(" ").slice(0, 100);
      if (!q) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Usage: \`${prefix}gif dance\``)] });
      }
      const res = await giphySearch(client.config.giphyKey, q);
      if (res.error === "nokey" || res.error === "down") {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | GIF service isn't configured right now.\nAdmin: set \`GIPHY_API_KEY\` in \`.env\` (free at developers.giphy.com) and restart — no code change needed.`)] });
      }
      if (res.error === "none" || !res.url) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | No GIFs for **${q}**.`)] });
      }
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setTitle(`GIF — ${q}`.slice(0, 256))
        .setImage(res.url)
        .setFooter({ text: `Requested by ${message.author.tag} • via GIPHY`, iconURL: message.author.displayAvatarURL() })] });
    } catch (err) {
      console.error("[GIF]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },
};
