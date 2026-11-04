const { EmbedBuilder, MessageFlags, SlashCommandBuilder } = require("discord.js");
const { resyncPlaybackState, setPaused } = require("../../utils/playerControls.js");

module.exports = {
  name: "resume",
  aliases: ["resume"],
  description: `Resume the paused music.`,
  category: "Music",
  cooldown: 5,
  inVc: true,
  sameVc: true,
  dj: true,
  premium: false,

  run: async (client, message, args, prefix, player) => {
    const tick = "<:check:1466333427304497153>";
    const cross = "<:icons_cross:1466118143301652584>";

    if (!player) {
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${cross} | No music is currently playing in this server.\nStart a song to use the resume command.`);
      return message.reply({ embeds: [embed] });
    }

    // Server-verified state first (a stale local flag must not fake success).
    await resyncPlaybackState(player);
    if (!player.paused) {
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${cross} | The music is already playing.\nUse the \`pause\` command if you want to stop temporarily.`);
      return message.reply({ embeds: [embed] });
    }

    try {
      await setPaused(client, player, false);
    } catch (err) {
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${cross} | ${err.message}`);
      return message.reply({ embeds: [embed] });
    }

    const embed = new EmbedBuilder()
      .setColor(client.color)
      .setDescription(`${tick} | Music playback has been resumed.\nSit back and enjoy the vibe!`);

    return message.reply({ embeds: [embed] });
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("resume")
    .setDescription("Resume the paused music."),

  slashRun: async (client, interaction, player) => {
    const tick = "<:check:1466333427304497153>";
    const cross = "<:icons_cross:1466118143301652584>";

    if (!player) {
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${cross} | No music is currently playing in this server.\nStart a song to use the resume command.`);
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    // Server-verified state first (a stale local flag must not fake success).
    await resyncPlaybackState(player);
    if (!player.paused) {
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${cross} | The music is already playing.\nUse the \`pause\` command if you want to stop temporarily.`);
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    try {
      await setPaused(client, player, false);
    } catch (err) {
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${cross} | ${err.message}`);
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    const embed = new EmbedBuilder()
      .setColor(client.color)
      .setDescription(`${tick} | Music playback has been resumed.\nSit back and enjoy the vibe!`);

    return interaction.reply({ embeds: [embed] });
  },
};