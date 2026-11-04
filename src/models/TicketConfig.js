const mongoose = require("mongoose");

// Phase 6 — Tickets. Guild-level panel + log config.
// Categories live in TicketCategory; live tickets in Ticket.
const TicketConfigSchema = new mongoose.Schema({
  guildId: { type: String, required: true, unique: true },
  panelChannelId: { type: String, default: null },
  panelMessageId: { type: String, default: null },
  // button → one button per category; dropdown → select menu
  panelType: { type: String, default: "button" },
  embedTitle: { type: String, default: "Support Tickets" },
  embedDescription: {
    type: String,
    default: "Click a button or select an option below to open a ticket. Staff will be with you shortly.",
  },
  embedColor: { type: String, default: null }, // null → client.color
  embedImageUrl: { type: String, default: null },
  embedThumbnailUrl: { type: String, default: null },
  logChannelId: { type: String, default: null },
  closedCategoryId: { type: String, default: null },
  // ever-increasing ticket number (never reused, survives deletes)
  nextNumber: { type: Number, default: 1 },
});

module.exports = mongoose.model("ticketconfig", TicketConfigSchema, "ticketconfig");
module.exports.PANEL_TYPES = ["button", "dropdown"];
module.exports.MAX_CATEGORIES = 15;
module.exports.MAX_OPEN_PER_USER = 3;
