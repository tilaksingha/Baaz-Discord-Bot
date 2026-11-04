const { EmbedBuilder } = require("discord.js");
const Giveaway = require("../../models/GiveawaySchema.js");

// Prefix-only. Usage: glist — active giveaways with jump links.

module.exports = {
  name: "glist",
  aliases: [],
  description: "List live giveaways.",
  category: "Giveaways",
  cooldown: 5,

  run: async (client, message) => {
    const cross = "<:icons_cross:1466118143301652584>";
    try {
      const all = await Giveaway.find({ guildId: message.guild.id, ended: false }).sort({ endsAt: 1 }).lean().catch(() => []);
      if (!all.length) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | No live giveaways. Start one with \`gstart\`.`)] });
      }
      const lines = all.slice(0, 10).map((g) =>
        `> **${g.prize}** — \`${g.winners}\` winner(s), ends <t:${Math.floor(g.endsAt / 1000)}:R>\n> [Jump](https://discord.com/channels/${g.guildId}/${g.channelId}/${g.messageId}) • Host: <@${g.hostId}>`);
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setTitle(`Live giveaways (${all.length})`)
        .setDescription(lines.join("\n") + (all.length > 10 ? `\n> …and ${all.length - 10} more` : ""))] });
    } catch (err) {
      console.error("[GLIST]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Couldn't list them.`)] });
    }
  },
};
