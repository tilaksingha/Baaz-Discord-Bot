const { EmbedBuilder, MessageFlags, SlashCommandBuilder } = require("discord.js");
const mongoose = require("mongoose");

module.exports = {
  slashDisabled: true, // TEMPORARILY REMOVED-SLASH (pingv1 retired, use /ping) — prefix run kept
  name: "pingv1",
  aliases: [],
  description: "Check bot and database latency",
  category: "Info",
  run: async (client, message, args) => {
    try {
      const msg = await message.channel.send("Pinging...");

      // Bot latency
      const botLatency = msg.createdTimestamp - message.createdTimestamp;
      // API latency
      const apiLatency = Math.round(client.ws.ping);

      // DB latency
      const dbStart = Date.now();
      await mongoose.connection.db.admin().ping();
      const dbLatency = Date.now() - dbStart;

      // Build embed
      const embed = new EmbedBuilder()
        .setAuthor({ 
          name: client.user.username, 
          iconURL: client.user.displayAvatarURL() 
        })
        .setTitle("Pong!")
        .setColor(client.color)
        .addFields(
          { name: "Bot Latency", value: `\`${apiLatency} ms\``, inline: true },
          { name: "Database Latency", value: `\`${dbLatency} ms\``, inline: true },
        )
        .setFooter({ 
          text: `${message.author.tag}`, 
          iconURL: message.author.displayAvatarURL() 
        })
        .setTimestamp();

      await msg.edit({ content: "", embeds: [embed] });
    } catch (err) {
      console.error(err);
      message.reply("An error occurred while checking the ping.");
    }
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("pingv1")
    .setDescription("Check bot and database latency"),

  slashRun: async (client, interaction) => {
    try {
      await interaction.deferReply();
      const deferTs = Date.now();

      // API latency
      const apiLatency = Math.round(client.ws.ping);

      // DB latency
      const dbStart = Date.now();
      await mongoose.connection.db.admin().ping();
      const dbLatency = Date.now() - dbStart;

      // Bot latency = edit round-trip approx (defer -> edit)
      const botLatency = Date.now() - deferTs;

      // Build embed
      const embed = new EmbedBuilder()
        .setAuthor({
          name: client.user.username,
          iconURL: client.user.displayAvatarURL()
        })
        .setTitle("Pong!")
        .setColor(client.color)
        .addFields(
          { name: "Bot Latency", value: `\`${botLatency} ms\``, inline: true },
          { name: "Database Latency", value: `\`${dbLatency} ms\``, inline: true },
        )
        .setFooter({
          text: `${interaction.user.tag}`,
          iconURL: interaction.user.displayAvatarURL()
        })
        .setTimestamp();

      await interaction.editReply({ content: "", embeds: [embed] });
    } catch (err) {
      console.error(err);
      if (interaction.deferred || interaction.replied) {
        return interaction.editReply({ content: "An error occurred while checking the ping." }).catch(() => {});
      }
      return interaction.reply({ content: "An error occurred while checking the ping.", flags: MessageFlags.Ephemeral }).catch(() => {});
    }
  }
};
