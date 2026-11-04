// Baaz ™ setup-panel controls — the persistent music-request panel rendered
// by setupQueue.js had live buttons/selects with NO handler (dead clicks).
// This wires them globally (persistent across restarts, unlike per-message
// collectors) through the SAME shared playerControls/filter engine as
// prefix, slash and now-playing buttons — so every path stays in sync.

const { EmbedBuilder, MessageFlags } = require("discord.js");
const {
  togglePaused,
  stopCurrent,
  seekTo,
  shortNodeError,
} = require("../utils/playerControls.js");
const { setVolumeWithFailover, getVolume } = require("../utils/lavalink.js");
const { FILTERS, applyMode, clearAll } = require("../utils/filterEngine.js");
const updatePanel = require("./setupQueue.js");

const BUTTONS = new Set([
  "setup_pause",
  "setup_skip",
  "setup_stop",
  "setup_shuffle",
  "setup_replay",
  "setup_clear",
  "setup_vol+",
  "setup_vol-",
]);

function sameVc(interaction) {
  const meVc = interaction.guild?.members.me?.voice?.channelId;
  const userVc = interaction.member?.voice?.channelId;
  return meVc && userVc && meVc === userVc;
}

async function refresh(player, client) {
  try {
    await updatePanel(player, client, player.current);
  } catch {}
}

module.exports = async (client, interaction) => {
  const isSetupButton = interaction.isButton() && BUTTONS.has(interaction.customId);
  const isFilterSelect = interaction.isStringSelectMenu && interaction.isStringSelectMenu() && interaction.customId === "filterSelect";
  if (!isSetupButton && !isFilterSelect) return false;

  try {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  } catch {
    return true;
  }

  const done = (text, isError = false) =>
    interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setColor(isError ? "Red" : client.color)
          .setDescription(`${isError ? "<:icons_cross:1466118143301652584> | " : "<:check:1466333427304497153> | "}${text}`),
      ],
    }).catch(() => {});

  try {
    const player = client.manager?.players.get(interaction.guildId);
    if (!player) return done("Nothing is playing right now.", true);
    if (!sameVc(interaction)) return done("Join my voice channel first.", true);

    const id = interaction.customId;

    if (isFilterSelect) {
      const mode = interaction.values?.[0];
      if (mode === "none") {
        await clearAll(player, { resetVolume: false, client });
        await refresh(player, client);
        return done("All filters cleared.");
      }
      if (!FILTERS[mode]) return done("Unknown filter.", true);
      await applyMode(player, mode, client);
      await refresh(player, client);
      return done(`**${FILTERS[mode].label}** enabled (replaces any active filter).`);
    }

    switch (id) {
      case "setup_pause": {
        const paused = await togglePaused(client, player);
        await refresh(player, client);
        return done(`Track ${paused ? "paused" : "resumed"}.`);
      }
      case "setup_skip": {
        await stopCurrent(client, player);
        return done("Skipped to next track.");
      }
      case "setup_stop": {
        player.queue.clear();
        try { player.setLoop("none"); } catch {}
        player.isAutoplay = false;
        await stopCurrent(client, player);
        await refresh(player, client);
        return done("Stopped and queue cleared.");
      }
      case "setup_shuffle": {
        if (!player.queue?.length) return done("Queue is empty.", true);
        player.queue.shuffle();
        return done("Queue shuffled.");
      }
      case "setup_replay": {
        if (!player.current) return done("Nothing is playing right now.", true);
        await seekTo(client, player, 0);
        return done("Replaying from the beginning.");
      }
      case "setup_clear": {
        player.queue.clear();
        return done("Queue cleared.");
      }
      case "setup_vol+":
      case "setup_vol-": {
        const cur = getVolume(player);
        const next = Math.max(1, Math.min(200, cur + (id === "setup_vol+" ? 10 : -10)));
        if (next === cur) return done(`Volume is already at **${cur}%**.`, true);
        await setVolumeWithFailover(client, player, next);
        await refresh(player, client);
        return done(`Volume **${cur}%** → **${next}%**.`);
      }
      default:
        return done("Unknown control.", true);
    }
  } catch (err) {
    try { require("../console/designerConsole").debug("SETUPCTL", shortNodeError(err)); } catch {}
    return done(err.message || "Lavalink node is temporarily unreachable.", true);
  }
};
