const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const Vcrole = require("../../models/VcroleSchema.js");

// Prefix-only (Automations category — no slash, protects the slash budget).
// Usage:
//   vcrole add @role     → assign on voice join (max 3)
//   vcrole remove @role  → stop assigning (also strips from testing? no — config only)
//   vcrole config        → view
//   vcrole reset         → clear all
// Roles are added on join and removed on leave, best-effort.

const MAX_ROLES = 3;

function resolveRole(message, input) {
  if (!input) return null;
  const hit = message.mentions.roles.first();
  if (hit) return hit;
  return message.guild.roles.cache.get(String(input).replace(/[<@&>]/g, "")) || null;
}

module.exports = {
  name: "vcrole",
  aliases: ["vcroles"],
  description: "Auto-assign roles while members are in voice.",
  category: "Automations",
  cooldown: 5,
  userPermissions: [PermissionsBitField.Flags.ManageGuild],
  botPermissions: [PermissionsBitField.Flags.ManageRoles],

  run: async (client, message, args, prefix) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    const sub = (args[0] || "").toLowerCase();

    const usage = new EmbedBuilder().setColor(client.color).setDescription(
      `${cross} | Usage:\n\`${prefix}vcrole add @role\`\n\`${prefix}vcrole remove @role\`\n\`${prefix}vcrole config\` / \`${prefix}vcrole reset\``);

    try {
      let doc = await Vcrole.findOne({ guildId: message.guild.id }).catch(() => null);
      if (!doc) {
        doc = new Vcrole({ guildId: message.guild.id });
        await doc.save().catch(() => {});
      }

      if (!sub || sub === "config" || sub === "show" || sub === "list") {
        const list = doc.roles?.length
          ? doc.roles.map((id) => {
            const r = message.guild.roles.cache.get(id);
            return r ? `> ${r}` : `> \`deleted role\` (\`${id}\`)`;
          }).join("\n")
          : "> _None — add with `vcrole add @role` (applies on next voice join)._";
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setTitle(`Voice roles (${doc.roles?.length || 0}/${MAX_ROLES})`)
          .setDescription(list)] });
      }

      if (sub === "reset") {
        doc.roles = [];
        await doc.save().catch(() => {});
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${tick} | Voice roles cleared.`)] });
      }

      if (!["add", "remove"].includes(sub)) return message.reply({ embeds: [usage] });
      const role = resolveRole(message, args[1]);
      if (!role) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | Role not found. Mention a role or provide a valid role ID.`)] });
      }
      if (role.id === message.guild.id || role.managed) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | That role can't be a voice role.`)] });
      }

      if (sub === "add") {
        if (role.position >= message.guild.members.me.roles.highest.position) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${cross} | ${role} is above my highest role — move my role higher first.`)] });
        }
        if (doc.roles.includes(role.id)) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${cross} | ${role} is already a voice role.`)] });
        }
        if (doc.roles.length >= MAX_ROLES) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${cross} | Max ${MAX_ROLES} voice roles. Remove one first.`)] });
        }
        doc.roles.push(role.id);
        await doc.save().catch(() => {});
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${tick} | ${role} will be assigned on voice join (removed on leave).`)] });
      }

      if (!doc.roles.includes(role.id)) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | ${role} is not a voice role.`)] });
      }
      doc.roles = doc.roles.filter((id) => id !== role.id);
      await doc.save().catch(() => {});
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${tick} | ${role} is no longer a voice role.`)] });
    } catch (err) {
      console.error("[VCROLE]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },
};
