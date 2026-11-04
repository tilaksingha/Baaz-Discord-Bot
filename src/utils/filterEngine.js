// Baaz ™ shared filter engine (Riffy v1 / Lavalink v4 correct path).
//
// ROOT CAUSE of "success embed but no effect + slight pause":
// old code sent `{ op: "filters", guild_id }` via `player.node.send()` — but
// Riffy v1 Node has no `.send()`, and `manager.send` is the Discord
// voice-state sender, NOT a Lavalink filter sender. Payload went nowhere.
// The `player.pause(true/false)` "refresh" only caused the audible glitch.
// Correct path: mutate `player.filters` (Riffy Filters instance) then
// `await player.filters.updateFilters()` which PATCHes Lavalink via REST.
//
// NOTE: Lavalink v4 / Riffy support ONLY: volume, equalizer, karaoke,
// timescale, tremolo, vibrato, rotation, distortion, channelMix, lowPass.
// `reverb` / `echo` from old presets are NOT supported server-side and are
// intentionally dropped — every mode below keeps its supported core
// (EQ / timescale / tremolo / vibrato / rotation) so it is clearly audible.

const FILTERS = {
  "3d": {
    label: "3D",
    fields: { rotation: { rotationHz: 0.2 } },
  },
  alienvibes: {
    label: "Alien Vibes",
    fields: {
      timescale: { speed: 1.2, pitch: 1.8, rate: 1.0 },
      vibrato: { frequency: 10.0, depth: 0.6 },
    },
  },
  ambient: {
    label: "Ambient",
    fields: {
      equalizer: [
        { band: 0, gain: 0.2 }, { band: 1, gain: 0.1 }, { band: 2, gain: 0 },
        { band: 3, gain: -0.2 }, { band: 4, gain: -0.4 }, { band: 5, gain: -0.5 },
        { band: 6, gain: -0.6 }, { band: 7, gain: -0.6 }, { band: 8, gain: -0.5 },
        { band: 9, gain: -0.3 }, { band: 10, gain: -0.1 }, { band: 11, gain: 0 },
      ],
    },
  },
  bass: {
    label: "Bass",
    fields: {
      equalizer: [
        { band: 0, gain: 0.1 }, { band: 1, gain: 0.1 }, { band: 2, gain: 0.05 },
        { band: 3, gain: 0.05 }, { band: 4, gain: -0.05 }, { band: 5, gain: -0.05 },
        { band: 6, gain: 0 }, { band: 7, gain: -0.05 }, { band: 8, gain: -0.05 },
        { band: 9, gain: 0 }, { band: 10, gain: 0.05 }, { band: 11, gain: 0.05 },
        { band: 12, gain: 0.1 }, { band: 13, gain: 0.1 },
      ],
    },
  },
  bassboost: {
    label: "BassBoost",
    fields: {
      equalizer: [
        { band: 0, gain: 0.15 }, { band: 1, gain: 0.15 }, { band: 2, gain: 0.1 },
        { band: 3, gain: 0.1 }, { band: 4, gain: -0.1 }, { band: 5, gain: -0.1 },
        { band: 6, gain: 0 }, { band: 7, gain: -0.15 }, { band: 8, gain: -0.15 },
        { band: 9, gain: 0 }, { band: 10, gain: 0.1 }, { band: 11, gain: 0.1 },
        { band: 12, gain: 0.15 }, { band: 13, gain: 0.15 },
      ],
    },
  },
  chillwave: {
    label: "Chillwave",
    fields: {
      equalizer: [
        { band: 0, gain: 0.3 }, { band: 1, gain: 0.2 }, { band: 2, gain: 0 },
        { band: 3, gain: -0.1 }, { band: 4, gain: -0.2 }, { band: 5, gain: -0.3 },
        { band: 6, gain: -0.4 }, { band: 7, gain: -0.4 }, { band: 8, gain: -0.3 },
        { band: 9, gain: -0.2 }, { band: 10, gain: -0.1 }, { band: 11, gain: 0 },
      ],
      tremolo: { frequency: 5.0, depth: 0.2 },
    },
  },
  china: {
    label: "China",
    fields: { timescale: { speed: 0.75, pitch: 1.25, rate: 1.25 } },
  },
  chipmunk: {
    label: "Chipmunk",
    fields: { timescale: { speed: 1.05, pitch: 1.35, rate: 1.25 } },
  },
  dance: {
    label: "Dance",
    fields: { timescale: { speed: 1.25, pitch: 1.25, rate: 1.25 } },
  },
  darthvader: {
    label: "Darth Vader",
    fields: { timescale: { speed: 0.975, pitch: 0.5, rate: 0.8 } },
  },
  daycore: {
    label: "Daycore",
    fields: {
      equalizer: [
        { band: 0, gain: 0 }, { band: 1, gain: 0 }, { band: 2, gain: 0 },
        { band: 3, gain: 0 }, { band: 4, gain: 0 }, { band: 5, gain: 0 },
        { band: 6, gain: 0 }, { band: 7, gain: 0 }, { band: 8, gain: -0.25 },
        { band: 9, gain: -0.25 }, { band: 10, gain: -0.25 }, { band: 11, gain: -0.25 },
        { band: 12, gain: -0.25 }, { band: 13, gain: -0.25 },
      ],
      timescale: { pitch: 0.63, rate: 1.05, speed: 1.0 },
    },
  },
  doubletime: {
    label: "DoubleTime",
    fields: { timescale: { speed: 1.165, pitch: 1.0, rate: 1.0 } },
  },
  haunted: {
    label: "Haunted",
    fields: {
      timescale: { speed: 0.7, pitch: 0.9, rate: 0.7 },
      tremolo: { frequency: 3.0, depth: 0.4 },
    },
  },
  lofi: {
    label: "Lo-Fi",
    fields: {
      equalizer: [
        { band: 0, gain: -0.1 }, { band: 1, gain: -0.1 }, { band: 2, gain: -0.15 },
        { band: 3, gain: -0.2 }, { band: 4, gain: -0.3 }, { band: 5, gain: -0.35 },
        { band: 6, gain: -0.4 }, { band: 7, gain: -0.5 }, { band: 8, gain: -0.6 },
        { band: 9, gain: -0.7 }, { band: 10, gain: -0.8 }, { band: 11, gain: -0.9 },
        { band: 12, gain: -1.0 }, { band: 13, gain: -1.1 }, { band: 14, gain: -1.2 },
      ],
      timescale: { speed: 0.95, pitch: 0.9, rate: 0.95 },
    },
  },
  muffled: {
    label: "Muffled",
    fields: {
      equalizer: [
        { band: 0, gain: 0.4 }, { band: 1, gain: 0.3 }, { band: 2, gain: 0.1 },
        { band: 3, gain: -0.2 }, { band: 4, gain: -0.4 }, { band: 5, gain: -0.5 },
        { band: 6, gain: -0.6 }, { band: 7, gain: -0.7 }, { band: 8, gain: -0.7 },
        { band: 9, gain: -0.5 }, { band: 10, gain: -0.3 }, { band: 11, gain: 0 },
      ],
    },
  },
  nightcore: {
    label: "Nightcore",
    fields: { timescale: { speed: 1.5, pitch: 1.5, rate: 1.0 } },
  },
  slowed: {
    label: "Slowed + Reverb",
    fields: {
      equalizer: [
        { band: 0, gain: 0 }, { band: 1, gain: 0 }, { band: 2, gain: 0 },
        { band: 3, gain: 0 }, { band: 4, gain: 0 }, { band: 5, gain: 0 },
        { band: 6, gain: 0 }, { band: 7, gain: 0 }, { band: 8, gain: 0.15 },
        { band: 9, gain: 0.15 }, { band: 10, gain: 0.1 }, { band: 11, gain: 0.1 },
        { band: 12, gain: 0.05 }, { band: 13, gain: 0.05 }, { band: 14, gain: 0.05 },
      ],
      timescale: { speed: 0.85, pitch: 1.0, rate: 0.85 },
    },
  },
  soft: {
    label: "Soft",
    fields: {
      equalizer: [
        { band: 0, gain: 0 }, { band: 1, gain: 0 }, { band: 2, gain: 0 },
        { band: 3, gain: 0 }, { band: 4, gain: 0 }, { band: 5, gain: 0 },
        { band: 6, gain: 0 }, { band: 7, gain: 0 }, { band: 8, gain: -0.25 },
        { band: 9, gain: -0.25 }, { band: 10, gain: -0.25 }, { band: 11, gain: -0.25 },
        { band: 12, gain: -0.25 }, { band: 13, gain: -0.25 }, { band: 14, gain: -0.25 },
      ],
    },
  },
  softfocus: {
    label: "Soft Focus",
    fields: {
      equalizer: [
        { band: 0, gain: 0.1 }, { band: 1, gain: 0.2 }, { band: 2, gain: 0 },
        { band: 3, gain: -0.1 }, { band: 4, gain: -0.2 }, { band: 5, gain: -0.3 },
        { band: 6, gain: -0.4 }, { band: 7, gain: -0.5 }, { band: 8, gain: -0.5 },
        { band: 9, gain: -0.4 }, { band: 10, gain: -0.3 }, { band: 11, gain: 0 },
      ],
    },
  },
  softguitar: {
    label: "Soft Guitar",
    fields: {
      equalizer: [
        { band: 0, gain: 0.3 }, { band: 1, gain: 0.2 }, { band: 2, gain: 0 },
        { band: 3, gain: -0.1 }, { band: 4, gain: -0.2 }, { band: 5, gain: -0.3 },
        { band: 6, gain: -0.5 }, { band: 7, gain: -0.5 }, { band: 8, gain: -0.4 },
        { band: 9, gain: -0.3 }, { band: 10, gain: -0.2 }, { band: 11, gain: 0 },
      ],
    },
  },
  deepspace: {
    label: "Deep Space",
    fields: {
      equalizer: [
        { band: 0, gain: 0.2 }, { band: 1, gain: 0.1 }, { band: 2, gain: 0 },
        { band: 3, gain: -0.1 }, { band: 4, gain: -0.3 }, { band: 5, gain: -0.4 },
        { band: 6, gain: -0.5 }, { band: 7, gain: -0.6 }, { band: 8, gain: -0.6 },
        { band: 9, gain: -0.5 }, { band: 10, gain: -0.5 }, { band: 11, gain: -0.5 },
      ],
    },
  },
  underwater: {
    label: "Underwater",
    fields: {
      timescale: { speed: 0.8, pitch: 0.7, rate: 0.9 },
      equalizer: [
        { band: 0, gain: 0.3 }, { band: 1, gain: 0.3 }, { band: 2, gain: -0.2 },
        { band: 3, gain: -0.2 }, { band: 4, gain: -0.3 }, { band: 5, gain: -0.3 },
        { band: 6, gain: -0.4 }, { band: 7, gain: -0.4 }, { band: 8, gain: -0.5 },
        { band: 9, gain: -0.5 }, { band: 10, gain: -0.6 }, { band: 11, gain: -0.6 },
        { band: 12, gain: -0.7 }, { band: 13, gain: -0.7 }, { band: 14, gain: -0.8 },
      ],
    },
  },
  warmpad: {
    label: "Warm Pad",
    fields: {
      equalizer: [
        { band: 0, gain: 0.3 }, { band: 1, gain: 0.2 }, { band: 2, gain: 0.1 },
        { band: 3, gain: 0 }, { band: 4, gain: -0.1 }, { band: 5, gain: -0.2 },
        { band: 6, gain: -0.3 }, { band: 7, gain: -0.4 }, { band: 8, gain: -0.4 },
        { band: 9, gain: -0.3 }, { band: 10, gain: -0.2 }, { band: 11, gain: 0 },
      ],
    },
  },
};

