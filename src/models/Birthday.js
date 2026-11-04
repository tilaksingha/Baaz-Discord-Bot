const mongoose = require("mongoose");

// Phase 7 — Birthdays. Global per-user date + per-guild announce config.
const BirthdaySchema = new mongoose.Schema({
  userId: { type: String, required: true, unique: true },
  day: { type: Number, required: true },   // 1–31
  month: { type: Number, required: true }, // 1–12
  year: { type: Number, default: null },
});

const BirthdayGuildSchema = new mongoose.Schema({
  guildId: { type: String, required: true, unique: true },
  channelId: { type: String, default: null },
  roleId: { type: String, default: null },
});

module.exports.Birthday = mongoose.model("birthday", BirthdaySchema, "birthday");
module.exports.BirthdayGuild = mongoose.model("birthdayguild", BirthdayGuildSchema, "birthdayguild");
