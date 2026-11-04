// Phase 7 — status (prefix-only). Ported from Olympus status.py, Baaz style.
// Presence + platform + custom status + activities. Spotify shows track +
// album art (no generated card — thumbnail instead, zero assets).

const { ActivityType, EmbedBuilder } = require("discord.js");

const STATUS_EMOJI = { online: "🟢 Online", idle: "🌙 Idle", dnd: "⛔ Do Not Disturb", offline: "⚫ Offline" };

function platformOf(member) {
  const p = member.presence?.clientStatus || {};
  const on = Object.keys(p);
  if (!on.length) return "Unknown";
  const label = { desktop: "💻 Desktop", mobile: "📱 Mobile", web: "🌐 Browser" };
  return on.map((k) => label[k] || k).join(" · ");
}

module.exports = {
  name: "status",
  aliases: ["presence"],
  description: "Show a user's live status, platform and activity.",
  category: "Info",
  cooldown: 5,

  run: async (client, message, args) => {
    const cross = "<:icons_cross:1466118143301652584>";
    try {
      const id = (args[0] || "").replace(/[<@!>]/g, "");
      const member = id
        ? message.guild.members.cache.get(id) || await message.guild.members.fetch(id).catch(() => null)
        : message.member;
      if (!member) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Member not found in this server.`)] });
      }
      const presence = member.presence?.status || "offline";
      const e = new EmbedBuilder().setColor(client.color)
        .setTitle(`${member.user.username}'s Status`)
        .setThumbnail(member.user.displayAvatarURL({ size: 256 }))
        .addFields(
          { name: "Status", value: STATUS_EMOJI[presence] || presence, inline: true },
          { name: "Platform", value: platformOf(member), inline: true },
        );
      const custom = member.presence?.activities?.find((a) => a.type === ActivityType.Custom);
      if (custom) {
        const emoji = custom.emoji ? `${custom.emoji} ` : "";
        e.addFields({ name: "Custom Status", value: `${emoji}${custom.state || ""}`.slice(0, 200) || "_ _", inline: false });
      }
      const acts = (member.presence?.activities || []).filter((a) => a.type !== ActivityType.Custom);
      if (acts.length) {
        e.addFields({
          name: "Activity",
          value: acts.map((a) => {
            if (a.type === ActivityType.Listening && a.name === "Spotify") {
              return `🎵 **Listening on Spotify** — [${a.details || "unknown"}](https://open.spotify.com/track/${a.syncId || ""}) by ${a.state || "unknown"}`;
            }
            if (a.type === ActivityType.Streaming) return `🔴 Streaming **${a.name}** — ${a.url || ""}`;
            if (a.type === ActivityType.Playing) return `🎮 Playing **${a.name}**`;
            return `• ${a.type} **${a.name}**`;
          }).join("\n").slice(0, 1000),
          inline: false,
        });
        const spot = acts.find((a) => a.type === ActivityType.Listening && a.assets?.largeImage);
        if (spot) e.setImage(`https://i.scdn.co/image/${spot.assets.largeImage.slice("spotify:".length)}`);
      }
      e.setFooter({ text: `Requested by ${message.author.tag}`, iconURL: message.author.displayAvatarURL() }).setTimestamp();
      return message.reply({ embeds: [e] });
    } catch (err) {
      console.error("[STATUS]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },
};
