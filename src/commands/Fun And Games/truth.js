// Phase 7 — truth (prefix-only). Question via truthordarebot (verified live).

const { EmbedBuilder, MessageFlags, SlashCommandBuilder } = require("discord.js");
const { truthDare } = require("../../utils/funapi.js");

module.exports = {
  name: "truth",
  aliases: [],
  description: "Get a random truth question.",
  category: "Fun And Games",
  cooldown: 3,
  run: async (client, message) => {
    const cross = "<:icons_cross:1466118143301652584>";
    try {
      const q = await truthDare("truth");
      if (!q) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Truth service is down — try again in a bit.`)] });
      }
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setTitle("**TRUTH**").setDescription(q)] });
    } catch {
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("truth")
    .setDescription("Get a random truth question."),

  slashRun: async (client, interaction) => {
    const cross = "<:icons_cross:1466118143301652584>";
    try {
      const q = await truthDare("truth");
      if (!q) {
        return interaction.reply({
          embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Truth service is down — try again in a bit.`)],
          flags: MessageFlags.Ephemeral,
        });
      }
      return interaction.reply({
        embeds: [new EmbedBuilder().setColor(client.color).setTitle("**TRUTH**").setDescription(q)],
      });
    } catch {
      return interaction.reply({
        embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] },
        { flags: MessageFlags.Ephemeral },
      );
    }
  },
};
