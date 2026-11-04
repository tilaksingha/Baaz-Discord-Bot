const mongoose = require("mongoose");

const LoggingSchema = new mongoose.Schema({
  guildId: { type: String },
  enabled: { type: Boolean, default: true },
  // Per-type toggles (all on by default when provisioned).
  types: {
    type: Object,
    default: { message: true, member: true, voice: true, server: true, role: true, channel: true, mod: true },
  },
  autoCreated: { type: Boolean, default: false },
  categoryId: { type: String, default: null },
  // { message: channelId, ... }
  channels: { type: Object, default: {} },
  // { message: webhookUrl, ... } — bot posts via webhooks, never directly.
  webhooks: { type: Object, default: {} },
  // Optional embed customization (P4)
  leaveTitle: { type: String, default: null },
  leaveDescription: { type: String, default: null },
  leaveColor: { type: String, default: null },
  boostTitle: { type: String, default: null },
  boostDescription: { type: String, default: null },
  boostColor: { type: String, default: null },
});

module.exports = mongoose.model("logging", LoggingSchema, "logging");
