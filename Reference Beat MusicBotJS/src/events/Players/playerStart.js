const {
  ComponentType,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  EmbedBuilder,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SectionBuilder,
  ThumbnailBuilder
} = require("discord.js");

const createButtonRows = (client, paused, player) => {
  const isLoopActive = player?.loop && player.loop !== "none";
  const isAutoplayActive = Boolean(player?.data?.get("autoplay"));

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("previous")
      .setEmoji(client.emoji?.previous || "<:emoji_29:1546149289426690170>")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(paused ? "resume" : "pause")
      .setEmoji(paused ? (client.emoji?.play || "<:emoji_24:1546149422197379072>") : (client.emoji?.pause || "<:emoji_22:1546149468766867466>"))
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("skip")
      .setEmoji(client.emoji?.skip || "<:emoji_15:1546149609867317259>")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("like")
      .setEmoji(client.emoji?.like || "<:emoji_14:1546149632990646324>")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("stop")
      .setEmoji(client.emoji?.stop || "<:emoji_37:1546096701918412951>")
      .setStyle(ButtonStyle.Secondary)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("loop")
      .setEmoji(client.emoji?.loop || "<:emoji_4:1546096693894713414>")
      .setStyle(isLoopActive ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("shuffle")
      .setEmoji(client.emoji?.shuffle || "<:emoji_35:1546096711842406410>")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("autoplay")
      .setEmoji(client.emoji?.autoplay || "<:emoji_27:1546149335681728624>")
      .setStyle(isAutoplayActive ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("queue")
      .setEmoji(client.emoji?.queue || client.emoji?.playlist || "<:emoji_25:1546149359312310384>")
      .setStyle(ButtonStyle.Secondary)
  );

  return [row1, row2];
};

const createButtonRow = (client, paused, player) => createButtonRows(client, paused, player);

function formatDuration(ms, fallback = '0:00') {
  if (!ms || ms <= 0) return fallback;

  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);

  if (hours > 0) {
    return `${hours}:${String(minutes % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  }
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

function cleanAuthorName(author) {
  if (!author) return 'Unknown Artisan';

  return author.replace(/\s*-\s*Topic\s*$/i, '').trim();
}

function truncateTitle(title, maxLength = 35) {
  if (!title) return 'Unknown Composition';
  if (title.length <= maxLength) return title;
  return title.substring(0, maxLength) + '...';
}

function getCleanThumbnail(thumbnailUrl) {
  if (!thumbnailUrl) return null;

  if (thumbnailUrl.includes('i.ytimg.com') || thumbnailUrl.includes('img.youtube.com')) {
    const videoIdMatch = thumbnailUrl.match(/vi\/([^\/]+)\//);
    if (videoIdMatch && videoIdMatch[1]) {
      return `https://i.ytimg.com/vi/${videoIdMatch[1]}/maxresdefault.jpg`;
    }
  }

  return thumbnailUrl;
}

