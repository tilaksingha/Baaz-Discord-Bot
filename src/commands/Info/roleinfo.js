// Phase 7 — roleinfo (prefix-only). Ported from Olympus extra.py roleinfo,
// Baaz style + Show Permissions button (author-only, 3-min collector).

const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageFlags } = require("discord.js");

module.exports = {
  name: "roleinfo",
  aliases: ["ri"],
  description: "Show detailed information about a role.",
  category: "Info",
  cooldown: 5,

  run: async (client, message, args) => {
    const cross = "<:icons_cross:1466118143301652584>";
    try {
      const q = args.join(" ");
      const role = message.mentions.roles.first()
        || (args[0] && message.guild.roles.cache.get(args[0].replace(/[<@&>]/g, "")))
        || (q && message.guild.roles.cache.find((r) => r.name.toLowerCase() === q.toLowerCase()));
      if (!role) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Mention, ID or exact-name a role: \`roleinfo @Moderator\``)] });
      }
      const e = new EmbedBuilder().setColor(role.color || client.color)
        .setTitle(`Role Information — ${role.name}`)
        .setThumbnail(message.guild.iconURL() || client.user.displayAvatarURL())
        .addFields(
          { name: "General", value: `**ID:** \`${role.id}\`\n**Mention:** ${role}\n**Colour:** \`${role.hexColor}\`\n**Members:** \`${role.members.size}\``, inline: true },
          { name: "Position", value: `\`${role.position}\` of \`${message.guild.roles.cache.size}\``, inline: true },
          { name: "Flags", value: `Mentionable: ${role.mentionable ? "Yes" : "No"}\nHoisted: ${role.hoist ? "Yes" : "No"}\nManaged: ${role.managed ? "Yes" : "No"}`, inline: true },
          { name: "Created", value: `<t:${Math.floor(role.createdTimestamp / 1000)}:D>`, inline: true },
        )
        .setFooter({ text: `Requested by ${message.author.tag}`, iconURL: message.author.displayAvatarURL() })
        .setTimestamp();

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("ri_perms").setLabel("Show Permissions").setStyle(ButtonStyle.Primary).setEmoji("🔑"),
      );
      const msg = await message.reply({ embeds: [e], components: [row] });
      const collector = msg.createMessageComponentCollector({
        filter: (i) => i.user.id === message.author.id,
        time: 180000,
      });
      collector.on("collect", async (i) => {
        const perms = role.permissions.toArray().map((p) =>
          p.toLowerCase().replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()));
        return i.reply({
          embeds: [new EmbedBuilder().setColor(role.color || client.color)
            .setTitle(`Permissions — ${role.name}`)
            .setDescription((perms.length ? perms.map((p) => `• ${p}`).join("\n") : "None").slice(0, 4000))],
          flags: MessageFlags.Ephemeral,
        }).catch(() => {});
      });
      collector.on("end", () => msg.edit({ components: [] }).catch(() => {}));
    } catch (err) {
      console.error("[ROLEINFO]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },
};
