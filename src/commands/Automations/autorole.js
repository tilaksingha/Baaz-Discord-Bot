const { EmbedBuilder, PermissionsBitField, SlashCommandBuilder } = require("discord.js");
const Autorole = require("../../models/AutoroleSchema.js");

const MAX_ROLES = 5;

// Prefix-only command (no slash — keeps global slash slots free).
// Usage:
//   autorole                                  → overview + current status
//   autorole humans add <role>               → add a human autorole
//   autorole humans remove <role>            → remove a human autorole
//   autorole humans                           → list human autoroles
//   autorole bots add <role>                  → add a bot autorole
//   autorole bots remove <role>               → remove a bot autorole
//   autorole bots                             → list bot autoroles
//   autorole config                           → full configuration
//   autorole reset humans|bots|all            → clear stored roles

function resolveRole(message, input) {
  if (!input) return null;
  const mention = message.mentions.roles.first();
  if (mention) return mention;
  const id = input.replace(/[<@&>]/g, "");
  return message.guild.roles.cache.get(id) || null;
}

function roleLine(guild, roleId) {
  const role = guild.roles.cache.get(roleId);
  return role ? `${role} (\`${role.id}\`)` : `\`Deleted role\` (\`${roleId}\`)`;
}

async function getDoc(guildId) {
  let doc = await Autorole.findOne({ guildId });
  if (!doc) doc = new Autorole({ guildId, humans: [], bots: [] });
  return doc;
}

