const { EmbedBuilder, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } = require("discord.js");
const { resyncPlaybackState, setPaused } = require("../../utils/playerControls.js");

module.exports = {
  name: "pause",
  aliases: ["pause"],
  description: `Pause the music`,
  category: "Music",
  cooldown: 5,
  inVc: true,
  sameVc: true,
  premium: false,
  dj: true,

  run: async (client, message, args, prefix, player) => {
    const tick = "<:check:1466333427304497153>";
    const cross = "<:icons_cross:1466118143301652584>";

    if (!player) {
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${cross} | No music is playing right now.\nJoin a voice channel and start a song first.`);
      return message.channel.send({ embeds: [embed] });
    }

    // Server-verified state first (a stale local flag must not fake success).
    await resyncPlaybackState(player);
    if (player.paused) {
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${cross} | The music is already paused.\nUse the \`resume\` command to continue playback.`);
      return message.reply({ embeds: [embed] });
    }

    try {
      await setPaused(client, player, true);
    } catch (err) {
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${cross} | ${err.message}`);
      return message.reply({ embeds: [embed] });
    }

    const embed = new EmbedBuilder()
      .setColor(client.color)
      .setDescription(`${tick} | Music has been successfully paused.\nUse the \`resume\` command to play it again.`);

    return message.reply({ embeds: [embed] });
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("pause")
    .setDescription("Pause the music"),

  slashRun: async (client, interaction, player) => {
    const tick = "<:check:1466333427304497153>";
    const cross = "<:icons_cross:1466118143301652584>";

    if (!player) {
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${cross} | No music is playing right now.\nJoin a voice channel and start a song first.`);
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    // Server-verified state first (a stale local flag must not fake success).
    await resyncPlaybackState(player);
    if (player.paused) {
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${cross} | The music is already paused.\nUse the \`resume\` command to continue playback.`);
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    try {
      await setPaused(client, player, true);
    } catch (err) {
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${cross} | ${err.message}`);
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    const embed = new EmbedBuilder()
      .setColor(client.color)
      .setDescription(`${tick} | Music has been successfully paused.\nUse the \`resume\` command to play it again.`);

    return interaction.reply({ embeds: [embed] });
  },
};