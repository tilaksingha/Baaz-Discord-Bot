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
  name: "invite",
  category: "General",
  description: "Get The Bot's Invite Link",
  aliases: ["inv"],
  cooldown: 5,
  async execute(message, args, client, prefix) {
    const inviteRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setLabel("Invite")
        .setStyle(ButtonStyle.Link)
        .setURL(`https://discord.com/oauth2/authorize?client_id=1550929478732218470&permissions=4785212281449536&integration_type=0&scope=bot`),
    );

    const separator = new SeparatorBuilder();

    const inviteDisplay = new TextDisplayBuilder()
      .setContent(`**${client.emoji.info} Invite ${client.user.username} To Your Server.**`);

    const container = new ContainerBuilder()
      .addTextDisplayComponents(inviteDisplay)
      .addSeparatorComponents(separator)
      .addActionRowComponents(inviteRow);

    return message.reply({
      components: [container],
      flags: MessageFlags.IsComponentsV2
    });
  }
};
