const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  MessageFlags
} = require("discord.js");

module.exports = {
  name: "showliked",
  category: "Favourite",
  description: "Show Your Favorite Songs",
  args: false,
  usage: "",
  aliases: ["liked", "favorites", "favourites"],
  userPerms: [],
  owner: false,
  player: false,
  inVoiceChannel: false,
  sameVoiceChannel: false,

  async execute(message, args, client, prefix) {
    const userId = message.author.id;

    try {
      const songs = client.db.liked.get(userId);
      if (!songs || !songs.length) {
        const infoDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.info} You Don't Have Any Favorite Songs Yet!**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(infoDisplay);

        return message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }

      const songsPerPage = 10;
      const pages = Math.ceil(songs.length / songsPerPage);
      let currentPage = 0;

      const createContainer = (page) => {
        const start = page * songsPerPage;
        const end = start + songsPerPage;
        const currentSongs = songs.slice(start, end);

        const headerDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.check} Tracks You Added To Liked Songs :**`);

        const separator = new SeparatorBuilder();

        const formatDuration = (ms) => {
          if (!ms || ms === 0 || ms === 'Unknown') return 'Unknown';
          if (typeof ms === 'string' && ms.includes(':')) return ms;

          const duration = parseInt(ms);
          if (isNaN(duration)) return 'Unknown';

          const seconds = Math.floor((duration / 1000) % 60);
          const minutes = Math.floor((duration / (1000 * 60)) % 60);
          const hours = Math.floor(duration / (1000 * 60 * 60));

          if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
          return `${minutes}:${String(seconds).padStart(2, '0')}`;
        };

        const songsDisplay = new TextDisplayBuilder()
          .setContent(
            currentSongs.map((song, i) => {
              const duration = song.duration || song.length;
              return `** \`${start + i}\` | ${song.title} - \`${formatDuration(duration)}\`**`;
            }).join('\n')
          );

        return new ContainerBuilder()
          .addTextDisplayComponents(headerDisplay)
          .addSeparatorComponents(separator)
          .addTextDisplayComponents(songsDisplay);
      };

      const components = [createContainer(currentPage)];
      if (pages > 1) {
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId('home')
            .setEmoji(client.emoji?.home || "<:home:1436792989136584734>")
            .setStyle(ButtonStyle.Secondary),
          new ButtonBuilder()
            .setCustomId('prev')
            .setEmoji(client.emoji?.previous || "<:emoji_29:1546149289426690170>")
            .setStyle(ButtonStyle.Secondary),
          new ButtonBuilder()
            .setCustomId('next')
            .setEmoji(client.emoji?.skip || "<:emoji_15:1546149609867317259>")
            .setStyle(ButtonStyle.Secondary),
          new ButtonBuilder()
            .setCustomId('close')
            .setEmoji(client.emoji?.cross || "<:emoji_8:1546090120917155880>")
            .setStyle(ButtonStyle.Danger)
        );
        components.push(row);
      }

      const msg = await message.reply({
        components,
        flags: MessageFlags.IsComponentsV2
      });

      if (pages > 1) {
        const collector = msg.createMessageComponentCollector({
          filter: (i) => i.user.id === message.author.id,
          time: 60000
        });

        collector.on('collect', async (interaction) => {
          if (interaction.customId === 'close') {
            collector.stop();
            return await interaction.message.delete().catch(() => { });
          } else if (interaction.customId === 'home') {
            currentPage = 0;
          } else if (interaction.customId === 'prev') {
            currentPage = (currentPage - 1 + pages) % pages;
          } else if (interaction.customId === 'next') {
            currentPage = (currentPage + 1) % pages;
          }

          const updatedComponents = [createContainer(currentPage)];
          if (pages > 1) {
            updatedComponents.push(components[1]);
          }

          await interaction.update({
            components: updatedComponents,
            flags: MessageFlags.IsComponentsV2
          });
        });

        collector.on('end', () => {
          msg.edit({ components: [createContainer(currentPage)] }).catch(() => { });
        });
      }

    } catch (err) {
      console.error(err);

      const errorDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.cross} An Error Occurred While Fetching Your Favorites.**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(errorDisplay);

      return message.reply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    }
  }
};
