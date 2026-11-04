const mongoose = require("mongoose");

// Phase 6 — Tickets. One doc per open OR closed (not yet deleted) ticket channel.
// closedAt == null → open. Channel deleted → doc removed (see events/tickets.js).
const TicketSchema = new mongoose.Schema({
  channelId: { type: String, required: true, unique: true },
  guildId: { type: String, required: true, index: true },
  ticketNumber: { type: Number, required: true },
  creatorId: { type: String, required: true },
  categoryId: { type: mongoose.Schema.Types.ObjectId, ref: "ticketcategory", default: null },
  createdAt: { type: Date, default: Date.now },
  closedById: { type: String, default: null },
  closedAt: { type: Date, default: null },
  locked: { type: Boolean, default: false },
  claimed: { type: Boolean, default: false },
  claimedById: { type: String, default: null },
});

TicketSchema.index({ guildId: 1, creatorId: 1, closedAt: 1 });

module.exports = mongoose.model("ticket", TicketSchema, "ticket");
