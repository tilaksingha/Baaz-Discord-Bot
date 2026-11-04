const mongoose = require("mongoose");

// Per-server appearance for Baaz ™.
// NOTE: Discord bots cannot have per-server avatars/banners/bios (global profile only).
// These values are stored per-guild and used across Baaz ™ messages in that guild.
// Only `name` is applied via the real API as a per-server nickname.
const GuildAppearanceSchema = new mongoose.Schema({
    guildId: { type: String, required: true, unique: true },
    name: { type: String, default: null },   // per-server nickname (<= 32 chars)
    avatar: { type: String, default: null }, // image URL (attachment or CDN link)
    banner: { type: String, default: null }, // image URL (attachment or CDN link)
    bio: { type: String, default: null },    // short text (<= 190 chars)
    updatedBy: { type: String, default: null },
    updatedAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model("GuildAppearance", GuildAppearanceSchema);
