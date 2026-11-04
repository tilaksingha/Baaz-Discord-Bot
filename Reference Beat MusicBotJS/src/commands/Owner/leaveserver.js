const {
  ContainerBuilder,
  TextDisplayBuilder,
  MessageFlags
} = require("discord.js");
const emoji = require("../../emojis");

module.exports = {
  name: "leaveserver",
  category: "Owner",
  aliases: ["lv"],
  description: "Leave Server",
  args: false,
  usage: "<guild id>",
  permission: [],
  owner: true,
  async execute(message, args, client, prefix) {
    if (!args[0]) {
      const errorDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.cross} Please Provide A Guild ID.**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(errorDisplay);

      return message.reply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    }

    const guild = client.guilds.cache.get(args[0]);

    if (!guild) {
      const errorDisplay = new TextDisplayBuilder()
        .setContent(`**${client.emoji.cross} Could Not Find The Guild To Leave.**`);

      const container = new ContainerBuilder()
        .addTextDisplayComponents(errorDisplay);

      return message.reply({
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });
    }

    guild
      .leave()
      .then((g) => {
        const successDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.check} Left \`${g.name}\` [\`${g.id}\`]**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(successDisplay);

        message.channel.send({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      })
      .catch((e) => {
        const errorMessage = e?.message || String(e);
        const errorDisplay = new TextDisplayBuilder()
          .setContent(`**${client.emoji.cross} Failed To Leave Server: ${errorMessage}**`);

        const container = new ContainerBuilder()
          .addTextDisplayComponents(errorDisplay);

        message.channel.send({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });
      });
  },
};
