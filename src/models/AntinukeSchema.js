const mongoose = require("mongoose");

const AntinukeSchema = new mongoose.Schema({
  guildId: { type: String },
  enabled: { type: Boolean, default: false },
  // Punishment for violators: ban (default) or kick.
  punishment: { type: String, default: "ban" },
  // Global bypass lists (user IDs).
  whitelist: { type: [String], default: [] },
  extraOwners: { type: [String], default: [] },
});

module.exports = mongoose.model("antinuke", AntinukeSchema, "antinuke");
module.exports.PUNISHMENTS = ["ban", "kick"];