function getActive(player) {
  return player?.filters?._activeFilter || null;
}

// Wrap a Lavalink REST filter PATCH: on a network failure, stamp the node,
// migrate the player to a healthy node (moveTo re-sends current filters),
// and retry once there. Friendly error only when ALL nodes fail.
const { noteNodeFailure, isNodeNetworkError, migratePlayer, setVolumeWithFailover } = require("./lavalink.js");

async function safeUpdateFilters(player, client, label = "filter") {
  try {
    await player.filters.updateFilters();
    return;
  } catch (err) {
    if (!isNodeNetworkError(err) && !String(err?.message || "").includes("/sessions/")) throw err;
    noteNodeFailure(player.node);
    if (!client) {
      throw new Error("Lavalink node is temporarily unreachable. Please try again in a moment.");
    }
    await migratePlayer(client, player, label);
    try {
      await player.filters.updateFilters(); // migrated state already carries our fields
    } catch (err2) {
      noteNodeFailure(player.node);
      throw new Error("Lavalink node is temporarily unreachable. Please try again in a moment.");
    }
  }
}

// Reset all filter bands WITHOUT touching player volume and WITHOUT
// destroying the Riffy Filters instance. Single REST update, no pause glitch.
async function resetFilterState(player, client) {
  const f = player.filters;
  f.equalizer = [];
  f.karaoke = null;
  f.timescale = null;
  f.tremolo = null;
  f.vibrato = null;
  f.rotation = null;
  f.distortion = null;
  f.channelMix = null;
  f.lowPass = null;
  f.bassboost = null;
  f.slowmode = null;
  f.nightcore = null;
  f.vaporwave = null;
  f._8d = null;
  f._activeFilter = null;
  await safeUpdateFilters(player, client, "filter-clear");
}

