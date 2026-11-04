const { EmbedBuilder, SlashCommandBuilder } = require("discord.js");
const manager = require("../../utils/playlistManager");

module.exports = {
  name: "addqueue",
  description: "Add the current queue to a playlist",
  category: "Music",

  async execute(client, message, args) {
    const playlistName = args.join(" ");
    if (!playlistName) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription("<:icons_cross:1466118143301652584> | Usage: `.addqueue <playlist name>`"),
        ],
      });
    }

    const player = client.manager.players.get(message.guild.id);
    if (!player) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription("<:icons_cross:1466118143301652584> | No active player in this server."),
        ],
      });
    }

    // Collect tracks: current track + upcoming queue tracks.
    // BAAZ convention (see queue.js): player.current and player.queue are separate;
    // player.queue contains upcoming tracks only, not the current track.
    const songs = [];
    if (player.current) {
      songs.push({
        title: player.current.info?.title || "Unknown Title",
        url: player.current.info?.uri || "unknown",
      });
    }
    if (player.queue && Array.isArray(player.queue)) {
      for (const track of player.queue) {
        songs.push({
          title: track.info?.title || "Unknown Title",
          url: track.info?.uri || "unknown",
        });
      }
    }

    if (songs.length === 0) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription("<:icons_cross:1466118143301652584> | Queue is empty. Nothing to add."),
        ],
      });
    }

    try {
      const result = await manager.addSongs(message.guild.id, playlistName, songs);
      if (result.error === "playlistNotFound") {
        return message.reply({
          embeds: [
            new EmbedBuilder()
              .setColor(client.color)
              .setDescription("<:Warn:1466122055408681228> | Playlist not found! Create one using `createplaylist <name>` first."),
          ],
        });
      }
      if (result.error === "guildNotFound") {
        return message.reply({
          embeds: [
            new EmbedBuilder()
              .setColor(client.color)
              .setDescription("<:Warn:1466122055408681228> | No playlists found for this server."),
          ],
        });
      }

      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setTitle("Queue Added to Playlist")
        .setDescription(
          `<:check:1466333427304497153> | Added **${result.added}** track(s) to playlist **${playlistName}**${result.skipped > 0 ? ` (${result.skipped} skipped as duplicates)` : ""}`
        )
        .setFooter({ text: `Requested by ${message.author.tag} • Live queue unchanged` });

      return message.reply({ embeds: [embed] });
    } catch (err) {
      console.error("[PLAYLIST] Error adding queue:", err);
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription("<:icons_cross:1466118143301652584> | Something went wrong while adding the queue."),
        ],
      });
    }
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("addqueue")
    .setDescription("Add the current queue to a playlist")
    .addStringOption((o) =>
      o.setName("playlist").setDescription("Playlist name").setRequired(true)
    ),

  slashRun: async (client, interaction) => {
    await interaction.deferReply();

    const playlistName = interaction.options.getString("playlist");

    const player = client.manager.players.get(interaction.guild.id);
    if (!player) {
      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription("<:icons_cross:1466118143301652584> | No active player in this server."),
        ],
      });
    }

    // Collect tracks: current track + upcoming queue tracks.
    const songs = [];
    if (player.current) {
      songs.push({
        title: player.current.info?.title || "Unknown Title",
        url: player.current.info?.uri || "unknown",
      });
    }
    if (player.queue && Array.isArray(player.queue)) {
      for (const track of player.queue) {
        songs.push({
          title: track.info?.title || "Unknown Title",
          url: track.info?.uri || "unknown",
        });
      }
    }

    if (songs.length === 0) {
      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription("<:icons_cross:1466118143301652584> | Queue is empty. Nothing to add."),
        ],
      });
    }

    try {
      const result = await manager.addSongs(interaction.guild.id, playlistName, songs);
      if (result.error === "playlistNotFound") {
        return interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor(client.color)
              .setDescription("<:Warn:1466122055408681228> | Playlist not found! Create one using `/createplaylist` first."),
          ],
        });
      }
      if (result.error === "guildNotFound") {
        return interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor(client.color)
              .setDescription("<:Warn:1466122055408681228> | No playlists found for this server."),
          ],
        });
      }

      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setTitle("Queue Added to Playlist")
        .setDescription(
          `<:check:1466333427304497153> | Added **${result.added}** track(s) to playlist **${playlistName}**${result.skipped > 0 ? ` (${result.skipped} skipped as duplicates)` : ""}`
        )
        .setFooter({ text: `Requested by ${interaction.user.tag} • Live queue unchanged` });

      return interaction.editReply({ embeds: [embed] });
    } catch (err) {
      console.error("[PLAYLIST] Error adding queue:", err);
      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription("<:icons_cross:1466118143301652584> | Something went wrong while adding the queue."),
        ],
      });
    }
  },
};
