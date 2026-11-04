const {
  ContainerBuilder,
  TextDisplayBuilder,
  SectionBuilder,
  ThumbnailBuilder,
  SeparatorBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  PermissionsBitField
} = require("discord.js");


module.exports = {
  name: "play",
  category: "Music",
  aliases: ["p"],
  cooldown: 3,
  description: "Plays A Song Or Playlist.",
  inVoiceChannel: true,
  sameVoiceChannel: true,
  botPerms: ["EmbedLinks", "Connect", "Speak"],

  slashOptions: [
    {
      name: "song",
      description: "Song Name Or URL To Play",
      type: 3,
      required: true,
      autocomplete: true
    }
  ],

  autocomplete: async (interaction, client) => {
    const focusedValue = interaction.options.getFocused();

    if (!focusedValue || focusedValue.length < 2) {
      return interaction.respond([]);
    }

    const isUrl = /^https?:\/\//.test(focusedValue) ||
      focusedValue.includes('youtube.com') ||
      focusedValue.includes('youtu.be') ||
      focusedValue.includes('music.youtube.com') ||
      focusedValue.includes('spotify.com') ||
      focusedValue.includes('music.apple.com') ||
      focusedValue.includes('deezer.com') ||
      focusedValue.includes('jiosaavn.com') ||
      focusedValue.includes('gaana.com') ||
      focusedValue.includes('soundcloud.com');

    if (isUrl) {
      return interaction.respond([]);
    }

    try {
      let searchEngine = 'ytmsearch';
      try {
        const userPref = client.db.userpreferences.get(interaction.user.id);
        if (userPref?.musicSource) {
          searchEngine = userPref.musicSource;
        }
      } catch (error) {
        console.error("Error fetching user preference:", error);
      }

      const searchPromise = client.manager.search(focusedValue, {
        engine: searchEngine,
        requester: interaction.user
      });

      const timeoutPromise = new Promise((resolve) => {
        setTimeout(() => resolve({ tracks: [] }), 2500);
      });

      const searchResult = await Promise.race([searchPromise, timeoutPromise]);

      const tracks = searchResult.tracks || [];

      if (tracks.length === 0) {
        return interaction.respond([]).catch(() => { });
      }

      const choices = tracks.slice(0, 25).map(track => {
        const title = (track.title || 'Unknown').substring(0, 80);
        const author = (track.author || 'Unknown').substring(0, 15);
        const rawValue = track.uri || track.identifier || `${searchEngine}:${track.title}`;

        return {
          name: `${title} - ${author}`,
          value: rawValue.length > 100 ? rawValue.substring(0, 100) : rawValue
        };
      });

      await interaction.respond(choices).catch(() => { });
    } catch (error) {
      console.error("Autocomplete error:", error);
      try {
        await interaction.respond([]).catch(() => { });
      } catch (e) { }
    }
  },

  async slashExecute(interaction, client) {
    const query = interaction.options.getString("song");

    await interaction.deferReply();

    if (!interaction.member?.voice?.channel) {
      const errorDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.warn} You Need To Be In A Voice Channel First.**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(errorDisplay);

      return interaction.editReply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    }

    const channel = interaction.member.voice.channel;

    if (!interaction.guild.members.me.permissions.has([
      PermissionsBitField.Flags.Connect,
      PermissionsBitField.Flags.Speak,
    ])) {
      const errorDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.warn} I Don't Have Enough Permissions! Please Give Me \`CONNECT\` And \`SPEAK\`.**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(errorDisplay);

      return interaction.editReply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    }

    try {
      const { waitForNodeConnection, hasAvailableNodes } = require("../../utils/nodeUtils");

      if (!hasAvailableNodes(client.manager)) {
        const errorDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.cross} The Music Server Is Currently Unavailable. Please Try Again Later.**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(errorDisplay);

        return interaction.editReply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }


      let player = client.manager.players.get(interaction.guild.id);

      if (!player && client.manager.shoukaku.players.has(interaction.guild.id)) {
        await client.manager.shoukaku.leaveVoiceChannel(interaction.guild.id).catch(() => { });
        await new Promise(resolve => setTimeout(resolve, 500));
      }

      if (!player) {
        try {
          player = await client.manager.createPlayer({
            guildId: interaction.guild.id,
            voiceId: channel.id,
            textId: interaction.channel.id,
            volume: 80,
            deaf: true,
          });

        } catch (createError) {
          console.error("Player creation error:", createError);
          console.log(`Attempting automated fix for guild ${interaction.guild.id}...`);

          try {
            const { recreatePlayer } = require("../../utils/playerUtils");
            player = await recreatePlayer(client, interaction.guild.id, channel.id, interaction.channel.id);
            console.log(`Successfully fixed player for guild ${interaction.guild.id}`);
          } catch (retryError) {
            console.error("Automated fix failed:", retryError);
            throw new Error(`Voice connection failed: ${createError.message}. Automated fix also failed: ${retryError.message}`);
          }
        }
      } else {
        if (player.voiceId !== channel.id) {
          const errorDisplay = new TextDisplayBuilder()
            .setContent(`**${client.emoji.warn} I'm Already Connected To A Different Voice Channel.**`);

          const container = new ContainerBuilder()
            .addTextDisplayComponents(errorDisplay);

          return interaction.editReply({
            components: [container],
            flags: MessageFlags.IsComponentsV2
          });
        }

        if (player.textId !== interaction.channel.id) {
          player.textId = interaction.channel.id;
        }
      }

      let query = interaction.options.getString("song").trim();
      query = query.replace(/[<>]/g, '');

      const markdownMatch = query.match(/\[.*?\]\((https?:\/\/.*?)\)/);
      if (markdownMatch) query = markdownMatch[1];

      const isUrl = /^https?:\/\//.test(query);
      let searchEngine = 'ytmsearch';

      if (!isUrl) {
        try {
          const userPref = client.db.userpreferences.get(interaction.user.id);
          if (userPref?.musicSource) searchEngine = userPref.musicSource;
        } catch (error) { }
      }

      let searchResult;
      try {
        searchResult = await player.search(query, {
          requester: interaction.user,
          engine: isUrl ? undefined : searchEngine
        });
      } catch (err) {
        console.error(`Search error:`, err);
        searchResult = { tracks: [] };
      }

      if (!searchResult || !searchResult.tracks || !searchResult.tracks.length) {
        const errorDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.cross} No Results Found For "${query}"**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(errorDisplay);

        return interaction.editReply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }

      const currentQueueSize = player.queue.size;
      const isPlaying = player.playing || player.paused;

      if (searchResult.type === "PLAYLIST") {
        for (const track of searchResult.tracks) {
          player.queue.add(track);
        }

        try {
          if (!player.playing && !player.paused) {
            await player.play();
          }
        } catch (playError) {
          const { handleSessionError, recreatePlayer } = require("../../utils/playerUtils");

          if (await handleSessionError(playError, player, client)) {
            try {
              player = await recreatePlayer(client, interaction.guild.id, channel.id, interaction.channel.id);
              for (const track of searchResult.tracks) {
                player.queue.add(track);
              }
              await player.play();
            } catch (retryError) {
              console.error("Play retry error:", retryError);
              throw retryError;
            }
          } else {
            throw playError;
          }
        }

        const successHeader = new TextDisplayBuilder()
          .setContent(`# <:emoji_13:1546149656143331388> Playlist Added`);

        const successDisplay = new TextDisplayBuilder()
          .setContent(
            `## ${searchResult.playlistName} <:emoji_10:1454496505053315241>\n` +
            `> - **Queued:** \`${searchResult.tracks.length}\` tracks\n` +
            `> - **Requested by:** \`${interaction.user.username}\``
          );

        const container = new ContainerBuilder()
          .addTextDisplayComponents(successHeader)
          .addSeparatorComponents(new SeparatorBuilder())
          .addTextDisplayComponents(successDisplay);

        return interaction.editReply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }

      const track = searchResult.tracks[0];
      const position = currentQueueSize + (isPlaying ? 1 : 0);
      const trackUniqueId = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
      track._customTrackId = trackUniqueId;
      const trackTag = `${track.identifier ? track.identifier.slice(0, 40) : 'none'}:${trackUniqueId}`;
      player.queue.add(track);

      try {
        if (!player.playing && !player.paused) {
          await player.play();
        }
      } catch (playError) {
        const { handleSessionError, recreatePlayer } = require("../../utils/playerUtils");

        if (await handleSessionError(playError, player, client)) {
          try {
            player = await recreatePlayer(client, interaction.guild.id, channel.id, interaction.channel.id);
            player.queue.add(track);
            await player.play();
          } catch (retryError) {
            console.error("Play retry error:", retryError);
            throw retryError;
          }
        } else {
          throw playError;
        }
      }

      const { convertTime } = require("../../utils/convert.js");

      const cleanAuthorName = (author, maxLength = 25) => {
        if (!author) return 'Unknown Artist';
        const cleaned = author.replace(/\s*-\s*Topic\s*$/i, '').trim();
        return cleaned.length > maxLength ? cleaned.substring(0, maxLength) + '...' : cleaned;
      };

      const truncateTitle = (title, maxLength = 35) => {
        if (!title) return 'Unknown Title';
        if (title.length <= maxLength) return title;
        return title.substring(0, maxLength) + '...';
      };

      const getCleanThumbnail = (thumbnailUrl) => {
        if (!thumbnailUrl) return null;

        if (thumbnailUrl.includes('i.ytimg.com') || thumbnailUrl.includes('img.youtube.com')) {
          const videoIdMatch = thumbnailUrl.match(/vi\/([^\/]+)\//);
          if (videoIdMatch && videoIdMatch[1]) {
            return `https://i.ytimg.com/vi/${videoIdMatch[1]}/maxresdefault.jpg`;
          }
        }

        return thumbnailUrl;
      };

      const getSourceEmoji = (source) => {
        const s = source?.toLowerCase() || '';
        if (s.includes('spotify')) return client.emoji.spotify;
        if (s.includes('youtube') && !s.includes('music')) return client.emoji.youtube;
        if (s.includes('ytmusic') || s.includes('youtube music')) return client.emoji.ytmusic;
        if (s.includes('apple')) return client.emoji.applemusic;
        if (s.includes('deezer')) return client.emoji.deezer;
        if (s.includes('jio')) return client.emoji.jiosaavn;
        return client.emoji.dot;
      };

      const headerDisplay = new TextDisplayBuilder()
        .setContent(`# <:emoji_13:1546149656143331388> Track Added`);

      const titleDisplay = new TextDisplayBuilder()
        .setContent(`## .♡. ıllı **[${truncateTitle(track.title, 35)}](${track.uri})** .♡`);

      const infoDisplay = new TextDisplayBuilder()
        .setContent(
          `- **Author:** \`${cleanAuthorName(track.author)}\`\n` +
          `- **Duration:** \`${convertTime(track.length)}\`\n` +
          `- **Position:** \`#${position}\`\n` +
          `- **Requester:** \`${interaction.user.username}\``
        );

      const container = new ContainerBuilder();
      container.addTextDisplayComponents(headerDisplay);
      container.addSeparatorComponents(new SeparatorBuilder());

      const cleanThumbnail = (track.thumbnail || track.artworkUrl) ? getCleanThumbnail(track.thumbnail || track.artworkUrl) : null;

      if (cleanThumbnail && typeof cleanThumbnail === 'string' && cleanThumbnail.startsWith('http')) {
        try {
          const section = new SectionBuilder()
            .addTextDisplayComponents(titleDisplay, infoDisplay)
            .setThumbnailAccessory((thumbnail) =>
              thumbnail.setURL(cleanThumbnail)
            );
          container.addSectionComponents(section);
        } catch {
          container.addTextDisplayComponents(titleDisplay, infoDisplay);
        }
      } else {
        container.addTextDisplayComponents(titleDisplay, infoDisplay);
      }

      container.addSeparatorComponents(new SeparatorBuilder());
      const buttonRow = createTrackAddedButtons(client, trackTag);
      container.addActionRowComponents(buttonRow);

      try {
        return await interaction.editReply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      } catch (editError) {
        if (editError.code === 50027 || editError.code === 10008 || editError.message?.includes('Invalid Webhook Token')) {
          const channel = client.channels.cache.get(interaction.channel.id);
          if (channel) {
            return await channel.send({
              components: [container],
              flags: MessageFlags.IsComponentsV2
            });
          }
        }
        throw editError;
      }

    } catch (error) {
      console.error("Error in slash play command:", error);

      let errorMessage = error.message;
      if (error.code === 'UND_ERR_CONNECT_TIMEOUT' || error.message.includes('fetch failed')) {
        errorMessage = "The music server is currently unreachable. Please try again or contact support.";
      } else {
        errorMessage = `An error occurred: ${error.message}`;
      }

      const errorDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.cross} ${errorMessage}**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(errorDisplay);

      try {
        if (!interaction.deferred && !interaction.replied) {
          await interaction.reply({
            components: [container],
            flags: MessageFlags.IsComponentsV2
          });
        } else if (interaction.deferred) {
          await interaction.editReply({
            components: [container],
            flags: MessageFlags.IsComponentsV2
          });
        }
      } catch (replyError) {
        if (replyError.code === 50027 || replyError.code === 10008 || replyError.message?.includes('Invalid Webhook Token')) {
          try {
            const channel = client.channels.cache.get(interaction.channel.id);
            if (channel) {
              await channel.send({
                components: [container],
                flags: MessageFlags.IsComponentsV2
              });
            }
          } catch (channelError) {
            console.error('Failed to send error message to channel:', channelError);
          }
        }
      }
    }
  },

  async execute(message, args, client, prefix) {
    let query = args.join(" ").trim();
    query = query.replace(/[<>]/g, '');

    const markdownMatch = query.match(/\[.*?\]\((https?:\/\/.*?)\)/);
    if (markdownMatch) query = markdownMatch[1];

    let searchOptions = {};

    if (query) {
      const isUrl = /^https?:\/\//.test(query) ||
        query.includes("youtube.com") ||
        query.includes("youtu.be") ||
        query.includes("music.youtube.com") ||
        query.includes("music.apple.com") ||
        query.includes("spotify.com") ||
        query.includes("deezer.com") ||
        query.includes("jiosaavn.com") ||
        query.includes("gaana.com") ||
        query.includes("soundcloud.com");

      if (isUrl) {
        searchOptions.engine = undefined;
      } else {
        try {
          const userPref = client.db.userpreferences.get(message.author.id);
          if (userPref && userPref.musicSource) {
            searchOptions.engine = userPref.musicSource;
          } else {
            searchOptions.engine = 'ytmsearch';
          }
        } catch (error) {
          console.error("Error fetching user preference:", error);
          searchOptions.engine = 'ytmsearch';
        }
      }
    }

    if (!query) {
      const usageDisplay = new TextDisplayBuilder()
        .setContent(
          `**${client.emoji.dot} Usage** \`:\` \`${prefix}Play [Song Name/URL]\`\n` +
          `**${client.emoji.dot} Example** \`:\` \`${prefix}Play Imagine Dragons Believer\``
        );

      const container = new ContainerBuilder()
        .addTextDisplayComponents(usageDisplay);

      return message.channel.send({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    }

    const channel = message.member.voice.channel;
    if (!channel) {
      const errorDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.warn} You Need To Be In A Voice Channel First.**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(errorDisplay);

      try {
        return await message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      } catch (e) {
        return await message.channel.send({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        }).catch(() => null);
      }
    }

    if (
      !message.guild.members.me.permissions.has([
        PermissionsBitField.Flags.Connect,
        PermissionsBitField.Flags.Speak,
      ])
    ) {
      const errorDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.warn} I Don't Have Enough Permissions! Please Give Me \`CONNECT\` And \`SPEAK\`.**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(errorDisplay);

      try {
        return await message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      } catch (e) {
        return await message.channel.send({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        }).catch(() => null);
      }
    }

    let player;

    try {
      const { waitForNodeConnection, hasAvailableNodes } = require("../../utils/nodeUtils");

      if (!hasAvailableNodes(client.manager)) {
        const errorDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.cross} The Music Server Is Currently Unavailable. Please Try Again Later.**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(errorDisplay);

        return message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }


      player = client.manager.players.get(message.guild.id);
      if (!player && client.manager.shoukaku && (client.manager.shoukaku.players?.has(message.guild.id) || client.manager.shoukaku.connections?.has(message.guild.id))) {
        await client.manager.shoukaku.leaveVoiceChannel(message.guild.id).catch(() => { });
        await new Promise(resolve => setTimeout(resolve, 500));
      }

      if (!player) {
        try {
          player = await client.manager.createPlayer({
            guildId: message.guild.id,
            voiceId: channel.id,
            textId: message.channel.id,
            volume: 80,
            deaf: true,
          });

        } catch (createError) {
          console.error("Player creation error:", createError);

          const isFetchError = createError.message?.includes('fetch failed') ||
            createError.code === 'UND_ERR_HEADERS_TIMEOUT' ||
            createError.code === 'UND_ERR_CONNECT_TIMEOUT';

          if (isFetchError || (createError.status === 404 && createError.message?.includes('Session not found'))) {
            const reason = isFetchError ? "Network timeout/fetch failure" : "Stale session";
            console.log(`[Music] ${reason} detected for guild ${message.guild.id}, retrying...`);

            if (client.manager.players.has(message.guild.id)) {
              try {
                const oldPlayer = client.manager.players.get(message.guild.id);
                if (oldPlayer) await oldPlayer.destroy();
              } catch (e) {
                client.manager.players.delete(message.guild.id);
              }
            }

            try {
              await new Promise(resolve => setTimeout(resolve, 1000));

              player = await client.manager.createPlayer({
                guildId: message.guild.id,
                voiceId: channel.id,
                textId: message.channel.id,
                volume: 80,
                deaf: true,
              });

              console.log(`[Music] Successfully recreated player for guild ${message.guild.id} after retry.`);
            } catch (retryError) {
              console.error("[Music] Player creation retry error:", retryError);
              throw new Error(`Voice connection failed after retry: ${retryError.message}`);
            }
          } else {
            const partialPlayer = client.manager.players.get(message.guild.id);
            if (partialPlayer) {
              try {
                await partialPlayer.destroy();
              } catch (e) {
                if (client.manager.players.has(message.guild.id)) {
                  client.manager.players.delete(message.guild.id);
                }
              }
            }

            throw new Error(`Voice connection failed: ${createError.message}`);
          }
        }
      } else {
        if (player.voiceId !== channel.id) {
          const errorDisplay = new TextDisplayBuilder()
            .setContent(`**${client.emoji.warn} I'm Already Connected To A Different Voice Channel.**`);

          const container = new ContainerBuilder()
            .addTextDisplayComponents(errorDisplay);

          try {
            return await message.reply({
              components: [container],
              flags: MessageFlags.IsComponentsV2
            });
          } catch (e) {
            return await message.channel.send({
              components: [container],
              flags: MessageFlags.IsComponentsV2
            }).catch(() => null);
          }
        }

        if (player.textId !== message.channel.id) {
          player.textId = message.channel.id;
        }
      }

      const currentQueueSize = player.queue.size;
      const isPlaying = player.playing || player.paused;
      let addedTracks = [];
      let trackCounter = 0;
      let searchResult = { tracks: [] };

      if (query) {
        const isUrl = /^https?:\/\//.test(query);
        let searchEngine = 'ytmsearch';

        try {
          const userPref = client.db.userpreferences.get(message.author.id);
          if (userPref && userPref.musicSource) searchEngine = userPref.musicSource;
        } catch (error) { }

        try {
          searchResult = await player.search(query, {
            requester: message.author,
            engine: isUrl ? undefined : searchEngine
          });
        } catch (err) {
          console.error(`Search error:`, err);
        }
      }

      if (!searchResult || !searchResult.tracks || !searchResult.tracks.length) {
        const errorDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.cross} No Result Was Found For "${query}"**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(errorDisplay);

        return message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        }).catch(() => null);
      }

      if (searchResult.type === "PLAYLIST") {
        for (let i = 0; i < searchResult.tracks.length; i++) {
          const position = currentQueueSize + trackCounter + (isPlaying ? 1 : 0);
          player.queue.add(searchResult.tracks[i]);
          addedTracks.push({ track: searchResult.tracks[i], position });
          trackCounter++;
        }
      } else {
        const position = currentQueueSize + trackCounter + (isPlaying ? 1 : 0);
        const singleTrack = searchResult.tracks[0];
        const trackUniqueId = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
        singleTrack._customTrackId = trackUniqueId;
        const trackTag = `${singleTrack.identifier ? singleTrack.identifier.slice(0, 40) : 'none'}:${trackUniqueId}`;
        player.queue.add(singleTrack);
        addedTracks.push({ track: singleTrack, position, trackTag });
        trackCounter++;
      }


      if (addedTracks.length === 0) {
        const errorDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.cross} No Tracks Could Be Processed**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(errorDisplay);

        try {
          return await message.reply({
            components: [container],
            flags: MessageFlags.IsComponentsV2
          });
        } catch (e) {
          return await message.channel.send({
            components: [container],
            flags: MessageFlags.IsComponentsV2
          });
        }
      }

      if (player && !player.playing && !player.paused) {
        const lastActivity = player.data?.get('lastActivityTime') || player.data?.get('monitorStartTime');
        const idleDuration = lastActivity ? Date.now() - lastActivity : 0;

        if (idleDuration > 5 * 60 * 1000) {
          try {
            const { getVoiceConnection } = require('@discordjs/voice');
            const connection = getVoiceConnection(message.guild.id);

            if (connection) {
              connection.rejoin({
                channelId: channel.id,
                selfDeaf: true,
                selfMute: false,
              });

              client.logger?.log(
                `[Play] Refreshed stale voice connection for guild ${message.guild.id}`,
                'info'
              );
            }
          } catch (refreshError) {
            console.error('Failed to refresh connection:', refreshError);
          }
        }
      }

      if (!player.playing && !player.paused) {
        await player.play();
      }

      if (searchResult.type === "PLAYLIST") {
        const successHeader = new TextDisplayBuilder()
          .setContent(`# <:emoji_13:1546149656143331388> Playlist Added`);

        const successDisplay = new TextDisplayBuilder()
          .setContent(
            `## ${searchResult.playlistName} <:emoji_10:1454496505053315241>\n` +
            `> - **Queued:** \`${addedTracks.length}\` tracks\n` +
            `> - **Requested by:** \`${message.author.username}\``
          );

        const container = new ContainerBuilder()
          .addTextDisplayComponents(successHeader)
          .addSeparatorComponents(new SeparatorBuilder())
          .addTextDisplayComponents(successDisplay);

        try {
          await message.reply({
            components: [container],
            flags: MessageFlags.IsComponentsV2
          });
        } catch (e) {
          await message.channel.send({
            components: [container],
            flags: MessageFlags.IsComponentsV2
          });
        }
      } else {
        const track = addedTracks[0];
        const { convertTime } = require("../../utils/convert.js");

        const cleanAuthorName = (author, maxLength = 25) => {
          if (!author) return 'Unknown Artist';
          const cleaned = author.replace(/\s*-\s*Topic\s*$/i, '').trim();
          return cleaned.length > maxLength ? cleaned.substring(0, maxLength) + '...' : cleaned;
        };

        const truncateTitle = (title, maxLength = 35) => {
          if (!title) return 'Unknown Title';
          if (title.length <= maxLength) return title;
          return title.substring(0, maxLength) + '...';
        };

        const getCleanThumbnail = (thumbnailUrl) => {
          if (!thumbnailUrl) return null;

          if (thumbnailUrl.includes('i.ytimg.com') || thumbnailUrl.includes('img.youtube.com')) {
            const videoIdMatch = thumbnailUrl.match(/vi\/([^\/]+)\//);
            if (videoIdMatch && videoIdMatch[1]) {
              return `https://i.ytimg.com/vi/${videoIdMatch[1]}/maxresdefault.jpg`;
            }
          }

          return thumbnailUrl;
        };

        const getSourceEmoji = (source) => {
          const s = source?.toLowerCase() || '';
          if (s.includes('spotify')) return client.emoji.spotify;
          if (s.includes('youtube') && !s.includes('music')) return client.emoji.youtube;
          if (s.includes('ytmusic') || s.includes('youtube music')) return client.emoji.ytmusic;
          if (s.includes('apple')) return client.emoji.applemusic;
          if (s.includes('deezer')) return client.emoji.deezer;
          if (s.includes('jio')) return client.emoji.jiosaavn;
          return client.emoji.dot;
        };

        const headerDisplay = new TextDisplayBuilder()
          .setContent(`# <:emoji_13:1546149656143331388> Track Added`);

        const titleDisplay = new TextDisplayBuilder()
          .setContent(`## .♡. ıllı [${truncateTitle(track.track.title, 35)}](${track.track.uri}) .♡`);

        const infoDisplay = new TextDisplayBuilder()
          .setContent(
            `- **Author:** \`${cleanAuthorName(track.track.author)}\`\n` +
            `- **Duration:** \`${convertTime(track.track.length)}\`\n` +
            `- **Position:** \`#${track.position}\`\n` +
            `- **Requester:** \`${message.author.username}\``
          );

        const container = new ContainerBuilder();
        container.addTextDisplayComponents(headerDisplay);
        container.addSeparatorComponents(new SeparatorBuilder());

        const cleanThumbnail = (track.track.thumbnail || track.track.artworkUrl) ? getCleanThumbnail(track.track.thumbnail || track.track.artworkUrl) : null;

        if (cleanThumbnail && typeof cleanThumbnail === 'string' && cleanThumbnail.startsWith('http')) {
          try {
            const section = new SectionBuilder()
              .addTextDisplayComponents(titleDisplay, infoDisplay)
              .setThumbnailAccessory((thumbnail) =>
                thumbnail.setURL(cleanThumbnail)
              );
            container.addSectionComponents(section);
          } catch {
            container.addTextDisplayComponents(titleDisplay, infoDisplay);
          }
        } else {
          container.addTextDisplayComponents(titleDisplay, infoDisplay);
        }

        container.addSeparatorComponents(new SeparatorBuilder());
        const trackTag = track.trackTag || `${track.track.identifier ? track.track.identifier.slice(0, 40) : 'none'}:${track.track._customTrackId || 'none'}`;
        const buttonRow = createTrackAddedButtons(client, trackTag);
        container.addActionRowComponents(buttonRow);

        try {
          return await message.reply({
            components: [container],
            flags: MessageFlags.IsComponentsV2
          });
        } catch (e) {
          return await message.channel.send({
            components: [container],
            flags: MessageFlags.IsComponentsV2
          });
        }
      }
    } catch (error) {
      console.error("Error in play command:", error);

      let errorMessage = error.message;
      if (error.code === 'UND_ERR_CONNECT_TIMEOUT' || error.message.includes('fetch failed')) {
        errorMessage = "The music server is currently unreachable. Please try again or contact support.";
      } else {
        errorMessage = `An error occurred while playing: ${error.message}`;
      }

      const errorDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.cross} ${errorMessage}**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(errorDisplay);

      try {
        await message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      } catch (replyError) {
        try {
          await message.channel.send({
            components: [container],
            flags: MessageFlags.IsComponentsV2
          });
        } catch (sendError) {
          console.error("Failed to send error message:", sendError);
        }
      }

      if (player) {
        try {
          await player.destroy();
        } catch (destroyError) {
          console.error("Failed to destroy player:", destroyError);
          if (client.manager.players.has(message.guild.id)) {
            client.manager.players.delete(message.guild.id);
          }
        }
      }
    }
  },

  async componentsV2(interaction, client) {
    if (!interaction.isButton()) return;

    const parts = interaction.customId.split('_');
    const action = parts[1]; // 'skip' | 'remove' | 'playnext'
    const trackTag = parts.slice(2).join('_');
    const [origIdentifier, uniqueTag] = (trackTag || '').split(':');

    const replyEphemeral = async (content, emojiType = 'info') => {
      const emojiIcon = client.emoji?.[emojiType] || '';
      const display = new TextDisplayBuilder()
        .setContent(emojiIcon ? `**${emojiIcon} ${content}**` : `**${content}**`);
      const container = new ContainerBuilder().addTextDisplayComponents(display);
      const payload = {
        components: [container],
        flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral
      };
      if (interaction.replied || interaction.deferred) {
        return await interaction.followUp(payload).catch(() => { });
      } else {
        return await interaction.reply(payload).catch(() => { });
      }
    };

    if (!interaction.member?.voice?.channelId) {
      return replyEphemeral("You need to be in a voice channel first.", "warn");
    }

    const player = client.manager.players.get(interaction.guildId);
    if (!player) {
      return replyEphemeral("There is no active music player in this server.", "warn");
    }

    if (interaction.member.voice.channelId !== player.voiceId) {
      return replyEphemeral(`You must be in the same voice channel (<#${player.voiceId}>) to use controls.`, "warn");
    }

    if (action === 'skip') {
      if (!player.queue?.current) {
        return replyEphemeral("Nothing is currently playing.", "info");
      }

      const skippedTrack = player.queue.current;
      await player.skip();

      return replyEphemeral(`Skipped [${skippedTrack.title}](${skippedTrack.uri})`, "check");
    }

    if (action === 'remove') {
      let index = -1;
      if (uniqueTag && uniqueTag !== 'none') {
        index = player.queue.findIndex(t => t._customTrackId === uniqueTag);
      }
      if (index === -1 && origIdentifier && origIdentifier !== 'none') {
        for (let i = player.queue.length - 1; i >= 0; i--) {
          if (player.queue[i].identifier === origIdentifier || player.queue[i].uri?.includes(origIdentifier)) {
            index = i;
            break;
          }
        }
      }

      if (index !== -1) {
        const [removedTrack] = player.queue.splice(index, 1);
        return replyEphemeral(`Removed [${removedTrack.title}](${removedTrack.uri}) from the queue.`, "check");
      }

      const isCurrent = player.queue.current && (
        (uniqueTag && uniqueTag !== 'none' && player.queue.current._customTrackId === uniqueTag) ||
        (origIdentifier && origIdentifier !== 'none' && (player.queue.current.identifier === origIdentifier || player.queue.current.uri?.includes(origIdentifier)))
      );

      if (isCurrent) {
        const currentSong = player.queue.current;
        await player.skip();
        return replyEphemeral(`Removed and skipped current track [${currentSong.title}](${currentSong.uri})`, "check");
      }

      return replyEphemeral("This track is no longer in the queue.", "info");
    }

    if (action === 'playnext') {
      const isCurrent = player.queue.current && (
        (uniqueTag && uniqueTag !== 'none' && player.queue.current._customTrackId === uniqueTag) ||
        (origIdentifier && origIdentifier !== 'none' && (player.queue.current.identifier === origIdentifier || player.queue.current.uri?.includes(origIdentifier)))
      );

      if (isCurrent) {
        return replyEphemeral(`[${player.queue.current.title}](${player.queue.current.uri}) is already currently playing.`, "info");
      }

      let index = -1;
      if (uniqueTag && uniqueTag !== 'none') {
        index = player.queue.findIndex(t => t._customTrackId === uniqueTag);
      }
      if (index === -1 && origIdentifier && origIdentifier !== 'none') {
        for (let i = player.queue.length - 1; i >= 0; i--) {
          if (player.queue[i].identifier === origIdentifier || player.queue[i].uri?.includes(origIdentifier)) {
            index = i;
            break;
          }
        }
      }

      if (index === 0) {
        return replyEphemeral(`[${player.queue[0].title}](${player.queue[0].uri}) is already next in the queue.`, "info");
      }

      if (index > 0) {
        const [targetTrack] = player.queue.splice(index, 1);
        player.queue.unshift(targetTrack);
        return replyEphemeral(`[${targetTrack.title}](${targetTrack.uri}) will now play next!`, "check");
      }

      return replyEphemeral("Track was not found in the queue.", "warn");
    }
  },
};

