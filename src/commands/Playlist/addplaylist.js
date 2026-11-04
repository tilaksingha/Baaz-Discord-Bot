const { EmbedBuilder, SlashCommandBuilder } = require("discord.js");
const manager = require("../../utils/playlistManager");
const { resolveWithFallback, convertSpotifyCollection, spotifyPlaylistId, pickNode } = require("../../utils/lavalink.js");

module.exports = {
  name: "addplaylist",
  description: "Add tracks from an external playlist URL to a saved playlist",
  category: "Music",

  async execute(client, message, args) {
    const [url, ...playlistNameParts] = args;
    const playlistName = playlistNameParts.join(" ");

    if (!url || !playlistName) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription("<:icons_cross:1466118143301652584> | Usage: `.addplaylist <URL> <playlist name>`"),
        ],
      });
    }

    const isSpotify = spotifyPlaylistId(url) !== null;

    let resolved;
    try {
      const node = pickNode(client);
      if (!node) {
        return message.reply({
          embeds: [
            new EmbedBuilder()
              .setColor(client.color)
              .setDescription("<:icons_cross:1466118143301652584> | Lavalink node is unavailable! Try again later."),
          ],
        });
      }

      if (isSpotify) {
        resolved = await convertSpotifyCollection(client, node, url, message.author, 100);
        if (!resolved || !resolved.tracks || resolved.tracks.length === 0) {
          return message.reply({
            embeds: [
              new EmbedBuilder()
                .setColor(client.color)
                .setDescription("<:Warn:1466122055408681228> | Could not resolve any tracks from that Spotify playlist."),
            ],
          });
        }
      } else {
        const res = await resolveWithFallback(client, {
          query: url,
          node,
          requester: message.author,
          label: "addplaylist",
        });
        if (!res || !res.tracks || res.tracks.length === 0) {
          return message.reply({
            embeds: [
              new EmbedBuilder()
                .setColor(client.color)
                .setDescription("<:Warn:1466122055408681228> | No tracks found at that URL."),
            ],
          });
        }
        resolved = { tracks: res.tracks, name: "External Playlist", converted: false };
      }
    } catch (err) {
      console.error("[PLAYLIST] Error resolving playlist URL:", err);
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription("<:icons_cross:1466118143301652584> | Failed to resolve playlist URL."),
        ],
      });
    }

    // Convert tracks to { title, url } format for playlist storage
    const songs = resolved.tracks.map((t) => ({
      title: t.info?.title || "Unknown Title",
      url: t.info?.uri || "unknown",
    }));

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
        .setTitle("Playlist Added to Playlist")
        .setDescription(
          `<:check:1466333427304497153> | Added **${result.added}** track(s) from ${isSpotify ? "Spotify playlist" : "playlist URL"} to **${playlistName}**${result.skipped > 0 ? ` (${result.skipped} skipped as duplicates)` : ""}`
        )
        .setFooter({ text: `Requested by ${message.author.tag}` });

      return message.reply({ embeds: [embed] });
    } catch (err) {
      console.error("[PLAYLIST] Error adding playlist tracks:", err);
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription("<:icons_cross:1466118143301652584> | Something went wrong while adding the tracks."),
        ],
      });
    }
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("addplaylist")
    .setDescription("Add tracks from an external playlist URL to a saved playlist")
    .addStringOption((o) =>
      o.setName("url").setDescription("Playlist URL (YouTube, Spotify, etc.)").setRequired(true)
    )
    .addStringOption((o) =>
      o.setName("playlist").setDescription("Destination playlist name").setRequired(true)
    ),

  slashRun: async (client, interaction) => {
    await interaction.deferReply();

    const url = interaction.options.getString("url");
    const playlistName = interaction.options.getString("playlist");

    const isSpotify = spotifyPlaylistId(url) !== null;

    let resolved;
    try {
      const node = pickNode(client);
      if (!node) {
        return interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor(client.color)
              .setDescription("<:icons_cross:1466118143301652584> | Lavalink node is unavailable! Try again later."),
          ],
        });
      }

      if (isSpotify) {
        resolved = await convertSpotifyCollection(client, node, url, interaction.user, 100);
        if (!resolved || !resolved.tracks || resolved.tracks.length === 0) {
          return interaction.editReply({
            embeds: [
              new EmbedBuilder()
                .setColor(client.color)
                .setDescription("<:Warn:1466122055408681228> | Could not resolve any tracks from that Spotify playlist."),
            ],
          });
        }
      } else {
        const res = await resolveWithFallback(client, {
          query: url,
          node,
          requester: interaction.user,
          label: "addplaylist",
        });
        if (!res || !res.tracks || res.tracks.length === 0) {
          return interaction.editReply({
            embeds: [
              new EmbedBuilder()
                .setColor(client.color)
                .setDescription("<:Warn:1466122055408681228> | No tracks found at that URL."),
            ],
          });
        }
        resolved = { tracks: res.tracks, name: "External Playlist", converted: false };
      }
    } catch (err) {
      console.error("[PLAYLIST] Error resolving playlist URL:", err);
      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription("<:icons_cross:1466118143301652584> | Failed to resolve playlist URL."),
        ],
      });
    }

    const songs = resolved.tracks.map((t) => ({
      title: t.info?.title || "Unknown Title",
      url: t.info?.uri || "unknown",
    }));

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
        .setTitle("Playlist Added to Playlist")
        .setDescription(
          `<:check:1466333427304497153> | Added **${result.added}** track(s) from ${isSpotify ? "Spotify playlist" : "playlist URL"} to **${playlistName}**${result.skipped > 0 ? ` (${result.skipped} skipped as duplicates)` : ""}`
        )
        .setFooter({ text: `Requested by ${interaction.user.tag}` });

      return interaction.editReply({ embeds: [embed] });
    } catch (err) {
      console.error("[PLAYLIST] Error adding playlist tracks:", err);
      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription("<:icons_cross:1466118143301652584> | Something went wrong while adding the tracks."),
        ],
      });
    }
  },
};
