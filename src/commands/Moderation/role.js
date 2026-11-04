const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const { hierarchyCheck, resolveMember, modLog } = require("../../utils/moderation.js");

// Usage (prefix-only):
//   role add @member @role | role remove @member @role
//   role create <name> [hexColor] | role delete <role>
//   role humans @role | role bots @role   (bulk assign, capped at 50)

const MAX_BULK = 50;

function resolveRole(message, input) {
  if (!input) return null;
  const hit = message.mentions.roles.first();
  if (hit) return hit;
  return message.guild.roles.cache.get(String(input).replace(/[<@&>]/g, "")) || null;
}

function assignable(message, role) {
  if (!role) return "Role not found. Mention a role or provide a valid role ID.";
  if (role.id === message.guild.id) return "You can't manage @everyone.";
  if (role.managed) return "Integration/bot roles can't be managed.";
  if (role.position >= message.guild.members.me.roles.highest.position) {
    return `${role} is above my highest role — move my role higher first.`;
  }
  return null;
}

module.exports = {
  name: "role",
  aliases: [],
  description: "Manage member roles (add/remove/create/delete/bulk).",
  category: "Moderation",
  cooldown: 5,
  userPermissions: [PermissionsBitField.Flags.ManageRoles],
  botPermissions: [PermissionsBitField.Flags.ManageRoles],

  run: async (client, message, args) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    const sub = (args[0] || "").toLowerCase();

    const usage = new EmbedBuilder().setColor(client.color).setDescription(
      `${cross} | Usage:\n\`role add @member @role\`\n\`role remove @member @role\`\n\`role create <name> [hexColor]\`\n\`role delete <role>\`\n\`role humans @role\` / \`role bots @role\``);

    try {
      // ---- add / remove single ----
      if (sub === "add" || sub === "remove") {
        const target = await resolveMember(message.guild, args[1]);
        if (!target) return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Member not found.`)] });
        const blocked = hierarchyCheck(message.member, target, message.guild.members.me);
        if (blocked) return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | ${blocked}`)] });
        const role = resolveRole(message, args[2]);
        const problem = assignable(message, role);
        if (problem) return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | ${problem}`)] });

        if (sub === "add") {
          if (target.roles.cache.has(role.id)) {
            return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | They already have ${role}.`)] });
          }
          await target.roles.add(role, `role add by ${message.author.tag}`);
          await modLog(client, message.guild.id, "Role Added",
            `> **User:** ${target.user.tag}\n> **Role:** ${role}\n> **By:** ${message.author.tag}`);
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${tick} | Added ${role} to **${target.user.tag}**.`)] });
        }
        if (!target.roles.cache.has(role.id)) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | They don't have ${role}.`)] });
        }
        await target.roles.remove(role, `role remove by ${message.author.tag}`);
        await modLog(client, message.guild.id, "Role Taken",
          `> **User:** ${target.user.tag}\n> **Role:** ${role}\n> **By:** ${message.author.tag}`);
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${tick} | Removed ${role} from **${target.user.tag}**.`)] });
      }

      // ---- create / delete ----
      if (sub === "create") {
        const rest = args.slice(1);
        const colorArg = rest.find((a) => /^#?[0-9a-fA-F]{6}$/.test(a));
        const name = rest.filter((a) => a !== colorArg).join(" ");
        if (!name) return message.reply({ embeds: [usage] });
        const role = await message.guild.roles.create({
          name: name.slice(0, 100),
          color: colorArg ? `#${colorArg.replace("#", "")}` : undefined,
          reason: `role create by ${message.author.tag}`,
        });
        await modLog(client, message.guild.id, "Role Created",
          `> **Role:** ${role}\n> **By:** ${message.author.tag}`);
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${tick} | Created ${role}.`)] });
      }
      if (sub === "delete") {
        const role = resolveRole(message, args[1]);
        const problem = assignable(message, role);
        if (problem) return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | ${problem}`)] });
        const roleName = role.name;
        await role.delete(`role delete by ${message.author.tag}`);
        await modLog(client, message.guild.id, "Role Deleted",
          `> **Role:** \`${roleName}\`\n> **By:** ${message.author.tag}`);
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${tick} | Deleted **${roleName}**.`)] });
      }

      // ---- bulk humans / bots ----
      if (sub === "humans" || sub === "bots") {
        const role = resolveRole(message, args[1]);
        const problem = assignable(message, role);
        if (problem) return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | ${problem}`)] });
        const members = (await message.guild.members.fetch()).filter((m) =>
          !m.user.bot === (sub === "humans") && !m.roles.cache.has(role.id));
        const targets = [...members.values()].slice(0, MAX_BULK);
        if (!targets.length) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | No eligible ${sub} found.`)] });
        }
        let done = 0;
        for (const m of targets) {
          try { await m.roles.add(role, `bulk ${sub} by ${message.author.tag}`); done++; } catch {}
        }
        await modLog(client, message.guild.id, "Bulk Role Add",
          `> **Role:** ${role}\n> **Group:** ${sub}\n> **Added:** \`${done}/${targets.length}\`\n> **By:** ${message.author.tag}`);
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${tick} | Added ${role} to **${done}** ${sub}${targets.length >= MAX_BULK ? ` (capped at ${MAX_BULK} per run)` : ""}.`)] });
      }

      return message.reply({ embeds: [usage] });
    } catch (err) {
      console.error("[ROLE]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },
};