async function performSmartSelection(query, requester, client) {
  const allSources = [
    { engine: 'ytsearch', name: 'YouTube', emoji: client.emoji.youtube },
    { engine: 'ytmsearch', name: 'YouTube Music', emoji: client.emoji.ytmusic },
    { engine: 'spsearch', name: 'Spotify', emoji: client.emoji.spotify },
    { engine: 'amsearch', name: 'Apple Music', emoji: client.emoji.applemusic },
    { engine: 'dzsearch', name: 'Deezer', emoji: client.emoji.deezer },
    { engine: 'jssearch', name: 'JioSaavn', emoji: client.emoji.jiosaavn },
    { engine: 'gnsearch', name: 'Gaana', emoji: client.emoji.gaana },
    { engine: 'scsearch', name: 'SoundCloud', emoji: client.emoji.soundcloud }
  ];

  const shuffledSources = allSources.sort(() => Math.random() - 0.5);

  const searchPromises = shuffledSources.map(async (source) => {
    try {
      const node = [...client.manager.shoukaku.nodes.values()][0];
      if (!node) return { source, tracks: [] };

      const searchQuery = `${source.engine}:${query}`;
      const res = await node.rest.resolve(searchQuery);

      if (res && res.loadType === 'search' && res.data && res.data.length > 0) {
        const { KazagumoTrack } = require('kazagumo');
        const tracks = res.data.map(track => {
          const kazagumoTrack = new KazagumoTrack(track, requester);
          kazagumoTrack.sourceInfo = source;
          return kazagumoTrack;
        });
        return { source, tracks: tracks.slice(0, 3) };
      }
      return { source, tracks: [] };
    } catch (error) {
      console.error(`Error searching ${source.name}:`, error);
      return { source, tracks: [] };
    }
  });

  const searchResultsBySource = await Promise.allSettled(searchPromises);

  let allTracks = [];
  for (const result of searchResultsBySource) {
    if (result.status === 'fulfilled' && result.value.tracks.length > 0) {
      allTracks = allTracks.concat(result.value.tracks);
    }
  }

  if (allTracks.length === 0) {
    return { type: "SEARCH", tracks: [] };
  }

  const scoredTracks = allTracks.map(track => {
    const similarity = calculateSimilarity(query.toLowerCase(), track.title.toLowerCase());
    return { track, similarity };
  });

  scoredTracks.sort((a, b) => b.similarity - a.similarity);

  const topMatches = scoredTracks.slice(0, 5);
  const selectedMatch = topMatches[Math.floor(Math.random() * topMatches.length)];

  console.log(`Smart selection chose ${selectedMatch.track.sourceInfo.name} for "${query}"`);

  return {
    type: "TRACK",
    tracks: [selectedMatch.track],
    selectedSource: selectedMatch.track.sourceInfo
  };
}

