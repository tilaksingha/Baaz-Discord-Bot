const { ActionRowBuilder, EmbedBuilder, MessageFlags, SlashCommandBuilder, StringSelectMenuBuilder } = require("discord.js");
const { playWithFailover, shortNodeError, shouldStartPlayback } = require("../../utils/lavalink.js");

module.exports = {
  name: "search",
  description: `Search a song based on your interest!`,
  premium: false,

  run: async (client, message, args, prefix, player) => {
    const tick = "<:check:1466333427304497153>";
    const cross = "<:icons_cross:1466118143301652584>";
    const warn = "<:Warn:1466122055408681228>";

    const query = args.join(" ");
    if (!query) {
      return message.channel.send({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription(`${warn} | Usage: \`${prefix}search <song name>\``),
        ],
      });
    }

    try {
      await message.channel.sendTyping();
      const node = client.manager.nodeMap?.values().next().value;
      if (!node) {
        return message.reply({
          embeds: [
            new EmbedBuilder()
              .setDescription("<:icons_cross:1466118143301652584> No Lavalink nodes are available!")
              .setColor(client.config.color),
          ],
        });
      }

      const result = await client.manager.resolve({
        query: query,
        source: "ytmsearch",
        requester: message.author,
        node: node
      });

      if (!result.tracks.length) {
        return message.reply({
          embeds: [
            new EmbedBuilder()
              .setColor(client.color)
              .setDescription(`${cross} | No results found for \`${query}\`.`),
          ],
        });
      }

      const topTracks = result.tracks.slice(0, 10);

      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setTitle(`� Search Results for: "${query}"`)
        .setDescription(
          topTracks
            .map((track, i) => `**${i + 1}.** [${track.info.title}](${track.info.uri}) • \`${track.info.author}\``)
            .join("\n")
        )
        .setFooter({ text: "Select a song from the menu below to play." });

      const selectMenu = new StringSelectMenuBuilder()
        .setCustomId('select-song')
        .setPlaceholder('Choose a song to play')
        .addOptions(
          topTracks.map((track, index) => ({
            label: track.info.title.slice(0, 25),
            description: track.info.author.slice(0, 45),
            value: index.toString(),
          }))
        );

      const row = new ActionRowBuilder().addComponents(selectMenu);

      const searchMessage = await message.channel.send({
        embeds: [embed],
        components: [row],
      });

      const filter = (interaction) =>
        interaction.isStringSelectMenu() &&
        interaction.customId === 'select-song' &&
        interaction.user.id === message.author.id;

      const collector = searchMessage.createMessageComponentCollector({ filter, time: 60000 });

      collector.on('collect', async (interaction) => {
        try {
          await interaction.deferReply();

          const selectedIndex = parseInt(interaction.values[0], 10);
          const selectedTrack = topTracks[selectedIndex];

          if (!message.member.voice.channelId) {
            return interaction.editReply({
              content: `${cross} | You must be in a voice channel to play music.`,
              flags: MessageFlags.Ephemeral,
            });
          }

          if (!player) {
            const node = client.manager.nodeMap?.values().next().value;
            if (!node) {
              return interaction.editReply({
                content: `${cross} | No Lavalink nodes are available!`,
                flags: MessageFlags.Ephemeral,
              });
            }
            
            player = client.manager.createConnection({
              guildId: message.guild.id,
              voiceChannel: message.member.voice.channelId,
              textChannel: message.channel.id,
            });
          }

          player.queue.add(selectedTrack);
          // Historic bug: the guard required an EMPTY queue AFTER adding the
          // track, so selection never started playback. Trust local `playing`
          // only when the voice link is healthy (see shouldStartPlayback).
          const started = await shouldStartPlayback(player);
          if (started) await playWithFailover(client, player);

          await interaction.editReply({
            embeds: [
              new EmbedBuilder()
                .setColor(client.color)
                .setDescription(`${tick} | ${started ? "Now playing" : "Added to queue"}: **[${selectedTrack.info.title}](${selectedTrack.info.uri})**\nBy: \`${selectedTrack.info.author}\``),
            ],
          });
        } catch (err) {
          console.error("Select menu error:", err);
          await interaction.editReply({
            content: `${cross} | An error occurred while trying to play the selected track.`,
            flags: MessageFlags.Ephemeral,
          });
        }
      });

      collector.on("end", (collected) => {
        if (!collected.size) {
          searchMessage.edit({
            content: `${warn} | Search selection timed out.`,
            components: [],
          });
        }
      });

    } catch (err) {
      console.error(err);
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription(`${cross} | Something went wrong while searching.`),
        ],
      });
    }
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("search")
    .setDescription("Search a song based on your interest!")
    .addStringOption((o) =>
      o.setName("query")
        .setDescription("Song name to search for")
        .setRequired(true)
    ),

  slashRun: async (client, interaction, player) => {
    const tick = "<:check:1466333427304497153>";
    const cross = "<:icons_cross:1466118143301652584>";
    const warn = "<:Warn:1466122055408681228>";

    const query = interaction.options.getString("query", true);

    try {
      const node = client.manager.nodeMap?.values().next().value;
      if (!node) {
        return interaction.reply({
          embeds: [
            new EmbedBuilder()
              .setDescription("<:icons_cross:1466118143301652584> No Lavalink nodes are available!")
              .setColor(client.config.color),
          ],
          flags: MessageFlags.Ephemeral,
        });
      }

      await interaction.deferReply();

      const result = await client.manager.resolve({
        query: query,
        source: "ytmsearch",
        requester: interaction.user,
        node: node
      });

      if (!result.tracks.length) {
        return interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor(client.color)
              .setDescription(`${cross} | No results found for \`${query}\`.`),
          ],
        });
      }

      const topTracks = result.tracks.slice(0, 10);

      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setTitle(`� Search Results for: "${query}"`)
        .setDescription(
          topTracks
            .map((track, i) => `**${i + 1}.** [${track.info.title}](${track.info.uri}) • \`${track.info.author}\``)
            .join("\n")
        )
        .setFooter({ text: "Select a song from the menu below to play." });

      const selectMenu = new StringSelectMenuBuilder()
        .setCustomId('select-song')
        .setPlaceholder('Choose a song to play')
        .addOptions(
          topTracks.map((track, index) => ({
            label: track.info.title.slice(0, 25),
            description: track.info.author.slice(0, 45),
            value: index.toString(),
          }))
        );

      const row = new ActionRowBuilder().addComponents(selectMenu);

      await interaction.editReply({
        embeds: [embed],
        components: [row],
      });

      const searchMessage = await interaction.fetchReply();

      const filter = (i) =>
        i.isStringSelectMenu() &&
        i.customId === 'select-song' &&
        i.user.id === interaction.user.id;

      const collector = searchMessage.createMessageComponentCollector({ filter, time: 60000 });

      collector.on('collect', async (i) => {
        try {
          const selectedIndex = parseInt(i.values[0], 10);
          const selectedTrack = topTracks[selectedIndex];

          if (!interaction.member.voice.channelId) {
            return i.reply({
              content: `${cross} | You must be in a voice channel to play music.`,
              flags: MessageFlags.Ephemeral,
            });
          }

          let activePlayer = player || client.manager.players.get(interaction.guild.id);
          if (!activePlayer) {
            const freshNode = client.manager.nodeMap?.values().next().value;
            if (!freshNode) {
              return i.reply({
                content: `${cross} | No Lavalink nodes are available!`,
                flags: MessageFlags.Ephemeral,
              });
            }

            activePlayer = client.manager.createConnection({
              guildId: interaction.guild.id,
              voiceChannel: interaction.member.voice.channelId,
              textChannel: interaction.channel.id,
            });
          }

          activePlayer.queue.add(selectedTrack);
          const started = await shouldStartPlayback(activePlayer);
          if (started) await playWithFailover(client, activePlayer);

          await i.reply({
            embeds: [
              new EmbedBuilder()
                .setColor(client.color)
                .setDescription(`${tick} | ${started ? "Now playing" : "Added to queue"}: **[${selectedTrack.info.title}](${selectedTrack.info.uri})**\nBy: \`${selectedTrack.info.author}\``),
            ],
          });
        } catch (err) {
          console.error("Select menu error:", err);
          if (i.replied || i.deferred) {
            await i.followUp({
              content: `${cross} | An error occurred while trying to play the selected track.`,
              flags: MessageFlags.Ephemeral,
            }).catch(() => {});
          } else {
            await i.reply({
              content: `${cross} | An error occurred while trying to play the selected track.`,
              flags: MessageFlags.Ephemeral,
            }).catch(() => {});
          }
        }
      });

      collector.on("end", (collected) => {
        if (!collected.size) {
          searchMessage.edit({
            content: `${warn} | Search selection timed out.`,
            components: [],
          }).catch(() => {});
        }
      });

    } catch (err) {
      console.error(err);
      const payload = {
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription(`${cross} | Something went wrong while searching.`),
        ],
      };
      if (interaction.deferred) return interaction.editReply(payload);
      if (interaction.replied) return interaction.followUp({ ...payload, flags: MessageFlags.Ephemeral });
      return interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
    }
  },
};