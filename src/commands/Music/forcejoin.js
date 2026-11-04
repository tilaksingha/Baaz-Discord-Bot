const { EmbedBuilder, MessageFlags, PermissionsBitField, SlashCommandBuilder } = require("discord.js");
const { switchVoiceChannel } = require("../../utils/playerControls.js");

// Force the bot into YOUR voice channel — even if it is already connected to a
// different one. Moving the existing player keeps the queue; if there is no
// player yet we simply create one.
module.exports = {
  name: "forcejoin",
  aliases: ["fj"],
  description: "Force the bot to join your voice channel.",
  category: "Music",
  cooldown: 5,
  inVc: true,
  sameVc: false, // we intentionally move the bot to the caller
  premium: false,
  dj: true,

  run: async (client, message, args, prefix, player) => {
    const tick = "<:check:1466333427304497153>";
    const cross = "<:icons_cross:1466118143301652584>";

    const userChannel = message.member.voice?.channel;
    if (!userChannel) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.config.color)
            .setDescription(`${cross} | Join a voice channel first.`),
        ],
      });
    }

    const me = message.guild.members.me;
    const missing = [];
    if (!userChannel.permissionsFor(me).has(PermissionsBitField.Flags.ViewChannel)) missing.push("ViewChannel");
    if (!userChannel.permissionsFor(me).has(PermissionsBitField.Flags.Connect)) missing.push("Connect");
    if (!userChannel.permissionsFor(me).has(PermissionsBitField.Flags.Speak)) missing.push("Speak");
    if (missing.length) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.config.color)
            .setDescription(`${cross} | I don't have permissions: ${missing.join(", ")} in your VC.`),
        ],
      });
    }

    const activePlayer = player || client.manager?.players.get(message.guild.id);

    try {
      if (activePlayer) {
        await switchVoiceChannel(client, activePlayer, userChannel.id, "forcejoin");
      } else {
        if (!client.manager.nodeMap?.size) {
          return message.reply({
            embeds: [
              new EmbedBuilder()
                .setColor(client.config.color)
                .setDescription(`${cross} | No Lavalink nodes are available!`),
            ],
          });
        }
        client.manager.createConnection({
          guildId: message.guild.id,
          textChannel: message.channel.id,
          voiceChannel: userChannel.id,
          volume: 80,
          deaf: true,
        });
      }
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
          .setDescription(`${tick} | Force-joined **${userChannel.name}**.`),
      ],
    });
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("forcejoin")
    .setDescription("Force the bot to join your voice channel."),

  slashRun: async (client, interaction, player) => {
    const tick = "<:check:1466333427304497153>";
    const cross = "<:icons_cross:1466118143301652584>";

    const userChannel = interaction.member.voice?.channel;
    if (!userChannel) {
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.config.color)
            .setDescription(`${cross} | Join a voice channel first.`),
        ],
        flags: MessageFlags.Ephemeral,
      });
    }

    const me = interaction.guild.members.me;
    const missing = [];
    if (!userChannel.permissionsFor(me).has(PermissionsBitField.Flags.ViewChannel)) missing.push("ViewChannel");
    if (!userChannel.permissionsFor(me).has(PermissionsBitField.Flags.Connect)) missing.push("Connect");
    if (!userChannel.permissionsFor(me).has(PermissionsBitField.Flags.Speak)) missing.push("Speak");
    if (missing.length) {
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.config.color)
            .setDescription(`${cross} | I don't have permissions: ${missing.join(", ")} in your VC.`),
        ],
        flags: MessageFlags.Ephemeral,
      });
    }

    const activePlayer = player || client.manager?.players.get(interaction.guild.id);

    try {
      if (activePlayer) {
        await switchVoiceChannel(client, activePlayer, userChannel.id, "forcejoin");
      } else {
        if (!client.manager.nodeMap?.size) {
          return interaction.reply({
            embeds: [
              new EmbedBuilder()
                .setColor(client.config.color)
                .setDescription(`${cross} | No Lavalink nodes are available!`),
            ],
            flags: MessageFlags.Ephemeral,
          });
        }
        client.manager.createConnection({
          guildId: interaction.guild.id,
          textChannel: interaction.channel.id,
          voiceChannel: userChannel.id,
          volume: 80,
          deaf: true,
        });
      }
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
          .setDescription(`${tick} | Force-joined **${userChannel.name}**.`),
      ],
    });
  },
};
