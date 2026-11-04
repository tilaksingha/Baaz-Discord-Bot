const { EmbedBuilder, SlashCommandBuilder } = require("discord.js");

module.exports = {
  slashDisabled: true, // TEMPORARILY REMOVED-SLASH (consolidated into /filter + /clearfilters) — prefix run kept
  name: "3d",
  description: "Toggle the 3D audio filter for the current song.",
  category: "Filters",
  cooldown: 5,
  inVc: true,
  sameVc: true,
  voteOnly: false,
  dj: true,
  premium: true,

  run: async function (client, message, args, prefix, player) {
    // Delegated to unified filter engine (single-mode, Riffy REST path). Prefix kept for compat.
    return require("./filter").run(client, message, ["3d"].concat(args.slice(1)), prefix, player);
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("3d")
    .setDescription("Toggle the 3D audio filter for the current song."),

  slashRun: async (client, interaction, player) => {
    await interaction.deferReply();
    if (!player) {
      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription("<:icons_cross:1466118143301652584> | No player found in this guild!");
      return interaction.editReply({ embeds: [embed] });
    }

    try {
      // Initialize filters object if not exist
      if (!player.filters) player.filters = {};

      // Check current 3D filter status
      const is3dOn = player.filters.rotation?.rotationHz && player.filters.rotation.rotationHz !== 0;

      // Prepare payload for Lavalink/Riffy
      const payload = {
        op: "filters",
        guildId: interaction.guild.id,
        rotation: is3dOn ? { rotationHz: 0.0 } : { rotationHz: 0.2 },
      };

      // Send to Lavalink node
      const node = client.manager?.nodeMap?.values().next().value;
      if (player && typeof player.setFilters === "function") {
        await player.setFilters(payload);
      } else if (node && typeof node.send === "function") {
        node.send(payload);
      } else if (node?.ws && typeof node.ws.send === "function") {
        node.ws.send(JSON.stringify(payload));
      } else if (client.manager && typeof client.manager.send === "function") {
        await client.manager.send(payload);
      } else {
        throw new Error("Unable to send filter payload — no valid Lavalink node found.");
      }

      // Update local filter cache
      player.filters.rotation = payload.rotation;

      const embed = new EmbedBuilder()
        .setColor(client.color)
        .setDescription(
          is3dOn
            ? "<:icons_cross:1466118143301652584> | **3D filter disabled.** Back to normal audio."
            : "<:check:1466333427304497153> | **3D filter enabled!** Enjoy the spatial sound."
        )
        .setFooter({ text: `Requested by ${interaction.user.tag}`, iconURL: interaction.user.displayAvatarURL() })
        .setTimestamp();

      return interaction.editReply({ embeds: [embed] });
    } catch (error) {
      console.error(`[FILTERS] 3D Filter Error:`, error);
      const embed = new EmbedBuilder()
        .setColor("Red")
        .setDescription("<:icons_cross:1466118143301652584> | An error occurred while applying the 3D filter.");
      return interaction.editReply({ embeds: [embed] });
    }
  
  },
};
