// Helpers for per-server Baaz ™ appearance.
// Discord only supports per-server NICKNAMES for bots — avatar/banner/bio are
// stored per-guild and rendered across Baaz ™ messages in that guild.
// The bot's global profile is never modified by these helpers.

const GuildAppearance = require("../models/GuildAppearance");

async function getGuildAppearance(guildId) {
    if (!guildId) return null;
    try {
        return await GuildAppearance.findOne({ guildId });
    } catch {
        return null;
    }
}

async function setGuildAppearance(guildId, fields = {}, userId = null) {
    const update = { ...fields, updatedBy: userId, updatedAt: new Date() };
    // Drop undefined so partial updates don't wipe existing values
    for (const k of Object.keys(update)) {
        if (update[k] === undefined) delete update[k];
    }
    return GuildAppearance.findOneAndUpdate(
        { guildId },
        { $set: update },
        { upsert: true, new: true, setDefaultsOnInsert: true }
    );
}

async function clearGuildAppearance(guildId) {
    if (!guildId) return;
    await GuildAppearance.findOneAndDelete({ guildId }).catch(() => {});
}

// Resolve display values for a guild.
// Prefers LIVE member data (real per-server nick/avatar/banner set via the
// command), then the stored audit copy, then global branding.
function resolveGuildAppearance(client, doc, member = null) {
    const botName = client.config.botName || "Baaz ™";
    const avatarURL = client.user.displayAvatarURL({ size: 512 });
    let liveAvatar = null;
    let liveBanner = null;
    let liveName = null;
    try {
        if (member) {
            if (typeof member.displayAvatarURL === "function") liveAvatar = member.displayAvatarURL({ size: 512 });
            if (member.nickname) liveName = member.nickname;
            if (typeof member.bannerURL === "function") liveBanner = member.bannerURL({ size: 512 }) || null;
        }
    } catch {}
    return {
        name: liveName || doc?.name || client.user.username || botName,
        avatar: liveAvatar || (doc?.avatar && isUrl(doc.avatar) ? doc.avatar : avatarURL),
        banner: liveBanner || (doc?.banner && isUrl(doc.banner) ? doc.banner : client.config.bannerImage),
        bio: doc?.bio && !isUrl(doc.bio) ? doc.bio : "",
    };
}

function isUrl(s) {
    return typeof s === "string" && /^https?:\/\/\S+$/i.test(s);
}

module.exports = {
    getGuildAppearance,
    setGuildAppearance,
    clearGuildAppearance,
    resolveGuildAppearance,
};
