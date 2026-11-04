const showDesignerConsole = require("../console/designerConsole");
const con = showDesignerConsole;
const { ActivityType } = require("discord.js");
const wait = require("wait");
const { AutoPoster } = require("topgg-autoposter");
const { getInfo } = require("discord-hybrid-sharding");

const ms = (t0) => `${Date.now() - t0} ms`;

module.exports = async (client) => {
  client.on("clientReady", async () => {
    const bootMs = globalThis.__BAAZ_BOOT_MS || Date.now();
    con.debug("GW", `legacy 'ready' listeners: ${client.listenerCount("ready")}`);
    try {
      for (const fn of client.listeners("ready")) {
        con.debug("GW", `ready-listener: name=${fn.name || "?"} src=${(fn.toString() || "").slice(0, 120).replace(/\s+/g, " ")}`);
      }
    } catch {}

    // ---------- DISCORD GATEWAY [4/5] ----------
    con.section("DISCORD GATEWAY", `cluster boot`);
    try {
      con.info("GATEWAY", `${client.user.username} (${client.user.id}) • Node.js ${process.version}`);
    } catch (e) {}
    con.phase(4, 5, "GATEWAY", `${client.user.username} • ${client.guilds.cache.size} guilds`);

    // Top.gg autoposter — optional integration (missing key is not a failure)
    try {
      if (client.config.topgg_Api) {
        const poster = AutoPoster(client.config.topgg_Api, client);
        poster.on("posted", (stats) => {
          con.ok("TOPGG", "stats posted", `servers ${stats.serverCount}`);
        });
        con.ok("TOPGG", "autoposter armed");
      } else {
        con.warn("TOPGG", "API key not configured — autoposter skipped (optional)");
      }
    } catch (error) {
      con.error("TOPGG", `autoposter failed — ${con.shortError(error)}`);
    }

    // ---------- SERVICES [5/5]: MUSIC INFRASTRUCTURE ----------
    con.section("MUSIC INFRASTRUCTURE");
    let tMusic = Date.now();
    try {
      if (client.manager && client.manager.init) {
        client.manager.init(client.user.id);
        con.debug("LAVALINK", "riffy init called", `user ${client.user.id}`);
      } else {
        con.error("LAVALINK", "manager or init method not available");
      }
    } catch (error) {
      con.error("LAVALINK", `riffy init failed — ${con.shortError(error)}`);
    }

    con.info("LAVALINK", "waiting for nodes to connect...");
    await new Promise(resolve => setTimeout(resolve, 5000));

    const availableNodes = client.getAvailableNodes();
    const totalNodes = client.manager.nodes.length;
    const liveByName = new Map();
    try {
      for (const { name, node } of availableNodes) liveByName.set(name, node);
    } catch {}
    for (const cfg of client.manager.nodes) {
      const live = liveByName.get(cfg.name);
      const stats = live?.stats;
      const detail = live && stats
        ? `${stats.playingPlayers || 0}/${stats.players || 0} playing`
        : (live ? "handshake ok" : "no handshake");
      if (live) con.ok("LAVALINK", `${cfg.host}:${cfg.port}${cfg.secure ? "  ssl" : ""}`, `${cfg.name} • CONNECTED • ${detail}`);
      else con.error("LAVALINK", `${cfg.host}:${cfg.port}${cfg.secure ? "  ssl" : ""}`, `${cfg.name} • OFFLINE`);
    }
    if (availableNodes.length === 0 && totalNodes > 0) {
      con.error("LAVALINK", "0 nodes connected — music commands will fail until a node recovers");
    } else {
      con.ok("LAVALINK", `${availableNodes.length}/${totalNodes} node(s) connected`, `done in ${ms(tMusic)}`);
    }

    // ---------- SERVICES [5/5]: RECOVERY ----------
    con.section("RECOVERY SERVICES");
    let tRec = Date.now();
    await wait(15000);
    const { resume247Guilds } = require("../handlers/rejoin247");
    const rec = await resume247Guilds(client, "boot", { force: true });
    const resumedGuilds = rec.resumed;
    const failedGuilds = rec.failed;

    if (resumedGuilds.length || failedGuilds.length) {
      con.info("RECONNECT", `${resumedGuilds.length} resumed • ${failedGuilds.length} failed`, `done in ${ms(tRec)}`);
    } else {
      con.info("RECONNECT", "nothing to resume", `done in ${ms(tRec)}`);
    }

    con.ok("READY", `${client.user.username} (${client.user.id}) fully ready`);
    client._readyDone = true; // auto 247-resume triggers (node/shard) may now run

    // ---------- SERVICES [5/5]: FINAL SYSTEM CHECK → live dashboard ----------
    const info = (() => { try { return getInfo(); } catch { return {}; } })();
    const readyIds = (() => { try { return require("../handlers/shardLogger").getReadyShardIds(); } catch { return []; } })();
    const totalShards = info.TOTAL_SHARDS ?? client.ws?.shards?.size ?? "?";
    const spawnedHere = Array.isArray(info.SHARD_LIST) ? info.SHARD_LIST.length : "?";
    const mongoose = require("mongoose");
    const dbUp = mongoose.connection?.readyState === 1;
    const users = client.guilds.cache.reduce((acc, g) => acc + (g.memberCount || 0), 0);
    const nodeRows = client.manager.nodes.map((cfg) => {
      const live = liveByName.get(cfg.name);
      return { name: cfg.name, host: cfg.host, port: cfg.port, secure: cfg.secure, connected: !!live };
    });
    const presenceCfg = client.config.presence || {};
    showDesignerConsole(client, {
      startupMs: Date.now() - bootMs,
      botName: client.user.username,
      botId: client.user.id,
      guilds: client.guilds.cache.size,
      users: `~${users.toLocaleString("en-US")}`,
      shardsReady: readyIds.length,
      shardsTotal: totalShards,
      shardsSpawned: spawnedHere,
      clusterId: info.CLUSTER ?? "?",
      clusterCount: info.CLUSTER_COUNT ?? "?",
      gateway: client.ws?.status === 0 ? "ONLINE" : `WS STATUS ${client.ws?.status ?? "?"}`,
      prefixCmds: client.mcommands?.size ?? 0,
      slashCmds: client.slashCommands?.size ?? 0,
      db: dbUp ? "CONNECTED" : "RETRYING",
      nodesTotal: totalNodes,
      nodesConnected: availableNodes.length,
      nodes: { total: totalNodes, connected: availableNodes.length, rows: nodeRows },
      presenceMode: (presenceCfg.status || "dnd").toUpperCase(),
      presenceText: presenceSummary(client),
      wsPing: client.ws?.ping >= 0 ? Math.round(client.ws.ping) : null,
      nodeVer: process.version,
      platform: process.platform,
      readyAt: Date.now(),
    });

    // Presence Rotation System (Baaz ™ — from .env: BOT_STATUS / BOT_STREAM_URL / BOT_ACTIVITIES)
    const ACT_MAP = {
      PLAYING: ActivityType.Playing,
      LISTENING: ActivityType.Listening,
      WATCHING: ActivityType.Watching,
      COMPETING: ActivityType.Competing,
      STREAMING: ActivityType.Streaming,
    };
    const streamOk = /^https:\/\/(www\.)?(twitch\.tv|youtube\.com|youtu\.be)\//i.test(presenceCfg.streamUrl || "");

    // BOT_STATUS=streaming → pin the Streaming activity only (purple, permanent).
    // Any other status → rotate through BOT_ACTIVITIES as usual.
    let rotation = [];
    let discordStatus = presenceCfg.status;
    if (presenceCfg.status === "streaming") {
      const streamEntry = (presenceCfg.activities || []).find((e) => e.type === "STREAMING")
        || { type: "STREAMING", text: "Baaz ™ Live" };
      if (!streamOk) {
        con.warn("PRESENCE", "BOT_STATUS=streaming but BOT_STREAM_URL missing/invalid — falling back to rotation");
        rotation = (presenceCfg.activities || []).filter((e) => e.type !== "STREAMING");
        discordStatus = "online";
      } else {
        rotation = [{ ...streamEntry, url: presenceCfg.streamUrl }];
        discordStatus = "online"; // purple comes from the Streaming activity, not the status
        con.ok("PRESENCE", "streaming-only mode pinned", streamEntry.text);
      }
    } else {
      rotation = (presenceCfg.activities || []).filter((e) => e.type !== "STREAMING" || streamOk);
    }
    if ((presenceCfg.activities || []).some((e) => e.type === "STREAMING") && !streamOk && presenceCfg.status !== "streaming") {
      con.warn("PRESENCE", "STREAMING entry without valid BOT_STREAM_URL (twitch/youtube) — skipped");
    }
    if (!rotation.length) rotation.push({ type: "LISTENING", text: "/help" });

    const fillPresence = (text) => {
      const servers = client.guilds.cache.size;
      const users = client.guilds.cache.reduce((acc, g) => acc + (g.memberCount || 0), 0);
      return String(text).replaceAll("{servers}", servers).replaceAll("{users}", users.toLocaleString());
    };

    let activityIndex = 0;
    const applyPresence = async () => {
      try {
        const entry = rotation[activityIndex % rotation.length];
        const activity = { name: fillPresence(entry.text), type: ACT_MAP[entry.type] ?? ActivityType.Listening };
        if (entry.type === "STREAMING") activity.url = entry.url || presenceCfg.streamUrl;
        await client.user.setPresence({ activities: [activity], status: discordStatus });
        // Ticks stay silent (mode summary is logged once below); errors still surface.
        activityIndex = (activityIndex + 1) % rotation.length;
      } catch (err) {
        con.error("PRESENCE", con.shortError(err));
      }
    };

    await applyPresence(); // set immediately, then rotate silently
    if (rotation.length > 1) {
      con.info("PRESENCE", `rotating ${rotation.length} statuses every 10s`, rotation.map((e) => `${e.type} ${fillPresence(e.text)}`).join("  •  "));
    }
    setInterval(applyPresence, 10000);

    // Self-healing Lavalink nodes (see handlers/nodeRecovery.js).
    try {
      require("../handlers/nodeRecovery").startNodeRecovery(client);
      con.info("LAVALINK", "recovery watcher armed (re-adds dead nodes every 5 min)");
    } catch (err) {
      con.error("LAVALINK", `recovery watcher failed to arm — ${con.shortError(err)}`);
    }

    // Restart-safe giveaway endings (DB sweeper, no in-memory timers).
    try {
      require("../utils/giveaways").startGiveawaySweeper(client);
      con.info("GIVEAWAY", "sweeper armed (ends due giveaways every 20s)");
    } catch (err) {
      con.error("GIVEAWAY", `sweeper failed to arm — ${con.shortError(err)}`);
    }

    // Daily birthday announcements + role (DB sweeper, checks every 30 min).
    try {
      require("../utils/birthdays").startBirthdaySweeper(client);
      con.info("BIRTHDAY", "sweeper armed (daily announcements)");
    } catch (err) {
      con.error("BIRTHDAY", `sweeper failed to arm — ${con.shortError(err)}`);
    }
  });
};

// One-line presence summary for the dashboard (mode shown separately — no duplication).
function presenceSummary(client) {
  try {
    const cfg = client.config.presence || {};
    if (cfg.status === "streaming") {
      return (cfg.activities || []).find((e) => e.type === "STREAMING")?.text || "Baaz ™ Live";
    }
    const n = (cfg.activities || []).length;
    if (n > 1) return `${n} rotating`;
    const first = cfg.activities?.[0];
    return first ? `${first.type} ${String(first.text).replace("{servers}", client.guilds.cache.size)}` : "n/a";
  } catch {
    return "n/a";
  }
}
