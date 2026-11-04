const { EmbedBuilder, SlashCommandBuilder } = require("discord.js");

module.exports = {
  slashDisabled: true, // TEMPORARILY REMOVED-SLASH (consolidated into /filter + /clearfilters) — prefix run kept
  name: "chipmunk",
  aliases: ["chip"],
  description: "Toggle the Chipmunk filter for the current song.",
  category: "Filters",
  cooldown: 5,
  inVc: true,
  sameVc: true,
  dj: true,
  voteOnly: false,
  premium: true,

  run: async (client, message, args, prefix, player) => {
    // Delegated to unified filter engine (single-mode, Riffy REST path). Prefix kept for compat.
    return require("./filter").run(client, message, ["chipmunk"].concat(args.slice(1)), prefix, player);
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("chipmunk")
    .setDescription("Toggle the Chipmunk filter for the current song."),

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

      // � Detect if Chipmunk is currently active
      const isActive =
        player.filters.timescale?.speed === 1.05 &&
        player.filters.timescale?.pitch === 1.35 &&
        player.filters.timescale?.rate === 1.25;

      // 🎛 Lavalink filter payload (v4)
      const filterData = {
        op: "filters",
        guild_id: interaction.guild.id, // ✅ correct key for Lavalink v4
        timescale: isActive
          ? { speed: 1.0, pitch: 1.0, rate: 1.0 } // Reset if already ON
          : { speed: 1.05, pitch: 1.35, rate: 1.25 }, // Chipmunk style
      };

      // 🛰 Send safely to Lavalink / Riffy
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

      // 🔄 Refresh instantly
      player.pause(true);
      await delay(200);
      player.pause(false);

      // 🖼 Embed feedback
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(
          isActive
            ? "<:icons_cross:1466118143301652584> | **Chipmunk filter disabled.** Back to normal pitch"
            : "<:check:1466333427304497153> | **Chipmunk filter enabled!** Squeaky fun activated"
        )
        .setFooter({
          text: `Requested by ${interaction.user.tag}`,
          iconURL: interaction.user.displayAvatarURL(),
        })
        .setTimestamp();

      return interaction.editReply({ embeds: [embed] });
    } catch (error) {
      console.error("[FILTER] Chipmunk error:", error);
      const embed = new EmbedBuilder()
        .setColor("Red")
        .setDescription(
          "<:icons_cross:1466118143301652584> | Failed to toggle Chipmunk filter. Lavalink node may be offline!"
        );
      return interaction.editReply({ embeds: [embed] });
    }
  
  },
};

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
