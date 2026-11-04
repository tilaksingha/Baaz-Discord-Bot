const mongoose = require("mongoose");

// Multi-webhook destinations for the PUBLIC bot-owner log channels
// (shard-log, error-log, join-log, leave-log). One document per category.
const LogWebhookSchema = new mongoose.Schema({
  category: { type: String, required: true, unique: true },
  // Raw webhook URLs (owner-managed via .shardl/.errorl/.joinl/.leavel)
  webhooks: { type: [String], default: [] },
});

module.exports = mongoose.model("LogWebhook", LogWebhookSchema);
