const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  Message,
  PermissionFlagsBits,
  SlashCommandBuilder
} = require("discord.js");

module.exports = {
  name: "vote",
  description: "Vote for Baaz ™",
  // userPermissions: PermissionFlagsBits.SendMessages,
  // botPermissions: PermissionFlagsBits.SendMessages,
  category: "Info",
  cooldown: 5,

  run: async (client, message, args, prefix) => {
    // Bot is not listed anywhere yet — VOTE_URL is empty for now, falls back to support server.
    const voteUrl = client.config.voteUrl || client.config.topGg || client.config.supportServer || client.config.ssLink;
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setLabel("Vote On DBL")
        .setStyle(ButtonStyle.Link)
        .setEmoji("<a:dance:1466334919851638939>")
        .setURL(voteUrl)
    );
    const embed = new EmbedBuilder()
    .setAuthor({
        name: `Vote Me!`,
        iconURL: client.user.displayAvatarURL(),
      })
      .setColor(client.color)
      .setDescription(
        `**Vote for ${client.config.botName || "Baaz ™"} on Top.gg to support its growth and development! Help us bring new features and improvements to this amazing bot that enhances your Discord experience. Your votes make a difference!**`
      );

    return message.reply({ embeds: [embed], components: [row] });
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("vote")
    .setDescription("Vote for Baaz ™"),

  slashRun: async (client, interaction) => {
    const voteUrl = client.config.voteUrl || client.config.topGg || client.config.supportServer || client.config.ssLink;
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setLabel("Vote On DBL")
        .setStyle(ButtonStyle.Link)
        .setEmoji("<a:dance:1466334919851638939>")
        .setURL(voteUrl)
    );
    const embed = new EmbedBuilder()
      .setAuthor({
        name: `Vote Me!`,
        iconURL: client.user.displayAvatarURL(),
      })
      .setColor(client.color)
      .setDescription(
        `**Vote for ${client.config.botName || "Baaz ™"} on Top.gg to support its growth and development! Help us bring new features and improvements to this amazing bot that enhances your Discord experience. Your votes make a difference!**`
      );

    return interaction.reply({ embeds: [embed], components: [row] });
  },
};
