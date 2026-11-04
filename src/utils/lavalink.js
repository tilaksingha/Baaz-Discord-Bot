// Baaz ™ Lavalink helpers — single place for node picking + network-error mapping.
// The raw Riffy error `There was an Error while Making Node Request ... PATCH
// https://lava-v4...` is a fetch-level failure to the Lavalink host
// (flaky public node / rate-limit / firewall). It is NOT a code bug, but it
// must be caught and shown as a friendly retry message, never a raw stack.

function isNodeNetworkError(err) {
  const msg = String(err?.message || err || "");
  return msg.includes("Making Node Request") || msg.includes("loadtracks?identifier=");
}

function friendlyLavalinkError(err, fallback = "Lavalink node is temporarily unreachable. Please try again in a moment.") {
  if (isNodeNetworkError(err)) return fallback;
  if (err?.message && err.message.includes("No nodes are online")) {
    return "Lavalink node is temporarily unavailable. Please try again in a moment.";
  }
  return null;
}

// Prefer Riffy's health-aware pick, fall back to first connected node.
function pickNode(client) {
  try {
    const best = client.manager?.bestNode;
    if (best?.connected !== false && best) return best;
  } catch {}
  try {
    const least = client.manager?.leastUsedNodes?.[0];
    if (least) return least;
  } catch {}
  return client.manager?.nodeMap?.values().next().value || null;
}