module.exports = {
  name: "autorole",
  aliases: [],
  description: "Setup automatic roles for humans and bots on join.",
  category: "Automations",
  cooldown: 5,
  userPermissions: [PermissionsBitField.Flags.ManageGuild],
  botPermissions: [PermissionsBitField.Flags.ManageRoles],

  run: async (client, message, args, prefix) => {
    const sub = (args[0] || "").toLowerCase();
    const tick = client.emoji.tick;
    const cross = client.emoji.cross;

    const usage = new EmbedBuilder()
      .setColor(client.color)
      .setTitle("Autorole")
      .setDescription(
        `Automatically assign roles when members join.\n\n` +
        `\`${prefix}autorole humans add <role>\` — add a human autorole\n` +
        `\`${prefix}autorole humans remove <role>\` — remove a human autorole\n` +
        `\`${prefix}autorole humans\` — list human autoroles\n` +
        `\`${prefix}autorole bots add <role>\` — add a bot autorole\n` +
        `\`${prefix}autorole bots remove <role>\` — remove a bot autorole\n` +
        `\`${prefix}autorole bots\` — list bot autoroles\n` +
        `\`${prefix}autorole config\` — show full configuration\n` +
        `\`${prefix}autorole reset humans|bots|all\` — clear stored roles`
      );

    try {
      // Overview (no args)
      if (!sub) {
        const doc = await Autorole.findOne({ guildId: message.guild.id });
        const humans = doc?.humans?.length || 0;
        const bots = doc?.bots?.length || 0;
        const embed = new EmbedBuilder()
          .setColor(client.color)
          .setTitle("Autorole")
          .setDescription(
            `${tick} | Autorole system\n\n` +
            `> Humans: \`${humans}/${MAX_ROLES}\` roles\n` +
            `> Bots: \`${bots}/${MAX_ROLES}\` roles\n\n` +
            `Use \`${prefix}autorole config\` to view, or see below to manage.`
          )
          .addFields({ name: "Manage", value: `\`${prefix}autorole humans add <role>\`\n\`${prefix}autorole bots add <role>\`\n\`${prefix}autorole reset all\`` });
        return message.channel.send({ embeds: [embed] });
      }

      // Full config
      if (sub === "config") {
        const doc = await Autorole.findOne({ guildId: message.guild.id });
        const humans = doc?.humans?.length
          ? doc.humans.map((id) => `> ${roleLine(message.guild, id)}`).join("\n")
          : "> _None_";
        const bots = doc?.bots?.length
          ? doc.bots.map((id) => `> ${roleLine(message.guild, id)}`).join("\n")
          : "> _None_";
        return message.channel.send({
          embeds: [
            new EmbedBuilder()
              .setColor(client.color)
              .setTitle("Autorole Config")
              .addFields(
                { name: `Humans (${doc?.humans?.length || 0}/${MAX_ROLES})`, value: humans },
                { name: `Bots (${doc?.bots?.length || 0}/${MAX_ROLES})`, value: bots },
              ),
          ],
        });
      }

      // Reset
      if (sub === "reset") {
        const target = (args[1] || "").toLowerCase();
        if (!["humans", "bots", "all"].includes(target)) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Usage: \`${prefix}autorole reset humans|bots|all\``)],
          });
        }
        const doc = await getDoc(message.guild.id);
        if (target === "all") { doc.humans = []; doc.bots = []; }
        else doc[target] = [];
        await doc.save();
        return message.channel.send({
          embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${tick} | Autorole ${target} config has been cleared.`)],
        });
      }

      // humans / bots groups
      if (sub === "humans" || sub === "bots") {
        const group = sub;
        const action = (args[1] || "").toLowerCase();
        const doc = await getDoc(message.guild.id);

        // List mode: `autorole humans` / `autorole bots`
        if (!action) {
          const list = doc[group].length
            ? doc[group].map((id) => `> ${roleLine(message.guild, id)}`).join("\n")
            : "> _None_";
          return message.channel.send({
            embeds: [
              new EmbedBuilder()
                .setColor(client.color)
                .setTitle(`Autorole ${group} (${doc[group].length}/${MAX_ROLES})`)
                .setDescription(list)
                .addFields({ name: "Manage", value: `\`${prefix}autorole ${group} add <role>\`\n\`${prefix}autorole ${group} remove <role>\`` }),
            ],
          });
        }

        if (!["add", "remove"].includes(action)) return message.channel.send({ embeds: [usage] });

        const role = resolveRole(message, args[2]);
        if (!role) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Role not found. Mention a role or provide a valid role ID.`)],
          });
        }
        if (role.id === message.guild.id) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | @everyone cannot be used as an autorole.`)],
          });
        }
        if (role.managed) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Integration/bot roles cannot be used as autoroles.`)],
          });
        }
        const botTop = message.guild.members.me.roles.highest;
        if (role.position >= botTop.position) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | I cannot assign ${role} — it is above my highest role. Move my role higher first.`)],
          });
        }

        if (action === "add") {
          if (doc[group].includes(role.id)) {
            return message.channel.send({
              embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | ${role} is already an autorole for ${group}.`)],
            });
          }
          if (doc[group].length >= MAX_ROLES) {
            return message.channel.send({
              embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Max ${MAX_ROLES} ${group} autoroles reached. Remove one first.`)],
            });
          }
          doc[group].push(role.id);
          await doc.save();
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${tick} | ${role} will now be assigned to new ${group === "humans" ? "members" : "bots"}.`)],
          });
        }

        // remove
        if (!doc[group].includes(role.id)) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | ${role} is not an autorole for ${group}.`)],
          });
        }
        doc[group] = doc[group].filter((id) => id !== role.id);
        await doc.save();
        return message.channel.send({
          embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${tick} | ${role} removed from ${group} autoroles.`)],
        });
      }

      return message.channel.send({ embeds: [usage] });
    } catch (err) {
      console.error("[AUTOROLE]", err?.message || err);
      return message.channel.send({
        embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong. Please try again.`)],
      });
    }
  },

  // ---------- slash path (info only — setup stays prefix) ----------
  data: new SlashCommandBuilder()
    .setName("autorole")
    .setDescription("How to use autorole (setup via prefix)"),

  slashRun: async (client, interaction) => {
    const prefix = interaction.guild?.prefix || client.config.prefix || ".";
    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(client.color)
          .setTitle("Autorole — how to use")
          .setDescription(
            `Assign roles automatically when members join. Setup uses **prefix commands**:\n\n` +
            `\`${prefix}autorole humans add <role>\` — add a human autorole\n` +
            `\`${prefix}autorole humans remove <role>\` — remove it\n` +
            `\`${prefix}autorole bots add <role>\` — add a bot autorole\n` +
            `\`${prefix}autorole config\` — view configuration\n` +
            `\`${prefix}autorole reset humans|bots|all\` — clear`
          ),
      ],
    });
  },
};
