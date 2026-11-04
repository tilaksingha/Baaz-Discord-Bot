const mongoose = require("mongoose");

const GiveawaySchema = new mongoose.Schema({
  guildId: { type: String },
  channelId: { type: String },
  messageId: { type: String },
  hostId: { type: String },
  prize: { type: String },
  winners: { type: Number, default: 1 }, // winner slots
  endsAt: { type: Number }, // epoch ms
  ended: { type: Boolean, default: false },
  winnerIds: { type: [String], default: [] },
});

module.exports = mongoose.model("giveaway", GiveawaySchema, "giveaway");
