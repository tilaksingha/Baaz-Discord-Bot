const { EmbedBuilder, Message, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } = require("discord.js");
const { pickNode, isSpotifyTrack, resolveWithFallback, shortNodeError, resolveSpotifyAutoplayTracks } = require("../../utils/lavalink.js");

// Spotify tracks carry a Spotify ID, NOT a YouTube video ID — so the
// YouTube `watch?v=&list=RD` mix URL returns nothing for them ("No valid
// related tracks"). Spotify now mirrors the YouTube path: resolve the best
// YouTube equivalent, then pull YouTube's own RD recommendation mix
// (see resolveSpotifyAutoplayTracks). YouTube path below is untouched.
async function resolveAutoplayTracks(client, node, current, requester) {
  const identifier = current.info.identifier;
  const spotify = isSpotifyTrack(current);

  // YouTube / YouTube Music — original perfect path, unchanged (plus failover).
  if (!spotify) {
    const autoplayUrl = `https://www.youtube.com/watch?v=${identifier}&list=RD${identifier}`;
    try {
      const res = await resolveWithFallback(client, { query: autoplayUrl, source: "ytmsearch", requester, preferredNode: node, label: "autoplay" });
      if (res?.tracks?.length) return { res, ytId: null };
    } catch (err) {
      console.error(`[AUTOPLAY] YouTube search failed:`, shortNodeError(err));
    }
    return null;
  }

  // Spotify — YouTube-mix quality via equivalent (falls back to text search).
  try {
    return await resolveSpotifyAutoplayTracks(client, node, current, requester);
  } catch (err) {
    console.error(`[AUTOPLAY] Spotify search failed:`, shortNodeError(err));
    return null;
  }
}

module.exports = {
  name: "autoplay",
  aliases: ["ap"],
  description: `Play random songs.`,
  category: "Music",
  cooldown: 5,
  inVc: true,
  sameVc: true,
  voteOnly: false,
  premium: false,
  dj: true,
  run: async (client, message, args, prefix, player) => {
    try {
      const { channel } = message.member.voice;

      if (!player) {
        const embed = new EmbedBuilder()
          .setAuthor({
            name: "No Player Found For This Guild",
            iconURL: message.author.displayAvatarURL({ dynamic: true }),
          })
          .setColor(client.color);
        return message.channel.send({ embeds: [embed] });
      }

      if (player.isAutoplay) {
        player.isAutoplay = false;

        const embed = new EmbedBuilder()
          .setDescription("<:check:1466333427304497153> | *Autoplay has been:* `Deactivated`")
          .setColor(client.color);
        return message.reply({ embeds: [embed] });
      } else {
        if (!player.current) {
          const embed = new EmbedBuilder()
            .setDescription("<:icons_cross:1466118143301652584> | No track is currently playing. Play a track first to enable autoplay.")
            .setColor(client.color);
          return message.reply({ embeds: [embed] });
        }

        const identifier = player.current.info.identifier;
        const node = pickNode(client);
        
        if (!node) {
          return message.reply("No Lavalink nodes are available!");
        }

        const found = await resolveAutoplayTracks(client, node, player.current, message.author);
        if (!found || !found.res.tracks || found.res.tracks.length === 0) {
          return message.reply("No valid related tracks found for autoplay.");
        }

        // Filter out the current track (and the YT equivalent seed for Spotify mixes)
        const filteredTracks = found.res.tracks.filter(t => t.info.identifier !== identifier && t.info.identifier !== found.ytId);
        if (filteredTracks.length === 0) {
          return message.reply("No valid related tracks found for autoplay.");
        }

        player.isAutoplay = true;
        player.data.autoplayRequester = message.author;
        player.data.autoplayIdentifier = identifier;
        player.queue.add(filteredTracks[0]);

        const embed = new EmbedBuilder()
          .setDescription("<:check:1466333427304497153> | Autoplay has been: `Activated`")
          .setColor(client.color);

        return message.reply({ embeds: [embed] });
      }
    } catch (err) {
      console.log(err);
      const embed = new EmbedBuilder()
        .setAuthor({
          name: "No Player Found For This Guild",
          iconURL: message.author.displayAvatarURL({ dynamic: true }),
        })
        .setFooter({
          text: `If You Want To Enable Autoplay Then Play Something You Like`,
          iconURL: message.guild.iconURL({ dynamic: true })
        })
        .setColor(client.color);

      return message.channel.send({ embeds: [embed] });
    }
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("autoplay")
    .setDescription("Play random songs."),

  slashRun: async (client, interaction, player) => {
    try {
      if (!player) {
        const embed = new EmbedBuilder()
          .setAuthor({
            name: "No Player Found For This Guild",
            iconURL: interaction.user.displayAvatarURL({ dynamic: true }),
          })
          .setColor(client.color);
        return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
      }

      if (player.isAutoplay) {
        player.isAutoplay = false;

        const embed = new EmbedBuilder()
          .setDescription("<:check:1466333427304497153> | *Autoplay has been:* `Deactivated`")
          .setColor(client.color);
        return interaction.reply({ embeds: [embed] });
      }

      if (!player.current) {
        const embed = new EmbedBuilder()
          .setDescription("<:icons_cross:1466118143301652584> | No track is currently playing. Play a track first to enable autoplay.")
          .setColor(client.color);
        return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
      }

      await interaction.deferReply();

      const identifier = player.current.info.identifier;
      const node = pickNode(client);

      if (!node) {
        return interaction.editReply("No Lavalink nodes are available!");
      }

      let found;
      try {
        found = await resolveAutoplayTracks(client, node, player.current, interaction.user);
      } catch (err) {
        console.error(`[AUTOPLAY] Search failed:`, err?.message || err);
        return interaction.editReply("Failed to fetch autoplay tracks. Please try again.");
      }

      if (!found || !found.res.tracks || found.res.tracks.length === 0) {
        return interaction.editReply("No valid related tracks found for autoplay.");
      }

      // Filter out the current track (and the YT equivalent seed for Spotify mixes)
      const filteredTracks = found.res.tracks.filter(t => t.info.identifier !== identifier && t.info.identifier !== found.ytId);
      if (filteredTracks.length === 0) {
        return interaction.editReply("No valid related tracks found for autoplay.");
      }

      player.isAutoplay = true;
      player.data.autoplayRequester = interaction.user;
      player.data.autoplayIdentifier = identifier;
      player.queue.add(filteredTracks[0]);

      const embed = new EmbedBuilder()
        .setDescription("<:check:1466333427304497153> | Autoplay has been: `Activated`")
        .setColor(client.color);

      return interaction.editReply({ embeds: [embed] });
    } catch (err) {
      console.log(err);
      const embed = new EmbedBuilder()
        .setAuthor({
          name: "No Player Found For This Guild",
          iconURL: interaction.user.displayAvatarURL({ dynamic: true }),
        })
        .setFooter({
          text: `If You Want To Enable Autoplay Then Play Something You Like`,
          iconURL: interaction.guild.iconURL({ dynamic: true })
        })
        .setColor(client.color);

      if (interaction.deferred) return interaction.editReply({ embeds: [embed] });
      if (interaction.replied) return interaction.followUp({ embeds: [embed], flags: MessageFlags.Ephemeral });
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }
  }
}