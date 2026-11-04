const mongoose = require("mongoose");

// Phase 6 — Verification. One config per guild.
const VerificationConfigSchema = new mongoose.Schema({
  guildId: { type: String, required: true, unique: true },
  channelId: { type: String, required: true },
  roleId: { type: String, required: true },
  logChannelId: { type: String, default: null },
  panelMessageId: { type: String, default: null },
  // button → one-click · captcha → image code via DM · both → user chooses
  method: { type: String, default: "both" },
  enabled: { type: Boolean, default: true },
  // Optional embed customization (P4.4). Null/absent → default panel.
  embedTitle: { type: String, default: null },
  embedDescription: { type: String, default: null },
  embedColor: { type: String, default: null },
  embedFooter: { type: String, default: null },
});

module.exports = mongoose.model("verificationconfig", VerificationConfigSchema, "verificationconfig");
module.exports.METHODS = ["button", "captcha", "both"];
