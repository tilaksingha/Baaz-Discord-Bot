const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const { getOrCreate } = require("../../utils/antinuke.js");

// Usage: whitelist add|remove|list|reset [@user]  (prefix-only, aliases: wl)

async function resolveUser(client, message, input) {
  const mention = message.mentions.users.first();
  if (mention) return mention;
  const id = String(input || "").replace(/[<@!>]/g, "");
  return client.users.fetch(id).catch(() => null);
}

module.exports = {
  name: "whitelist",
  aliases: ["wl"],
  description: "Antinuke bypass list (these users are never punished).",
  category: "Antinuke",
  cooldown: 5,
  userPermissions: [PermissionsBitField.Flags.ManageGuild],

  run: async (client, message, args) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    const sub = (args[0] || "").toLowerCase();

    try {
      const doc = await getOrCreate(message.guild.id);

      if (!sub || sub === "list" || sub === "show") {
        const list = (doc.whitelist || []).map((id) => `> <@${id}> (\`${id}\`)`).join("\n") || "> _Empty — everyone untrusted is guarded._";
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setTitle(`Antinuke whitelist (${doc.whitelist?.length || 0})`)
          .setDescription(list)] });
      }

      if (sub === "reset") {
        doc.whitelist = [];
        await doc.save().catch(() => {});
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${tick} | Whitelist cleared.`)] });
      }

      if (!["add", "remove"].includes(sub)) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | Usage: \`whitelist <add|remove|list|reset> [@user]\``)] });
      }
      const user = await resolveUser(client, message, args[1]);
      if (!user) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | Mention a user or provide a valid user ID.`)] });
      }
      if (user.id === client.user.id) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | I'm always bypassed already.`)] });
      }
      if (sub === "add") {
        if (doc.whitelist?.includes(user.id)) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${cross} | **${user.tag}** is already whitelisted.`)] });
        }
        doc.whitelist = [...(doc.whitelist || []), user.id];
        await doc.save().catch(() => {});
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${tick} | **${user.tag}** whitelisted — antinuke will ignore them.`)] });
      }
      if (!doc.whitelist?.includes(user.id)) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | **${user.tag}** is not whitelisted.`)] });
      }
      doc.whitelist = doc.whitelist.filter((id) => id !== user.id);
      await doc.save().catch(() => {});
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${tick} | **${user.tag}** removed from whitelist.`)] });
    } catch (err) {
      console.error("[WHITELIST]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },
};
