const { EmbedBuilder, SlashCommandBuilder } = require("discord.js");

// Prefix shows the same info. Slash: /giveaways info ONLY (no extra slash).

function infoEmbed(client, prefix) {
  return new EmbedBuilder()
    .setColor(client.color)
    .setTitle("Giveaways — how to use")
    .setDescription(
      `Timed giveaways with 🎉 entry, auto-end and re-rolls.\n\n` +
      `\`${prefix}gstart <duration> <winners> <prize>\` — start (e.g. \`gstart 24h 2 Nitro\`)\n` +
      `\`${prefix}gend <messageId>\` — end early (or reply to it)\n` +
      `\`${prefix}greroll <messageId> [winners]\` — new winners, old ones excluded\n` +
      `\`${prefix}glist\` — live giveaways\n\n` +
      `Durations \`10s\`–\`30d\` • 1–15 winners • max 5 live per server • survives restarts`
    );
}

module.exports = {
  name: "giveaways",
  aliases: ["giveaway", "ginfo"],
  description: "How to use giveaways.",
  category: "Giveaways",
  cooldown: 5,

  run: async (client, message, args, prefix) => {
    return message.reply({ embeds: [infoEmbed(client, prefix)] });
  },

  // ---------- slash path (info only) ----------
  data: new SlashCommandBuilder()
    .setName("giveaways")
    .setDescription("How to use giveaways"),

  slashRun: async (client, interaction) => {
    return interaction.reply({ embeds: [infoEmbed(client, "/")] });
  },
};
