const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  SlashCommandBuilder
} = require("discord.js");
const updateQueue = require("../../handlers/setupQueue.js");
const fetch = require("node-fetch");
const { pickNode, capSpotifyPlaylist, friendlyLavalinkError, resolveWithFallback, shortNodeError, playWithFailover, noteNodeFailure, convertSpotifyTrack, convertSpotifyCollection, spotifyTrackId, spotifyPlaylistId, spotifyAlbumId, isPremiumGuild, shouldStartPlayback, SPOTIFY_PLAYLIST_CAP_PREMIUM, SPOTIFY_PLAYLIST_CAP_FREE } = require("../../utils/lavalink.js");
const SPOTIFY_CLIENT_ID = "e6f84fbec2b44a77bf35a20c5ffa54b8";
const SPOTIFY_CLIENT_SECRET = "498f461b962443cfaf9539c610e2ea81";

function getSpotifyPlaylistId(url) {
  const match = url.match(/playlist\/([a-zA-Z0-9]+)/);
  return match ? match[1] : null;
}

async function getSpotifyToken() {
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization:
        "Basic " +
        Buffer.from(
          SPOTIFY_CLIENT_ID + ":" + SPOTIFY_CLIENT_SECRET
        ).toString("base64"),
    },
    body: "grant_type=client_credentials",
  });

  const data = await res.json();
  return data.access_token;
}

