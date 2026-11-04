// Baaz ™ shared playback controls — single source of truth for pause /
// resume / skip / back / replay / stop-current across prefix, noprefix,
// slash, now-playing buttons and setup-panel buttons.
//
// WHY: Riffy's pause()/stop()/seek() fire Lavalink REST WITHOUT awaiting and
// set local flags immediately. Every caller therefore showed "success" from
// LOCAL state even when the PATCH died on a dead node (music kept playing,
// flags diverged, next toggle did the opposite). These helpers instead:
//   1. resync local paused/playing from Lavalink before deciding,
//   2. send REST awaited, with migrate+retry across nodes on failure,
//   3. sync local flags + success text ONLY after confirmation.
// Callers must treat a throw as "not done" (friendly message, no fake success).

const {
  noteNodeFailure,
  isNodeNetworkError,
  migratePlayer,
  shortNodeError,
  playWithFailover,
  ensurePlayerConnection,
  isConnectionLost,
  reissuePlayback,
} = require("./lavalink.js");

function friendly() {
  return new Error("Lavalink node is temporarily unreachable. Please try again in a moment.");
}

// Best-effort: pull server-side paused/playing/position into local flags.
// Silent on failure (keeps local state rather than guessing).
async function resyncPlaybackState(player) {
  try {
    const list = await player.node.rest.getPlayers();
    const st = Array.isArray(list)
      ? list.find((p) => String(p.guildId || p.guild_id) === String(player.guildId))
      : null;
    if (!st) return false;
    if (typeof st.paused === "boolean") player.paused = st.paused;
    if (st.track) {
      player.playing = true;
      if (typeof st.track.position === "number") player.position = st.track.position;
    } else if (!player.queue?.length) {
      player.playing = false;
    }
    return true;
  } catch {
    return false;
  }
}

async function restUpdate(client, player, data, label) {
  try {
    await player.node.rest.updatePlayer({ guildId: player.guildId, data });
  } catch (err) {
    if (!isNodeNetworkError(err)) throw err;
    noteNodeFailure(player.node);
    if (!client) throw friendly();
    await migratePlayer(client, player, label);
    try {
      await player.node.rest.updatePlayer({ guildId: player.guildId, data });
    } catch (err2) {
      noteNodeFailure(player.node);
      throw friendly();
    }
  }
}

// Pause (true) or resume (false). Local flags sync only after confirmation.
async function setPaused(client, player, paused) {
  await resyncPlaybackState(player);
  if (!!player.paused === !!paused) return player.paused; // already there (server-verified)
  await restUpdate(client, player, { paused }, paused ? "pause" : "resume");
  player.paused = paused;
  return paused;
}

// Toggle from SERVER state (never from a possibly-diverged local flag).
async function togglePaused(client, player) {
  await resyncPlaybackState(player);
  return setPaused(client, player, !player.paused);
}

// End the current track (skip/stop core). Local flags mirror Riffy stop().
async function stopCurrent(client, player) {
  await restUpdate(client, player, { track: { encoded: null } }, "stop");
  player.position = 0;
  player.playing = false;
  player.paused = false;
}

// Skip N tracks (1 = current). Queue.remove(i) drops ONE track, so splice.
async function skipTracks(client, player, amount = 1) {
  const n = Math.max(1, Math.min(amount || 1, (player.queue?.length || 0) + 1));
  if (n > 1 && player.queue?.length) player.queue.splice(0, n - 1);
  await stopCurrent(client, player);
  return n;
}

// Previous track: Riffy play() takes NO args (back used to play NEXT!).
// Unshift canonical Riffy `previous` to the queue front, then failover-play.
async function playPrevious(client, player) {
  const prev = player.previous;
  if (!prev) throw new Error("There is no previous song to play!");
  await resyncPlaybackState(player);
  player.queue.unshift(prev);
  await playWithFailover(client, player);
  return prev;
}

// Restart current track from 0 (replay core).
async function seekTo(client, player, position) {
  if (!player.current) throw new Error("There's no song currently playing.");
  await restUpdate(client, player, { position }, "seek");
  player.position = position;
}

// ---- Force-play / voice-move (rejoin, forcejoin, forceplay) ----

