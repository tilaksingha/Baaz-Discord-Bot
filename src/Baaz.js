// Baaz ™ — main cluster entry (renamed from Elyxa.js)
const dns = require("dns");

// Use Google DNS instead of 127.0.0.1 (fixes local dev DNS resolution)
dns.setServers([
    "8.8.8.8",
    "8.8.4.4"
]);

const { ClusterManager, HeartbeatManager } = require("discord-hybrid-sharding");
const { token } = require("./config/config.js");
const con = require("./console/designerConsole");

con.showBanner("BAAZ", "BAAZ / MULTIPURPOSE DISCORD SYSTEM");
con.ok("DNS", dns.getServers().join("  •  "), "manager process");

const manager = new ClusterManager(`${__dirname}/index.js`, {
    totalShards: 2,
    shardsPerClusters: 2,
    mode: "process",
    token: token,
    respawn: true,
});

manager.extend(
    new HeartbeatManager({
        interval: 2000,
        maxMissedHeartbeats: 5,
    })
);

// NOTE: shard lifecycle embeds (ready / disconnect / reconnecting / resumed)
// are posted from the cluster side by src/handlers/shardLogger.js — the manager
// process never receives discord.js shard events, so manager-side shard
// handlers would never fire. Cluster create/ready are reported by the
// sharding library's own debug lines below — no duplicate custom logs.

manager.on("debug", (msg) => con.debug("CM", String(msg).split("\n").map((s) => s.trim()).filter(Boolean).join(" | ")));

// Deploy global slash commands once from the manager process (non-blocking, non-fatal)
try {
    require("./handlers/slashManager").deploySlashCommands()
        .catch((err) => con.error("SLASH", `auto-deploy failed — ${err.message}`));
} catch (err) {
    con.error("SLASH", `auto-deploy failed — ${err.message}`);
}

manager.spawn({ timeout: -1 });