function buildNowPlayingContainer(client, track, paused, player) {
  const container = new ContainerBuilder();

  // Grand Header #
  const grandHeader = new TextDisplayBuilder()
    .setContent(`# <:emoji_13:1546149656143331388> Now Playing`);
  container.addTextDisplayComponents(grandHeader);
  container.addSeparatorComponents(new SeparatorBuilder());

  // Section Header ##
  const titleDisplay = new TextDisplayBuilder()
    .setContent(`## .♡. ıllı [${truncateTitle(track.title)}](${track.uri || track.url}) .♡`);

  // Bold Spacing & Detail Bullets > -
  const infoDisplay = new TextDisplayBuilder()
    .setContent(
      `- **Author:** [${cleanAuthorName(track.author)}](${track.uri || track.url})\n` +
      `- **Duration:** \`${track.isStream ? 'Live' : formatDuration(track.length || track.duration || 0, 'Unknown')}\`\n` +
      `- **Requester:** [${track.requester?.username || 'Unknown'}](https://discord.com/users/${track.requester?.id || ''})`
    );

  let cleanThumbnail = null;
  if (track.thumbnail || track.artworkUrl || track.image) {
    cleanThumbnail = getCleanThumbnail(track.thumbnail || track.artworkUrl || track.image);
  }

  if (cleanThumbnail && typeof cleanThumbnail === "string" && cleanThumbnail.startsWith("http")) {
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

  // Action Controls Rows
  const buttonRows = createButtonRows(client, paused, player);
  buttonRows.forEach(row => container.addActionRowComponents(row));

  return container;
}

async function sendNowPlaying(client, player, track) {
  try {
    const channel = client.channels.cache.get(player.textId);
    if (!channel) {
      return null;
    }

    const container = buildNowPlayingContainer(client, track, player.paused || false, player);

    try {
      const message = await channel.send({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });

      player.data?.set("currentTrack", track);
      return message;
    } catch (embedError) {
      return null;
    }
  } catch (error) {
    return null;
  }
}

async function updateNowPlayingButtons(client, player, paused) {
  try {
    const nowPlayingMsg = player.data?.get("message");
    if (!nowPlayingMsg) {
      return;
    }

    const track = player.data?.get("currentTrack") || player.queue?.current;
    if (!track) {
      return;
    }

    const container = buildNowPlayingContainer(client, track, paused, player);

    await nowPlayingMsg.edit({
      components: [container],
      flags: MessageFlags.IsComponentsV2
    }).catch((err) => {
    });

  } catch (error) {
  }
}

async function handleButtonInteraction(interaction, player, client) {
  try {
    switch (interaction.customId) {
      case "pause":
        if (player.paused) {
          return interaction.deferUpdate();
        }

        player.pause(true);
        await updateNowPlayingButtons(client, player, true);
        await interaction.deferUpdate();
        break;

      case "resume":
        if (!player.paused) {
          return interaction.deferUpdate();
        }
        player.pause(false);
        await updateNowPlayingButtons(client, player, false);
        await interaction.deferUpdate();
        break;

      case "skip":
        if (!player.queue?.current) {
          return interaction.deferUpdate();
        }
        player.skip();
        await interaction.deferUpdate();
        break;

      case "stop":
        try {
          player.queue?.clear();
          if (player.setLoop) {
            player.setLoop('none');
          } else {
            player.loop = 'none';
          }
          const { safeDestroyPlayer } = require("../../utils/playerUtils");
          await safeDestroyPlayer(player);
          await interaction.deferUpdate();
        } catch (error) {
          await interaction.deferUpdate();
        }
        break;

      case "previous":
        const history = player.data?.get("history") || [];

        if (history.length === 0) {
          const display = new TextDisplayBuilder()
            .setContent(`**${client.emoji?.warn || "⚠️"} No Previous Track Found In History.**`);
          const container = new ContainerBuilder()
            .addTextDisplayComponents(display);
          return interaction.reply({
            components: [container],
            flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral
          });
        }

        const lastHistoryTrack = history[history.length - 1];

        try {
          const result = await client.manager.search(lastHistoryTrack.uri, {
            requester: interaction.user
          });

          if (result && result.tracks && result.tracks.length > 0) {
            player.queue.unshift(result.tracks[0]);
            history.pop();
            player.data?.set("history", history);
            await player.skip();
          }
        } catch (error) {
          console.error("Error loading previous track:", error);
        }

        await interaction.deferUpdate();
        break;

      case "like":
        const currentLikeTrack = player.queue?.current;
        if (!currentLikeTrack) {
          return interaction.deferUpdate();
        }

        try {
          const songs = client.db.liked.get(interaction.user.id);
          const alreadyLiked = songs.some(song => song.url === (currentLikeTrack.uri || currentLikeTrack.url));

          if (alreadyLiked) {
            const display = new TextDisplayBuilder()
              .setContent(`**${client.emoji?.info || "ℹ️"} Already In Favorites :** [${truncateTitle(currentLikeTrack.title, 35)}](${currentLikeTrack.uri || currentLikeTrack.url})`);
            const container = new ContainerBuilder()
              .addTextDisplayComponents(display);
            return interaction.reply({
              components: [container],
              flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral
            });
          } else {
            songs.push({
              title: currentLikeTrack.title,
              url: currentLikeTrack.uri || currentLikeTrack.url,
              duration: currentLikeTrack.length || currentLikeTrack.duration,
              thumbnail: currentLikeTrack.thumbnail || currentLikeTrack.artworkUrl || currentLikeTrack.image,
              author: currentLikeTrack.author,
              addedAt: new Date().toISOString()
            });

            client.db.liked.set(interaction.user.id, songs);

            const display = new TextDisplayBuilder()
              .setContent(`**${client.emoji?.like || "<:emoji_14:1546149632990646324>"} Added To Favorites :** [${truncateTitle(currentLikeTrack.title, 35)}](${currentLikeTrack.uri || currentLikeTrack.url})`);
            const container = new ContainerBuilder()
              .addTextDisplayComponents(display);
            return interaction.reply({
              components: [container],
              flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral
            });
          }
        } catch (dbError) {
          console.error('[Like Button] Error:', dbError);
          const display = new TextDisplayBuilder()
            .setContent(`**${client.emoji?.cross || "❌"} Failed To Save Track To Favorites.**`);
          const container = new ContainerBuilder()
            .addTextDisplayComponents(display);
          return interaction.reply({
            components: [container],
            flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral
          }).catch(() => { });
        }

        break;

      case "loop":
        const currentLoop = player.loop || "none";
        let nextLoop = "track";
        let loopLabel = "Track Loop";

        if (currentLoop === "track") {
          nextLoop = "queue";
          loopLabel = "Queue Loop";
        } else if (currentLoop === "queue") {
          nextLoop = "none";
          loopLabel = "Disabled";
        }

        if (typeof player.setLoop === "function") {
          player.setLoop(nextLoop);
        } else {
          player.loop = nextLoop;
        }

        await updateNowPlayingButtons(client, player, player.paused || false);

        const loopDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji?.loop || "<:emoji_4:1546096693894713414>"} Loop Mode :** \`${loopLabel}\``);
        const loopContainer = new ContainerBuilder()
          .addTextDisplayComponents(loopDisplay);

        return interaction.reply({
          components: [loopContainer],
          flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral
        });

      case "shuffle":
        if (!player.queue || player.queue.length < 2) {
          const display = new TextDisplayBuilder()
            .setContent(`**${client.emoji?.warn || "⚠️"} Not Enough Tracks In Queue To Shuffle.**`);
          const container = new ContainerBuilder()
            .addTextDisplayComponents(display);
          return interaction.reply({
            components: [container],
            flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral
          });
        }

        await player.queue.shuffle();

        const shuffleDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji?.shuffle || "<:emoji_35:1546096711842406410>"} Queue Shuffled :** \`${player.queue.length}\` Tracks`);
        const shuffleContainer = new ContainerBuilder()
          .addTextDisplayComponents(shuffleDisplay);

        return interaction.reply({
          components: [shuffleContainer],
          flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral
        });

      case "queue":
        const currentSong = player.queue?.current;

        if (!currentSong) {
          const display = new TextDisplayBuilder()
            .setContent(
              `# Notice\n` +
              `> - There is no track currently playing.\n` +
              `-# **Use the play command to start listening.**`
            );
          const container = new ContainerBuilder()
            .addTextDisplayComponents(display);
          return interaction.reply({
            components: [container],
            flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral
          });
        }

        const q = player.queue;
        const totalInQueue = q.length;
        const previewLimit = 5;
        const upcoming = q.slice(0, previewLimit);

        let queueListText = "";
        if (upcoming.length > 0) {
          queueListText = upcoming
            .map((t, i) => `> - **\`${i + 1}.\`** [${truncateTitle(t.title, 32)}](${t.uri || t.url}) \`[${t.isStream ? "Live" : formatDuration(t.length || t.duration || 0)}]\``)
            .join("\n");
          if (totalInQueue > previewLimit) {
            queueListText += `\n> - ... and **${totalInQueue - previewLimit}** more tracks.`;
          }
        } else {
          queueListText = `> - No upcoming tracks in queue.`;
        }

        const queueDisplay = new TextDisplayBuilder()
          .setContent(
            `# Queue Overview\n` +
            `> - **Now Playing:** [${truncateTitle(currentSong.title, 35)}](${currentSong.uri || currentSong.url})\n\n` +
            `## Upcoming Tracks (${totalInQueue})\n` +
            queueListText + `\n` +
            `-# **Total In Queue:** \`${totalInQueue}\` • **Loop:** \`${player.loop || "none"}\``
          );

        const queueContainer = new ContainerBuilder()
          .addTextDisplayComponents(queueDisplay);

        return interaction.reply({
          components: [queueContainer],
          flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral
        });

      case "autoplay":
        const currentAutoplay = Boolean(player.data?.get("autoplay"));
        const nextAutoplay = !currentAutoplay;
        player.data?.set("autoplay", nextAutoplay);

        await updateNowPlayingButtons(client, player, player.paused || false);

        const autoplayDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji?.autoplay || "<:emoji_27:1546149335681728624>"} Autoplay :** \`${nextAutoplay ? "Enabled" : "Disabled"}\``);
        const autoplayContainer = new ContainerBuilder()
          .addTextDisplayComponents(autoplayDisplay);

        return interaction.reply({
          components: [autoplayContainer],
          flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral
        });

      default:
        const unknownDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.cross} Unknown Button Interaction.**`);

        const unknownContainer = new ContainerBuilder()
          .addTextDisplayComponents(unknownDisplay);

        await interaction.editReply({
          components: [unknownContainer],
          flags: MessageFlags.IsComponentsV2
        });
        break;
    }
  } catch (error) {
    const display = new TextDisplayBuilder()
      .setContent(`**${client.emoji.cross} An Error Occurred While Processing Your Request.**`);
    const container = new ContainerBuilder()
      .addTextDisplayComponents(display);
    if (!interaction.replied && !interaction.deferred) {
      try {
        await interaction.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral
        });
      } catch (replyError) {
      }
    } else {
      try {
        await interaction.editReply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      } catch (editError) {
      }
    }
  }
}

function setupMessageCollector(client, player, message) {
  try {
    const track = player.queue?.current;
    const collector = message.createMessageComponentCollector({
      time: Math.min(track?.length || track?.duration || 600000, 900000),
      componentType: ComponentType.Button,
    });

    collector.on("collect", async (interaction) => {
      try {
        if (!interaction.member?.voice?.channelId || interaction.member.voice.channelId !== player.voiceId) {
          const display = new TextDisplayBuilder()
            .setContent(
              `# Voice Channel Required\n` +
              `> - You must be in the same voice channel as the bot.\n` +
              `-# **Join <#${player.voiceId}> to use controls.**`
            );
          const container = new ContainerBuilder()
            .addTextDisplayComponents(display);
          return interaction.reply({
            components: [container],
            flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral
          });
        }

        await handleButtonInteraction(interaction, player, client);

      } catch (interactionError) {
        if (!interaction.replied && !interaction.deferred) {
          const display = new TextDisplayBuilder()
            .setContent(`**${client.emoji.cross} An Error Occurred While Processing Your Request.**`);
          const container = new ContainerBuilder()
            .addTextDisplayComponents(display);
          await interaction.reply({
            components: [container],
            flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral
          }).catch(() => { });
        }
      }
    });

    collector.on("end", (collected, reason) => {
    });

  } catch (error) {
  }
}

