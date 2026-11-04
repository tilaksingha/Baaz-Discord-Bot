const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const Media = require("../../models/MediaSchema.js");

// Prefix-only (Automations category — no slash, protects the slash budget).
// Usage:
//   media setup #channel    → media-only on
//   media remove #channel   → media-only off
//   media bypass add|remove|list @user
//   media reset             → clear all
//   media config            → view
// Kept messages: attachments or stickers. Exempt: bots, Manage Server, bypass.

async function getOrCreate(guildId) {
  let doc = await Media.findOne({ guildId }).catch(() => null);
  if (!doc) {
    doc = new Media({ guildId });
    await doc.save().catch(() => {});
  }
  return doc;
}

module.exports = {
  name: "media",
  aliases: [],
  description: "Media-only channels (attachments/stickers only).",
  category: "Automations",
  cooldown: 5,
  userPermissions: [PermissionsBitField.Flags.ManageGuild],

  run: async (client, message, args, prefix) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    const sub = (args[0] || "").toLowerCase();

    const usage = new EmbedBuilder().setColor(client.color).setDescription(
      `${cross} | Usage:\n\`${prefix}media setup #channel\`\n\`${prefix}media remove #channel\`\n\`${prefix}media bypass <add|remove|list> @user\`\n\`${prefix}media reset\` / \`${prefix}media config\``);

    try {
      if (!sub || sub === "config" || sub === "show") {
        const doc = await Media.findOne({ guildId: message.guild.id }).catch(() => null);
        const chs = doc?.channels?.length ? doc.channels.map((id) => `<#${id}>`).join(" ") : "_none_";
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setTitle("Media-only channels")
          .setDescription(chs)
          .addFields({ name: "Bypass users", value: doc?.bypass?.length ? doc.bypass.map((id) => `<@${id}>`).join(" ") : "_none_" })] });
      }

      if (sub === "setup" || sub === "remove") {
        const channel = message.mentions.channels.first()
          || (args[1] && message.guild.channels.cache.get(args[1]));
        if (!channel?.isTextBased()) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${cross} | Mention a valid text channel.`)] });
        }
        const doc = await getOrCreate(message.guild.id);
        if (sub === "setup") {
          if (doc.channels.includes(channel.id)) {
            return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
              .setDescription(`${cross} | ${channel} is already media-only.`)] });
          }
          doc.channels.push(channel.id);
        } else {
          if (!doc.channels.includes(channel.id)) {
            return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
              .setDescription(`${cross} | ${channel} is not media-only.`)] });
          }
          doc.channels = doc.channels.filter((id) => id !== channel.id);
        }
        await doc.save().catch(() => {});
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${tick} | ${channel} ${sub === "setup" ? "is now media-only (attachments/stickers only)." : "is back to normal."}`)] });
      }

      if (sub === "bypass") {
        const action = (args[1] || "").toLowerCase();
        const user = message.mentions.users.first()
          || (args[2] && await client.users.fetch(String(args[2]).replace(/[<@!>]/g, "")).catch(() => null));
        if (action === "list" || !action) {
          const doc = await Media.findOne({ guildId: message.guild.id }).catch(() => null);
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setTitle("Media bypass users")
            .setDescription(doc?.bypass?.length ? doc.bypass.map((id) => `<@${id}>`).join(" ") : "_none_")] });
        }
        if (!["add", "remove"].includes(action) || !user) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${cross} | Usage: \`${prefix}media bypass <add|remove|list> @user\``)] });
        }
        const doc = await getOrCreate(message.guild.id);
        if (action === "add") doc.bypass = [...new Set([...(doc.bypass || []), user.id])];
        else doc.bypass = (doc.bypass || []).filter((id) => id !== user.id);
        await doc.save().catch(() => {});
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${tick} | **${user.tag}** ${action === "add" ? "bypasses" : "no longer bypasses"} media-only.`)] });
      }

      if (sub === "reset") {
        await Media.deleteOne({ guildId: message.guild.id }).catch(() => {});
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${tick} | Media config cleared.`)] });
      }

      return message.reply({ embeds: [usage] });
    } catch (err) {
      console.error("[MEDIA]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },
};
