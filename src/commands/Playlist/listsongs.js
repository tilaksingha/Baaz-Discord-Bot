const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  SlashCommandBuilder
} = require("discord.js");
const Playlist = require("../../models/playlist.js");

module.exports = {
  name: "listsongs",
  aliases: ["plsongs", "viewsongs"],
  description: "List all songs in a playlist.",
  category: "Music",

  async execute(client, message, args) {
    const playlistName = args.join(" ");
    if (!playlistName) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription(
              "<:icons_cross:1466118143301652584> | Please provide a playlist name."
            ),
        ],
      });
    }

    const guildData = await Playlist.findOne({ guildId: message.guild.id });
    if (!guildData || !guildData.playlists?.length) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription(
              "<:Warn:1466122055408681228> | No playlists found for this server."
            ),
        ],
      });
    }

    const playlist = guildData.playlists.find(
      (p) => p.name.toLowerCase() === playlistName.toLowerCase()
    );

    if (!playlist) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription(
              `<:icons_cross:1466118143301652584> | Playlist **${playlistName}** not found.`
            ),
        ],
      });
    }

    if (!playlist.songs.length) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription(
              "<a:playing:1466333567884857425> This playlist is empty."
            ),
        ],
      });
    }

    const songs = playlist.songs.map((song, i) => {
      const title = song.title || song;
      const url =
        typeof song === "object" && song.url && song.url !== "unknown"
          ? song.url
          : null;

      return url
        ? `${i + 1}. [${title}](${url})`
        : `${i + 1}. ${title}`;
    });

    let page = 0;
    const songsPerPage = 10;
    const totalPages = Math.ceil(songs.length / songsPerPage);

    const generateEmbed = (page) => {
      const start = page * songsPerPage;
      const end = start + songsPerPage;

      return new EmbedBuilder()
        .setColor(client.color)
        .setTitle(`Songs in Playlist: ${playlist.name}`)
        .setDescription(songs.slice(start, end).join("\n"))
        .setImage(client.config.bannerImage)
        .setFooter({
          text: `Page ${page + 1}/${totalPages} • Requested by ${message.author.tag}`,
          iconURL: message.author.displayAvatarURL(),
        });
    };

    // 🔥 ADDED HOME BUTTON HERE
    const generateButtons = (page) => {
      return new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId("prev_page")
          .setLabel("� Back")
          .setStyle(ButtonStyle.Primary)
          .setDisabled(page === 0),

        new ButtonBuilder()
          .setCustomId("home_page")
          .setLabel("Home")
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(page === 0),

        new ButtonBuilder()
          .setCustomId("next_page")
          .setLabel("Next →")
          .setStyle(ButtonStyle.Primary)
          .setDisabled(page === totalPages - 1)
      );
    };

    const msg = await message.reply({
      embeds: [generateEmbed(page)],
      components: [generateButtons(page)],
    });

    const collector = msg.createMessageComponentCollector({
      time: 5 * 60 * 1000,
    });

    collector.on("collect", async (interaction) => {
      if (interaction.user.id !== message.author.id)
        return interaction.reply({
          content: "Only the command user can change pages!",
          flags: MessageFlags.Ephemeral,
        });

      if (interaction.customId === "next_page") page++;
      if (interaction.customId === "prev_page") page--;
      if (interaction.customId === "home_page") page = 0; // 🔥 HOME BUTTON LOGIC

      await interaction.update({
        embeds: [generateEmbed(page)],
        components: [generateButtons(page)],
      });
    });

    collector.on("end", () => {
      msg.edit({ components: [] }).catch(() => {});
    });
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("listsongs")
    .setDescription("List all songs in a playlist.")
    .addStringOption((o) =>
      o.setName("playlist").setDescription("Playlist name").setRequired(true)
    )
    .addIntegerOption((o) =>
      o.setName("page").setDescription("Page number").setMinValue(1)
    ),

  slashRun: async (client, interaction) => {
    await interaction.deferReply();

    const playlistName = interaction.options.getString("playlist");

    const guildData = await Playlist.findOne({ guildId: interaction.guild.id });
    if (!guildData || !guildData.playlists?.length) {
      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription(
              "<:Warn:1466122055408681228> | No playlists found for this server."
            ),
        ],
      });
    }

    const playlist = guildData.playlists.find(
      (p) => p.name.toLowerCase() === playlistName.toLowerCase()
    );

    if (!playlist) {
      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription(
              `<:icons_cross:1466118143301652584> | Playlist **${playlistName}** not found.`
            ),
        ],
      });
    }

    if (!playlist.songs.length) {
      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription(
              "<a:playing:1466333567884857425> This playlist is empty."
            ),
        ],
      });
    }

    const songs = playlist.songs.map((song, i) => {
      const title = song.title || song;
      const url =
        typeof song === "object" && song.url && song.url !== "unknown"
          ? song.url
          : null;

      return url
        ? `${i + 1}. [${title}](${url})`
        : `${i + 1}. ${title}`;
    });

    const songsPerPage = 10;
    const totalPages = Math.ceil(songs.length / songsPerPage);
    let page = Math.min(
      Math.max((interaction.options.getInteger("page") || 1) - 1, 0),
      totalPages - 1
    );

    const generateEmbed = (page) => {
      const start = page * songsPerPage;
      const end = start + songsPerPage;

      return new EmbedBuilder()
        .setColor(client.color)
        .setTitle(`Songs in Playlist: ${playlist.name}`)
        .setDescription(songs.slice(start, end).join("\n"))
        .setImage(client.config.bannerImage)
        .setFooter({
          text: `Page ${page + 1}/${totalPages} • Requested by ${interaction.user.tag}`,
          iconURL: interaction.user.displayAvatarURL(),
        });
    };

    const generateButtons = (page) => {
      return new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId("prev_page")
          .setLabel("� Back")
          .setStyle(ButtonStyle.Primary)
          .setDisabled(page === 0),

        new ButtonBuilder()
          .setCustomId("home_page")
          .setLabel("Home")
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(page === 0),

        new ButtonBuilder()
          .setCustomId("next_page")
          .setLabel("Next →")
          .setStyle(ButtonStyle.Primary)
          .setDisabled(page === totalPages - 1)
      );
    };

    await interaction.editReply({
      embeds: [generateEmbed(page)],
      components: [generateButtons(page)],
    });

    const msg = await interaction.fetchReply();

    const collector = msg.createMessageComponentCollector({
      time: 5 * 60 * 1000,
    });

    collector.on("collect", async (i) => {
      if (i.user.id !== interaction.user.id)
        return i.reply({
          content: "Only the command user can change pages!",
          flags: MessageFlags.Ephemeral,
        });

      if (i.customId === "next_page") page++;
      if (i.customId === "prev_page") page--;
      if (i.customId === "home_page") page = 0;

      await i.update({
        embeds: [generateEmbed(page)],
        components: [generateButtons(page)],
      });
    });

    collector.on("end", () => {
      interaction.editReply({ components: [] }).catch(() => {});
    });
  },
};
