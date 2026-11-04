const mongoose = require("mongoose");

const AutoresponderSchema = new mongoose.Schema({
  guildId: { type: String },
  name: { type: String },
  response: { type: String },
});

module.exports = mongoose.model("autoresponder", AutoresponderSchema, "autoresponder");
