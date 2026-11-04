// Baaz ™ birthday sweeper — checks every 30 min; on day rollover it
// announces matching birthdays in each configured guild channel and grants
// the birthday role (hierarchy-checked, best-effort). Restart-safe: pure DB.

const { EmbedBuilder } = require("discord.js");
const { Birthday, BirthdayGuild } = require("../models/Birthday.js");

let lastDay = null;
let armed = false;

async function runBirthdayCheck(client) {
  try {
    const today = new Date();
    const key = `${today.getFullYear()}-${today.getMonth()}-${today.getDate()}`;
    if (lastDay === key) return;
    lastDay = key;
    const configs = await BirthdayGuild.find({ channelId: { $ne: null } }).lean().catch(() => []);
    if (!configs.length) return;
    const matches = await Birthday.find({ day: today.getDate(), month: today.getMonth() + 1 }).lean().catch(() => []);
    if (!matches.length) return;
    const byUser = new Map(matches.map((b) => [b.userId, b]));
    for (const cfg of configs) {
      try {
        const guild = client.guilds.cache.get(cfg.guildId) || await client.guilds.fetch(cfg.guildId).catch(() => null);
        if (!guild) continue;
        const channel = guild.channels.cache.get(cfg.channelId) || await guild.channels.fetch(cfg.channelId).catch(() => null);
        if (!channel?.isTextBased()) continue;
        const celebrants = [];
        for (const userId of byUser.keys()) {
          const m = guild.members.cache.get(userId) || await guild.members.fetch(userId).catch(() => null);
          if (m) celebrants.push(m);
        }
        if (!celebrants.length) continue;
        // Grant the birthday role (best-effort, hierarchy-checked).
        if (cfg.roleId) {
          const role = guild.roles.cache.get(cfg.roleId) || await guild.roles.fetch(cfg.roleId).catch(() => null);
          const me = guild.members.me;
          if (role && !role.managed && me && me.roles.highest.position > role.position) {
            for (const m of celebrants) {
              if (!m.roles.cache.has(role.id)) await m.roles.add(role, "Baaz birthday").catch(() => {});
            }
          }
        }
        await channel.send({
          content: celebrants.map((m) => `${m}`).join(" "),
          embeds: [new EmbedBuilder().setColor(client.color || "#333337")
            .setTitle("Happy Birthday! 🎉")
            .setDescription(celebrants.map((m) => `🎂 ${m} — have a fantastic day!`).join("\n"))
            .setFooter({ text: client.config?.brandFooter || "Baaz ™ is Love" })
            .setTimestamp()],
        }).catch(() => {});
      } catch {}
    }
  } catch {}
}

function startBirthdaySweeper(client) {
  if (armed) return;
  armed = true;
  runBirthdayCheck(client);
  setInterval(() => runBirthdayCheck(client), 30 * 60 * 1000);
}

module.exports = { startBirthdaySweeper, runBirthdayCheck };