async function isPremiumGuild(guildId) {
  try {
    const PremiumGuildSchema = require("../models/PremiumGuildSchema.js");
    const data = await PremiumGuildSchema.findOne({ Guild: guildId }).catch(() => null);
    if (!data) return false;
    if (!data.Permanent && Date.now() > data.Expire) {
      await PremiumGuildSchema.deleteOne({ Guild: guildId }).catch(() => {});
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

// Spotify playlist caps: 2000 tracks for premium guilds, 100 otherwise.
const SPOTIFY_PLAYLIST_CAP_PREMIUM = 2000;
const SPOTIFY_PLAYLIST_CAP_FREE = 100;

async function capSpotifyPlaylist(client, guildId, tracks, isSpotifyPlaylist) {
  if (!isSpotifyPlaylist || !Array.isArray(tracks)) return { tracks, capped: false, limit: 0, total: tracks?.length || 0 };
  const premium = await isPremiumGuild(guildId);
  const limit = premium ? SPOTIFY_PLAYLIST_CAP_PREMIUM : SPOTIFY_PLAYLIST_CAP_FREE;
  if (tracks.length <= limit) return { tracks, capped: false, limit, total: tracks.length, premium };
  return { tracks: tracks.slice(0, limit), capped: true, limit, total: tracks.length, premium };
}

function isSpotifyTrack(track) {
  const info = track?.info || track || {};
  if (String(info.sourceName || "").toLowerCase() === "spotify") return true;
  if (/spotify\.com/i.test(String(info.uri || ""))) return true;
  return false;
}

// One-line node failure summary WITHOUT the full session URL / query string
// (raw Riffy messages embed `PATCH https://host/.../sessions/xxx` and the
// entire `loadtracks?identifier=` query, which spams logs).
function shortNodeError(err) {
  const msg = String(err?.message || err || "unknown error");
  const m = msg.match(/(GET|POST|PATCH|DELETE)\s+https?:\/\/([^/\s?]+)/i);
  if (m) return `${m[1]} ${m[2]} unreachable`;
  if (msg.includes("Making Node Request")) return "Lavalink node unreachable";
  return msg.split("\n")[0].slice(0, 160);
}

// ---- Node REST-health tracking ----
// Riffy considers a node usable while its WS is connected, but REST
// (PATCH/GET/DELETE) can fail independently on flaky public providers.
// Every network failure stamps the node; picks and pre-flights route away
// from stamped nodes until the stamp expires.
const nodeFailures = new Map(); // key -> timestamp ms
const SUSPECT_MS = 2 * 60 * 1000;

// ---- Connection recovery mutex ----
// Prevents concurrent ensurePlayerConnection calls for the same guild
// from creating duplicate connections or conflicting operations.
const connectionRecoveryLocks = new Map(); // guildId -> Promise<void>

function acquireConnectionLock(guildId) {
  const existing = connectionRecoveryLocks.get(guildId);
  if (existing) return existing;
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  connectionRecoveryLocks.set(guildId, promise);
  // Store resolver separately to allow explicit release
  promise._resolve = resolve;
  return promise;
}

function releaseConnectionLock(guildId) {
  const promise = connectionRecoveryLocks.get(guildId);
  if (promise && promise._resolve) {
    promise._resolve();
    connectionRecoveryLocks.delete(guildId);
  }
}

function nodeKey(node) {
  if (!node) return "?";
  return String(node.name || `${node.host}:${node.port}`);
}

function noteNodeFailure(node) {
  if (!node) return;
  nodeFailures.set(nodeKey(node), Date.now());
  if (nodeFailures.size > 20) {
    const cutoff = Date.now() - SUSPECT_MS;
    for (const [k, ts] of nodeFailures) if (ts < cutoff) nodeFailures.delete(k);
  }
}

function isNodeSuspect(node) {
  if (!node) return false;
  const ts = nodeFailures.get(nodeKey(node));
  return !!ts && Date.now() - ts < SUSPECT_MS;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function conDebug(msg, meta) {
  try { require("../console/designerConsole").debug("LAVALINK", msg, meta); } catch {}
}

// Ordered candidate nodes: healthy best-first, then the rest (deduped).
// Recently-failed (suspect) nodes sink to the end so traffic routes away
// from a flapping provider until its stamp expires.
function getCandidateNodes(client, preferred) {
  const out = [];
  const seen = new Set();
  const push = (n) => {
    if (!n) return;
    const key = n.name || `${n.host}:${n.port}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(n);
  };
  // A suspect preferred node does NOT jump the queue — it rejoins at the
  // last-resort pass below, so one dead pick can't poison every call.
  if (preferred && !isNodeSuspect(preferred)) push(preferred);
  try {
    const best = client.manager?.bestNode;
    if (best && best.connected !== false && !isNodeSuspect(best)) push(best);
  } catch {}
  try {
    for (const n of client.manager?.leastUsedNodes || []) {
      if (!isNodeSuspect(n)) push(n);
    }
  } catch {}
  try {
    for (const n of client.manager?.nodeMap?.values() || []) {
      if (n.connected !== false && !isNodeSuspect(n)) push(n);
    }
  } catch {}
  // Last resort: suspect-but-connected nodes (better than nothing).
  try {
    for (const n of client.manager?.nodeMap?.values() || []) {
      if (n.connected !== false) push(n);
    }
  } catch {}
  return out;
}

// Resolve with failover: try each connected node in order, return the first
// success. Without this, one dead provider (e.g. ajieblogs timing out)
// fails the whole command even while Serenetia is healthy.
async function resolveWithFallback(client, { query, source, requester, preferredNode, label }) {
  const nodes = getCandidateNodes(client, preferredNode || pickNode(client));
  if (!nodes.length) throw new Error("No Lavalink nodes are currently available.");
  let lastErr = null;
  for (const node of nodes) {
    try {
      const opts = { query, requester, node };
      if (source) opts.source = source;
      return await client.manager.resolve(opts);
    } catch (err) {
      lastErr = err;
      noteNodeFailure(node);
      conDebug(`${label || "resolve"} failed on ${nodeKey(node)} — trying next node`, shortNodeError(err));
    }
  }
  const friendly = friendlyLavalinkError(lastErr);
  throw new Error(friendly || lastErr?.message || "Lavalink resolve failed on all nodes.");
}

// Pick the best YouTube equivalent for a Spotify track from search results.
// Scoring: exact author (or "<author> - Topic" auto-generated channel) +
// title match + duration within 10s. Falls back to first result.
function pickYouTubeEquivalent(tracks, title, author, length) {
  if (!tracks?.length) return null;
  const t = String(title || "").toLowerCase().trim();
  const a = String(author || "").toLowerCase().trim();
  let best = null, bestScore = -1;
  for (const tr of tracks) {
    const cA = String(tr.info?.author || "").toLowerCase().trim();
    const cT = String(tr.info?.title || "").toLowerCase().trim();
    let s = 0;
    if (a && (cA === a || cA === `${a} - topic`)) s += 3;
    else if (a && cA && (cA.includes(a) || a.includes(cA))) s += 1;
    if (t && cT === t) s += 3;
    else if (t && cT && (cT.includes(t) || t.includes(cT))) s += 1;
    const len = tr.info?.length;
    if (length && len && Math.abs(len - length) <= 10000) s += 2;
    if (s > bestScore) { bestScore = s; best = tr; }
  }
  return bestScore > 0 ? best : tracks[0];
}

// Spotify autoplay with YouTube-mix quality.
//
// Why: YouTube autoplay is great because Lavalink resolves YouTube's own
// `watch?v=&list=RD` recommendation mix. Spotify IDs are meaningless to that
// endpoint, so Spotify previously got plain text-search results (bad).
// This mirrors the YouTube path: Spotify → best YouTube equivalent →
// YouTube RD mix → related tracks. Falls back to text-search results if
// either step fails. Returns { res, ytId } or null.
async function resolveSpotifyAutoplayTracks(client, preferredNode, spotifyTrack, requester) {
  const title = (spotifyTrack.info?.title || "").trim();
  const author = (spotifyTrack.info?.author || "").trim();
  const length = spotifyTrack.info?.length || 0;
  if (!title) return null;
  const uniq = (arr) => arr.filter((q, i) => q && q.length > 2 && arr.indexOf(q) === i);

  // 1. Find the YouTube equivalent of this Spotify track.
  let ytId = null;
  let fallbackRes = null;
  for (const q of uniq([`${author} - ${title}`.trim(), `${title} ${author}`.trim(), `${title}`.trim()])) {
    try {
      const res = await resolveWithFallback(client, { query: q, source: "ytmsearch", requester, preferredNode, label: "autoplay-sp-eq" });
      if (res?.tracks?.length) {
        if (!fallbackRes) fallbackRes = res;
        const pick = pickYouTubeEquivalent(res.tracks, title, author, length);
        if (pick?.info?.identifier) { ytId = pick.info.identifier; break; }
      }
    } catch (err) {
      try {
        const con = require("../console/designerConsole");
        con.debug("LAVALINK", "autoplay-sp-eq query failed, trying next", shortNodeError(err));
      } catch {}
    }
  }
  if (!ytId) return fallbackRes ? { res: fallbackRes, ytId: null } : null;

  // 2. Same RD mix algorithm as YouTube autoplay — related tracks, not search hits.
  try {
    const mix = await resolveWithFallback(client, {
      query: `https://www.youtube.com/watch?v=${ytId}&list=RD${ytId}`,
      source: "ytmsearch", requester, preferredNode, label: "autoplay-sp-mix",
    });
    if (mix?.tracks?.length) return { res: mix, ytId };
  } catch (err) {
    try {
      const con = require("../console/designerConsole");
      con.debug("LAVALINK", "autoplay-sp-mix failed, using search results", shortNodeError(err));
    } catch {}
  }
  return fallbackRes ? { res: fallbackRes, ytId } : null;
}

// ---- Player migration (playback failover) ----
// Riffy's play()/setVolume()/pause()/destroy() fire REST without awaiting,
// so a dead node kills music as an unhandled rejection with no retry.
// These helpers move the live player across nodes until sound succeeds:
//
//   play   → pre-flight off suspect nodes → play → verify Lavalink has the
//            track → migrate (moveTo re-sends current track) on any miss.
//   volume → set → reachability check → migrate + re-set on failure.
// Repeat-until-success across every connected node; friendly error only
// when ALL nodes fail.

async function migratePlayer(client, player, label = "migrate") {
  const from = player?.node;
  const fromKey = nodeKey(from);
  // Match by key too: bestNode/nodeMap can hold distinct objects for the same host.
  const candidates = getCandidateNodes(client).filter((n) => n && n !== from && nodeKey(n) !== fromKey && n.connected !== false);
  if (!candidates.length) {
    throw new Error("Lavalink node is temporarily unreachable. Please try again in a moment.");
  }
  let lastErr = null;
  for (const target of candidates) {
    try {
      await player.moveTo(target);
      noteNodeFailure(from);
      conDebug(`${label}: player ${player.guildId} moved ${nodeKey(from)} → ${nodeKey(target)}`);
      return target;
    } catch (err) {
      lastErr = err;
      if (isNodeNetworkError(err)) {
        // Half-dead old node: its destroy step aborts the move. Skip the
        // destroy by flipping its connected flag for the duration of the
        // call (restored after — WS events own the real value).
        try {
          const flag = from.connected;
          from.connected = false;
          try {
            await player.moveTo(target);
          } finally {
            from.connected = flag;
          }
          noteNodeFailure(from);
          conDebug(`${label}: player ${player.guildId} force-moved ${nodeKey(from)} → ${nodeKey(target)}`);
          return target;
        } catch (err2) {
          lastErr = err2;
          noteNodeFailure(target);
          conDebug(`${label}: move to ${nodeKey(target)} failed`, shortNodeError(err2));
        }
      } else {
        conDebug(`${label}: move to ${nodeKey(target)} refused`, shortNodeError(err));
      }
    }
  }
  const friendly = friendlyLavalinkError(lastErr);
  throw new Error(friendly || "Lavalink node is temporarily unreachable. Please try again in a moment.");
}

// Confirm Lavalink actually holds our track (play()'s PATCH is fire-and-forget).
// Returns true = confirmed, false = confirmed absent, null = probe failed
// (network/session error — we cannot tell, so callers must not churn).
async function verifyPlaying(player) {
  try {
    const list = await player.node.rest.getPlayers();
    const st = Array.isArray(list) ? list.find((p) => String(p.guildId || p.guild_id) === String(player.guildId)) : null;
    return !!(st?.track?.encoded);
  } catch (err) {
    noteNodeFailure(player.node);
    conDebug("play-verify probe failed", shortNodeError(err));
    return null;
  }
}

// ---- Voice-link recovery ----
// Riffy mirrors Lavalink's `state.connected` onto player.connected. It flips to
// false whenever the Discord voice socket dies (shard resume, region change,
// node reconnect/session loss) — after which play() throws "Player connection
// is not initiated", and the only historic fix was a manual disconnect/rejoin.
// These helpers re-send the gateway voice state (op 4) and wait for a FRESH
// Lavalink playerUpdate confirming the link, instead of recreating the player
// (which would drop the queue). Bounded retries only — never an endless loop.

const CONNECTION_TIMEOUT_MS = 15000;
const HEAL_COOLDOWN_MS = 30000;
const HEAL_MAX_ATTEMPTS = 3;

// Really lost (not just "we asked Discord to join a moment ago").
function isConnectionLost(player) {
  if (!player || !player.connection) return true; // destroyed / never created
  if (player.connected !== true) return true;
  if (player.connection.establishing) return true;
  if (player.connection.isReady === false) return true;
  return false;
}

// Resolve ONLY on a new playerUpdate that confirms connected=true (the
// self-listener updates player.connected before our listener runs). A stale
// credentials object alone must never count as "recovered".
function waitForVoiceConfirm(player, timeoutMs = CONNECTION_TIMEOUT_MS) {
  return new Promise((resolve) => {
    let settled = false;
    let timer = null;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { player.removeListener("playerUpdate", onUpdate); } catch {}
      resolve(ok);
    };
    const onUpdate = () => {
      if (player.connected === true && !player.connection?.establishing) finish(true);
    };
    timer = setTimeout(() => finish(false), Math.max(1000, timeoutMs));
    try { player.on("playerUpdate", onUpdate); } catch { finish(false); }
  });
}

async function ensurePlayerConnection(client, player, { attempts = HEAL_MAX_ATTEMPTS, timeoutMs = CONNECTION_TIMEOUT_MS, force = false, label = "voice-reconnect" } = {}) {
  if (!player) throw new Error("There's no active player in this server.");
  if (!player.connection) throw new Error("The music player was reset — please run the play command again.");
  if (!force && !isConnectionLost(player)) return true;

  const voiceChannel = player.voiceChannel || player.connection.voiceChannel;
  if (!voiceChannel) throw new Error("I'm not connected to a voice channel.");

  // Acquire mutex to prevent concurrent recovery for the same guild
  const lock = acquireConnectionLock(player.guildId);
  try {
    // If another recovery already succeeded while we waited for the lock,
    // check again before proceeding.
    if (!force && !isConnectionLost(player)) return true;

    let lastErr = null;
    for (let i = 1; i <= attempts; i++) {
    try {
      player.connect({
        guildId: player.guildId,
        voiceChannel,
        deaf: player.deaf ?? true,
        mute: player.mute ?? false,
      });
      conDebug(`${label}: re-sent voice state for ${player.guildId} (attempt ${i}/${attempts})`);
      if (await waitForVoiceConfirm(player, timeoutMs)) {
        // Riffy pauses on socket close; resume so the queue keeps flowing.
        try { if (player.paused) await player.pause(false); } catch {}
        return true;
      }
      conDebug(`${label}: no voice confirmation for ${player.guildId} (attempt ${i}/${attempts})`);
    } catch (err) {
      lastErr = err;
      conDebug(`${label}: voice re-send failed — ${shortNodeError(err)}`);
    }
    await sleep(1000 * i);
  }
  const friendly = friendlyLavalinkError(lastErr);
  throw new Error(friendly || "Could not re-establish the voice connection. Please try again in a moment.");
} finally {
  releaseConnectionLock(player.guildId);
}
}

// Re-issue the current track (or next queued track) on the player's node.
// Used after a failed verify when migration was not possible/effective.
async function reissuePlayback(player) {
  try {
    if (player.current?.track) {
      await player.node.rest.updatePlayer({ guildId: player.guildId, data: { track: { encoded: player.current.track } } });
      return true;
    }
    if (player.queue?.length) {
      await player.play();
      return true;
    }
  } catch (err) {
    noteNodeFailure(player.node);
    conDebug("reissuePlayback failed", shortNodeError(err));
  }
  return false;
}

// Decide whether a freshly-queued track should (re)start playback.
// Local `playing` can be stale: if the Lavalink session died mid-track no
// trackEnd ever fires, so `playing` stays true forever and every later play
// only queues while the command still reports success. We trust local state
// only when the voice link is healthy and Lavalink still holds a track.
async function shouldStartPlayback(player) {
  if (!player) return false;
  if (player.paused) return false;
  if (isConnectionLost(player)) return true; // link gone → rebuild + play
  if (!player.playing) return true;
  const state = await verifyPlaying(player);
  return state === false; // confirmed nothing playing server-side
}

async function playWithFailover(client, player) {
  if (!player) throw new Error("There's no active player in this server.");
  if (!player.connection) throw new Error("The music player was reset — please run the play command again.");
  // Riffy's internal play() throws "Queue is empty" — guard before we touch it.
  if (!player.queue || player.queue.length === 0) {
    throw new Error("There are no tracks queued to play.");
  }

  // 1. Rebuild a lost voice link BEFORE play(): play() throws when Riffy
  //    reports connected=false, and a stale link silently swallows the PATCH.
  if (isConnectionLost(player)) {
    await ensurePlayerConnection(client, player, { label: "pre-play" });
  }

  // 2. Move off a recently-failed node first (play()'s PATCH is fire-and-forget).
  if (player.node && isNodeSuspect(player.node)) {
    await migratePlayer(client, player, "pre-play").catch(() => {});
  }

  await player.play();
  const len = player.current?.info?.length || 0;
  if (len && len < 8000) return; // too short to verify reliably

  await sleep(1200);
  let state = await verifyPlaying(player);
  if (state === true) return;
  // Probe failed but the voice link looks alive — don't churn the queue.
  if (state === null && !isConnectionLost(player)) return;

  // 3. Try a healthier node (moveTo re-sends the current track at its position).
  try {
    await migratePlayer(client, player, "play-verify");
  } catch (err) {
    conDebug("play-verify migrate failed", shortNodeError(err));
  }
  await sleep(800);
  state = await verifyPlaying(player);
  if (state === true) return;

  // 4. Node move didn't help — rebuild the voice link, then re-issue playback.
  try {
    await ensurePlayerConnection(client, player, { force: true, label: "play-verify" });
  } catch (err) {
    conDebug("play-verify voice rebuild failed", shortNodeError(err));
  }
  await reissuePlayback(player);
  await sleep(1200);
  state = await verifyPlaying(player);
  if (state === true) return;

  // Never report success we cannot back with an actual Lavalink track.
  throw new Error("Playback did not start (Lavalink reported no active track). Please try again in a moment.");
}

// Live volume: Riffy keeps player.volume current via setVolume(), while
// player.options.volume is frozen at creation — always read the live one.
function getVolume(player) {
  const v = Number(player?.volume);
  return Number.isFinite(v) && v > 0 ? v : 100;
}

async function setVolumeWithFailover(client, player, volume) {
  player.setVolume(volume); // throws synchronously on bad range
  // Keep every reader in sync: Riffy maintains player.volume, but Baaz code
  // historically read player.options.volume (frozen at creation) — sync both.
  try { if (player.options) player.options.volume = volume; } catch {}
  await sleep(700);
  try {
    await player.node.rest.getPlayers(); // reachability probe (same-node ordering assumed after gap)
    return;
  } catch (err) {
    if (!isNodeNetworkError(err)) return;
    noteNodeFailure(player.node);
    await migratePlayer(client, player, "volume");
    player.setVolume(volume);
  }
}

// ---- Spotify → YouTube conversion (Olympus-style fallback) ----
// When the Spotify plugin path fails (spsearch resolve empty/throws, or a
// Spotify stream dies mid-play), convert via Spotify Web API metadata +
// YouTube search — same "title by author" approach as Olympus
// handle_spotify_link, but picking the best match (pickYouTubeEquivalent)
// instead of blindly taking result [0].
// Creds: bot config only (SPOTI_ID / SPOTI_SECRET from .env). No hardcoded fallback.
function spotifyCreds(client) {
  const id = client?.config?.spotiId;
  const secret = client?.config?.spotiSecret;
  return { id, secret };
}

let spotifyTokenCache = { token: null, exp: 0 };

async function spotifyToken(client) {
  if (spotifyTokenCache.token && Date.now() < spotifyTokenCache.exp) return spotifyTokenCache.token;
  const { id, secret } = spotifyCreds(client);
  if (!id || !secret) throw new Error("Spotify API credentials are not configured.");
  const fetch = require("node-fetch");
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: "Basic " + Buffer.from(`${id}:${secret}`).toString("base64"),
    },
    body: "grant_type=client_credentials",
  });
  const data = await res.json().catch(() => ({}));
  if (!data.access_token) throw new Error("Spotify token request failed.");
  spotifyTokenCache = { token: data.access_token, exp: Date.now() + (data.expires_in || 3600) * 1000 - 60000 };
  return spotifyTokenCache.token;
}

