// Phase 7 — timer (prefix-only). `timer 10m Pizza` — live countdown edited
// every 5s (rate-limit safe), pings you at zero. Max 24h.

const { EmbedBuilder } = require("discord.js");

function parseTimer(input) {
  const m = String(input || "").trim().match(/^(\d+)\s*(s|sec|secs|m|min|mins|h|hour|hours|d|day|days)$/i);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  const mult = { s: 1000, m: 60000, h: 3600000, d: 86400000 }[m[2][0].toLowerCase()];
  const ms = n * mult;
  if (ms <= 0 || ms > 24 * 3600000) return null;
  return ms;
}

function fmt(ms) {
  const s = Math.ceil(ms / 1000);
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return [d && `${d}d`, h && `${h}h`, m && `${m}m`, `${sec}s`].filter(Boolean).join(" ");
}

module.exports = {
  name: "timer",
  aliases: ["tstart", "countdown", "remindme"],
  description: "Start a countdown (10s–24h) that pings you when done.",
  category: "Info",
  cooldown: 5,

  run: async (client, message, args, prefix) => {
    const cross = "<:icons_cross:1466118143301652584>";
    try {
      const ms = parseTimer(args[0]);
      const title = args.slice(1).join(" ").slice(0, 100) || "Timer";
      if (!ms) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | Usage: \`${prefix}timer <10s|5m|2h|1d> [title]\` (max 24h)`)] });
      }
      const endsAt = Date.now() + ms;
      const msg = await message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setTitle(`⏳ ${title}`).setDescription(`**${fmt(ms)}** left`)] });
      const tick = setInterval(async () => {
        const left = endsAt - Date.now();
        if (left <= 0) {
          clearInterval(tick);
          await msg.edit({ embeds: [new EmbedBuilder().setColor(client.color)
            .setTitle(`⏰ ${title}`).setDescription(`${message.author} — time's up!`)] }).catch(() => {});
          await message.channel.send(`${message.author} ⏰ **${title}** — time's up!`).catch(() => {});
          return;
        }
        await msg.edit({ embeds: [new EmbedBuilder().setColor(client.color)
          .setTitle(`⏳ ${title}`).setDescription(`**${fmt(left)}** left`)] }).catch(() => {});
      }, 5000);
    } catch (err) {
      console.error("[TIMER]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },
};
