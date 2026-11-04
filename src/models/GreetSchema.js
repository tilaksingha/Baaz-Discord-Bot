const mongoose = require("mongoose");

const GreetSchema = new mongoose.Schema({
  guildId: { type: String },
  channelId: { type: String, default: null },
  message: { type: String, default: null },
  embed: { type: Boolean, default: true },
  // Optional embed customization (P4)
  embedTitle: { type: String, default: null },
  embedDescription: { type: String, default: null },
  embedColor: { type: String, default: null },
});

module.exports = mongoose.model("greet", GreetSchema, "greet");
