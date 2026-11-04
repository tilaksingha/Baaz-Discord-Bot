const { EmbedBuilder, PermissionsBitField, SlashCommandBuilder } = require("discord.js");
const Autoresponder = require("../../models/AutoresponderSchema.js");

const MAX_PER_GUILD = 50;
const MAX_NAME_LEN = 50;
const MAX_RESPONSE_LEN = 1500;

// Prefix-only command (no slash — keeps global slash slots free).
// Usage:
//   autoresponder create <name> <message...>  → create a trigger
//   autoresponder edit <name> <message...>    → edit a trigger's reply
//   autoresponder delete <name>               → delete a trigger
//   autoresponder config                      → list all triggers
// Trigger fires on exact (case-insensitive) message match.

module.exports = {
  name: "autoresponder",
  aliases: [],
  description: "Create automatic replies for trigger words.",
  category: "Automations",
  cooldown: 5,
  userPermissions: [PermissionsBitField.Flags.ManageGuild],

  run: async (client, message, args, prefix) => {
    const sub = (args[0] || "").toLowerCase();
    const tick = client.emoji.tick;
    const cross = client.emoji.cross;

    const usage = new EmbedBuilder()
      .setColor(client.color)
      .setTitle("Autoresponder")
      .setDescription(
        `Auto-reply when someone sends an exact trigger word.\n\n` +
        `\`${prefix}autoresponder create <name> <message>\` — create a trigger\n` +
        `\`${prefix}autoresponder edit <name> <message>\` — edit a trigger\n` +
        `\`${prefix}autoresponder delete <name>\` — delete a trigger\n` +
        `\`${prefix}autoresponder config\` — list all triggers`
      );

    try {
      if (!sub) return message.channel.send({ embeds: [usage] });

      // List all
      if (sub === "config" || sub === "list") {
        const all = await Autoresponder.find({ guildId: message.guild.id }).lean();
        if (!all.length) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | No autoresponders in this server. Create one with \`${prefix}autoresponder create <name> <message>\``)],
          });
        }
        const lines = all.slice(0, 30).map((r) => `> \`${r.name}\` → ${String(r.response).slice(0, 80)}${String(r.response).length > 80 ? "…" : ""}`);
        return message.channel.send({
          embeds: [
            new EmbedBuilder()
              .setColor(client.color)
              .setTitle(`Autoresponders (${all.length}/${MAX_PER_GUILD})`)
              .setDescription(lines.join("\n") + (all.length > 30 ? `\n> …and ${all.length - 30} more` : "")),
          ],
        });
      }

      // Create / edit
      if (sub === "create" || sub === "edit") {
        const name = (args[1] || "").toLowerCase();
        const response = args.slice(2).join(" ");
        if (!name || !response) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Usage: \`${prefix}autoresponder ${sub} <name> <message>\``)],
          });
        }
        if (name.length > MAX_NAME_LEN) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Trigger name must be under ${MAX_NAME_LEN} characters.`)],
          });
        }
        if (response.length > MAX_RESPONSE_LEN) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Reply must be under ${MAX_RESPONSE_LEN} characters.`)],
          });
        }

        const existing = await Autoresponder.findOne({ guildId: message.guild.id, name });

        if (sub === "create") {
          if (existing) {
            return message.channel.send({
              embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | \`${name}\` already exists. Use \`${prefix}autoresponder edit <name> <message>\` to change it.`)],
            });
          }
          const count = await Autoresponder.countDocuments({ guildId: message.guild.id });
          if (count >= MAX_PER_GUILD) {
            return message.channel.send({
              embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Max ${MAX_PER_GUILD} autoresponders reached. Delete one first.`)],
            });
          }
          await Autoresponder.create({ guildId: message.guild.id, name, response });
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${tick} | Autoresponder \`${name}\` created.`)],
          });
        }

        // edit
        if (!existing) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | \`${name}\` not found. Use \`${prefix}autoresponder create <name> <message>\` first.`)],
          });
        }
        existing.response = response;
        await existing.save();
        return message.channel.send({
          embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${tick} | Autoresponder \`${name}\` updated.`)],
        });
      }

      // Delete
      if (sub === "delete" || sub === "remove") {
        const name = (args[1] || "").toLowerCase();
        if (!name) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Usage: \`${prefix}autoresponder delete <name>\``)],
          });
        }
        const deleted = await Autoresponder.findOneAndDelete({ guildId: message.guild.id, name });
        if (!deleted) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | \`${name}\` not found.`)],
          });
        }
        return message.channel.send({
          embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${tick} | Autoresponder \`${name}\` deleted.`)],
        });
      }

      return message.channel.send({ embeds: [usage] });
    } catch (err) {
      console.error("[AUTORESPONDER]", err?.message || err);
      return message.channel.send({
        embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong. Please try again.`)],
      });
    }
  },

  // ---------- slash path (info only — setup stays prefix) ----------
  data: new SlashCommandBuilder()
    .setName("autoresponder")
    .setDescription("How to use autoresponder (setup via prefix)"),

  slashRun: async (client, interaction) => {
    const prefix = interaction.guild?.prefix || client.config.prefix || ".";
    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(client.color)
          .setTitle("Autoresponder — how to use")
          .setDescription(
            `Auto-reply when someone sends an exact trigger word. Setup uses **prefix commands**:\n\n` +
            `\`${prefix}autoresponder create <name> <message>\` — create a trigger\n` +
            `\`${prefix}autoresponder edit <name> <message>\` — edit it\n` +
            `\`${prefix}autoresponder delete <name>\` — delete it\n` +
            `\`${prefix}autoresponder config\` — list all triggers`
          ),
      ],
    });
  },
};
