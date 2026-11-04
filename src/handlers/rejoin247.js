// Baaz ™ 24/7 VC resume — shared by boot (ready.js), Lavalink node
// reconnects (client.js nodeConnect) and gateway shard resumes (shardLogger).
// Goal: the bot stays in its 24/7 voice channels as long as possible.
//
// Guards (no duplicate joins, no boot storms):
// - MANUAL boot calls pass { force: true }.
// - Auto triggers require client._readyDone (boot finished) and a 60s cooldown.
// - Guilds that already have a live player are always skipped.

const reconnectAuto = require("../models/reconnect.js");

let con;
try { con = require("../console/designerConsole"); } catch { con = null; }
const ok = (t, m, meta) => { try { con ? con.ok(t, m, meta) : console.log(`[OK ${t}] ${m}`); } catch {} };
const warn = (t, m, meta) => { try { con ? con.warn(t, m, meta) : console.log(`[WARN ${t}] ${m}`); } catch {} };
const err = (t, m) => { try { con ? con.error(t, m) : console.error(`[ERR ${t}] ${m}`); } catch {} };
const info = (t, m, meta) => { try { con ? con.info(t, m, meta) : console.log(`[INFO ${t}] ${m}`); } catch {} };

const AUTO_COOLDOWN_MS = 60 * 1000;

async function resume247Guilds(client, reason = "boot", opts = {}) {
    const force = !!opts.force;
    const now = Date.now();

    if (!force) {
        if (!client._readyDone) return { resumed: [], failed: [], skipped: "not-ready" };
        if (client._last247Resume && now - client._last247Resume < AUTO_COOLDOWN_MS) {
            return { resumed: [], failed: [], skipped: "cooldown" };
        }
    }
    client._last247Resume = now;

    let docs;
    try {
        docs = await reconnectAuto.find();
    } catch (e) {
        err("RECONNECT", `247 list load failed — ${e.message}`);
        return { resumed: [], failed: [], skipped: "db-error" };
    }
    if (!docs.length) {
        info("RECONNECT", `247 resume (${reason}) — nothing registered`);
        return { resumed: [], failed: [], skipped: "empty" };
    }
    if (!client.hasAvailableNodes || !client.hasAvailableNodes()) {
        warn("RECONNECT", `247 resume (${reason}) deferred — no Lavalink nodes available`);
        return { resumed: [], failed: [], skipped: "no-nodes" };
    }

    const resumed = [];
    const failed = [];
    for (const data of docs) {
        try {
            // Already there? Never double-join.
            if (client.manager?.players?.has(data.GuildId)) continue;
            const text = await client.channels.fetch(data.TextId).catch(() => null);
            const guild = await client.guilds.fetch(data.GuildId).catch(() => null);
            const voice = await client.channels.fetch(data.VoiceId).catch(() => null);
            if (!guild || !text || !voice) continue;

            const node = client.manager.nodeMap?.values().next().value;
            if (!node) {
                warn("RECONNECT", `skipping guild ${data.GuildId} — no nodes available`);
                continue;
            }

            client.manager.createConnection({
                guildId: guild.id,
                textChannel: text.id,
                voiceChannel: voice.id,
                volume: 100,
                deaf: true,
            });

            ok("RECONNECT", `247 rejoined ${guild.name} (${reason})`, guild.id);
            resumed.push(`${guild.name} (${guild.id})`);
        } catch (error) {
            err("RECONNECT", `247 guild ${data.GuildId} — ${error.message}`);
            failed.push(`${data.GuildId}: ${error.message}`);
        }
    }

    info("RECONNECT", `247 resume (${reason}) — ${resumed.length} rejoined • ${failed.length} failed`);
    return { resumed, failed, skipped: null };
}

module.exports = { resume247Guilds, AUTO_COOLDOWN_MS };
