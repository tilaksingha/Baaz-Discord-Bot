const { EmbedBuilder, SlashCommandBuilder } = require("discord.js");
const { clearAll } = require("../../utils/filterEngine");

module.exports = {
  name: "clearfilters",
  aliases: ["clearfilter", "filtersoff", "clf"],
  description: "Clear any/all currently applied filters.",
  category: "Filters",
  cooldown: 5,
  inVc: true,
  sameVc: true,
  dj: true,
  voteOnly: false,
  premium: true,

  run: async (client, message, args, prefix, player) => {
    if (!player) {
      return message.reply({
        embeds: [new EmbedBuilder().setDescription("<:icons_cross:1466118143301652584> | No player found in this guild!").setColor(client.config.color)],
      });
    }
    try {
      await clearAll(player, { resetVolume: true, client });
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription("<:check:1466333427304497153> | **All filters have been cleared!** Back to clean sound")
            .setFooter({ text: `Requested by ${message.author.tag}`, iconURL: message.author.displayAvatarURL() })
            .setTimestamp(),
        ],
      });
    } catch (error) {
      console.error("[FILTER] ClearFilters error:", error);
      return message.reply({
        embeds: [new EmbedBuilder().setColor("Red").setDescription("<:icons_cross:1466118143301652584> | Failed to clear filters. Lavalink node may be offline!")],
      });
    }
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder().setName("clearfilters").setDescription("Clear any/all currently applied filters."),

  slashRun: async (client, interaction, player) => {
    await interaction.deferReply();
    if (!player) {
      return interaction.editReply({
        embeds: [new EmbedBuilder().setDescription("<:icons_cross:1466118143301652584> | No player found in this guild!").setColor(client.config.color)],
      });
    }
    try {
      await clearAll(player, { resetVolume: true, client });
      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription("<:check:1466333427304497153> | **All filters have been cleared!** Back to clean sound")
            .setFooter({ text: `Requested by ${interaction.user.tag}`, iconURL: interaction.user.displayAvatarURL() })
            .setTimestamp(),
        ],
      });
    } catch (error) {
      console.error("[FILTER] ClearFilters slash error:", error);
      return interaction.editReply({
        embeds: [new EmbedBuilder().setColor("Red").setDescription("<:icons_cross:1466118143301652584> | Failed to clear filters. Lavalink node may be offline!")],
      });
    }
  },
};