async function getSpotifyPlaylistName(playlistId, token) {
  const res = await fetch(
    `https://api.spotify.com/v1/playlists/${playlistId}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );

  if (!res.ok) return null;
  const data = await res.json();
  return data.name;
}

// Spotify → YouTube emergency fallback, shared by prefix + slash.
// When the Spotify plugin path fails (throws or zero tracks), convert via
// Spotify Web API metadata + best-match YouTube search (Olympus-style).
// Returns { result, note, convertedName } or null.
async function trySpotifyConversion(client, guild, query, requester, preferredNode) {
  try {
    if (spotifyTrackId(query)) {
      const conv = await convertSpotifyTrack(client, preferredNode, query, requester);
      if (!conv?.track) return null;
      conv.track.requester = requester;
      return {
        result: { tracks: [conv.track], loadType: "track", type: "TRACK" },
        note: `Converted from Spotify — playing the YouTube match for **${conv.title}**.`,
        convertedName: null,
      };
    }
    if (spotifyPlaylistId(query) || spotifyAlbumId(query)) {
      const premium = await isPremiumGuild(guild.id);
      const maxItems = premium ? SPOTIFY_PLAYLIST_CAP_PREMIUM : SPOTIFY_PLAYLIST_CAP_FREE;
      const conv = await convertSpotifyCollection(client, preferredNode, query, requester, maxItems);
      if (!conv) return null;
      const capped = await capSpotifyPlaylist(client, guild.id, conv.tracks, true);
      capped.tracks.forEach((t) => { t.requester = requester; });
      let note = `Converted from Spotify — **${conv.convertedCount}** YouTube match(es) from **${conv.name}**.`;
      if (conv.total > conv.convertedCount) note += ` (${conv.total - conv.convertedCount} unavailable/skipped)`;
      return {
        result: { tracks: capped.tracks, loadType: "playlist", type: "PLAYLIST", playlist: { name: conv.name, uri: query } },
        note,
        convertedName: conv.name,
      };
    }
  } catch (e) {
    console.error("[PLAY_COMMAND] Spotify conversion failed:", shortNodeError(e));
  }
  return null;
}

module.exports = {
  name: "play",
  aliases: ["p"],
  description: "Play a song or playlist",
  category: "Music",
  inVc: true,
  sameVc: true,
  dj: true,
  premium: false,

  run: async (client, message, args, prefix) => {
    const channel = message.member.voice.channel;
    const query = args.join(" ");

    if (!args[0]) {
      const container = new ContainerBuilder()
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(`## Missing Query`),
          new TextDisplayBuilder().setContent(`<:icons_cross:1466118143301652584> | Please provide a song name, URL or playlist.`)
        );
      return message.reply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    }

    if (!client.hasAvailableNodes()) {
      const availableNodes = client.getAvailableNodes();
      if (availableNodes.length === 0) {
        const container = new ContainerBuilder()
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`## Lavalink Error`),
            new TextDisplayBuilder().setContent(`<:icons_cross:1466118143301652584> | No Lavalink nodes are currently available. Please try again in a moment.`)
          );
        return message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }
    }

    // Hoisted so the catch block can report node health even when the player
    // was never created (historic bug: `player` was block-scoped to the try).
    let activePlayer = null;
    try {
      const node = pickNode(client);
      if (!node) {
        const container = new ContainerBuilder()
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`<:icons_cross:1466118143301652584> | No Lavalink nodes are available!`)
          );
        return message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }

      const player = activePlayer = client.manager.createConnection({
        guildId: message.guild.id,
        textChannel: message.channel.id,
        voiceChannel: channel.id,
        volume: 80,
        deaf: true,
      });

      const isUrl = /^https?:\/\//i.test(query);
      const isSpotify = /spotify\.com\/(track|album|playlist)/i.test(query);
      const isYouTube = /youtube\.com|youtu\.be/i.test(query);
      
      let source;
      if (isSpotify) {
        source = "spsearch";
      } else if (isYouTube || isUrl) {
        source = null;
      } else {
        source = "ytmsearch";
      }

      // Failover resolve: tries each connected node in order (fixes one dead
      // provider killing the command while others are healthy).
      let result;
      try {
        result = await resolveWithFallback(client, { query, source, requester: message.author, preferredNode: node, label: "play" });
      } catch (searchError) {
        console.error(`[PLAY_COMMAND] Search failed:`, shortNodeError(searchError));
        if (!isSpotify) throw searchError;
        result = null; // Spotify → try YouTube conversion below
      }

      // Spotify fallback: plugin path failed → convert to YouTube matches.
      let convertedNote = "";
      let convertedName = null;
      if ((!result || !result.tracks?.length) && isSpotify) {
        const conv = await trySpotifyConversion(client, message.guild, query, message.author, node);
        if (conv) {
          result = conv.result;
          convertedNote = conv.note;
          convertedName = conv.convertedName;
        }
      }

      if (!result?.tracks?.length) {
        // Stay in VC — the bot disconnects only via the leave/disconnect commands
        const container = new ContainerBuilder()
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`<:icons_cross:1466118143301652584> | No results found for **${query}**.`)
          );
        return message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }

      if (result.type === "PLAYLIST" || result.loadType === "playlist") {
        // Spotify playlist caps: 2000 tracks premium, 100 free (prevents node timeouts on huge resolves).
        const { tracks: cappedTracks, capped, limit, total, premium } = await capSpotifyPlaylist(client, message.guild.id, result.tracks, isSpotify);
        for (const track of cappedTracks) {
          track.requester = message.author;
          player.queue.add(track);
        }
        
        if (await shouldStartPlayback(player)) {
          await playWithFailover(client, player);
        }

        let playlistName = convertedName || "Spotify Playlist";

        if (isSpotify && !convertedName) {
          const playlistId = getSpotifyPlaylistId(query);
          if (playlistId) {
            try {
              const token = await getSpotifyToken();
              const nameFromApi = await getSpotifyPlaylistName(playlistId, token);
              if (nameFromApi) playlistName = nameFromApi;
            } catch (e) {
              console.error("Spotify API error:", e);
            }
          }
        }

        const playlistUri = isSpotify ? query : (result.playlist?.uri || query);
        
        const cappedNote = capped ? `\n<:Warn:1466122055408681228> Showing first **${limit}** of **${total}** tracks (${premium ? "premium" : "free"} limit).` : "";
        const convertedLine = convertedNote ? `\n${convertedNote}` : "";
        const playlistContainer = new ContainerBuilder()
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`## Playlist Queued`),
    new TextDisplayBuilder().setContent(
      `<:check:1466333427304497153> | Added **${cappedTracks.length}** songs from **${playlistName}**${cappedNote}${convertedLine}`
    )
          );

        await updateQueue(message.guild, player.queue);
        return message.reply({
          components: [playlistContainer],
          flags: MessageFlags.IsComponentsV2,
          suppressEmbeds: true
        });
      }

      const track = result.tracks[0];
      track.requester = message.author;
      player.queue.add(track);
      
      if (await shouldStartPlayback(player)) {
        await playWithFailover(client, player);
      }

      const trackTitle = track.info?.title || track.title || "Unknown Track";
      const trackUri = track.info?.uri || track.uri || "#";
      const trackAuthor = track.info?.author || track.author || "Unknown Artist";

      const trackContainer = new ContainerBuilder()
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(`## Track Queued`),
          new TextDisplayBuilder().setContent(`<:check:1466333427304497153> | [${trackTitle}](${trackUri}) has been added to the queue.\nBy: \`${trackAuthor}\`${convertedNote ? `\n${convertedNote}` : ""}`),
          new TextDisplayBuilder().setContent(`Requested by ${message.author.tag}`)
        );

      const showButtons = player.queue.length >= 2;
      
      if (showButtons) {
        trackContainer.addSeparatorComponents(
          new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true)
        );
        
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("upcoming")
            .setLabel("Add as Upcoming")
            .setStyle(ButtonStyle.Secondary),
          new ButtonBuilder()
            .setCustomId("remove_song")
            .setLabel("Remove")
            .setStyle(ButtonStyle.Danger)
        );
        trackContainer.addActionRowComponents(row);
      }

      const sent = await message.reply({
        components: [trackContainer],
        flags: MessageFlags.IsComponentsV2
      });

      if (showButtons) {
        const collector = sent.createMessageComponentCollector({
          time: 10000,
          max: 1,
        });

        collector.on("collect", async (interaction) => {
          if (!interaction.isButton()) return;

          switch (interaction.customId) {
            case "remove_song":
              player.queue.pop();
              const removedContainer = new ContainerBuilder()
                .addTextDisplayComponents(
                  new TextDisplayBuilder().setContent(`<:check:1466333427304497153> | Track removed from queue.`)
                );
              await interaction.update({
                components: [removedContainer],
                flags: MessageFlags.IsComponentsV2
              });
              break;

            case "upcoming":
              const upcomingTrack = player.queue.pop();
              player.queue.splice(0, 0, upcomingTrack);
              const upcomingContainer = new ContainerBuilder()
                .addTextDisplayComponents(
                  new TextDisplayBuilder().setContent(`<:check:1466333427304497153> | Track will play after the current one.`)
                );
              await interaction.update({
                components: [upcomingContainer],
                flags: MessageFlags.IsComponentsV2
              });
              break;
          }
        });

        collector.on("end", async (_, reason) => {
          if (reason === "time") {
            try {
              const expiredContainer = new ContainerBuilder()
                .addTextDisplayComponents(
                  new TextDisplayBuilder().setContent(`## Track Queued`),
                  new TextDisplayBuilder().setContent(`<:check:1466333427304497153> | [${trackTitle}](${trackUri}) has been added to the queue.\nBy: \`${trackAuthor}\``),
                  new TextDisplayBuilder().setContent(`Requested by ${message.author.tag}`)
                );
              await sent.edit({ components: [expiredContainer], flags: MessageFlags.IsComponentsV2 }).catch(() => {});
            } catch (editError) {
            }
          }
        });
      }

      await updateQueue(message.guild, player.queue);
    } catch (error) {
      console.error("[PLAY_COMMAND] Error:", error?.message || error);
      try { noteNodeFailure(activePlayer?.node); } catch {}
      const friendly = friendlyLavalinkError(error);
      let errorMessage = friendly || "Failed to play the track. Please try again later.";
      
      if (!friendly) {
        if (error.message && error.message.includes("No nodes are online")) {
          errorMessage = "Lavalink node is temporarily unavailable. Please try again in a moment.";
        } else if (error.message && error.message.includes("Player connection is not initiated")) {
          // Riffy could not rebuild the Discord voice link (bounded retries already ran).
          errorMessage = "Lost the voice connection and could not rebuild it. Please try again in a moment.";
        } else if (error.message && error.message.includes("Spotify")) {
          errorMessage = "Failed to load Spotify track. Make sure Spotify plugin is enabled in Lavalink.";
        } else if (error.message && error.message.length < 200) {
          errorMessage = `Playback error: ${error.message}`;
        }
      }
      
      const errorContainer = new ContainerBuilder()
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(`## Playback Error`),
          new TextDisplayBuilder().setContent(`<:icons_cross:1466118143301652584> | ${errorMessage}`)
        );
      return message.reply({
        components: [errorContainer],
        flags: MessageFlags.IsComponentsV2
      });
    }
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("play")
    .setDescription("Play a song or playlist")
    .addStringOption((o) =>
      o.setName("query")
        .setDescription("Song name, URL or playlist")
        .setRequired(true)
    ),

  slashRun: async (client, interaction, player) => {
    const channel = interaction.member.voice.channel;
    const query = interaction.options.getString("query", true);

    if (!channel) {
      return interaction.reply({
        content: `You must be in a voice channel to use this command.`,
        flags: MessageFlags.Ephemeral,
      });
    }

    if (!client.hasAvailableNodes()) {
      const availableNodes = client.getAvailableNodes();
      if (availableNodes.length === 0) {
        const container = new ContainerBuilder()
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`## Lavalink Error`),
            new TextDisplayBuilder().setContent(`<:icons_cross:1466118143301652584> | No Lavalink nodes are currently available. Please try again in a moment.`)
          );
        return interaction.reply({
          components: [container],
          flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral],
        });
      }
    }

    let activePlayer = player;
    try {
      const node = pickNode(client);
      if (!node) {
        const container = new ContainerBuilder()
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`<:icons_cross:1466118143301652584> | No Lavalink nodes are available!`)
          );
        return interaction.reply({
          components: [container],
          flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral],
        });
      }

      await interaction.deferReply();

      activePlayer = activePlayer || client.manager.players.get(interaction.guild.id);
      if (!activePlayer) {
        activePlayer = client.manager.createConnection({
          guildId: interaction.guild.id,
          textChannel: interaction.channel.id,
          voiceChannel: channel.id,
          volume: 80,
          deaf: true,
        });
      }

      const isUrl = /^https?:\/\//i.test(query);
      const isSpotify = /spotify\.com\/(track|album|playlist)/i.test(query);
      const isYouTube = /youtube\.com|youtu\.be/i.test(query);

      let source;
      if (isSpotify) {
        source = "spsearch";
      } else if (isYouTube || isUrl) {
        source = null;
      } else {
        source = "ytmsearch";
      }

      // Failover resolve: tries each connected node in order (fixes one dead
      // provider killing the command while others are healthy).
      let result;
      try {
        result = await resolveWithFallback(client, { query, source, requester: interaction.user, preferredNode: node, label: "play" });
      } catch (searchError) {
        console.error(`[PLAY_COMMAND] Search failed:`, shortNodeError(searchError));
        if (!isSpotify) throw searchError;
        result = null; // Spotify → try YouTube conversion below
      }

      // Spotify fallback: plugin path failed → convert to YouTube matches.
      let convertedNote = "";
      let convertedName = null;
      if ((!result || !result.tracks?.length) && isSpotify) {
        const conv = await trySpotifyConversion(client, interaction.guild, query, interaction.user, node);
        if (conv) {
          result = conv.result;
          convertedNote = conv.note;
          convertedName = conv.convertedName;
        }
      }

      if (!result?.tracks?.length) {
        // Stay in VC — the bot disconnects only via the leave/disconnect commands
        const container = new ContainerBuilder()
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`<:icons_cross:1466118143301652584> | No results found for **${query}**.`)
          );
        return interaction.editReply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }

      if (result.type === "PLAYLIST" || result.loadType === "playlist") {
        // Spotify playlist caps: 2000 tracks premium, 100 free (prevents node timeouts on huge resolves).
        const { tracks: cappedTracks, capped, limit, total, premium } = await capSpotifyPlaylist(client, interaction.guild.id, result.tracks, isSpotify);
        for (const track of cappedTracks) {
          track.requester = interaction.user;
          activePlayer.queue.add(track);
        }

        if (await shouldStartPlayback(activePlayer)) {
          await playWithFailover(client, activePlayer);
        }

        let playlistName = convertedName || "Spotify Playlist";

        if (isSpotify && !convertedName) {
          const playlistId = getSpotifyPlaylistId(query);
          if (playlistId) {
            try {
              const token = await getSpotifyToken();
              const nameFromApi = await getSpotifyPlaylistName(playlistId, token);
              if (nameFromApi) playlistName = nameFromApi;
            } catch (e) {
              console.error("Spotify API error:", e);
            }
          }
        }

        const playlistContainer = new ContainerBuilder()
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`## Playlist Queued`),
    new TextDisplayBuilder().setContent(
      `<:check:1466333427304497153> | Added **${cappedTracks.length}** songs from **${playlistName}**${capped ? `\n<:Warn:1466122055408681228> Showing first **${limit}** of **${total}** tracks (${premium ? "premium" : "free"} limit).` : ""}${convertedNote ? `\n${convertedNote}` : ""}`
    )
          );

        await updateQueue(interaction.guild, activePlayer.queue);
        return interaction.editReply({
          components: [playlistContainer],
          flags: MessageFlags.IsComponentsV2,
          suppressEmbeds: true
        });
      }

      const track = result.tracks[0];
      track.requester = interaction.user;
      activePlayer.queue.add(track);

      if (await shouldStartPlayback(activePlayer)) {
        await playWithFailover(client, activePlayer);
      }

      const trackTitle = track.info?.title || track.title || "Unknown Track";
      const trackUri = track.info?.uri || track.uri || "#";
      const trackAuthor = track.info?.author || track.author || "Unknown Artist";

      const trackContainer = new ContainerBuilder()
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(`## Track Queued`),
          new TextDisplayBuilder().setContent(`<:check:1466333427304497153> | [${trackTitle}](${trackUri}) has been added to the queue.\nBy: \`${trackAuthor}\`${convertedNote ? `\n${convertedNote}` : ""}`),
          new TextDisplayBuilder().setContent(`Requested by ${interaction.user.tag}`)
        );

      const showButtons = activePlayer.queue.length >= 2;

      if (showButtons) {
        trackContainer.addSeparatorComponents(
          new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true)
        );

        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("upcoming")
            .setLabel("Add as Upcoming")
            .setStyle(ButtonStyle.Secondary),
          new ButtonBuilder()
            .setCustomId("remove_song")
            .setLabel("Remove")
            .setStyle(ButtonStyle.Danger)
        );
        trackContainer.addActionRowComponents(row);
      }

      await interaction.editReply({
        components: [trackContainer],
        flags: MessageFlags.IsComponentsV2
      });

      if (showButtons) {
        const sent = await interaction.fetchReply();
        const collector = sent.createMessageComponentCollector({
          time: 10000,
          max: 1,
        });

        collector.on("collect", async (btn) => {
          if (!btn.isButton()) return;

          switch (btn.customId) {
            case "remove_song":
              activePlayer.queue.pop();
              const removedContainer = new ContainerBuilder()
                .addTextDisplayComponents(
                  new TextDisplayBuilder().setContent(`<:check:1466333427304497153> | Track removed from queue.`)
                );
              await btn.update({
                components: [removedContainer],
                flags: MessageFlags.IsComponentsV2
              });
              break;

            case "upcoming":
              const upcomingTrack = activePlayer.queue.pop();
              activePlayer.queue.splice(0, 0, upcomingTrack);
              const upcomingContainer = new ContainerBuilder()
                .addTextDisplayComponents(
                  new TextDisplayBuilder().setContent(`<:check:1466333427304497153> | Track will play after the current one.`)
                );
              await btn.update({
                components: [upcomingContainer],
                flags: MessageFlags.IsComponentsV2
              });
              break;
          }
        });

        collector.on("end", async (_, reason) => {
          if (reason === "time") {
            try {
              const expiredContainer = new ContainerBuilder()
                .addTextDisplayComponents(
                  new TextDisplayBuilder().setContent(`## Track Queued`),
                  new TextDisplayBuilder().setContent(`<:check:1466333427304497153> | [${trackTitle}](${trackUri}) has been added to the queue.\nBy: \`${trackAuthor}\``),
                  new TextDisplayBuilder().setContent(`Requested by ${interaction.user.tag}`)
                );
              await sent.edit({ components: [expiredContainer], flags: MessageFlags.IsComponentsV2 }).catch(() => {});
            } catch (editError) {
            }
          }
        });
      }

      await updateQueue(interaction.guild, activePlayer.queue);
    } catch (error) {
      console.error("[PLAY_COMMAND] Error:", error?.message || error);
      try { noteNodeFailure(activePlayer?.node || player?.node); } catch {}
      const friendly = friendlyLavalinkError(error);
      let errorMessage = friendly || "Failed to play the track. Please try again later.";

      if (!friendly) {
        if (error.message && error.message.includes("No nodes are online")) {
          errorMessage = "Lavalink node is temporarily unavailable. Please try again in a moment.";
        } else if (error.message && error.message.includes("Spotify")) {
          errorMessage = "Failed to load Spotify track. Make sure Spotify plugin is enabled in Lavalink.";
        } else if (error.message && error.message.length < 200) {
          errorMessage = `Playback error: ${error.message}`;
        }
      }

      const errorContainer = new ContainerBuilder()
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(`## Playback Error`),
          new TextDisplayBuilder().setContent(`<:icons_cross:1466118143301652584> | ${errorMessage}`)
        );
      if (interaction.deferred) {
        return interaction.editReply({
          components: [errorContainer],
          flags: MessageFlags.IsComponentsV2
        });
      }
      return interaction.reply({
        components: [errorContainer],
        flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral],
      });
    }
  },
};