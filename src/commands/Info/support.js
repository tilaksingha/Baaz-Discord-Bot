const { Message, PermissionFlagsBits, EmbedBuilder, ButtonBuilder, ButtonStyle, Component, ActionRowBuilder, SlashCommandBuilder } = require("discord.js");

function buildSupportPayload(client) {
  let embed = new EmbedBuilder().setColor(client.color).setDescription(`Click [Here](${client.config.ssLink}) To Join Support Server!`)

  const row = new ActionRowBuilder().addComponents(
  new ButtonBuilder()
        .setLabel("Support Server")
        .setStyle(ButtonStyle.Link)
        .setEmoji("<:support:1466342166572830793>")
        .setURL(`${client.config.ssLink}`)
  );
  return { embeds: [embed], components: [row] };
}

module.exports = {
  name: "support",
  aliases: ["sup"],
  description: "Get Bot support server link !!",
  category: "Info",
  cooldown: 5,

  run: async (client, message, args, prefix) => {
    return message.reply(buildSupportPayload(client));
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("support")
    .setDescription("Get Bot support server link !!"),

  slashRun: async (client, interaction) => {
    return interaction.reply(buildSupportPayload(client));
  },
};
