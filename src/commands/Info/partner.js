const { Message, PermissionFlagsBits, EmbedBuilder, ButtonBuilder, ButtonStyle, ActionRowBuilder, SlashCommandBuilder } = require("discord.js");

module.exports = {
  name: "partner",
  aliases: ["sponser"],
  description: "Get Bot Sponsers !!",
  // userPermissions: PermissionFlagsBits.SendMessages,
  // botPermissions: PermissionFlagsBits.SendMessages,
  category: "Info",
  cooldown: 5,

  run: async (client, message, args, prefix) => {
    const embed = new EmbedBuilder()
      .setColor(client.color)
      .setTitle(`${client.config.botName || "Baaz ™"} - Partners`)
      .setDescription(`**${client.config.hostingName || "EllenCloud"} Hosting - Best Premium and Affordable Hosting**`);

    const button = new ButtonBuilder()
      .setLabel(`Server`)
      .setStyle(ButtonStyle.Link)
      .setEmoji("<:support:1466342166572830793>")
      .setURL(client.config.supportServer || client.config.ssLink);

    const row = new ActionRowBuilder().addComponents(button);

    return message.reply({
      embeds: [embed],
      components: [row]
    });
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("partner")
    .setDescription("Get Bot Sponsers !!"),

  slashRun: async (client, interaction) => {
    const embed = new EmbedBuilder()
      .setColor(client.color)
      .setTitle(`${client.config.botName || "Baaz ™"} - Partners`)
      .setDescription(`**${client.config.hostingName || "EllenCloud"} Hosting - Best Premium and Affordable Hosting**`);

    const button = new ButtonBuilder()
      .setLabel(`Server`)
      .setStyle(ButtonStyle.Link)
      .setEmoji("<:support:1466342166572830793>")
      .setURL(client.config.supportServer || client.config.ssLink);

    const row = new ActionRowBuilder().addComponents(button);

    return interaction.reply({
      embeds: [embed],
      components: [row],
    });
  },
};