// Single-mode apply: clear previous, apply new. One REST update for the
// new state (after a clear update). Returns { replaced }.
async function applyMode(player, mode, client) {
  const def = FILTERS[mode];
  if (!def) throw new Error(`Unknown filter mode: ${mode}`);
  const prev = getActive(player);
  await resetFilterState(player, client);
  const f = player.filters;
  const src = def.fields;
  if (src.equalizer) f.equalizer = src.equalizer;
  if (src.timescale) f.timescale = src.timescale;
  if (src.tremolo) f.tremolo = src.tremolo;
  if (src.vibrato) f.vibrato = src.vibrato;
  if (src.rotation) f.rotation = src.rotation;
  if (src.karaoke) f.karaoke = src.karaoke;
  if (src.distortion) f.distortion = src.distortion;
  if (src.channelMix) f.channelMix = src.channelMix;
  if (src.lowPass) f.lowPass = src.lowPass;
  f._activeFilter = mode;
  await safeUpdateFilters(player, client, "filter-apply");
  return { replaced: prev && prev !== mode ? prev : null };
}

// Toggle semantics for legacy single-filter commands.
async function toggleMode(player, mode, client) {
  if (getActive(player) === mode) {
    await resetFilterState(player, client);
    return { action: "off" };
  }
  const r = await applyMode(player, mode, client);
  return { action: "on", ...r };
}

async function clearAll(player, { resetVolume = false, client = null } = {}) {
  await resetFilterState(player, client);
  if (resetVolume && typeof player.setVolume === "function") {
    if (client) {
      await setVolumeWithFailover(client, player, 100).catch(() => {});
    } else {
      try { await player.setVolume(100); } catch {}
    }
  }
}

module.exports = { FILTERS, getActive, applyMode, toggleMode, clearAll, resetFilterState };
