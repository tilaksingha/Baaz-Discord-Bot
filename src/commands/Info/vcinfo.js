// Phase 7 — vcinfo (prefix-only). Ported from Olympus extra.py vcinfo,
// Baaz style + Join/Invite link buttons.

const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, PermissionsBitField } = require("discord.js");

module.exports = {
  name: "vcinfo",
  aliases: ["voiceinfo"],
  description: "Show detailed information about a voice channel.",
  category: "Info",
  cooldown: 5,

  run: async (client, message, args) => {
    const cross = "<:icons_cross:1466118143301652584>";
    try {
      const channel = message.mentions.channels.first()
        || (args[0] && message.guild.channels.cache.get(args[0]))
        || message.member?.voice?.channel;
      if (!channel?.isVoiceBased?.()) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | Join a voice channel or pass one: \`vcinfo #General\``)] });
      }
      const e = new EmbedBuilder().setColor(client.color)
        .setTitle(`Voice Info — ${channel.name}`)
        .addFields(
          { name: "ID", value: `\`${channel.id}\``, inline: true },
          { name: "Members", value: `\`${channel.members.size}${channel.userLimit ? `/${channel.userLimit}` : ""}\``, inline: true },
          { name: "Bitrate", value: `\`${Math.round((channel.bitrate || 64000) / 1000)} kbps\``, inline: true },
          { name: "Category", value: channel.parent ? channel.parent.name : "None", inline: true },
          { name: "Region", value: channel.rtcRegion || "Automatic", inline: true },
          { name: "Created", value: `<t:${Math.floor(channel.createdTimestamp / 1000)}:D>`, inline: true },
        )
        .setFooter({ text: `Requested by ${message.author.tag}`, iconURL: message.author.displayAvatarURL() })
        .setTimestamp();

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setLabel("Join").setStyle(ButtonStyle.Link).setURL(`https://discord.com/channels/${message.guild.id}/${channel.id}`),
      );
      // Invite link needs CreateInvite; add only when possible.
      if (message.guild.members.me.permissions.has(PermissionsBitField.Flags.CreateInstantInvite)) {
        const invite = await channel.createInvite({ maxAge: 3600, maxUses: 1, reason: "Baaz vcinfo" }).catch(() => null);
        if (invite) row.addComponents(new ButtonBuilder().setLabel("Invite (1h, 1-use)").setStyle(ButtonStyle.Link).setURL(invite.url));
      }
      return message.reply({ embeds: [e], components: [row] });
    } catch (err) {
      console.error("[VCINFO]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },
};
