const mongoose = require("mongoose");

const MediaSchema = new mongoose.Schema({
  guildId: { type: String },
  channels: { type: [String], default: [] },
  bypass: { type: [String], default: [] },
});

module.exports = mongoose.model("media", MediaSchema, "media");
