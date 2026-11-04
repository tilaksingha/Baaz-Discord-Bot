const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const { getOrCreate } = require("../../utils/antinuke.js");

// Usage: extraowner add|remove|list|reset [@user]  (prefix-only)
// Extra owners bypass antinuke like the server owner. Only the server owner
// (or a bot owner) may manage this list.

function canManage(client, message) {
  if ((client.config.ownerIDS || []).includes(message.author.id)) return true;
  return message.author.id === message.guild.ownerId;
}

async function resolveUser(client, message, input) {
  const mention = message.mentions.users.first();
  if (mention) return mention;
  const id = String(input || "").replace(/[<@!>]/g, "");
  return client.users.fetch(id).catch(() => null);
}

module.exports = {
  name: "extraowner",
  aliases: ["extraown"],
  description: "Trusted admins who bypass antinuke (server owner only).",
  category: "Antinuke",
  cooldown: 5,
  userPermissions: [PermissionsBitField.Flags.ManageGuild],

  run: async (client, message, args) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    if (!canManage(client, message)) {
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${cross} | Only the **server owner** (or bot owner) can manage extra owners.`)] });
    }
    const sub = (args[0] || "").toLowerCase();

    try {
      const doc = await getOrCreate(message.guild.id);

      if (!sub || sub === "list" || sub === "show") {
        const list = (doc.extraOwners || []).map((id) => `> <@${id}> (\`${id}\`)`).join("\n") || "> _Empty._";
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setTitle(`Extra owners (${doc.extraOwners?.length || 0})`)
          .setDescription(list)] });
      }

      if (sub === "reset") {
        doc.extraOwners = [];
        await doc.save().catch(() => {});
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${tick} | Extra owners cleared.`)] });
      }

      if (!["add", "remove"].includes(sub)) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | Usage: \`extraowner <add|remove|list|reset> [@user]\``)] });
      }
      const user = await resolveUser(client, message, args[1]);
      if (!user) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | Mention a user or provide a valid user ID.`)] });
      }
      if (user.bot) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | Bots can't be extra owners.`)] });
      }
      if (sub === "add") {
        if (doc.extraOwners?.includes(user.id)) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${cross} | **${user.tag}** is already an extra owner.`)] });
        }
        doc.extraOwners = [...(doc.extraOwners || []), user.id];
        await doc.save().catch(() => {});
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${tick} | **${user.tag}** is now an extra owner — antinuke will ignore them.`)] });
      }
      if (!doc.extraOwners?.includes(user.id)) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | **${user.tag}** is not an extra owner.`)] });
      }
      doc.extraOwners = doc.extraOwners.filter((id) => id !== user.id);
      await doc.save().catch(() => {});
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${tick} | **${user.tag}** removed from extra owners.`)] });
    } catch (err) {
      console.error("[EXTRAOWNER]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },
};
