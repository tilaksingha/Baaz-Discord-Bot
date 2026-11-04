// Phase 7 — channelinfo (prefix-only). Ported from Olympus extra.py
// channelinfo, Baaz style + Show Overwrites button + Redirect link.

const { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, EmbedBuilder, MessageFlags } = require("discord.js");

// Overwrites rendered as allow/deny triples for the biggest flags.
const FLAG_SUMMARY = ["ViewChannel", "SendMessages", "ManageMessages", "ManageChannels", "Connect", "Speak", "AddReactions"];

module.exports = {
  name: "channelinfo",
  aliases: ["cinfo", "ci"],
  description: "Show detailed information about a channel.",
  category: "Info",
  cooldown: 5,

  run: async (client, message, args) => {
    const cross = "<:icons_cross:1466118143301652584>";
    try {
      const channel = message.mentions.channels.first()
        || (args[0] && message.guild.channels.cache.get(args[0]))
        || message.channel;
      const typeName = ChannelType[channel.type] || channel.type;
      const e = new EmbedBuilder().setColor(client.color)
        .setTitle(`Channel Info — #${channel.name}`)
        .addFields(
          { name: "ID", value: `\`${channel.id}\``, inline: true },
          { name: "Type", value: `\`${typeName}\``, inline: true },
          { name: "Category", value: channel.parent ? `${channel.parent.name}` : "None", inline: true },
          { name: "Created", value: `<t:${Math.floor(channel.createdTimestamp / 1000)}:D>`, inline: true },
          { name: "Topic", value: (channel.topic || "None").slice(0, 500), inline: false },
          { name: "Slowmode", value: channel.rateLimitPerUser ? `${channel.rateLimitPerUser}s` : "Off", inline: true },
          { name: "NSFW", value: channel.nsfw ? "Yes" : "No", inline: true },
        )
        .setFooter({ text: `Requested by ${message.author.tag}`, iconURL: message.author.displayAvatarURL() })
        .setTimestamp();

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("ci_overwrites").setLabel("Show Overwrites").setStyle(ButtonStyle.Primary).setEmoji("🔐"),
        new ButtonBuilder().setLabel("Open Channel").setStyle(ButtonStyle.Link).setURL(`https://discord.com/channels/${message.guild.id}/${channel.id}`),
      );
      const msg = await message.reply({ embeds: [e], components: [row] });
      const collector = msg.createMessageComponentCollector({
        filter: (i) => i.user.id === message.author.id,
        time: 180000,
      });
      collector.on("collect", async (i) => {
        const lines = [...channel.permissionOverwrites.cache.values()].slice(0, 15).map((o) => {
          const allow = FLAG_SUMMARY.filter((f) => o.allow.has(f)).map((f) => `+${f}`).join(" ");
          const deny = FLAG_SUMMARY.filter((f) => o.deny.has(f)).map((f) => `-${f}`).join(" ");
          return `**<@&${o.id}>** — ${[allow, deny].filter(Boolean).join(" ") || "_default_"}`;
        });
        return i.reply({
          embeds: [new EmbedBuilder().setColor(client.color)
            .setTitle(`Overwrites — #${channel.name}`)
            .setDescription((lines.join("\n") || "No custom overwrites").slice(0, 4000))],
          flags: MessageFlags.Ephemeral,
        }).catch(() => {});
      });
      collector.on("end", () => {
        const keep = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setLabel("Open Channel").setStyle(ButtonStyle.Link).setURL(`https://discord.com/channels/${message.guild.id}/${channel.id}`),
        );
        msg.edit({ components: [keep] }).catch(() => {});
      });
    } catch (err) {
      console.error("[CHANNELINFO]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },
};
