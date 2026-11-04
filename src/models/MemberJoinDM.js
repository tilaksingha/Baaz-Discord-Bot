const mongoose = require("mongoose");

const MemberJoinDMSchema = new mongoose.Schema({
  guildId: { type: String, required: true, unique: true },
  // Disabled by default — opt-in required per guild.
  enabled: { type: Boolean, default: false },
  // Optional DM customization (P4)
  dmTitle: { type: String, default: null },
  dmDescription: { type: String, default: null },
  dmColor: { type: String, default: null },
});

module.exports = mongoose.model("MemberJoinDM", MemberJoinDMSchema);
