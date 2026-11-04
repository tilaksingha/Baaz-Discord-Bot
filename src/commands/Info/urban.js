// Phase 7 — urban (prefix-only). Top Urban Dictionary entry.
// Auto-deletes after 45s (definitions can be spicy).

const { EmbedBuilder } = require("discord.js");
const { urbanDef } = require("../../utils/funapi.js");

module.exports = {
  name: "urban",
  aliases: ["ud", "define"],
  description: "Look up a phrase on Urban Dictionary.",
  category: "Info",
  cooldown: 5,

  run: async (client, message, args, prefix) => {
    const cross = "<:icons_cross:1466118143301652584>";
    try {
      const term = args.join(" ").slice(0, 200);
      if (!term) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Usage: \`${prefix}urban <phrase>\``)] });
      }
      const hit = await urbanDef(term);
      if (!hit) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | No definition for **${term}**.`)] });
      }
      const msg = await message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setTitle(`📖 ${hit.word}`.slice(0, 256))
        .addFields(
          { name: "Definition", value: hit.definition || "_ _", inline: false },
          { name: "Example", value: hit.example || "_ _", inline: false },
        )
        .setFooter({ text: `by ${hit.author} • deletes in 45s` })] });
      setTimeout(() => msg.delete().catch(() => {}), 45000);
    } catch (err) {
      console.error("[URBAN]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },
};