async function updateVoiceStatus(client, player, track) {
  try {
    if (!player.voiceId) {
      return;
    }

    if (player.state === 'DESTROYED' || player.state === 'DISCONNECTED') {
      return;
    }

    await client.rest
      .put(`/channels/${player.voiceId}/voice-status`, {
        body: { status: `${client.emoji.dance} : Playing **${track.title}**` },
      })
      .catch((err) => {
        console.error('[VoiceStatus] Failed to update:', err.message || err);
      });
  } catch (error) {
    console.error('[VoiceStatus] Exception:', error.message || error);
  }
}

module.exports = {
  name: "playerStart",
  run: async (client, player, track) => {
    try {
      const guild = client.guilds.cache.get(player.guildId);
      if (!guild) {
        return;
      }

      if (!player.data?.get("playerStarted")) {
        player.data?.set("playerStarted", true);
      }

      const currentTrack = track || player.queue?.current;

      if (currentTrack) {
        await handleTrackStart(client, player, currentTrack);
      }

    } catch (error) {
    }
  },
};

async function handleTrackStart(client, player, track) {
  try {
    if (!track) {
      return;
    }

    player.data?.delete("playerEmptyProcessed");

    const oldMessage = player.data?.get("message");
    if (oldMessage) {
      oldMessage.delete().catch(() => { });
    }

    if (client.voiceHealthMonitor) {
      client.voiceHealthMonitor.updateActivity(player.guildId);
    }

    await updateVoiceStatus(client, player, track);

    const message = await sendNowPlaying(client, player, track);

    if (!message) {
      return;
    }

    player.data?.set("message", message);

    setupMessageCollector(client, player, message);

  } catch (error) {
    console.error('[HandleTrackStart] Error:', error);
  }
}
module.exports.updateNowPlayingButtons = updateNowPlayingButtons;
