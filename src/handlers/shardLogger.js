// Baaz ™ shard lifecycle logger (cluster side).
//
// NOTE: discord-hybrid-sharding's manager process does NOT emit shard events —
// the real discord.js shard events (ready / disconnect / reconnecting / resume /
// error) fire here on the Client. This handler posts them to SHARD_LOG_WEBHOOK
// in the standard shard-log embed style.
//
// Rate-limit safe delivery: multiple shard events can fire simultaneously during
// a gateway outage (e.g., all shards disconnect -> reconnecting -> resume). This
// would previously burst POSTs to the webhook and hit HTTP 429. Now we queue
// events and process them sequentially, respecting Discord's retry_after.

const axios = require("axios");
const con = require("../console/designerConsole");
const { getWebhooks } = require("../utils/logWebhooks.js");

// Shards confirmed ready in THIS cluster process (real events, not config).
const readyShardIds = new Set();
function getReadyShardIds() {
    return Array.from(readyShardIds).sort((a, b) => a - b);
}

const COLORS = {
    ready: 0x57f287,        // green
    reconnecting: 0xfee75c, // yellow
    resumed: 0x00babc,      // teal
    disconnect: 0xed4245,    // red
    error: 0xed4245,        // red
};

// ---- Bounded send queue with 429 handling ----
const MAX_QUEUE_SIZE = 50; // drop oldest non-critical events if exceeded
const sendQueue = []; // { title, description, color, resolve, reject }
let isProcessing = false;
let currentRetryAfter = 0; // ms until next send allowed

function enqueueShardEmbed(client, title, description, color) {
    // If queue is full, drop oldest non-ready event (ready is most important)
    if (sendQueue.length >= MAX_QUEUE_SIZE) {
        const dropIndex = sendQueue.findIndex(e => !e.title?.includes("Ready"));
        if (dropIndex >= 0) {
            const dropped = sendQueue.splice(dropIndex, 1)[0];
            dropped.reject(new Error("shardlog queue full"));
            con.debug("SHARDLOG", `queue full, dropped ${dropped.title}`);
        } else {
            const dropped = sendQueue.shift();
            dropped.reject(new Error("shardlog queue full"));
            con.debug("SHARDLOG", `queue full (all ready), dropped ${dropped.title}`);
        }
    }

    return new Promise((resolve, reject) => {
        sendQueue.push({ title, description, color, resolve, reject });
        processQueue(client);
    });
}

async function processQueue(client) {
    if (isProcessing || sendQueue.length === 0) return;

    // If we're in a retry-after cooldown, wait
    if (currentRetryAfter > 0) {
        setTimeout(() => processQueue(client), currentRetryAfter);
        currentRetryAfter = 0;
        return;
    }

    isProcessing = true;
    while (sendQueue.length > 0) {
        const item = sendQueue[0]; // peek
        const urls = await getWebhooks(client, "shard-log");
        if (!urls.length) {
            sendQueue.shift().resolve();
            continue;
        }
        if (!item.pending) item.pending = [...urls];

        try {
            let itemFailed = false;
            for (const url of [...item.pending]) {
                try {
                    await axios.post(url, {
                        embeds: [{ title: item.title, description: item.description, color: item.color, timestamp: new Date().toISOString() }],
                    });
                    item.pending = item.pending.filter((u) => u !== url);
                } catch (err) {
                    if (isRateLimitError(err)) {
                        // Respect Discord's retry_after — pause the queue, keep
                        // the unsent URLs for retry (no duplicates to sent-to ones).
                        const retryAfter = extractRetryAfter(err) || 1000;
                        currentRetryAfter = retryAfter;
                        con.debug("SHARDLOG", `rate limited, retry after ${retryAfter}ms`);
                        isProcessing = false;
                        setTimeout(() => {
                            currentRetryAfter = 0;
                            processQueue(client);
                        }, retryAfter + 100);
                        return;
                    }
                    const droppedUrl = url;
                    item.pending = item.pending.filter((u) => u !== droppedUrl);
                    con.error("SHARDLOG", `send failed (${classifyError(err)})`, item.title, droppedUrl.slice(0, 12) + "…");
                    itemFailed = true;
                }
            }
            if (itemFailed) {
                const dropped = sendQueue.shift();
                dropped.reject(new Error("One or more shard-log destinations failed (see logs)"));
            } else {
                sendQueue.shift().resolve();
            }
        } catch (err) {
            const dropped = sendQueue.shift();
            con.error("SHARDLOG", `send failed (${classifyError(err)}): ${err.message}`, item.title);
            dropped.reject(err);
        }
    }
    isProcessing = false;
}

