// src/config/config.js — Baaz ™ central configuration
// All links, images, webhooks and IDs are declared here and sourced from .env.
// Hardcoded values below are ONLY fallbacks for experimental/test phase (do not delete).
require("dotenv").config();

const CLIENT_ID = process.env.CLIENT_ID || "1559733721014206464";

const BOT_INVITE_FALLBACK = `https://discord.com/oauth2/authorize?client_id=${CLIENT_ID}&permissions=8&scope=bot%20applications.commands`;

const BANNER_FALLBACK =
  "https://cdn.discordapp.com/attachments/1559743178767081482/1560129746912813096/b0sp8d8.png?ex=6ad1978d&is=6ad0460d&hm=4cd0e5d07c08c211f94b94049ac38d7784a6fd46931986dfbd484ce84e36da3c&";
const THUMBNAIL_FALLBACK =
  "https://cdn.discordapp.com/attachments/1484738509477777689/1499448620376784956/bd86vn9.png?ex=69f4d5d9&is=69f38459&hm=2911ad44cc11082f5281fc64d05e0598685471a8bc9f397aecf775b0dffad53e&";
const AVATAR_ICON_FALLBACK =
  "https://cdn.discordapp.com/avatars/1459608349342433422/b0e7578b9de8ec1297795c4aad211e77.png?size=1024";

module.exports = {
    // ===== Baaz ™ branding =====
    botName: process.env.BOT_NAME || "Baaz ™",
    brandFooter: process.env.BRAND_FOOTER || "Baaz ™ is Love",
    clientId: CLIENT_ID,

    // Bot Token (experimental temporary token lives in .env)
    token: process.env.TOKEN,

    // General Settings
    prefix: process.env.PREFIX || ".",
    // Hex-validated: a bad COLOR can never again crash an embed (see ColorConvert).
    // NOTE: quote values containing # in .env, e.g. COLOR="#ffeeff".
    color: /^#[0-9a-fA-F]{6}$/.test(String(process.env.COLOR || "").trim()) ? String(process.env.COLOR).trim() : "#333337",
    ownerIDS: process.env.OWNER_IDS ? process.env.OWNER_IDS.split(",") : ["761459615408979989"],

    // Database
    Mongo: process.env.MONGO_URI,

    // ===== Links (all from .env) =====
    // Real OAuth invite for Baaz ™ (use this for Invite buttons)
    botInviteUrl: process.env.BOT_INVITE_URL || BOT_INVITE_FALLBACK,
    // Legacy `invite` key kept for backwards-compat: some hosting still sets INVITE.
    // Prefer BOT_INVITE_URL; fall back to INVITE webhook value only if BOT_INVITE_URL missing.
    invite: process.env.BOT_INVITE_URL || process.env.INVITE || BOT_INVITE_FALLBACK,
    inviteTwo: process.env.INVITE_TWO || process.env.INVITE || BOT_INVITE_FALLBACK,
    inviteThree: process.env.INVITE_THREE || process.env.INVITE || BOT_INVITE_FALLBACK,

    supportServer: process.env.SUPPORT_SERVER || "https://dsc.gg/rafff",
    ssLink: process.env.SUPPORT_SERVER || process.env.SS_LINK || "https://dsc.gg/rafff",

    // Vote URL: bot is not listed anywhere yet — empty for now, falls back to support server.
    voteUrl: process.env.VOTE_URL || "",
    topGg: process.env.VOTE_URL || process.env.TOPGG_URL || process.env.SUPPORT_SERVER || "https://dsc.gg/rafff",

    websiteUrl: process.env.WEBSITE_URL || "https://www.ellencloud.app",
    hostingUrl: process.env.HOSTING_URL || "https://dsc.gg/ellencloud",
    hostingName: process.env.HOSTING_NAME || "EllenCloud",

    // ===== Images (all from .env) =====
    bannerImage: process.env.BANNER_IMAGE || BANNER_FALLBACK,
    image: process.env.BANNER_IMAGE || BANNER_FALLBACK,
    thumbnailImage: process.env.THUMBNAIL_IMAGE || THUMBNAIL_FALLBACK,
    avatarIconUrl: process.env.AVATAR_ICON_URL || AVATAR_ICON_FALLBACK,
    setupBgLink: process.env.SETUP_BG_LINK || process.env.SETUP_BG_IMAGE || "https://bit.ly/elyxamusic",

    // ===== Webhooks (all from .env) =====
    startupWebhook: process.env.STARTUP_WEBHOOK,
    shardLogWebhook: process.env.SHARD_LOG_WEBHOOK,
    noprefixLog: process.env.NOPREFIX_LOG,
    cmd_log: process.env.CMD_LOG,
    error_log: process.env.ERROR_LOG,
    blacklist_log: process.env.BLACKLIST_LOG,
    join_log: process.env.JOIN_LOG,
    leave_log: process.env.LEAVE_LOG,
    premium_log: process.env.PREMIUM_LOG,
    config_log: process.env.CONFIG_LOG,
    dm_log: process.env.DM_LOG,
    trialLog: process.env.TRIAL_LOG || "",

    // ===== Misc IDs (from .env) =====
    badgeGuildId: process.env.BADGE_GUILD_ID || process.env.SUPPORT_GUILD_ID || "1470402746963198176",
    noprefixChannelId: process.env.NOPREFIX_CHANNEL_ID || "1434011413705261077",
    // Premium trial channel (declared for upcoming feature — no code uses it yet)
    premiumChannelId: process.env.PREMIUM_CHANNEL_ID || "",

    // Music & Spotify
    spotiId: process.env.SPOTI_ID,
    spotiSecret: process.env.SPOTI_SECRET,

    // ===== Payments (UPI QR; provider keys plug in later) =====
    payUpiId: (process.env.PAY_UPI_ID || "").trim(),
    payUpiName: process.env.PAY_UPI_NAME || "Baaz",
    paymentLog: process.env.PAYMENT_LOG || "",

    // ===== Phase 7 fun keys (free tiers; set via .env — no hardcoded fallback) =====
    giphyKey: process.env.GIPHY_API_KEY || "",
    mapquestKey: process.env.MAPQUEST_API_KEY || "",

    // ===== Baaz ™ global presence (from .env, rotated every 10s in ready.js) =====
    presence: parsePresence(),

    // Lavalink Nodes (up to 4 slots — a slot is live only when its HOST is set;
    // leave HOST empty to disable that slot. Slots 1-2 keep prior defaults.)
    nodes: parseLavalinkNodes(),

    // Others (non-sensitive)
    vote: false,
    topgg_Api: process.env.TOPGG_API || "",
};

