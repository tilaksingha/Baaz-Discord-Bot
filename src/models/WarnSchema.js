const mongoose = require("mongoose");

const WarnSchema = new mongoose.Schema({
  guildId: { type: String },
  userId: { type: String },
  warns: {
    type: [{ moderatorId: String, reason: String, at: { type: Date, default: Date.now } }],
    default: [],
  },
});

module.exports = mongoose.model("warn", WarnSchema, "warn");