function isRateLimitError(err) {
    if (!err) return false;
    // Axios error with response
    if (err.response?.status === 429) return true;
    // Some clients use code
    if (err.code === "ECONNABORTED" && err.message?.includes("429")) return true;
    return false;
}

function extractRetryAfter(err) {
    if (!err?.response?.data) return null;
    const data = err.response.data;
    // Discord returns retry_after in milliseconds or seconds
    if (typeof data.retry_after === "number") {
        // Discord sometimes returns seconds, sometimes ms - detect by magnitude
        return data.retry_after > 10000 ? data.retry_after : data.retry_after * 1000;
    }
    if (typeof data.retryAfter === "number") {
        return data.retryAfter > 10000 ? data.retryAfter : data.retryAfter * 1000;
    }
    return null;
}

function classifyError(err) {
    if (!err) return "unknown";
    if (err.response?.status === 429) return "rate-limited";
    if (err.response?.status === 404) return "webhook-not-found";
    if (err.response?.status === 403) return "forbidden";
    if (err.response?.status === 401) return "unauthorized";
    if (err.code === "ENOTFOUND" || err.code === "ECONNREFUSED") return "network";
    if (err.code === "ECONNABORTED") return "timeout";
    if (err.isAxiosError) return `http-${err.response?.status || "unknown"}`;
    return "unknown";
}

async function sendShardEmbed(client, title, description, color) {
    return enqueueShardEmbed(client, title, description, color);
}

module.exports = (client) => {
    // 🟢 Shard Ready (fires on boot for every shard, in order)
    client.on("shardReady", (id) => {
        readyShardIds.add(id);
        con.ok("SHARD", `#${id} ready`, `${readyShardIds.size} confirmed this cluster`);
        sendShardEmbed(
            client,
            `[Shard ${id}] Shard Ready`,
            `Shard **${id}** is now online and ready.`,
            COLORS.ready
        );
    });

    // 🔴 Shard Disconnected
    client.on("shardDisconnect", (event, id) => {
        con.error("SHARD", `#${id} disconnected (code ${event?.code})`);
        sendShardEmbed(
            client,
            `[Shard ${id}] Shard Disconnected`,
            `Shard **${id}** has disconnected...`,
            COLORS.disconnect
        );
    });

    // 🟡 Shard Reconnecting
    client.on("shardReconnecting", (id) => {
        con.warn("SHARD", `#${id} reconnecting...`);
        sendShardEmbed(
            client,
            `[Shard ${id}] Shard Reconnecting`,
            `Shard **${id}** is attempting to reconnect...`,
            COLORS.reconnecting
        );
    });

    // 🩵 Shard Resumed
    client.on("shardResume", (id, replayedEvents) => {
        con.ok("SHARD", `#${id} resumed (replayed ${replayedEvents})`);
        // Re-seat 247 guilds dropped during the gateway outage (self-guarded).
        try {
            require("../handlers/rejoin247").resume247Guilds(client, "shard-resume").catch(() => {});
        } catch {}
        const replayedLine =
            typeof replayedEvents === "number" ? `\nReplayed Events: ${replayedEvents}` : "";
        sendShardEmbed(
            client,
            `[Shard ${id}] Shard Resumed`,
            `Shard **${id}** has resumed connection.${replayedLine}`,
            COLORS.resumed
        );
    });

    // 🔴 Shard Error
    client.on("shardError", (error, id) => {
        con.error("SHARD", `#${id} - ${error?.message || error}`);
        sendShardEmbed(
            client,
            `[Shard ${id}] Shard Error`,
            `Shard **${id}** hit an error...\n\`${String(error?.message || error).slice(0, 500)}\``,
            COLORS.error
        );
    });
};

module.exports.getReadyShardIds = getReadyShardIds;
module.exports._testOnly = { sendQueue, isProcessing, currentRetryAfter, isRateLimitError, extractRetryAfter, classifyError, MAX_QUEUE_SIZE, enqueueShardEmbed, sendShardEmbed };