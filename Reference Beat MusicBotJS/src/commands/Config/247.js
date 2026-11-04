const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  ContainerBuilder,
  TextDisplayBuilder,
  MessageFlags
} = require('discord.js');

module.exports = {
  name: '247',
  category: 'Config',
  aliases: ['24/7', 'alwayson'],
  description: 'Enable Or Disable 24/7 Mode To Keep The Bot In Voice Channel',
  cooldown: 5,
  inVoiceChannel: true,

  async execute(message, args, client, prefix) {
    const safeReply = async (options) => {
      try {
        return await message.reply(options);
      } catch (error) {
        return await message.channel.send(options).catch(() => { });
      }
    };

    try {
      const voiceChannel = message.member.voice?.channel;
      if (!voiceChannel) {
        const errorDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.warn} You Need To Be In A Voice Channel To Use This Command.**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(errorDisplay);

        return safeReply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }

      const player = client.manager.players.get(message.guild.id);
      if (player && player.voiceId) {
        if (voiceChannel.id !== player.voiceId) {
          const errorDisplay = new TextDisplayBuilder()
            .setContent(`**${client.emoji.warn} You Need To Be In The Same Voice Channel As Me To Use This Command.**`);

          const container = new ContainerBuilder()
            .addTextDisplayComponents(errorDisplay);

          return safeReply({
            components: [container],
            flags: MessageFlags.IsComponentsV2
          });
        }
      }

      const action = args[0]?.toLowerCase();

      if (action === 'enable') {
        client.db.twofourseven.set(message.guild.id, {
          textId: message.channel.id,
          voiceId: voiceChannel.id
        });

        let currentPlayer = client.manager.players.get(message.guild.id);
        if (!currentPlayer) {
          currentPlayer = await client.manager.createPlayer({
            guildId: message.guild.id,
            voiceId: voiceChannel.id,
            textId: message.channel.id,
            deaf: true,
            volume: 80
          });
        }

        const successDisplay = new TextDisplayBuilder()
          .setContent(`# <:emoji_43:1546096686441693315> 247 Current Status: \`Enabled\``);

        const successContainer = new ContainerBuilder()
          .addTextDisplayComponents(successDisplay);

        return safeReply({
          components: [successContainer],
          flags: MessageFlags.IsComponentsV2
        });

      } else if (action === 'disable') {
        client.db.twofourseven.delete(message.guild.id);

        const successDisplay = new TextDisplayBuilder()
          .setContent(`# <:emoji_43:1546096686441693315> 247 Current Status: \`Disabled\``);

        const successContainer = new ContainerBuilder()
          .addTextDisplayComponents(successDisplay);

        return safeReply({
          components: [successContainer],
          flags: MessageFlags.IsComponentsV2
        });
      }

      const current247 = client.db.twofourseven.get(message.guild.id);
      const is247Enabled = !!current247;

      const statusDisplay = new TextDisplayBuilder()
        .setContent(`# ${client.emoji.info} 24/7 Status ${client.emoji.wickarrow} **Current Status:** \`${is247Enabled ? 'Enabled' : 'Disabled'}\``);

      const enableButton = new ButtonBuilder()
        .setCustomId('247_enable')
        .setLabel('Enable')
        .setStyle(ButtonStyle.Success);

      const disableButton = new ButtonBuilder()
        .setCustomId('247_disable')
        .setLabel('Disable')
        .setStyle(ButtonStyle.Danger);

      if (is247Enabled) {
        enableButton.setDisabled(true);
      } else {
        disableButton.setDisabled(true);
      }

      const buttonRow = new ActionRowBuilder().addComponents(enableButton, disableButton);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(statusDisplay)
        .addActionRowComponents(buttonRow);

      const response = await safeReply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });

      if (!response) return;

      const collector = response.createMessageComponentCollector({
        componentType: ComponentType.Button,
        max: 1,
        time: 60000,
        filter: (interaction) => interaction.user.id === message.author.id
      });

      collector.on('collect', async (interaction) => {
        try {
          const member = await message.guild.members.fetch(interaction.user.id);
          if (!member.voice.channel) {
            const errorDisplay = new TextDisplayBuilder()
              .setContent(`**${client.emoji.warn} You Need To Be In A Voice Channel To Use This.**`);

            const errorContainer = new ContainerBuilder()
              .addTextDisplayComponents(errorDisplay);

            return interaction.reply({
              components: [errorContainer],
              flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral
            });
          }

          const currentVoiceChannel = member.voice.channel;

          if (interaction.customId === '247_enable') {
            client.db.twofourseven.set(message.guild.id, {
              textId: message.channel.id,
              voiceId: currentVoiceChannel.id
            });

            let player = client.manager.players.get(message.guild.id);
            if (!player) {
              player = await client.manager.createPlayer({
                guildId: message.guild.id,
                voiceId: currentVoiceChannel.id,
                textId: message.channel.id,
                deaf: true,
                volume: 80
              });
            }

            const successDisplay = new TextDisplayBuilder()
              .setContent(`# <:emoji_43:1546096686441693315> 247 Current Status: \`Enabled\``);

            const successContainer = new ContainerBuilder()
              .addTextDisplayComponents(successDisplay);

            await interaction.update({
              components: [successContainer],
              flags: MessageFlags.IsComponentsV2
            }).catch(() => { });

          } else if (interaction.customId === '247_disable') {
            client.db.twofourseven.delete(message.guild.id);

            const successDisplay = new TextDisplayBuilder()
              .setContent(`# <:emoji_43:1546096686441693315> 247 Current Status: \`Disabled\``);

            const successContainer = new ContainerBuilder()
              .addTextDisplayComponents(successDisplay);

            await interaction.update({
              components: [successContainer],
              flags: MessageFlags.IsComponentsV2
            }).catch(() => { });
          }

        } catch (error) {
          console.error('Error in 247 button interaction:', error);

          const errorDisplay = new TextDisplayBuilder()
            .setContent(`**${client.emoji.cross} An Error Occurred While Updating 24/7 Mode. Please Try Again.**`);

          const errorContainer = new ContainerBuilder()
            .addTextDisplayComponents(errorDisplay);

          await interaction.reply({
            components: [errorContainer],
            flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral
          }).catch(() => { });
        }
      });

      collector.on('end', async (collected, reason) => {
        if (reason === 'time' && collected.size === 0) {
          enableButton.setDisabled(true);
          disableButton.setDisabled(true);
          const disabledButtonRow = new ActionRowBuilder().addComponents(enableButton, disableButton);

          const timeoutContainer = new ContainerBuilder()
            .addTextDisplayComponents(statusDisplay)
            .addActionRowComponents(disabledButtonRow);

          response.edit({
            components: [timeoutContainer],
            flags: MessageFlags.IsComponentsV2
          }).catch(() => { });
        }
      });

    } catch (error) {
      console.error('Error in 247 command:', error);

      const errorDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.cross} An Error Occurred While Loading 247 Settings. Please Try Again Later.**`);

      const errorContainer = new ContainerBuilder()
        .addTextDisplayComponents(errorDisplay);

      return safeReply({
        components: [errorContainer],
        flags: MessageFlags.IsComponentsV2
      });
    }
  }
};
