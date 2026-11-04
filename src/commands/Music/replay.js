const { EmbedBuilder, MessageFlags, SlashCommandBuilder } = require("discord.js");
const { seekTo } = require("../../utils/playerControls.js");

module.exports = {
  name: "replay",
  description: `Replay the current song.`,
  category: "Music",
  cooldown: 5,
  inVc: true,
  sameVc: true,
  voteOnly: false,
  dj: true,
  premium: false,

  run: async (client, message, args, prefix, player) => {
    const tick = "<:check:1466333427304497153>";
    const cross = "<:icons_cross:1466118143301652584>";

    if (!player || !player.current) {
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${cross} | There's no song currently playing.\nPlay something first to use the replay command.`);
      return message.reply({ embeds: [embed] });
    }

    try {
      // seekTo() confirms the seek on Lavalink (failover) instead of
      // fire-and-forget seek that reports success while nothing moved.
      await seekTo(client, player, 0);
    } catch (err) {
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${cross} | ${err.message}`);
      return message.reply({ embeds: [embed] });
    }

    const embed = new EmbedBuilder()
      .setColor(client.color)
      .setDescription(`${tick} | The song has been restarted from the beginning.\nEnjoy the track once again!`);

    return message.reply({ embeds: [embed] });
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("replay")
    .setDescription("Replay the current song."),

  slashRun: async (client, interaction, player) => {
    const tick = "<:check:1466333427304497153>";
    const cross = "<:icons_cross:1466118143301652584>";

    if (!player || !player.current) {
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${cross} | There's no song currently playing.\nPlay something first to use the replay command.`);
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    try {
      // seekTo() confirms the seek on Lavalink (failover) instead of
      // fire-and-forget seek that reports success while nothing moved.
      await seekTo(client, player, 0);
    } catch (err) {
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${cross} | ${err.message}`);
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    const embed = new EmbedBuilder()
      .setColor(client.color)
      .setDescription(`${tick} | The song has been restarted from the beginning.\nEnjoy the track once again!`);

    return interaction.reply({ embeds: [embed] });
  },
};