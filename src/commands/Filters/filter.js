const { EmbedBuilder, SlashCommandBuilder } = require("discord.js");
const { FILTERS, getActive, applyMode, clearAll } = require("../../utils/filterEngine");

function statusEmbed(client, player, user) {
  const active = getActive(player);
  const list = Object.keys(FILTERS).map((k) => (k === active ? `**\`${k}\`**` : `\`${k}\``)).join(", ");
  return new EmbedBuilder()
    .setColor(client.color)
    .setDescription(
      active
        ? `<:check:1466333427304497153> | Active filter: **${FILTERS[active].label}** (\`${active}\`)\n\nAvailable: ${list}\n\nOnly one filter at a time — applying a new one replaces the current one. Use \`/clearfilters\` to clear.`
        : `No filter is currently active.\n\nAvailable: ${list}\n\nOnly one filter at a time — applying a new one replaces the current one.`
    )
    .setFooter({ text: `Requested by ${user.tag}`, iconURL: user.displayAvatarURL() })
    .setTimestamp();
}

function noPlayerEmbed(client) {
  return new EmbedBuilder().setDescription("<:icons_cross:1466118143301652584> | No player found in this guild!").setColor(client.config.color);
}

module.exports = {
  name: "filter",
  aliases: ["f"],
  description: "Apply a single audio filter (only one at a time).",
  category: "Filters",
  cooldown: 5,
  inVc: true,
  sameVc: true,
  dj: true,
  voteOnly: false,
  premium: true,

  run: async (client, message, args, prefix, player) => {
    if (!player) return message.reply({ embeds: [noPlayerEmbed(client)] });
    try {
      const rawMode = (args[0] || "").toLowerCase();
      const rawState = (args[1] || "").toLowerCase();
      const mode = rawMode === "sr" ? "slowed" : rawMode;

      if (!mode) return message.reply({ embeds: [statusEmbed(client, player, message.author)] });
      if (!FILTERS[mode]) {
        return message.reply({
          embeds: [new EmbedBuilder().setColor("Red").setDescription(`<:icons_cross:1466118143301652584> | Unknown filter \`${rawMode}\`. Available: ${Object.keys(FILTERS).map((k) => `\`${k}\``).join(", ")}`)],
        });
      }

      const active = getActive(player);
      const wantOff = ["off", "disable", "disabled", "clear", "false", "no"].includes(rawState);

      if (wantOff || (!rawState && active === mode)) {
        await clearAll(player, { client });
        return message.reply({
          embeds: [new EmbedBuilder().setColor(client.color).setDescription(`<:icons_cross:1466118143301652584> | **${FILTERS[mode].label} disabled.** Back to normal audio`).setFooter({ text: `Requested by ${message.author.tag}`, iconURL: message.author.displayAvatarURL() }).setTimestamp()],
        });
      }

      const { replaced } = await applyMode(player, mode, client);
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription(
              replaced
                ? `<:check:1466333427304497153> | **${FILTERS[mode].label} enabled!** (replaced **${FILTERS[replaced].label}** — only one filter at a time)`
                : `<:check:1466333427304497153> | **${FILTERS[mode].label} enabled!** Enjoy`
            )
            .setFooter({ text: `Requested by ${message.author.tag}`, iconURL: message.author.displayAvatarURL() })
            .setTimestamp(),
        ],
      });
    } catch (err) {
      console.error("[FILTER] /filter error:", err?.message || err);
      try { require("../../utils/lavalink.js").noteNodeFailure(player?.node); } catch {}
      return message.reply({
        embeds: [new EmbedBuilder().setColor("Red").setDescription(`<:icons_cross:1466118143301652584> | ${err?.message?.includes("temporarily unreachable") ? err.message : "Failed to apply filter. Lavalink node may be offline!"}`)],
      });
    }
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("filter")
    .setDescription("Apply a single audio filter (only one at a time)")
    .addStringOption((o) => {
      o.setName("mode").setDescription("Filter mode to apply").setRequired(false);
      for (const [value, def] of Object.entries(FILTERS)) o.addChoices({ name: def.label, value });
      return o;
    })
    .addStringOption((o) =>
      o.setName("state").setDescription("on / off (default: toggle)").setRequired(false).addChoices({ name: "on", value: "on" }, { name: "off", value: "off" })
    ),

  slashRun: async (client, interaction, player) => {
    await interaction.deferReply();
    if (!player) return interaction.editReply({ embeds: [noPlayerEmbed(client)] });
    try {
      const mode = interaction.options.getString("mode");
      const rawState = interaction.options.getString("state");

      if (!mode) return interaction.editReply({ embeds: [statusEmbed(client, player, interaction.user)] });

      const active = getActive(player);
      if (rawState === "off" || (!rawState && active === mode)) {
        await clearAll(player, { client });
        const wasOn = active === mode;
        return interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor(client.color)
              .setDescription(wasOn ? `<:icons_cross:1466118143301652584> | **${FILTERS[mode].label} disabled.** Back to normal audio` : `<:icons_cross:1466118143301652584> | **${FILTERS[mode].label} is already off.** Back to normal audio`)
              .setFooter({ text: `Requested by ${interaction.user.tag}`, iconURL: interaction.user.displayAvatarURL() })
              .setTimestamp(),
          ],
        });
      }

      const { replaced } = await applyMode(player, mode, client);
      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription(
              replaced
                ? `<:check:1466333427304497153> | **${FILTERS[mode].label} enabled!** (replaced **${FILTERS[replaced].label}** — only one filter at a time)`
                : `<:check:1466333427304497153> | **${FILTERS[mode].label} enabled!** Enjoy`
            )
            .setFooter({ text: `Requested by ${interaction.user.tag}`, iconURL: interaction.user.displayAvatarURL() })
            .setTimestamp(),
        ],
      });
    } catch (err) {
      console.error("[FILTER] /filter slash error:", err?.message || err);
      try { require("../../utils/lavalink.js").noteNodeFailure(player?.node); } catch {}
      return interaction.editReply({
        embeds: [new EmbedBuilder().setColor("Red").setDescription(`<:icons_cross:1466118143301652584> | ${err?.message?.includes("temporarily unreachable") ? err.message : "Failed to apply filter. Lavalink node may be offline!"}`)],
      });
    }
  },
};

module.exports.FILTERS = FILTERS;
