// Phase 7 — serverinfo (prefix-only). Ported from Olympus extra.py
// serverinfo, Baaz style.

const { ChannelType, EmbedBuilder } = require("discord.js");

module.exports = {
  name: "serverinfo",
  aliases: ["sinfo", "si"],
  description: "Show a detailed server information card.",
  category: "Info",
  cooldown: 5,

  run: async (client, message) => {
    const cross = "<:icons_cross:1466118143301652584>";
    try {
      const g = message.guild;
      const owner = await g.fetchOwner().catch(() => null);
      const text = g.channels.cache.filter((c) => c.type === ChannelType.GuildText).size;
      const voice = g.channels.cache.filter((c) => c.type === ChannelType.GuildVoice).size;
      const roles = [...g.roles.cache.values()].sort((a, b) => b.position - a.position);
      const features = (g.features || []).map((f) => f.toLowerCase().replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()));

      const e = new EmbedBuilder().setColor(client.color)
        .setAuthor({ name: `${g.name}'s Information`, iconURL: g.iconURL() || client.user.displayAvatarURL() })
        .addFields(
          {
            name: "About",
            value: `**Name:** ${g.name}\n**ID:** \`${g.id}\`\n**Owner:** ${owner ? `${owner.user.tag} (${owner})` : "Unknown"}\n` +
              `**Created:** <t:${Math.floor(g.createdTimestamp / 1000)}:D>\n**Members:** \`${g.memberCount}\``,
            inline: false,
          },
          {
            name: "General Stats",
            value: `**Verification:** ${g.verificationLevel}\n**Channels:** ${text} text · ${voice} voice\n` +
              `**Roles:** \`${g.roles.cache.size}\` · **Emojis:** \`${g.emojis.cache.size}\`\n` +
              `**Boost:** Level ${g.premiumTier} (\`${g.premiumSubscriptionCount || 0}\` boosts)`,
            inline: false,
          },
        );
      if (g.description) e.addFields({ name: "Description", value: g.description.slice(0, 500), inline: false });
      if (features.length) {
        e.addFields({ name: "Features", value: features.slice(0, 20).map((f) => `• ${f}`).join("\n").slice(0, 1024), inline: false });
      }
      e.addFields({
        name: `Roles [${roles.length}]`,
        value: (roles.filter((r) => r.id !== g.id).slice(0, 10).map((r) => `${r}`).join(" ") || "None") +
          (roles.length > 11 ? ` …and ${roles.length - 11} more` : ""),
        inline: false,
      });
      if (g.iconURL()) e.setThumbnail(g.iconURL({ size: 256 }));
      if (g.bannerURL()) e.setImage(g.bannerURL({ size: 1024 }));
      e.setFooter({ text: `Requested by ${message.author.tag}`, iconURL: message.author.displayAvatarURL() }).setTimestamp();
      return message.reply({ embeds: [e] });
    } catch (err) {
      console.error("[SERVERINFO]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },
};
