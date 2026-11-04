const { EmbedBuilder, SlashCommandBuilder } = require("discord.js");

module.exports = {
  slashDisabled: true, // TEMPORARILY REMOVED-SLASH (consolidated into /filter + /clearfilters) — prefix run kept
  name: "darthvader",
  aliases: ["vader", "darkvoice"],
  description: "Toggle the Darth Vader filter for the current song.",
  category: "Filters",
  cooldown: 5,
  inVc: true,
  sameVc: true,
  dj: true,
  voteOnly: false,
  premium: true,

  run: async (client, message, args, prefix, player) => {
    // Delegated to unified filter engine (single-mode, Riffy REST path). Prefix kept for compat.
    return require("./filter").run(client, message, ["darthvader"].concat(args.slice(1)), prefix, player);
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("darthvader")
    .setDescription("Toggle the Darth Vader filter for the current song."),

  slashRun: async (client, interaction, player) => {
    await interaction.deferReply();
    if (!player) {
      const embed = new EmbedBuilder()
        .setDescription("<:icons_cross:1466118143301652584> | No player found in this guild!")
        .setColor(client.config.color);
      return interaction.editReply({ embeds: [embed] });
    }

    try {
      if (!player.filters) player.filters = {};

      // � Detect if filter is already active
      const isActive =
        player.filters.timescale?.speed === 0.975 &&
        player.filters.timescale?.pitch === 0.5 &&
        player.filters.timescale?.rate === 0.8;

      // 🎛 Lavalink v4 payload
      const filterData = {
        op: "filters",
        guild_id: interaction.guild.id, // ✅ correct key
        timescale: isActive
          ? { speed: 1.0, pitch: 1.0, rate: 1.0 } // Reset (OFF)
          : { speed: 0.975, pitch: 0.5, rate: 0.8 }, // Darth Vader effect (ON)
      };

      // 🛰 Safely send to Lavalink/Riffy node
      if (player.node && typeof player.node.send === "function") {
        await player.node.send(filterData);
      } else if (client.manager && typeof client.manager.send === "function") {
        await client.manager.send(filterData);
      } else if (client.riffy?.send) {
        await client.riffy.send(filterData);
      } else {
        throw new Error("No valid Lavalink node found to send filter data.");
      }

      // 💾 Cache new filter state
      player.filters.timescale = filterData.timescale;

      // 🔄 Apply instantly
      player.pause(true);
      await delay(200);
      player.pause(false);

      // 🎨 Embed feedback
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(
          isActive
            ? "<:icons_cross:1466118143301652584> | **Darth Vader filter disabled.** Back to normal sound"
            : "<:check:1466333427304497153> | **Darth Vader filter enabled!** Feel the dark side"
        )
        .setFooter({
          text: `Requested by ${interaction.user.tag}`,
          iconURL: interaction.user.displayAvatarURL(),
        })
        .setTimestamp();

      return interaction.editReply({ embeds: [embed] });
    } catch (error) {
      console.error("[FILTER] DarthVader error:", error);
      const embed = new EmbedBuilder()
        .setColor("Red")
        .setDescription(
          "<:icons_cross:1466118143301652584> | Failed to toggle Darth Vader filter. Lavalink node may be offline!"
        );
      return interaction.editReply({ embeds: [embed] });
    }
  
  },
};

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
