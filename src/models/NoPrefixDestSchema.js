const mongoose = require("mongoose");

// Registries for BAAZ multi-channel NoPrefix announcements.
// Singleton document keyed "global" — holds an embedded list of destinations.
// Each destination tracks:
//   channelId      — where to post / refresh the NoPrefix panel
//   lastMessageId  — the bot's own previous announcement (replaced on next send)
const destinationSchema = new mongoose.Schema(
  {
    channelId: { type: String, required: true },
    lastMessageId: { type: String, default: null },
  },
  { _id: false }
);

const NoPrefixDestSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, default: "global" },
  destinations: { type: [destinationSchema], default: [] },
});

module.exports = mongoose.model("NoPrefixDest", NoPrefixDestSchema);