// ===== Baaz ™ Lavalink slots (max 4 — empty HOST disables the slot) =====
function parseLavalinkNodes() {
    const FALLBACKS = [
        { name: "LavaLink SSL", host: "lava-v4.ajieblogs.eu.org", port: 443, secure: true },
        { name: "LvaLink Non SSL", host: "lavalink.jirayu.net", port: 13592, secure: false },
    ];
    const nodes = [];
    for (let i = 1; i <= 4; i++) {
        const fb = FALLBACKS[i - 1];
        const host = String(process.env[`LAVALINK_HOST_${i}`] || (fb ? fb.host : "")).trim();
        if (!host) continue;
        nodes.push({
            name: process.env[`LAVALINK_NAME_${i}`] || (fb ? fb.name : `Lavalink ${i}`),
            host,
            port: parseInt(process.env[`LAVALINK_PORT_${i}`] || String(fb ? fb.port : 2333), 10),
            password: process.env[`LAVALINK_PASS_${i}`] || "",
            secure: (process.env[`LAVALINK_SECURE_${i}`] ?? String(fb ? fb.secure : false)) === "true",
        });
    }
    return nodes;
}

// ===== Baaz ™ presence parser (BOT_STATUS / BOT_STREAM_URL / BOT_ACTIVITIES) =====
function parsePresence() {
    const VALID_STATUS = ["online", "idle", "dnd", "invisible", "streaming"];
    const VALID_TYPES = ["PLAYING", "LISTENING", "WATCHING", "COMPETING", "STREAMING"];

    let status = String(process.env.BOT_STATUS || "dnd").trim().toLowerCase();
    // "streaming" is a MODE (pin the Streaming activity), not a Discord presence status.
    // Valid: online | idle | dnd | invisible | streaming
    if (!VALID_STATUS.includes(status)) status = "dnd";

    const streamUrl = String(process.env.BOT_STREAM_URL || "").trim();

    const raw = process.env.BOT_ACTIVITIES || "LISTENING:/help | WATCHING:{users} users";
    const activities = [];
    for (const part of String(raw).split("|")) {
        const m = part.trim().match(/^([A-Za-z]+)\s*:\s*([\s\S]+)$/);
        if (!m) continue;
        const type = m[1].trim().toUpperCase();
        const text = m[2].trim();
        if (!VALID_TYPES.includes(type) || !text) continue;
        activities.push({ type, text });
    }
    if (!activities.length) activities.push({ type: "LISTENING", text: "/help" });

    return { status, activities, streamUrl };
}
