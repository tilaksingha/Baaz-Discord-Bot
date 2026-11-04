const {
  ContainerBuilder,
  TextDisplayBuilder,
  MessageFlags
} = require("discord.js");
const emoji = require("../../emojis");

module.exports = {
  name: "skipto",
  aliases: ["jump"],
  category: "Music",
  description: "Skip To A Specific Song In The Queue",
  args: true,
  usage: "<position>",
  userPrams: [],
  botPrams: ["EMBED_LINKS"],
  dj: true,
  owner: false,
  player: true,
  inVoiceChannel: true,
  sameVoiceChannel: true,

  slashOptions: [
    {
      name: "position",
      description: "Position In Queue To Skip To",
      type: 4,
      required: true
    }
  ],

  async slashExecute(interaction, client) {
    const player = client.manager.players.get(interaction.guild.id);
    if (!player.queue.current) {
      const errorDisplay = new TextDisplayBuilder().setContent(`**${client.emoji.cross} Play A Song First!**`);
      const container = new ContainerBuilder().addTextDisplayComponents(errorDisplay);
      return interaction.reply({ components: [container], flags: MessageFlags.IsComponentsV2 });
    }

    const position = interaction.options.getInteger("position");
    if (position < 1 || position > player.queue.length) {
      const warnDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.warn} Please Provide A Valid Position**\n**Valid Range** \`:\` \`1-${player.queue.length}\``);
      const container = new ContainerBuilder().addTextDisplayComponents(warnDisplay);
      return interaction.reply({ components: [container], flags: MessageFlags.IsComponentsV2 });
    }

    const queueIndex = position - 1;
    const targetSong = player.queue[queueIndex];
    if (queueIndex > 0) player.queue.splice(0, queueIndex);
    await player.skip();

    const successDisplay = new TextDisplayBuilder().setContent(`**${client.emoji.check} Skipped To \`${targetSong.title}\`**`);
    const container = new ContainerBuilder().addTextDisplayComponents(successDisplay);
    return interaction.reply({ components: [container], flags: MessageFlags.IsComponentsV2 });
  },

  async execute(message, args, client, prefix) {
    const player = client.manager.players.get(message.guild.id);

    if (!player.queue.current) {
      const errorDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.cross} Play A Song First!**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(errorDisplay);

      return message.channel.send({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    }

    const position = Number(args[0]);

    if (isNaN(position) || position < 1 || position > player.queue.length) {
      const warnDisplay = new TextDisplayBuilder()
        .setContent(
          `**${client.emoji.warn} Please Provide A Valid Position**\n` +
          `**Valid Range** \`:\` \`1-${player.queue.length}\``
        );

      const container = new ContainerBuilder()
        .addTextDisplayComponents(warnDisplay);

      return message.reply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    }


    const queueIndex = position - 1;
    const targetSong = player.queue[queueIndex];

    if (!targetSong) {
      const errorDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.cross} Could Not Find Song At Position \`${position}\`**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(errorDisplay);

      return message.reply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    }

    if (queueIndex > 0) {
      player.queue.splice(0, queueIndex);
    }

    await player.skip();

    const successDisplay = new TextDisplayBuilder()
      .setContent(`**${client.emoji.check} Skipped To \`${targetSong.title}\`**`);

    const container = new ContainerBuilder()
      .addTextDisplayComponents(successDisplay);

    return message.reply({
      components: [container],
      flags: MessageFlags.IsComponentsV2
    });
  },
};
