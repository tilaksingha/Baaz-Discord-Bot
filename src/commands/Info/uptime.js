const { Message, PermissionFlagsBits, EmbedBuilder, SlashCommandBuilder } = require("discord.js");

module.exports = {
  name: "uptime",
  aliases: ["up"],
  description: "Get Bot Real uptime !!",
  // userPermissions: PermissionFlagsBits.SendMessages,
  // botPermissions: PermissionFlagsBits.SendMessages,
  category: "Info",
  cooldown: 5,

  run: async (client, message, args, prefix) => {
    // Code        
    const duration1 = Math.round(
        (Date.now() - message.client.uptime) / 1000
        )
    const embed = new EmbedBuilder().setColor(client.color)
        embed.setColor(client.color)
        embed.setDescription(`<a:online:1466334320573546506> | I am online from <t:${duration1}:R>`)
        return message.channel.send({ embeds: [embed] })

  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("uptime")
    .setDescription("Get Bot Real uptime !!"),

  slashRun: async (client, interaction) => {
    const duration1 = Math.round(
      (Date.now() - interaction.client.uptime) / 1000
    );
    const embed = new EmbedBuilder().setColor(client.color);
    embed.setColor(client.color);
    embed.setDescription(`<a:online:1466334320573546506> | I am online from <t:${duration1}:R>`);
    return interaction.reply({ embeds: [embed] });
  },
};
