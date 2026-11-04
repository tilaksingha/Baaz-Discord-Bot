// Baaz ™ Lavalink recovery watcher.
//
// Why this exists: when Riffy exhausts a node's retries it DESTROYS the node
// (removes it from nodeMap) for the rest of the session. Against rate-limited
// public nodes, a boot-time storm can therefore leave music down until the
// next restart — even after the provider recovers.
//
// This watcher re-adds any configured node missing from the live map, so the
// bot heals itself without a restart. It never touches healthy nodes and never
// duplicates: a node present in nodeMap is always skipped.

const con = require("../console/designerConsole");

const CHECK_EVERY_MS = 5 * 60 * 1000; // 5 minutes (same cadence as PremiumExpiry)

function startNodeRecovery(client) {
    setInterval(() => {
        try {
            if (!client.manager || typeof client.manager.createNode !== "function") return;
            const configured = client.config.nodes || [];
            for (const cfg of configured) {
                const key = cfg.name || cfg.host;
                if (!key) continue;
                if (client.manager.nodeMap && client.manager.nodeMap.has(key)) continue; // alive — skip
                con.warn("LAVALINK", `node ${key} missing from live map — re-adding`, `${cfg.host}:${cfg.port}`);
                try {
                    client.manager.createNode(cfg);
                } catch (err) {
                    con.error("LAVALINK", `re-add ${key} failed — ${con.shortError(err)}`);
                }
            }
        } catch (err) {
            con.error("LAVALINK", `recovery sweep failed — ${con.shortError(err)}`);
        }
    }, CHECK_EVERY_MS);
}

module.exports = { startNodeRecovery, CHECK_EVERY_MS };