// Wait until the player's `current` becomes the expected track AND it is
// actually playing. forceplay interrupts the current track and lets Riffy's
// own trackEnd handler auto-advance to the queue front, so it must not call
// play() a second time — it waits for that advance here instead.
function waitForTrackStart(player, { expectedId = null, timeoutMs = 8000 } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    let timer = null;
    let poll = null;
    const currentId = () => player.current?.info?.identifier || player.current?.info?.uri || null;
    const matches = () =>
      !!player.current && (!expectedId || currentId() === expectedId) && !!player.playing;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearInterval(poll);
      try { player.removeListener("trackStart", onStart); } catch {}
      resolve(ok);
    };
    const onStart = () => { if (matches()) finish(true); };
    timer = setTimeout(() => finish(matches()), Math.max(1000, timeoutMs));
    poll = setInterval(() => { if (matches()) finish(true); }, 200);
    try { player.on("trackStart", onStart); } catch { finish(false); }
  });
}

// Move (or re-attach) the bot to a voice channel WITHOUT dropping the queue.
// `force` re-sends the gateway voice state (op 4) even when Riffy still thinks
// it is connected — the only in-place fix for a dead Lavalink voice link.
async function switchVoiceChannel(client, player, voiceChannelId, label = "move") {
  if (!player) throw new Error("There's no active player in this server.");
  if (!player.connection) throw new Error("The music player was reset — please run the play command again.");
  if (!voiceChannelId) throw new Error("No voice channel was provided.");
  player.voiceChannel = voiceChannelId;
  await ensurePlayerConnection(client, player, { force: true, label });
  return true;
}

// Force-play track(s) NOW, ahead of the queue, without disturbing the rest:
//   A playing, queue [B, C, D]  ->  X playing, queue [B, C, D]
// Validates nothing itself — the caller resolves/validates the track first.
async function forcePlay(client, player, tracks) {
  if (!player) throw new Error("There's no active player in this server.");
  const list = (Array.isArray(tracks) ? tracks : [tracks]).filter(Boolean);
  if (!list.length) throw new Error("There are no tracks to force play.");
  if (!player.queue) throw new Error("The music player has no queue.");

  // Insert at the FRONT (reverse so the given order is preserved).
  for (let i = list.length - 1; i >= 0; i--) player.queue.unshift(list[i]);

  const firstId = list[0].info?.identifier || list[0].info?.uri || null;
  const curId = player.current?.info?.identifier || player.current?.info?.uri || null;
  const somethingPlaying = !!curId && !player.paused && !!player.playing;

  // Nothing to interrupt: behave like a normal failover play.
  if (!somethingPlaying) {
    if (player.paused) { try { await setPaused(client, player, false); } catch {} }
    return playWithFailover(client, player);
  }

  // A stale `playing` flag can survive a dead voice link; rebuild it first so
  // Riffy's auto-advance play() does not throw mid-interrupt.
  if (isConnectionLost(player)) {
    await ensurePlayerConnection(client, player, { force: true, label: "forceplay" }).catch(() => {});
  }

  // Interrupt the current track. Riffy's own trackEnd handler auto-advances to
  // the queue front (our track), so we must NOT call play() a second time here.
  await stopCurrent(client, player);
  const ok = await waitForTrackStart(player, { expectedId: firstId, timeoutMs: 8000 });
  if (ok) return player.current;

  // Auto-advance was never confirmed. If Riffy already moved our track into
  // `current`, re-issue it in place; otherwise failover-play the queue front.
  const nowId = player.current?.info?.identifier || player.current?.info?.uri || null;
  if (firstId && nowId && nowId === firstId) {
    if (isConnectionLost(player)) {
      await ensurePlayerConnection(client, player, { force: true, label: "forceplay" }).catch(() => {});
    }
    await reissuePlayback(player);
    return player.current;
  }
  return playWithFailover(client, player);
}

module.exports = {
  resyncPlaybackState,
  setPaused,
  togglePaused,
  stopCurrent,
  skipTracks,
  playPrevious,
  seekTo,
  waitForTrackStart,
  switchVoiceChannel,
  forcePlay,
  shortNodeError,
};
