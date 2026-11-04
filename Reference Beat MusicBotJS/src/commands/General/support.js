const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  MessageFlags
} = require("discord.js");

module.exports = {
  name: "support",
  aliases: [""],
  category: "General",
  description: "Get The Support Server Invite Link",
  args: false,
  usage: "",
  userPerms: [],
  botPerms: ["EmbedLinks"],
  owner: false,
  async execute(message, args, client, prefix) {
    try {
      const supportURL = client.config.links?.support;

      if (!supportURL) {
        const errorDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.cross} Support Server Link Is Not Configured.**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(errorDisplay);

        return message.reply({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      }

      const supportRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setLabel("Support Server")
          .setStyle(ButtonStyle.Link)
          .setURL(supportURL.trim()),
      );

      const separator = new SeparatorBuilder();

      const supportDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.info} Join Our Support Server For Help, Updates, And Community !**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(supportDisplay)
        .addSeparatorComponents(separator)
        .addActionRowComponents(supportRow);

      return message.reply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    } catch (error) {
      const errorDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.cross} Error: ${error.message}**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(errorDisplay);

      return message.reply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    }
  },
};
