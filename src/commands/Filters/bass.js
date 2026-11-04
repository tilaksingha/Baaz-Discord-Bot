const { EmbedBuilder, SlashCommandBuilder } = require("discord.js");

module.exports = {
  slashDisabled: true, // TEMPORARILY REMOVED-SLASH (consolidated into /filter + /clearfilters) — prefix run kept
  name: "bass",
  aliases: ["bassboost", "bboost"],
  description: "Toggle the Bass Boost filter for the current song.",
  category: "Filters",
  cooldown: 5,
  inVc: true,
  sameVc: true,
  dj: true,
  voteOnly: false,
  premium: true,

  run: async (client, message, args, prefix, player) => {
    // Delegated to unified filter engine (single-mode, Riffy REST path). Prefix kept for compat.
    return require("./filter").run(client, message, ["bass"].concat(args.slice(1)), prefix, player);
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("bass")
    .setDescription("Toggle the Bass Boost filter for the current song."),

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

      // 🎚� Detect if bass boost is already active
      const isActive = player.filters.equalizer?.[0]?.gain === 0.1;

      // 🎛� Build Lavalink v4 payload
      const filterData = {
        op: "filters",
        guild_id: interaction.guild.id, // ✅ correct key (Lavalink v4)
        equalizer: isActive
          ? [] // Reset filters if already active (turn off)
          : [
              { band: 0, gain: 0.1 },
              { band: 1, gain: 0.1 },
              { band: 2, gain: 0.05 },
              { band: 3, gain: 0.05 },
              { band: 4, gain: -0.05 },
              { band: 5, gain: -0.05 },
              { band: 6, gain: 0 },
              { band: 7, gain: -0.05 },
              { band: 8, gain: -0.05 },
              { band: 9, gain: 0 },
              { band: 10, gain: 0.05 },
              { band: 11, gain: 0.05 },
              { band: 12, gain: 0.1 },
              { band: 13, gain: 0.1 },
            ],
      };

      // 🛰� Send safely to Lavalink/Riffy
      if (player.node && typeof player.node.send === "function") {
        await player.node.send(filterData);
      } else if (client.manager && typeof client.manager.send === "function") {
        await client.manager.send(filterData);
      } else if (client.riffy?.send) {
        await client.riffy.send(filterData);
      } else {
        throw new Error("No valid Lavalink node found to send filter data.");
      }

      // 💾 Cache current filter state
      player.filters.equalizer = filterData.equalizer;

      // 🔄 Force reapply instantly
      player.pause(true);
      await delay(200);
      player.pause(false);

      // 🎨 Embed output
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(
          isActive
            ? "<:icons_cross:1466118143301652584> | **Bass Boost disabled.** Back to normal sound"
            : "<:check:1466333427304497153> | **Bass Boost enabled!** Enjoy the thump"
        )
        .setFooter({
          text: `Requested by ${interaction.user.tag}`,
          iconURL: interaction.user.displayAvatarURL(),
        })
        .setTimestamp();

      return interaction.editReply({ embeds: [embed] });
    } catch (err) {
      console.error("[FILTER] Bass error:", err);
      const embed = new EmbedBuilder()
        .setColor("Red")
        .setDescription(
          "<:icons_cross:1466118143301652584> | Failed to toggle Bass Boost filter. Lavalink node may be offline!"
        );
      return interaction.editReply({ embeds: [embed] });
    }
  
  },
};

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
