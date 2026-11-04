const mongoose = require("mongoose");

const EVENTS = ["spam", "caps", "links", "invites", "mentions", "emoji", "words"];
const PUNISHMENTS = ["mute", "kick", "ban", "delete"];

const AutomodSchema = new mongoose.Schema({
  guildId: { type: String },
  enabled: { type: Boolean, default: false },
  events: {
    type: Object,
    default: { spam: true, caps: true, links: true, invites: true, mentions: true, emoji: true, words: true },
  },
  punishments: {
    type: Object,
    default: { spam: "mute", caps: "mute", links: "mute", invites: "mute", mentions: "mute", emoji: "mute", words: "mute" },
  },
  ignoredChannels: { type: [String], default: [] },
  ignoredRoles: { type: [String], default: [] },
  bypassUsers: { type: [String], default: [] },
  words: { type: [String], default: [] },
  logChannelId: { type: String, default: null },
  // Native Discord rule IDs created by Baaz (badge + real blocking).
  nativeWordsRuleId: { type: String, default: null },
  nativeMentionsRuleId: { type: String, default: null },
  // Native default-rule bookkeeping (opt-in set: spam / mention-spam / profanity).
  nativeDefaultRules: { type: Boolean, default: false },
  nativeOptOut: { type: Boolean, default: false },
  nativeRuleIds: { type: Object, default: {} },
});

module.exports = mongoose.model("automod", AutomodSchema, "automod");
module.exports.EVENTS = EVENTS;
module.exports.PUNISHMENTS = PUNISHMENTS;
