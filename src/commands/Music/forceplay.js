const { EmbedBuilder, MessageFlags, SlashCommandBuilder } = require("discord.js");
const { pickNode, resolveWithFallback, shortNodeError, friendlyLavalinkError } = require("../../utils/lavalink.js");
const { forcePlay, switchVoiceChannel } = require("../../utils/playerControls.js");

// Force-play: the requested track starts NOW (interrupting whatever plays) and
// the rest of the queue is kept, in order.
//   A playing, queue [B, C, D]  ->  X playing, queue [B, C, D]
// The query is fully resolved and validated BEFORE the queue is touched, so a
// bad search never disturbs the current session.

const TICK = "<:check:1466333427304497153>";
const CROSS = "<:icons_cross:1466118143301652584>";

function okEmbed(text) {
  return new EmbedBuilder().setColor("#00ff00").setDescription(`${TICK} | ${text}`);
}
function errEmbed(color, text) {
  return new EmbedBuilder().setColor(color).setDescription(`${CROSS} | ${text}`);
}

// Shared core for prefix, no-prefix and slash. Throws a friendly Error on
// failure; returns { track, count } on success.
async function performForcePlay(client, { guildId, textChannel, voiceChannel, requester, query, player }) {
  if (!query) throw new Error("Please provide a song name, URL or playlist.");

  const node = pickNode(client);
  if (!node) throw new Error("No Lavalink nodes are currently available. Please try again in a moment.");

  const isUrl = /^https?:\/\//i.test(query);
  const isSpotify = /spotify\.com\/(track|album|playlist)/i.test(query);
  const isYouTube = /youtube\.com|youtu\.be/i.test(query);
  const source = isSpotify ? "spsearch" : (isYouTube || isUrl ? null : "ytmsearch");

  let result;
  try {
    result = await resolveWithFallback(client, { query, source, requester, preferredNode: node, label: "forceplay" });
  } catch (searchError) {
    console.error("[FORCEPLAY] Search failed:", shortNodeError(searchError));
    throw new Error(friendlyLavalinkError(searchError) || "Could not load that track. Please try again in a moment.");
  }

  const tracks = (result?.tracks || []).filter(Boolean);
  if (!tracks.length) throw new Error(`No results found for **${query}**.`);
  for (const t of tracks) t.requester = requester;

  const activePlayer = player || client.manager?.players.get(guildId);
  let target = activePlayer;
  if (!target) {
    target = client.manager.createConnection({
      guildId,
      textChannel,
      voiceChannel,
      volume: 80,
      deaf: true,
    });
  } else if (voiceChannel && target.voiceChannel !== voiceChannel) {
    // Pull the existing player into the caller's channel (queue preserved).
    await switchVoiceChannel(client, target, voiceChannel, "forceplay");
  }

  await forcePlay(client, target, tracks);
  return { track: tracks[0], count: tracks.length };
}

module.exports = {
  name: "forceplay",
  aliases: ["fp"],
  description: "Force-play a track now, ahead of the queue.",
  category: "Music",
  inVc: true,
  sameVc: false, // may pull the bot into the caller's channel
  premium: false,
  dj: true,

  run: async (client, message, args, prefix, player) => {
    const query = args.join(" ").trim();
    try {
      const { track, count } = await performForcePlay(client, {
        guildId: message.guild.id,
        textChannel: message.channel.id,
        voiceChannel: message.member.voice?.channelId,
        requester: message.author,
        query,
        player,
      });
      const title = track.info?.title || track.title || "Unknown Track";
      const uri = track.info?.uri || track.uri || "#";
      const author = track.info?.author || track.author || "Unknown Artist";
      const extra = count > 1 ? ` (+${count - 1} more from the playlist)` : "";
      return message.reply({
        embeds: [okEmbed(`Now force-playing **[${title}](${uri})**${extra}\nBy: \`${author}\`\nThe rest of the queue was kept.`)],
      });
    } catch (err) {
      return message.reply({ embeds: [errEmbed(client.config.color, err.message)] });
    }
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("forceplay")
    .setDescription("Force-play a track now, ahead of the queue.")
    .addStringOption((o) =>
      o.setName("query")
        .setDescription("Song name, URL or playlist")
        .setRequired(true)
    ),

  slashRun: async (client, interaction, player) => {
    const query = interaction.options.getString("query", true).trim();
    await interaction.deferReply();
    try {
      const { track, count } = await performForcePlay(client, {
        guildId: interaction.guild.id,
        textChannel: interaction.channelId,
        voiceChannel: interaction.member.voice?.channelId,
        requester: interaction.user,
        query,
        player,
      });
      const title = track.info?.title || track.title || "Unknown Track";
      const uri = track.info?.uri || track.uri || "#";
      const author = track.info?.author || track.author || "Unknown Artist";
      const extra = count > 1 ? ` (+${count - 1} more from the playlist)` : "";
      return interaction.editReply({
        embeds: [okEmbed(`Now force-playing **[${title}](${uri})**${extra}\nBy: \`${author}\`\nThe rest of the queue was kept.`)],
      });
    } catch (err) {
      const payload = { embeds: [errEmbed(client.config.color, err.message)] };
      if (interaction.deferred) return interaction.editReply(payload);
      if (interaction.replied) return interaction.followUp({ ...payload, flags: MessageFlags.Ephemeral });
      return interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
    }
  },
};
