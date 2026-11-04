const mongoose = require("mongoose");

const AutoroleSchema = new mongoose.Schema({
  guildId: { type: String },
  humans: { type: [String], default: [] },
  bots: { type: [String], default: [] },
});

module.exports = mongoose.model("autorole", AutoroleSchema, "autorole");
