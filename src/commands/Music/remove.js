const { EmbedBuilder, Message, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } = require("discord.js");

module.exports = {
  name: "remove",
  description: `Remove a Song From The Queue!`,
  category: "Music",
  cooldown: 5,
  inVc: true,
  sameVc: true,
  voteOnly: false,
  premium: false,
  dj: true,
  run: async (client, message, args, prefix, player) => {
    if (!player) {
      const embed = new EmbedBuilder()
        .setDescription("<:icons_cross:1466118143301652584> | No Player Found For This Guild!")
        .setColor(client.config.color);
      return message.channel.send({ embeds: [embed] });
    }

    if (!args[0]) {
      return message.channel.send({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription(
              `Use the command again, and this time provide me the position of the song you want to remove.`
            ),
        ],
      });
    }
    if (isNaN(args[0]) || args[0] > player.queue.length || args[0] <= 0) {
      return message.channel.send({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription(`<:icons_cross:1466118143301652584> | Invalid song position.`),
        ],
      });
    }
    player.queue.remove(args[0] - 1);
    return message.channel.send({
      embeds: [
        new EmbedBuilder()
          .setColor(client.color)
          .setDescription(`<:check:1466333427304497153> | Removed song **${args[0]}** from the queue.`),
      ],
    });
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("remove")
    .setDescription("Remove a Song From The Queue!")
    .addIntegerOption((o) =>
      o.setName("position")
        .setDescription("Position of the song to remove")
        .setRequired(true)
        .setMinValue(1)
    ),

  slashRun: async (client, interaction, player) => {
    if (!player) {
      const embed = new EmbedBuilder()
        .setDescription("<:icons_cross:1466118143301652584> | No Player Found For This Guild!")
        .setColor(client.config.color);
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    const position = interaction.options.getInteger("position", true);
    if (position > player.queue.length || position <= 0) {
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription(`<:icons_cross:1466118143301652584> | Invalid song position.`),
        ],
        flags: MessageFlags.Ephemeral,
      });
    }
    player.queue.remove(position - 1);
    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(client.color)
          .setDescription(`<:check:1466333427304497153> | Removed song **${position}** from the queue.`),
      ],
    });
  },
};
