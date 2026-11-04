const {
  ActionRowBuilder,
  EmbedBuilder,
  MessageFlags,
  SlashCommandBuilder,
  StringSelectMenuBuilder
} = require("discord.js");
const Playlist = require("../../models/playlist.js");
const updateQueue = require("../../handlers/setupQueue.js");
const { playWithFailover, shouldStartPlayback } = require("../../utils/lavalink.js");

/**
 * Try to extract a YouTube video ID from a url and return a thumbnail URL.
 */
function getYoutubeThumbnail(url) {
  try {
    if (!url || typeof url !== "string") return null;
    const short = url.match(/youtu\.be\/([a-zA-Z0-9_-]{6,})/);
    if (short && short[1]) return `https://img.youtube.com/vi/${short[1]}/hqdefault.jpg`;
    const v = url.match(/[?&]v=([a-zA-Z0-9_-]{6,})/);
    if (v && v[1]) return `https://img.youtube.com/vi/${v[1]}/hqdefault.jpg`;
    const emb = url.match(/\/embed\/([a-zA-Z0-9_-]{6,})/);
    if (emb && emb[1]) return `https://img.youtube.com/vi/${emb[1]}/hqdefault.jpg`;
    return null;
  } catch {
    return null;
  }
}

module.exports = {
  name: "pmix",
  aliases: ["playlistmix", "mix"],
  description: "Select and play your playlists with elegance and style.",
  category: "Music",
  inVc: true,
  sameVc: true,
  dj: true,
  premium: false,

  run: async (client, message, args, prefix) => {
    const channel = message.member.voice.channel;
    if (!channel)
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription("<:icons_cross:1466118143301652584> | You need to join a voice channel first!"),
        ],
      });

    const guildData = await Playlist.findOne({ guildId: message.guild.id });
    if (!guildData || !guildData.playlists.length) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription(
              "<:Warn:1466122055408681228> | No playlists found for this server! Create one using `createplaylist <name>`"
            ),
        ],
      });
    }

    // Build dropdown options
    const options = guildData.playlists.map((pl) => ({
      label: pl.name,
      description: `${(pl.songs && pl.songs.length) || 0} song(s)`,
      value: pl.name,
    }));

    const select = new StringSelectMenuBuilder()
      .setCustomId("playlist_select")
      .setPlaceholder("Select a playlist to play")
      .addOptions(options.slice(0, 25));

    const row = new ActionRowBuilder().addComponents(select);

    // 🎨 Enhanced Embed Description with Vibes
    const embed = new EmbedBuilder()
      .setColor(client.color)
      .setTitle("<a:playing:1466333567884857425> Playlist Mixer")
      .setThumbnail("https://images-ext-1.discordapp.net/external/AZH0LHaHdtQgiPGOcvJJlLBz1elGrFY92p2cqHNj-mg/%3Fformat%3Dwebp%26width%3D205%26height%3D205/https/images-ext-1.discordapp.net/external/VCKUxOH1ClbqPKETMazyfJztt1isFIoRxNxbbiwElRs/%253Fsize%253D256/https/cdn.discordapp.com/avatars/1432478334209753158/38840bc34bc8b63f483caa00895ac982.webp?format=webp&width=154&height=154")
        .setImage(client.config.bannerImage)
      .setDescription(`
> "Music gives a soul to the universe, wings to the mind, flight to the imagination, and life to everything."

> Welcome to **${client.config.botName || "Baaz ™"} Playlist Mixer**, where your melodies meet magic. Select your playlist below to begin an immersive musical journey.  

> Whether it's lo-fi beats for focus, energetic vibes for gaming, or emotional waves for the soul — every playlist tells a story. Choose your soundtrack and let the rhythm take control.  
`)
      .setFooter({
        text: `Requested by ${message.author.username} • Let’s turn moments into melodies`,
        iconURL: message.author.displayAvatarURL(),
      });

    const msg = await message.reply({ embeds: [embed], components: [row] });

    const collector = msg.createMessageComponentCollector({
      filter: (i) => i.customId === "playlist_select" && i.user.id === message.author.id,
      time: 60_000,
    });

    collector.on("collect", async (interaction) => {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});

      const selectedName = interaction.values[0];
      const playlist = guildData.playlists.find((p) => p.name === selectedName);

      if (!playlist || !playlist.songs || playlist.songs.length === 0) {
        return interaction.editReply({
          content: "<:Warn:1466122055408681228> | This playlist has no songs!",
          flags: MessageFlags.Ephemeral,
        });
      }

      const node = client.manager.nodeMap?.values().next().value;
      if (!node) {
        return interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor(client.color)
              .setDescription("<:icons_cross:1466118143301652584> | No Lavalink nodes available right now!"),
          ],
          flags: MessageFlags.Ephemeral,
        });
      }

      const player = client.manager.createConnection({
        guildId: message.guild.id,
        voiceChannel: channel.id,
        textChannel: message.channel.id,
        volume: 80,
        deaf: true,
      });

      await interaction.editReply({
        content: `Loading your playlist **${playlist.name}**... Please hold on, maestro.`,
        flags: MessageFlags.Ephemeral,
      });

      let added = 0;
      let firstResolvedTrack = null;

      for (const entry of playlist.songs) {
        const query = entry && typeof entry === "object" ? entry.url || entry.title : entry;
        if (!query) continue;

        try {
          const res = await client.manager.resolve({
            query,
            node,
            requester: message.author,
          });

          if (res && res.tracks && res.tracks.length) {
            const track = res.tracks[0];
            track.requester = message.author;
            player.queue.add(track);
            added++;
            if (!firstResolvedTrack) firstResolvedTrack = track;
          }
        } catch (err) {
          console.error(`[PLAYLIST] Failed to load query: ${query}`, err);
        }
      }

      let playFailed = null;
      if (await shouldStartPlayback(player)) {
        try {
          await playWithFailover(client, player);
        } catch (playErr) {
          playFailed = playErr?.message || String(playErr);
          console.error("[PLAYLIST] Error starting playback:", playFailed);
        }
      }

      await updateQueue(message.guild, player.queue);

      // ✅ Enhanced final embed with visuals and emotion
      const successEmbed = new EmbedBuilder()
        .setColor(playFailed ? "Red" : "#2ECC71")
        .setTitle(playFailed ? "Playlist Queued (playback delayed)" : "Playlist Loaded Successfully!")
        .setDescription(`
<:check:1466333427304497153> | Loaded **${added}** tracks from **${playlist.name}**

> _When words fail, music speaks."_   

**${playFailed ? "Queued:" : "Now Playing:"}**  
${firstResolvedTrack ? `[${firstResolvedTrack.info.title}](${firstResolvedTrack.info.uri})` : "Unknown track"}
${playFailed ? `\n<:Warn:1466122055408681228> | Playback could not start: ${playFailed}` : ""}

**Requested by:** ${message.author}
        `)
        .setFooter({ text: "Sit back, relax, and enjoy your tunes 🎧" });

      let thumbnail = null;
      if (firstResolvedTrack) {
        thumbnail = firstResolvedTrack.info?.thumbnail || getYoutubeThumbnail(firstResolvedTrack.info?.uri);
      }
      if (thumbnail) successEmbed.setThumbnail(thumbnail);

      // Add an image banner if available (Baaz ™ — from .env via config)
      successEmbed.setImage(client.config.bannerImage);

      await message.channel.send({ embeds: [successEmbed] });

      try {
        await interaction.followUp({
          content: `Playlist **${playlist.name}** is now playing. Enjoy the rhythm!`,
          flags: MessageFlags.Ephemeral,
        });
      } catch {}
    });

    collector.on("end", () => {
      msg.edit({ components: [] }).catch(() => {});
    });
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("pmix")
    .setDescription("Select and play your playlists with elegance and style."),

  slashRun: async (client, interaction, player) => {
    // Voice guards already ran globally (inVc/sameVc flags); mirror prefix check defensively.
    const channel = interaction.member.voice.channel;
    if (!channel)
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription("<:icons_cross:1466118143301652584> | You need to join a voice channel first!"),
        ],
        flags: MessageFlags.Ephemeral,
      });

    await interaction.deferReply();

    const guildData = await Playlist.findOne({ guildId: interaction.guild.id });
    if (!guildData || !guildData.playlists.length) {
      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription(
              "<:Warn:1466122055408681228> | No playlists found for this server! Create one using `createplaylist <name>`"
            ),
        ],
      });
    }

    // Build dropdown options
    const options = guildData.playlists.map((pl) => ({
      label: pl.name,
      description: `${(pl.songs && pl.songs.length) || 0} song(s)`,
      value: pl.name,
    }));

    const select = new StringSelectMenuBuilder()
      .setCustomId("playlist_select")
      .setPlaceholder("Select a playlist to play")
      .addOptions(options.slice(0, 25));

    const row = new ActionRowBuilder().addComponents(select);

    // 🎨 Enhanced Embed Description with Vibes
    const embed = new EmbedBuilder()
      .setColor(client.color)
      .setTitle("<a:playing:1466333567884857425> Playlist Mixer")
      .setThumbnail("https://images-ext-1.discordapp.net/external/AZH0LHaHdtQgiPGOcvJJlLBz1elGrFY92p2cqHNj-mg/%3Fformat%3Dwebp%26width%3D205%26height%3D205/https/images-ext-1.discordapp.net/external/VCKUxOH1ClbqPKETMazyfJztt1isFIoRxNxbbiwElRs/%253Fsize%253D256/https/cdn.discordapp.com/avatars/1432478334209753158/38840bc34bc8b63f483caa00895ac982.webp?format=webp&width=154&height=154")
        .setImage(client.config.bannerImage)
      .setDescription(`
> "Music gives a soul to the universe, wings to the mind, flight to the imagination, and life to everything."

> Welcome to **${client.config.botName || "Baaz ™"} Playlist Mixer**, where your melodies meet magic. Select your playlist below to begin an immersive musical journey.  

> Whether it's lo-fi beats for focus, energetic vibes for gaming, or emotional waves for the soul — every playlist tells a story. Choose your soundtrack and let the rhythm take control.  
`)
      .setFooter({
        text: `Requested by ${interaction.user.username} • Let’s turn moments into melodies`,
        iconURL: interaction.user.displayAvatarURL(),
      });

    await interaction.editReply({ embeds: [embed], components: [row] });

    const msg = await interaction.fetchReply();

    const collector = msg.createMessageComponentCollector({
      filter: (i) => i.customId === "playlist_select" && i.user.id === interaction.user.id,
      time: 60_000,
    });

    collector.on("collect", async (selectInt) => {
      await selectInt.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});

      const selectedName = selectInt.values[0];
      const playlist = guildData.playlists.find((p) => p.name === selectedName);

      if (!playlist || !playlist.songs || playlist.songs.length === 0) {
        return selectInt.editReply({
          content: "<:Warn:1466122055408681228> | This playlist has no songs!",
          flags: MessageFlags.Ephemeral,
        });
      }

      const node = client.manager.nodeMap?.values().next().value;
      if (!node) {
        return selectInt.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor(client.color)
              .setDescription("<:icons_cross:1466118143301652584> | No Lavalink nodes available right now!"),
          ],
          flags: MessageFlags.Ephemeral,
        });
      }

      const vcPlayer = client.manager.createConnection({
        guildId: interaction.guild.id,
        voiceChannel: channel.id,
        textChannel: interaction.channel.id,
        volume: 80,
        deaf: true,
      });

      await selectInt.editReply({
        content: `Loading your playlist **${playlist.name}**... Please hold on, maestro.`,
        flags: MessageFlags.Ephemeral,
      });

      let added = 0;
      let firstResolvedTrack = null;

      for (const entry of playlist.songs) {
        const query = entry && typeof entry === "object" ? entry.url || entry.title : entry;
        if (!query) continue;

        try {
          const res = await client.manager.resolve({
            query,
            node,
            requester: interaction.user,
          });

          if (res && res.tracks && res.tracks.length) {
            const track = res.tracks[0];
            track.requester = interaction.user;
            vcPlayer.queue.add(track);
            added++;
            if (!firstResolvedTrack) firstResolvedTrack = track;
          }
        } catch (err) {
          console.error(`[PLAYLIST] Failed to load query: ${query}`, err);
        }
      }

      let playFailed = null;
      if (await shouldStartPlayback(vcPlayer)) {
        try {
          await playWithFailover(client, vcPlayer);
        } catch (playErr) {
          playFailed = playErr?.message || String(playErr);
          console.error("[PLAYLIST] Error starting playback:", playFailed);
        }
      }

      await updateQueue(interaction.guild, vcPlayer.queue);

      // ✅ Enhanced final embed with visuals and emotion
      const successEmbed = new EmbedBuilder()
        .setColor(playFailed ? "Red" : "#2ECC71")
        .setTitle(playFailed ? "Playlist Queued (playback delayed)" : "Playlist Loaded Successfully!")
        .setDescription(`
<:check:1466333427304497153> | Loaded **${added}** tracks from **${playlist.name}**

> _When words fail, music speaks."_   

**${playFailed ? "Queued:" : "Now Playing:"}**  
${firstResolvedTrack ? `[${firstResolvedTrack.info.title}](${firstResolvedTrack.info.uri})` : "Unknown track"}
${playFailed ? `\n<:Warn:1466122055408681228> | Playback could not start: ${playFailed}` : ""}

**Requested by:** ${interaction.user}
        `)
        .setFooter({ text: "Sit back, relax, and enjoy your tunes 🎧" });

      let thumbnail = null;
      if (firstResolvedTrack) {
        thumbnail = firstResolvedTrack.info?.thumbnail || getYoutubeThumbnail(firstResolvedTrack.info?.uri);
      }
      if (thumbnail) successEmbed.setThumbnail(thumbnail);

      // Add an image banner if available (Baaz ™ — from .env via config)
      successEmbed.setImage(client.config.bannerImage);

      await interaction.channel.send({ embeds: [successEmbed] });

      try {
        await selectInt.followUp({
          content: `Playlist **${playlist.name}** is now playing. Enjoy the rhythm!`,
          flags: MessageFlags.Ephemeral,
        });
      } catch {}
    });

    collector.on("end", () => {
      interaction.editReply({ components: [] }).catch(() => {});
    });
  },
};
