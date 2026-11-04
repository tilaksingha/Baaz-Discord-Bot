const { EmbedBuilder, PermissionsBitField, SlashCommandBuilder } = require("discord.js");
const Autoreact = require("../../models/AutoreactSchema.js");

const MAX_PER_GUILD = 25;
const MAX_EMOJIS = 5;
const CUSTOM_EMOJI = /^<a?:\w+:\d+>$/;

// Prefix-only command (no slash — keeps global slash slots free).
// Usage:
//   react add <trigger> <emoji...>  → react when a message contains trigger
//   react remove <trigger>          → delete a trigger
//   react list                      → list all triggers
//   react reset                     → delete all triggers
// Match is case-insensitive substring. Trigger is a single word.

module.exports = {
  name: "react",
  aliases: [],
  description: "Auto-react with emojis when a trigger word appears.",
  category: "Automations",
  cooldown: 5,
  userPermissions: [PermissionsBitField.Flags.ManageGuild],

  run: async (client, message, args, prefix) => {
    const sub = (args[0] || "").toLowerCase();
    const tick = client.emoji.tick;
    const cross = client.emoji.cross;

    const usage = new EmbedBuilder()
      .setColor(client.color)
      .setTitle("Autoreact")
      .setDescription(
        `Auto-react when a message contains a trigger word.\n\n` +
        `\`${prefix}react add <trigger> <emoji...>\` — add a trigger (max ${MAX_EMOJIS} emojis)\n` +
        `\`${prefix}react remove <trigger>\` — delete a trigger\n` +
        `\`${prefix}react list\` — list all triggers\n` +
        `\`${prefix}react reset\` — delete all triggers`
      );

    try {
      if (!sub) return message.channel.send({ embeds: [usage] });

      // List
      if (sub === "list" || sub === "config") {
        const all = await Autoreact.find({ guildId: message.guild.id }).lean();
        if (!all.length) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | No autoreact triggers in this server. Add one with \`${prefix}react add <trigger> <emoji>\``)],
          });
        }
        const lines = all.slice(0, 25).map((r) => `> \`${r.trigger}\` → ${r.emojis.join(" ")}`);
        return message.channel.send({
          embeds: [
            new EmbedBuilder()
              .setColor(client.color)
              .setTitle(`Autoreact triggers (${all.length}/${MAX_PER_GUILD})`)
              .setDescription(lines.join("\n") + (all.length > 25 ? `\n> …and ${all.length - 25} more` : "")),
          ],
        });
      }

      // Reset all
      if (sub === "reset") {
        const res = await Autoreact.deleteMany({ guildId: message.guild.id });
        return message.channel.send({
          embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${tick} | Cleared ${res.deletedCount || 0} autoreact trigger(s).`)],
        });
      }

      // Add
      if (sub === "add") {
        const trigger = (args[1] || "").toLowerCase();
        const emojis = [...new Set(args.slice(2))];
        if (!trigger || !emojis.length) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Usage: \`${prefix}react add <trigger> <emoji...>\``)],
          });
        }
        if (trigger.length > 50) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Trigger must be under 50 characters.`)],
          });
        }
        if (emojis.length > MAX_EMOJIS) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Max ${MAX_EMOJIS} emojis per trigger.`)],
          });
        }
        for (const e of emojis) {
          if (!CUSTOM_EMOJI.test(e) && /\s/.test(e)) {
            return message.channel.send({
              embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Invalid emoji \`${e}\`. Use server emojis or standard emoji.`)],
            });
          }
        }

        const existing = await Autoreact.findOne({ guildId: message.guild.id, trigger });
        if (existing) {
          existing.emojis = emojis;
          await existing.save();
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${tick} | Trigger \`${trigger}\` updated → ${emojis.join(" ")}`)],
          });
        }
        const count = await Autoreact.countDocuments({ guildId: message.guild.id });
        if (count >= MAX_PER_GUILD) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Max ${MAX_PER_GUILD} triggers reached. Remove one first.`)],
          });
        }
        await Autoreact.create({ guildId: message.guild.id, trigger, emojis });
        return message.channel.send({
          embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${tick} | Trigger \`${trigger}\` added → ${emojis.join(" ")}`)],
        });
      }

      // Remove
      if (sub === "remove" || sub === "delete") {
        const trigger = (args[1] || "").toLowerCase();
        if (!trigger) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Usage: \`${prefix}react remove <trigger>\``)],
          });
        }
        const deleted = await Autoreact.findOneAndDelete({ guildId: message.guild.id, trigger });
        if (!deleted) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Trigger \`${trigger}\` not found.`)],
          });
        }
        return message.channel.send({
          embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${tick} | Trigger \`${trigger}\` removed.`)],
        });
      }

      return message.channel.send({ embeds: [usage] });
    } catch (err) {
      console.error("[AUTOREACT]", err?.message || err);
      return message.channel.send({
        embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong. Please try again.`)],
      });
    }
  },

  // ---------- slash path (info only — setup stays prefix) ----------
  data: new SlashCommandBuilder()
    .setName("autoreact")
    .setDescription("How to use autoreact (setup via prefix)"),

  slashRun: async (client, interaction) => {
    const prefix = interaction.guild?.prefix || client.config.prefix || ".";
    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(client.color)
          .setTitle("Autoreact — how to use")
          .setDescription(
            `Auto-react when a message contains a trigger word. Setup uses **prefix commands** (note: the setup command is \`${prefix}react\`):\n\n` +
            `\`${prefix}react add <trigger> <emoji...>\` — add a trigger\n` +
            `\`${prefix}react remove <trigger>\` — delete it\n` +
            `\`${prefix}react list\` — list all triggers\n` +
            `\`${prefix}react reset\` — delete all triggers`
          ),
      ],
    });
  },
};
