const { EmbedBuilder, MessageFlags, PermissionsBitField, SlashCommandBuilder } = require("discord.js");
const { switchVoiceChannel } = require("../../utils/playerControls.js");

// Re-establish the Discord <-> Lavalink voice link for the ACTIVE session
// without dropping the queue. Use this when the bot still shows as connected
// but no audio plays (the link died after a shard resume / node reconnect).
module.exports = {
  name: "rejoin",
  aliases: ["rj"],
  description: "Reconnect the bot to its voice channel (keeps the queue).",
  category: "Music",
  cooldown: 5,
  inVc: true,
  sameVc: false, // we reconnect to the session's own channel
  premium: false,
  dj: true,

  run: async (client, message, args, prefix, player) => {
    const tick = "<:check:1466333427304497153>";
    const cross = "<:icons_cross:1466118143301652584>";

    const activePlayer = player || client.manager?.players.get(message.guild.id);
    if (!activePlayer) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.config.color)
            .setDescription(`${cross} | There's no active music session to rejoin.\nStart playing something first.`),
        ],
      });
    }

    const userChannel = message.member.voice?.channel;
    const target = activePlayer.voiceChannel || userChannel?.id;
    if (!target) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.config.color)
            .setDescription(`${cross} | I don't know which voice channel to rejoin. Join a voice channel and try again.`),
        ],
      });
    }

    const me = message.guild.members.me;
    const channel = await message.guild.channels.fetch(target).catch(() => null);
    if (channel) {
      const missing = [];
      if (!channel.permissionsFor(me).has(PermissionsBitField.Flags.ViewChannel)) missing.push("ViewChannel");
      if (!channel.permissionsFor(me).has(PermissionsBitField.Flags.Connect)) missing.push("Connect");
      if (!channel.permissionsFor(me).has(PermissionsBitField.Flags.Speak)) missing.push("Speak");
      if (missing.length) {
        return message.reply({
          embeds: [
            new EmbedBuilder()
              .setColor(client.config.color)
              .setDescription(`${cross} | I don't have permissions: ${missing.join(", ")} in <#${target}>.`),
          ],
        });
      }
    }

    try {
      await switchVoiceChannel(client, activePlayer, target, "rejoin");
    } catch (err) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.config.color)
            .setDescription(`${cross} | ${err.message}`),
        ],
      });
    }

    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor("#00ff00")
          .setDescription(`${tick} | Reconnected to <#${target}>. The queue was kept intact.`),
      ],
    });
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("rejoin")
    .setDescription("Reconnect the bot to its voice channel (keeps the queue)."),

  slashRun: async (client, interaction, player) => {
    const tick = "<:check:1466333427304497153>";
    const cross = "<:icons_cross:1466118143301652584>";

    const activePlayer = player || client.manager?.players.get(interaction.guild.id);
    if (!activePlayer) {
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.config.color)
            .setDescription(`${cross} | There's no active music session to rejoin.\nStart playing something first.`),
        ],
        flags: MessageFlags.Ephemeral,
      });
    }

    const userChannel = interaction.member.voice?.channel;
    const target = activePlayer.voiceChannel || userChannel?.id;
    if (!target) {
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.config.color)
            .setDescription(`${cross} | I don't know which voice channel to rejoin. Join a voice channel and try again.`),
        ],
        flags: MessageFlags.Ephemeral,
      });
    }

    const me = interaction.guild.members.me;
    const channel = await interaction.guild.channels.fetch(target).catch(() => null);
    if (channel) {
      const missing = [];
      if (!channel.permissionsFor(me).has(PermissionsBitField.Flags.ViewChannel)) missing.push("ViewChannel");
      if (!channel.permissionsFor(me).has(PermissionsBitField.Flags.Connect)) missing.push("Connect");
      if (!channel.permissionsFor(me).has(PermissionsBitField.Flags.Speak)) missing.push("Speak");
      if (missing.length) {
        return interaction.reply({
          embeds: [
            new EmbedBuilder()
              .setColor(client.config.color)
              .setDescription(`${cross} | I don't have permissions: ${missing.join(", ")} in <#${target}>.`),
          ],
          flags: MessageFlags.Ephemeral,
        });
      }
    }

    try {
      await switchVoiceChannel(client, activePlayer, target, "rejoin");
    } catch (err) {
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.config.color)
            .setDescription(`${cross} | ${err.message}`),
        ],
        flags: MessageFlags.Ephemeral,
      });
    }

    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor("#00ff00")
          .setDescription(`${tick} | Reconnected to <#${target}>. The queue was kept intact.`),
      ],
    });
  },
};
