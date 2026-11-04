const mongoose = require("mongoose");

const NotifySchema = new mongoose.Schema({
  guildId: { type: String },
  // [{ type: 'twitch'|'youtube', roleId, channelId }]
  subs: { type: Array, default: [] },
  // { "<userId>:<type>": timestamp } — 6h announce cooldown per streamer
  cool: { type: Object, default: {} },
});

module.exports = mongoose.model("notify", NotifySchema, "notify");