function calculateSimilarity(query, title) {
  const queryWords = query.toLowerCase().split(/\s+/);
  const titleWords = title.toLowerCase().split(/\s+/);

  let matchCount = 0;
  for (const queryWord of queryWords) {
    for (const titleWord of titleWords) {
      if (titleWord.includes(queryWord) || queryWord.includes(titleWord)) {
        matchCount++;
        break;
      }
    }
  }

  return matchCount / queryWords.length;
}

function cleanAuthorName(author, maxLength = 25) {
  if (!author) return 'Unknown';
  const cleaned = author.replace(/\s*-\s*Topic\s*$/i, '').trim();
  return cleaned.length > maxLength ? cleaned.substring(0, maxLength) + '...' : cleaned;
}

function createTrackAddedButtons(client, trackTag) {
  const skipBtn = new ButtonBuilder()
    .setCustomId(`play_skip_${trackTag}`)
    .setStyle(ButtonStyle.Secondary);
  try {
    skipBtn.setEmoji(client.emoji?.skip || "⏭️");
  } catch {
    skipBtn.setEmoji("⏭️");
  }

  const removeBtn = new ButtonBuilder()
    .setCustomId(`play_remove_${trackTag}`)
    .setStyle(ButtonStyle.Secondary);
  try {
    removeBtn.setEmoji(client.emoji?.remove || client.emoji?.delete || "<:Icon_Delete:1547629120538808472>");
  } catch {
    removeBtn.setEmoji("<:Icon_Delete:1547629120538808472>");
  }

  const playNextBtn = new ButtonBuilder()
    .setCustomId(`play_playnext_${trackTag}`)
    .setStyle(ButtonStyle.Secondary);
  try {
    playNextBtn.setEmoji(client.emoji?.upnext || client.emoji?.playnext || "<:emoji_6:1546090122863444119>");
  } catch {
    playNextBtn.setEmoji("<:emoji_6:1546090122863444119>");
  }

  return new ActionRowBuilder().addComponents(skipBtn, removeBtn, playNextBtn);
}
