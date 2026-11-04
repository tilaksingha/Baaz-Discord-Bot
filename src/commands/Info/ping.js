const {
  ContainerBuilder,
  SectionBuilder,
  TextDisplayBuilder,
  ThumbnailBuilder,
  MediaGalleryBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  MessageFlags,
  SlashCommandBuilder
} = require("discord.js");
const mongoose = require("mongoose");

module.exports = {
  name: "ping",
  aliases: [],
  description: "Check bot and database latency",
  category: "Info",

  run: async (client, message, args) => {
    try {
      const msg = await message.channel.send("Pinging...");

      const botLatency = msg.createdTimestamp - message.createdTimestamp;
      const apiLatency = Math.round(client.ws.ping);

      const dbStart = Date.now();
      await mongoose.connection.db.admin().ping();
      const dbLatency = Date.now() - dbStart;

      const container = new ContainerBuilder()
        .addSectionComponents(
          new SectionBuilder()
            .addTextDisplayComponents(
              new TextDisplayBuilder().setContent(`## <a:Pingg:1500695882922852493> Pong!`),
              new TextDisplayBuilder().setContent(
                `> <:dot:1489151103051239567> Bot Latency: \`${apiLatency} ms\`\n` +
                `> <:dot:1489151103051239567> Database Latency: \`${dbLatency} ms\`\n` +

                `\n\nPowered by [${client.config.hostingName || "EllenCloud"} Hostings](${client.config.hostingUrl}) - Fast and Reliable Hosting.`
              )
            )
            .setThumbnailAccessory(
              new ThumbnailBuilder().setURL(client.user.displayAvatarURL({ size: 256 }))
            )
        );

        
      await msg.edit({
        content: "",
        components: [container],
        flags: MessageFlags.IsComponentsV2
      });

    } catch (err) {
      console.error(err);
      message.reply("An error occurred while checking the ping.");
    }
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("ping")
    .setDescription("Check bot and database latency"),

  slashRun: async (client, interaction) => {
    try {
      await interaction.deferReply();
      const deferTs = Date.now();

      const apiLatency = Math.round(client.ws.ping);

      const dbStart = Date.now();
      await mongoose.connection.db.admin().ping();
      const dbLatency = Date.now() - dbStart;

      const container = new ContainerBuilder()
        .addSectionComponents(
          new SectionBuilder()
            .addTextDisplayComponents(
              new TextDisplayBuilder().setContent(`## <a:Pingg:1500695882922852493> Pong!`),
              new TextDisplayBuilder().setContent(
                `> <:dot:1489151103051239567> Bot Latency: \`${apiLatency} ms\`\n` +
                `> <:dot:1489151103051239567> Database Latency: \`${dbLatency} ms\`\n` +

                `\n\nPowered by [${client.config.hostingName || "EllenCloud"} Hostings](${client.config.hostingUrl}) - Fast and Reliable Hosting.`
              )
            )
            .setThumbnailAccessory(
              new ThumbnailBuilder().setURL(client.user.displayAvatarURL({ size: 256 }))
            )
        );

      await interaction.editReply({
        components: [container],
        flags: MessageFlags.IsComponentsV2,
      });
    } catch (err) {
      console.error(err);
      if (interaction.deferred || interaction.replied) {
        return interaction.editReply({ content: "An error occurred while checking the ping." }).catch(() => {});
      }
      return interaction.reply({ content: "An error occurred while checking the ping.", flags: MessageFlags.Ephemeral }).catch(() => {});
    }
  }
};