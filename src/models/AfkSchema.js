const mongoose = require("mongoose");

const AfkSchema = new mongoose.Schema({
  guildId: { type: String },
  userId: { type: String },
  reason: { type: String, default: "AFK" },
  at: { type: Date, default: Date.now },
  mentions: { type: Number, default: 0 },
  dm: { type: Boolean, default: false }, // Phase 7: DM me when mentioned
  dmReason: { type: String, default: null }, // Optional notification reason shown in AFK mention responses
});

module.exports = mongoose.model("afk", AfkSchema, "afk");
