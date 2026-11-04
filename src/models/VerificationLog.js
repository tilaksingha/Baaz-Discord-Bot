const mongoose = require("mongoose");

// Phase 6 — Verification. Append-only audit of who verified, how, when.
const VerificationLogSchema = new mongoose.Schema({
  guildId: { type: String, required: true, index: true },
  userId: { type: String, required: true },
  method: { type: String, required: true }, // button | captcha | manual
  verifiedAt: { type: Date, default: Date.now },
});

VerificationLogSchema.index({ guildId: 1, verifiedAt: -1 });

module.exports = mongoose.model("verificationlog", VerificationLogSchema, "verificationlog");
