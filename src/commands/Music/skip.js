const { EmbedBuilder, MessageFlags, SlashCommandBuilder } = require("discord.js");
const { resyncPlaybackState, skipTracks } = require("../../utils/playerControls.js");

module.exports = {
  name: "skip",
  aliases: ["s"],
  description: `Skips the song currently playing.`,
  category: "Music",
  inVc: true,
  sameVc: true,
  dj: true,

  run: async (client, message, args, prefix, player) => {
    const tick = "<:check:1466333427304497153>";
    const cross = "<:icons_cross:1466118143301652584>";

    if (!player) {
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${cross} | No song is currently playing.\nStart playing something to skip.`);
      return message.reply({ embeds: [embed] });
    }

    // Server-verified state (a stale paused flag must not block a real skip).
    await resyncPlaybackState(player);
    if (player.paused) {
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${cross} | You can't skip while the music is paused.\nUse \`${prefix}resume\` first.`);
      return message.reply({ embeds: [embed] });
    }

    // Skip 1 song by default
    if (!args[0]) {
      // stopCurrent() ends the current track (confirmed, failover) and the
      // player moves to the next one
      try {
        await skipTracks(client, player, 1);
      } catch (err) {
        const embed = new EmbedBuilder()
          .setColor(client.color)
          .setDescription(`${cross} | ${err.message}`);
        return message.reply({ embeds: [embed] });
      }
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${tick} | Skipped the current song.\nPlaying the next one in the queue.`);
      return message.reply({ embeds: [embed] });
    }

    // If skipping multiple songs
    const amount = parseInt(args[0]);
    if (isNaN(amount) || amount < 1) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription(`${cross} | Please provide a valid number greater than \`0\`.`),
        ],
      });
    }

    if (amount > player.queue.length) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription(`${cross} | There aren't that many songs in the queue to skip.`),
        ],
      });
    }

    // splice() drops exactly `amount` upcoming tracks (Queue.remove drops ONE).
    let skipped = 1;
    try {
      skipped = await skipTracks(client, player, amount);
    } catch (err) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription(`${cross} | ${err.message}`),
        ],
      });
    }

    const embed = new EmbedBuilder()
      .setColor(client.color)
      .setDescription(`${tick} | Skipped \`${skipped}\` song(s).\nPlaying the next one from the queue.`);

    return message.reply({ embeds: [embed] });
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("skip")
    .setDescription("Skips the song currently playing.")
    .addIntegerOption((o) =>
      o.setName("amount")
        .setDescription("Number of songs to skip (default: 1)")
        .setRequired(false)
        .setMinValue(1)
    ),

  slashRun: async (client, interaction, player) => {
    const tick = "<:check:1466333427304497153>";
    const cross = "<:icons_cross:1466118143301652584>";

    if (!player) {
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${cross} | No song is currently playing.\nStart playing something to skip.`);
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    // Server-verified state (a stale paused flag must not block a real skip).
    await resyncPlaybackState(player);
    if (player.paused) {
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${cross} | You can't skip while the music is paused.\nUse \`/resume\` first.`);
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    const amount = interaction.options.getInteger("amount");

    // Skip 1 song by default
    if (!amount) {
      // stopCurrent() ends the current track (confirmed, failover) and the
      // player moves to the next one
      try {
        await skipTracks(client, player, 1);
      } catch (err) {
        const embed = new EmbedBuilder()
          .setColor(client.color)
          .setDescription(`${cross} | ${err.message}`);
        return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
      }
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(`${tick} | Skipped the current song.\nPlaying the next one in the queue.`);
      return interaction.reply({ embeds: [embed] });
    }

    if (amount < 1) {
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription(`${cross} | Please provide a valid number greater than \`0\`.`),
        ],
        flags: MessageFlags.Ephemeral,
      });
    }

    if (amount > player.queue.length) {
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription(`${cross} | There aren't that many songs in the queue to skip.`),
        ],
        flags: MessageFlags.Ephemeral,
      });
    }

    // splice() drops exactly `amount` upcoming tracks (Queue.remove drops ONE).
    let skipped = 1;
    try {
      skipped = await skipTracks(client, player, amount);
    } catch (err) {
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription(`${cross} | ${err.message}`),
        ],
        flags: MessageFlags.Ephemeral,
      });
    }

    const embed = new EmbedBuilder()
      .setColor(client.color)
      .setDescription(`${tick} | Skipped \`${skipped}\` song(s).\nPlaying the next one from the queue.`);

    return interaction.reply({ embeds: [embed] });
  },
};