// Phase 7 — iplookup (prefix-only). Ported from Olympus fun.py iplookup,
// condensed to fit embed limits (their version overflows fields).

const { EmbedBuilder } = require("discord.js");
const { ipLookup } = require("../../utils/funapi.js");

module.exports = {
  name: "iplookup",
  aliases: ["ip"],
  description: "Show location + network info for an IP address.",
  category: "Info",
  cooldown: 10,

  run: async (client, message, args, prefix) => {
    const cross = "<:icons_cross:1466118143301652584>";
    try {
      const ip = (args[0] || "").trim();
      if (!/^[0-9a-fA-F.:]{3,45}$/.test(ip)) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Usage: \`${prefix}iplookup 8.8.8.8\``)] });
      }
      const d = await ipLookup(ip);
      if (!d) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Couldn't look up **${ip}** (bad IP or rate-limited — try again in a minute).`)] });
      }
      const yn = (v) => (v ? "Yes" : "No");
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setTitle(`IP — ${d.query}`)
        .addFields(
          { name: "🌍 Location", value: `${d.city || "?"}, ${d.regionName || "?"} — ${d.country || "?"}\n\`${d.lat}, ${d.lon}\` · ${d.timezone || "?"}`, inline: true },
          { name: "📡 Network", value: `ISP: ${d.isp || "?"}\nOrg: ${(d.org || "?").slice(0, 60)}\nAS: ${(d.as || "?").slice(0, 60)}`, inline: true },
          { name: "⚠️ Flags", value: `Mobile: ${yn(d.mobile)}\nProxy: ${yn(d.proxy)}\nHosting: ${yn(d.hosting)}`, inline: true },
        )
        .setFooter({ text: `Requested by ${message.author.tag}`, iconURL: message.author.displayAvatarURL() })
        .setTimestamp()] });
    } catch (err) {
      console.error("[IPLOOKUP]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },
};
