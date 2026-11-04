const { EmbedBuilder, SlashCommandBuilder } = require("discord.js");
const manager = require("../../utils/playlistManager");

module.exports = {
  name: "addcurrent",
  description: "Add the currently playing track to a playlist",
  category: "Music",

  async execute(client, message, args) {
    const playlistName = args.join(" ");
    if (!playlistName) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription("<:icons_cross:1466118143301652584> | Usage: `.addcurrent <playlist name>`"),
        ],
      });
    }

    const player = client.manager.players.get(message.guild.id);
    if (!player || !player.current) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription("<:icons_cross:1466118143301652584> | No track is currently playing."),
        ],
      });
    }

    const track = player.current;
    const songData = {
      title: track.info?.title || "Unknown Title",
      url: track.info?.uri || "unknown",
    };

    try {
      const result = await manager.addSongs(message.guild.id, playlistName, [songData]);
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

      if (result.added === 0) {
        return message.reply({
          embeds: [
            new EmbedBuilder()
              .setColor(client.color)
              .setDescription(`<:Warn:1466122055408681228> | Track is already in playlist **${playlistName}**.`),
          ],
        });
      }

      const displayUrl = songData.url !== "unknown" ? songData.url : "#";
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setTitle("Track Added to Playlist")
        .setDescription(
          `<:check:1466333427304497153> | Added **[${songData.title}](${displayUrl})** to playlist **${playlistName}**`
        )
        .setFooter({ text: `Requested by ${message.author.tag}` });

      return message.reply({ embeds: [embed] });
    } catch (err) {
      console.error("[PLAYLIST] Error adding current track:", err);
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription("<:icons_cross:1466118143301652584> | Something went wrong while adding the track."),
        ],
      });
    }
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("addcurrent")
    .setDescription("Add the currently playing track to a playlist")
    .addStringOption((o) =>
      o.setName("playlist").setDescription("Playlist name").setRequired(true)
    ),

  slashRun: async (client, interaction) => {
    await interaction.deferReply();

    const playlistName = interaction.options.getString("playlist");

    const player = client.manager.players.get(interaction.guild.id);
    if (!player || !player.current) {
      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription("<:icons_cross:1466118143301652584> | No track is currently playing."),
        ],
      });
    }

    const track = player.current;
    const songData = {
      title: track.info?.title || "Unknown Title",
      url: track.info?.uri || "unknown",
    };

    try {
      const result = await manager.addSongs(interaction.guild.id, playlistName, [songData]);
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

      if (result.added === 0) {
        return interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor(client.color)
              .setDescription(`<:Warn:1466122055408681228> | Track is already in playlist **${playlistName}**.`),
          ],
        });
      }

      const displayUrl = songData.url !== "unknown" ? songData.url : "#";
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setTitle("Track Added to Playlist")
        .setDescription(
          `<:check:1466333427304497153> | Added **[${songData.title}](${displayUrl})** to playlist **${playlistName}**`
        )
        .setFooter({ text: `Requested by ${interaction.user.tag}` });

      return interaction.editReply({ embeds: [embed] });
    } catch (err) {
      console.error("[PLAYLIST] Error adding current track:", err);
      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription("<:icons_cross:1466118143301652584> | Something went wrong while adding the track."),
        ],
      });
    }
  },
};
