const mongoose = require("mongoose");

const VcroleSchema = new mongoose.Schema({
  guildId: { type: String },
  roles: { type: [String], default: [] },
});

module.exports = mongoose.model("vcrole", VcroleSchema, "vcrole");
