// Baaz ™ — NoPrefix announcement destination management (owner-only).
//   .noprefixsend add <channelId>     — register a destination
//   .noprefixsend remove <channelId>  — unregister a destination
//   .noprefixsend list                — show registered destinations
// The panel itself is posted by .sendnoprefix (replaced per-destination on resend).

const { EmbedBuilder } = require("discord.js");
const { getDestinations, addDestination, removeDestination } = require("../../utils/noPrefixDest.js");

const TICK = "<:check:1466333427304497153>";
const CROSS = "<:icons_cross:1466118143301652584>";
const ID_RE = /^\d{15,25}$/;

module.exports = {
  name: "noprefixsend",
  aliases: ["npsend"],
  category: "owner",
  description: "Manage NoPrefix announcement channels (owner).",
  ownerOnly: true,
  hidden: true,

  run: async (client, message, args) => {
    const owners = client.config.ownerIDS || [];
    if (!owners.includes(message.author.id)) {
      return message.reply({
        embeds: [new EmbedBuilder().setColor("Red").setDescription(`${CROSS} | Owner-only command.`)],
      });
    }

    const sub = (args[0] || "list").toLowerCase();

    if (sub === "list") {
      const dests = await getDestinations();
      if (!dests.length) {
        return message.reply({
          embeds: [new EmbedBuilder().setColor(client.color).setDescription(
            `${CROSS} | No NoPrefix destinations registered.\nAdd one with \`${process.env.PREFIX || "."}noprefixsend add <channelId>\``
          )],
        });
      }
      const lines = [];
      let missing = 0;
      for (const d of dests) {
        const ch = client.channels?.cache?.get(d.channelId)
          || await client.channels?.fetch(d.channelId).catch(() => null);
        if (ch) {
          lines.push(`<#${d.channelId}> — tracked "${d.lastMessageId ? "announcement saved" : "no announcement yet"}"`);
        } else {
          missing++;
          lines.push(`<#${d.channelId}> — **missing / no access**`);
        }
      }
      return message.reply({
        embeds: [new EmbedBuilder().setColor(client.color)
          .setTitle("NoPrefix Announcement Destinations")
          .setDescription(lines.join("\n"))
          .setFooter({ text: `${lines.length} registered${missing ? ` • ${missing} unavailable` : ""}` })],
      });
    }

    if (sub !== "add" && sub !== "remove") {
      return message.reply({
        embeds: [new EmbedBuilder().setColor(client.color).setDescription(
          `${CROSS} | Usage: \`.noprefixsend <add|remove|list> [channelId]\``
        )],
      });
    }

    const channelId = (args[1] || "").trim();
    if (!ID_RE.test(channelId)) {
      return message.reply({
        embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${CROSS} | Provide a numeric channel ID.`)],
      });
    }

    const channel = client.channels?.cache?.get(channelId)
      || await client.channels?.fetch(channelId).catch(() => null);

    if (sub === "add") {
      if (!channel) {
        return message.reply({
          embeds: [new EmbedBuilder().setColor("Red").setDescription(`${CROSS} | Channel not found — check the ID and my access to it.`)],
        });
      }
      if (typeof channel.isTextBased === "function" ? !channel.isTextBased() : !channel.send) {
        return message.reply({
          embeds: [new EmbedBuilder().setColor("Red").setDescription(`${CROSS} | That's not a text-based channel I can post to.`)],
        });
      }
      const res = await addDestination(channelId);
      if (res.added) {
        return message.reply({
          embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${TICK} | ${channel} registered — \`.sendnoprefix\` will post there.`)],
        });
      }
      return message.reply({
        embeds: [new EmbedBuilder().setColor("Red").setDescription(`${CROSS} | Already registered.`)],
      });
    }

    // sub === "remove"
    const res = await removeDestination(channelId);
    if (res.removed) {
      return message.reply({
        embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${TICK} | <#${channelId}> removed.`)],
      });
    }
    return message.reply({
      embeds: [new EmbedBuilder().setColor("Red").setDescription(`${CROSS} | <#${channelId}> isn't registered.`)],
    });
  },
};
