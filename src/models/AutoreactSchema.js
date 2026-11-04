const mongoose = require("mongoose");

const AutoreactSchema = new mongoose.Schema({
  guildId: { type: String },
  trigger: { type: String },
  emojis: { type: [String], default: [] },
});

module.exports = mongoose.model("autoreact", AutoreactSchema, "autoreact");
