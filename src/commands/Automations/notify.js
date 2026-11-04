const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const Notify = require("../../models/NotifySchema.js");

// Prefix-only (Automations category — no slash, protects the slash budget).
// Usage:
//   notify add twitch|youtube @role #channel
//   notify remove twitch|youtube
//   notify list | notify reset
// Announces when a member starts streaming (6h cooldown per streamer/type).

async function getOrCreate(guildId) {
  let doc = await Notify.findOne({ guildId }).catch(() => null);
  if (!doc) {
    doc = new Notify({ guildId, subs: [], cool: {} });
    await doc.save().catch(() => {});
  }
  return doc;
}

module.exports = {
  name: "notify",
  aliases: ["notif", "streamalert"],
  description: "Announce Twitch/YouTube streams with a role ping.",
  category: "Automations",
  cooldown: 5,
  userPermissions: [PermissionsBitField.Flags.ManageGuild],

  run: async (client, message, args, prefix) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    const sub = (args[0] || "").toLowerCase();

    const usage = new EmbedBuilder().setColor(client.color).setDescription(
      `${cross} | Usage:\n\`${prefix}notify add <twitch|youtube> @role #channel\`\n\`${prefix}notify remove <twitch|youtube>\`\n\`${prefix}notify list\` / \`${prefix}notify reset\``);

    try {
      if (!sub || sub === "list" || sub === "show" || sub === "config") {
        const doc = await Notify.findOne({ guildId: message.guild.id }).catch(() => null);
        const subs = doc?.subs || [];
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setTitle("Stream alerts")
          .setDescription(subs.length
            ? subs.map((s) => `> **${s.type}** → <@&${s.roleId}> in <#${s.channelId}>`).join("\n")
            : "_None — add with `notify add twitch @role #channel`._")] });
      }

      if (sub === "reset") {
        await Notify.deleteOne({ guildId: message.guild.id }).catch(() => {});
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${tick} | Stream alerts cleared.`)] });
      }

      if (sub === "add") {
        const type = (args[1] || "").toLowerCase();
        if (!["twitch", "youtube"].includes(type)) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${cross} | Usage: \`${prefix}notify add <twitch|youtube> @role #channel\``)] });
        }
        const role = message.mentions.roles.first()
          || (args[2] && message.guild.roles.cache.get(String(args[2]).replace(/[<@&>]/g, "")));
        const channel = message.mentions.channels.first()
          || (args[3] && message.guild.channels.cache.get(args[3]));
        if (!role) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${cross} | Mention a valid role to ping.`)] });
        }
        if (!channel?.isTextBased()) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${cross} | Mention a valid text channel for announcements.`)] });
        }
        const doc = await getOrCreate(message.guild.id);
        doc.subs = [...(doc.subs || []).filter((s) => s.type !== type), { type, roleId: role.id, channelId: channel.id }];
        await doc.save().catch(() => {});
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${tick} | **${type}** streams → ${role} in ${channel}.`)] });
      }

      if (sub === "remove" || sub === "delete") {
        const type = (args[1] || "").toLowerCase();
        if (!["twitch", "youtube"].includes(type)) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${cross} | Usage: \`${prefix}notify remove <twitch|youtube>\``)] });
        }
        const doc = await getOrCreate(message.guild.id);
        doc.subs = (doc.subs || []).filter((s) => s.type !== type);
        await doc.save().catch(() => {});
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${tick} | **${type}** alerts removed.`)] });
      }

      return message.reply({ embeds: [usage] });
    } catch (err) {
      console.error("[NOTIFY]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },
};