async function spotifyGet(client, path) {
  const token = await spotifyToken(client);
  const fetch = require("node-fetch");
  const res = await fetch(`https://api.spotify.com/v1/${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) {
    spotifyTokenCache = { token: null, exp: 0 }; // retry once with fresh token
    return spotifyGet(client, path);
  }
  if (!res.ok) throw new Error(`Spotify API error (${res.status}).`);
  return res.json();
}

const spotifyTrackId = (url) => (String(url).match(/spotify\.com\/(?:intl-[a-z-]+\/)?track\/([A-Za-z0-9]+)/i) || [])[1] || null;
const spotifyPlaylistId = (url) => (String(url).match(/spotify\.com\/(?:intl-[a-z-]+\/)?playlist\/([A-Za-z0-9]+)/i) || [])[1] || null;
const spotifyAlbumId = (url) => (String(url).match(/spotify\.com\/(?:intl-[a-z-]+\/)?album\/([A-Za-z0-9]+)/i) || [])[1] || null;

const artistsLine = (artists) => (artists || []).map((a) => a?.name).filter(Boolean).join(", ");

// Single Spotify track URL → best YouTube equivalent track (Olympus query
// format `"Title by Artists"`, best-match pick instead of result[0]).
async function convertSpotifyTrack(client, preferredNode, spotifyUrl, requester) {
  const id = spotifyTrackId(spotifyUrl);
  if (!id) return null;
  const meta = await spotifyGet(client, `tracks/${id}`);
  const title = meta?.name || "";
  const artists = artistsLine(meta?.artists);
  if (!title) return null;
  const length = meta?.duration_ms || 0;
  const res = await resolveWithFallback(client, {
    query: `${title} by ${artists}`.trim(),
    source: "ytmsearch", requester, preferredNode, label: "spotify-convert",
  });
  const pick = pickYouTubeEquivalent(res?.tracks, title, artists.split(",")[0] || "", length);
  if (!pick) return null;
  pick.userData = { ...(pick.userData || {}), convertedFromSpotify: id };
  return { track: pick, title, artists, name: meta?.name || title };
}

// Spotify playlist/album URL → per-item YouTube equivalents (Olympus
// `"Title Artists"` per-item format). Conversions capped: each needs its own
// YouTube search, so at most CONVERT_CAP tracks convert (documented note).
const SPOTIFY_CONVERT_CAP = 100;

async function convertSpotifyCollection(client, preferredNode, spotifyUrl, requester, maxItems) {
  const pid = spotifyPlaylistId(spotifyUrl);
  const aid = !pid && spotifyAlbumId(spotifyUrl);
  if (!pid && !aid) return null;
  const kind = pid ? "playlist" : "album";
  const id = pid || aid;
  const cap = Math.min(maxItems || SPOTIFY_CONVERT_CAP, SPOTIFY_CONVERT_CAP);

  let name = "Spotify Collection";
  const items = [];
  if (kind === "playlist") {
    const head = await spotifyGet(client, `playlists/${id}?fields=name,tracks.total`);
    name = head?.name || name;
    const total = Math.min(head?.tracks?.total || 0, maxItems || SPOTIFY_CONVERT_CAP);
    for (let offset = 0; offset < total; offset += 100) {
      const page = await spotifyGet(client, `playlists/${id}/tracks?limit=100&offset=${offset}&fields=items(track(name,artists(name)))`);
      for (const it of page?.items || []) {
        if (!it?.track?.name) continue;
        items.push({ title: it.track.name, artists: artistsLine(it.track.artists), length: it.track.duration_ms || 0, sid: (it.track.id || "") });
        if (items.length >= total) break;
      }
    }
  } else {
    const head = await spotifyGet(client, `albums/${id}?fields=name,tracks.total`);
    name = head?.name || name;
    const total = Math.min(head?.tracks?.total || 0, maxItems || SPOTIFY_CONVERT_CAP);
    for (let offset = 0; offset < total; offset += 50) {
      const page = await spotifyGet(client, `albums/${id}/tracks?limit=50&offset=${offset}`);
      for (const t of page?.items || []) {
        if (!t?.name) continue;
        items.push({ title: t.name, artists: artistsLine(t.artists), length: t.duration_ms || 0, sid: t.id || "" });
        if (items.length >= total) break;
      }
    }
  }

  const convertible = items.slice(0, cap);
  const tracks = [];
  for (const it of convertible) {
    try {
      const res = await resolveWithFallback(client, {
        query: `${it.title} ${it.artists}`.trim(),
        source: "ytmsearch", requester, preferredNode, label: "spotify-convert",
      });
      const pick = pickYouTubeEquivalent(res?.tracks, it.title, (it.artists.split(",")[0] || ""), it.length);
      if (pick) {
        pick.userData = { ...(pick.userData || {}), convertedFromSpotify: it.sid };
        tracks.push(pick);
      }
    } catch {
      // per-item miss — skip, keep converting the rest (Olympus parity: count successes)
    }
  }
  if (!tracks.length) return null;
  return { tracks, name, kind, converted: true, total: items.length, convertedCount: tracks.length };
}

module.exports = {
  isNodeNetworkError,
  friendlyLavalinkError,
  shortNodeError,
  pickNode,
  getCandidateNodes,
  resolveWithFallback,
  pickYouTubeEquivalent,
  resolveSpotifyAutoplayTracks,
  isPremiumGuild,
  capSpotifyPlaylist,
  isSpotifyTrack,
  noteNodeFailure,
  isNodeSuspect,
  migratePlayer,
  playWithFailover,
  verifyPlaying,
  isConnectionLost,
  shouldStartPlayback,
  ensurePlayerConnection,
  reissuePlayback,
  CONNECTION_TIMEOUT_MS,
  HEAL_COOLDOWN_MS,
  HEAL_MAX_ATTEMPTS,
  getVolume,
  setVolumeWithFailover,
  spotifyTrackId,
  spotifyPlaylistId,
  spotifyAlbumId,
  convertSpotifyTrack,
  convertSpotifyCollection,
  SPOTIFY_CONVERT_CAP,
  SPOTIFY_PLAYLIST_CAP_PREMIUM,
  SPOTIFY_PLAYLIST_CAP_FREE,
  // Test-only exports for verifying mutex and node failure tracking
  _testOnly: {
    nodeFailures,
    connectionRecoveryLocks,
    acquireConnectionLock,
    releaseConnectionLock,
    nodeKey,
  },
};
