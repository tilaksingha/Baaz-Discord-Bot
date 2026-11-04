const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  Message,
  SlashCommandBuilder
} = require("discord.js");

module.exports = {
  name: "invite",
  aliases: ["inv"],
  description: "invite me",
  category: "Info",
  cooldown: 5,

  run: async (client, message, args, prefix) => {

    const embed = new EmbedBuilder()
      .setColor(client.color)
      .setTitle(`Invite ${client.config.botName || "Baaz ™"}`)
      .setDescription("Invite me to your server for **high-quality music!**")
        .setImage(client.config.bannerImage);

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setLabel(`Invite ${client.config.botName || "Baaz ™"}`)
        .setStyle(ButtonStyle.Link)
        .setURL(client.config.botInviteUrl || client.config.invite),
      new ButtonBuilder()
        .setLabel("Support Server")
        .setStyle(ButtonStyle.Link)
        .setURL(client.config.supportServer || client.config.ssLink)
    );

    message.reply({
      embeds: [embed],
      components: [row]
    });
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("invite")
    .setDescription("invite me"),

  slashRun: async (client, interaction) => {
    const embed = new EmbedBuilder()
      .setColor(client.color)
      .setTitle(`Invite ${client.config.botName || "Baaz ™"}`)
      .setDescription("Invite me to your server for **high-quality music!**")
      .setImage(client.config.bannerImage);

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setLabel(`Invite ${client.config.botName || "Baaz ™"}`)
        .setStyle(ButtonStyle.Link)
        .setURL(client.config.botInviteUrl || client.config.invite),
      new ButtonBuilder()
        .setLabel("Support Server")
        .setStyle(ButtonStyle.Link)
        .setURL(client.config.supportServer || client.config.ssLink)
    );

    return interaction.reply({
      embeds: [embed],
      components: [row],
    });
  },
};
