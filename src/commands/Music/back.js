const { EmbedBuilder, MessageFlags, SlashCommandBuilder } = require("discord.js");
const { playPrevious } = require("../../utils/playerControls.js");

module.exports = {
  name: "back",
  aliases: ["b", "previous"],
  description: "Returns to the previous song.",
  category: "Music",
  inVc: true,
  sameVc: true,
  dj: true,

  run: async (client, message, args, prefix) => {
    const player = client.manager.players.get(message.guild.id);
    
    if (!player) {
      const embed = new EmbedBuilder()
        .setDescription("No player found for this guild!")
        .setColor(client.config.color);
      return message.channel.send({ embeds: [embed] });
    }

    if (!player.previous) {
      const embed = new EmbedBuilder()
        .setDescription("There is no previous song to play!")
        .setColor(client.config.color);
      return message.channel.send({ embeds: [embed] });
    }

    try {
      await playPrevious(client, player);
      const embed = new EmbedBuilder()
        .setDescription("Now playing the previous song.")
        .setColor(client.config.color);
      return message.channel.send({ embeds: [embed] });
    } catch (error) {
      console.error("[BACK]", error?.message || error);
      const embed = new EmbedBuilder()
        .setDescription(error.message || "Failed to play the previous song.")
        .setColor(client.config.color);
      return message.channel.send({ embeds: [embed] });
    }
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("back")
    .setDescription("Returns to the previous song."),

  slashRun: async (client, interaction, player) => {
    if (!player) {
      const embed = new EmbedBuilder()
        .setDescription("No player found for this guild!")
        .setColor(client.config.color);
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    if (!player.previous) {
      const embed = new EmbedBuilder()
        .setDescription("There is no previous song to play!")
        .setColor(client.config.color);
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    try {
      await playPrevious(client, player);
      const embed = new EmbedBuilder()
        .setDescription("Now playing the previous song.")
        .setColor(client.config.color);
      return interaction.reply({ embeds: [embed] });
    } catch (error) {
      console.error("[BACK]", error?.message || error);
      const embed = new EmbedBuilder()
        .setDescription(error.message || "Failed to play the previous song.")
        .setColor(client.config.color);
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }
  },
};