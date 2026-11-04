// Phase 7 — membercount (prefix-only). Ported from Olympus general.py
// membercount, Baaz style. Presence breakdown needs GuildPresences
// (already enabled in structure/client.js).

const { EmbedBuilder } = require("discord.js");

module.exports = {
  name: "membercount",
  aliases: ["mc"],
  description: "Show member totals plus online/idle/dnd/offline breakdown.",
  category: "Info",
  cooldown: 5,

  run: async (client, message) => {
    const cross = "<:icons_cross:1466118143301652584>";
    try {
      // Ensure presences are cached (large guilds may be partial).
      await message.guild.members.fetch().catch(() => {});
      const members = [...message.guild.members.cache.values()];
      const humans = members.filter((m) => !m.user.bot).length;
      const bots = members.length - humans;
      const byStatus = { online: 0, idle: 0, dnd: 0, offline: 0 };
      for (const m of members) {
        const s = m.presence?.status || "offline";
        byStatus[s === "do_not_disturb" ? "dnd" : s] = (byStatus[s === "do_not_disturb" ? "dnd" : s] || 0) + 1;
      }
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setTitle(`Member Statistics — ${message.guild.name}`)
        .setThumbnail(message.guild.iconURL() || client.user.displayAvatarURL())
        .addFields(
          { name: "Count", value: `👥 Total: \`${members.length}\`\n🧍 Humans: \`${humans}\`\n🤖 Bots: \`${bots}\``, inline: true },
          { name: "Presence", value: `🟢 Online: \`${byStatus.online}\`\n🌙 Idle: \`${byStatus.idle}\`\n⛔ DND: \`${byStatus.dnd}\`\n⚫ Offline: \`${byStatus.offline}\``, inline: true },
        )
        .setFooter({ text: `Requested by ${message.author.tag}`, iconURL: message.author.displayAvatarURL() })
        .setTimestamp()] });
    } catch (err) {
      console.error("[MEMBERCOUNT]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },
};
