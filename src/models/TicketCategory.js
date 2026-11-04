const mongoose = require("mongoose");

// Phase 6 — Tickets. One support category per guild (e.g. "General Support").
// Each maps to a private Discord category holding that type's ticket channels.
const TicketCategorySchema = new mongoose.Schema({
  guildId: { type: String, required: true, index: true },
  name: { type: String, required: true },
  emoji: { type: String, default: null },
  // staff role IDs pinged / allowed to manage this category's tickets
  staffRoles: { type: [String], default: [] },
  // 1 grey · 2 blurple · 3 green · 4 red (ZyroX parity)
  buttonStyle: { type: Number, default: 2 },
  discordCategoryId: { type: String, default: null },
});

TicketCategorySchema.index({ guildId: 1, name: 1 }, { unique: true });

module.exports = mongoose.model("ticketcategory", TicketCategorySchema, "ticketcategory");
