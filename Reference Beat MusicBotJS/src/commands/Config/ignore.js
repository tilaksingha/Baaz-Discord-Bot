const {
  PermissionsBitField,
  ContainerBuilder,
  TextDisplayBuilder,
  MessageFlags
} = require("discord.js");

module.exports = {
  name: "ignore",
  aliases: ["ig"],
  category: "Config",
  description: "Ignore Channel",
  usage: "<add|remove|list|reset> [#channel]",
  userPerms: ["ManageChannels"],
  args: false,
  cooldown: 3,

  async execute(message, args, client, prefix) {
    const safeReply = async (options) => {
      try {
        return await message.reply(options);
      } catch (error) {
        return await message.channel.send(options).catch(() => { });
      }
    };

    if (
      !message.member.permissions.has(
        PermissionsBitField.resolve("ManageChannels"),
      )
    ) {
      const errorDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.warn} You Must Have \`Manage Channels\` Permission To Use This Command.**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(errorDisplay);

      return safeReply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    }

    if (!args[0]) {
      const usageDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.info} Usage: \`${prefix}Ignore <Add|Remove|List|Reset> [#Channel]\`**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(usageDisplay);

      return safeReply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    }

    const option = args[0].toLowerCase();
    if (option === "add") {
      const channel =
        message.mentions.channels.first() ||
        message.guild.channels.cache.get(args[1]);
      if (!channel) {
        const errorDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.warn} Please Provide A Valid Text Channel.**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(errorDisplay);

        return safeReply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }

      const data = client.db.ignorechannels.get(message.guild.id, channel.id);
      if (data) {
        const infoDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.info} This Channel Is Already In The Ignore Channel List.**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(infoDisplay);

        return safeReply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }

      client.db.ignorechannels.add(message.guild.id, channel.id);

      const successDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.check} Added ${channel} To The Ignore List.**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(successDisplay);

      return safeReply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    } else if (option === "remove") {
      const channel =
        message.mentions.channels.first() ||
        message.guild.channels.cache.get(args[1]);
      if (!channel) {
        const errorDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.warn} Please Provide A Valid Text Channel.**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(errorDisplay);

        return safeReply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }

      const data = client.db.ignorechannels.get(message.guild.id, channel.id);

      if (!data) {
        const infoDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.info} This Channel Is Not In The Ignore Channel List.**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(infoDisplay);

        return safeReply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      } else {
        client.db.ignorechannels.remove(message.guild.id, channel.id);
        const successDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.check} Removed ${channel} From The Ignore List.**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(successDisplay);

        return safeReply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }
    } else if (option === "list") {
      const data = client.db.ignorechannels.getForGuild(message.guild.id);
      if (data.length === 0) {
        const infoDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.info} There Are No Channels In The Ignore Channel List.**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(infoDisplay);

        return safeReply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }

      const channels = data.map((d) => `<#${d.channelId}>`).join(", ");

      const listDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.check} Ignored Channels (${data.length}):** ${channels}`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(listDisplay);

      return safeReply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    } else if (option === "reset") {
      const data = client.db.ignorechannels.getForGuild(message.guild.id);
      if (data.length === 0) {
        const infoDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.info} There Are No Channels In The Ignore Channel List.**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(infoDisplay);

        return safeReply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }

      client.db.ignorechannels.deleteForGuild(message.guild.id);

      const successDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.check} Successfully Cleared All Ignored Channels.**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(successDisplay);

      return safeReply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    } else {
      const usageDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.info} Usage: \`${prefix}ignore <add|remove|list|reset> [#channel]\`**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(usageDisplay);

      return safeReply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    }
  },
};
