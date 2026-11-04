const { EmbedBuilder, MessageFlags, PermissionsBitField, SlashCommandBuilder } = require("discord.js");
const Logging = require("../../models/LoggingSchema.js");
const {
  TYPES,
  TYPE_LABEL,
  getConfig,
  dropCache,
  autoSetup,
  manualSetup,
  resetLogging,
} = require("../../utils/loggingEngine.js");

// Prefix: full suite (setup/auto/config/enable/disable/reset + info).
// Slash: /logging info + /logging auto only (other ops stay prefix-only).
// Usage:
//   logging                        → how-to info
//   logging setup                  → dashboard pointer + manual/auto paths
//   logging setup <type> #channel  → wire one log type manually
//   logging auto                   → create Server Logs category + 7 channels + webhooks
//   logging config                 → view configuration
//   logging enable [type]          → enable all or one type
//   logging disable [type]         → disable all or one type
//   logging reset confirm          → clear config (+ delete auto-created channels)

function infoEmbed(client, prefix) {
  return new EmbedBuilder()
    .setColor(client.color)
    .setTitle("Logging — how to use")
    .setDescription(
      `Server events are delivered to private log channels **via webhooks** (the bot never posts there itself).\n\n` +
      `**Setup (pick one)**\n` +
      `> \`${prefix}logging auto\` — create a \`Server Logs\` category (admins-only) with 7 channels + webhooks\n` +
      `> \`${prefix}logging setup <type> #channel\` — wire one type to your own channel\n` +
      `> Types: ${TYPES.map((t) => `\`${t}\``).join(" ")}\n\n` +
      `**Manage**\n` +
      `> \`${prefix}logging config\` — view configuration\n` +
      `> \`${prefix}logging enable [type]\` / \`${prefix}logging disable [type]\` — toggle all or one type\n` +
      `> \`${prefix}logging reset confirm\` — clear config (deletes auto-created channels)\n\n` +
      `**Channels created by auto:** message-logs, member-logs, voice-logs, server-logs, role-logs, channel-logs, mod-logs`
    );
}

function channelLine(guild, id) {
  if (!id) return "_not set_";
  const ch = guild.channels.cache.get(id);
  return ch ? `${ch} ` : `<#${id}> `;
}

module.exports = {
  name: "logging",
  aliases: ["logs", "log"],
  description: "Setup server logging to private webhook channels.",
  category: "Logging",
  cooldown: 5,
  userPermissions: [PermissionsBitField.Flags.ManageGuild],
  botPermissions: [PermissionsBitField.Flags.ManageChannels, PermissionsBitField.Flags.ManageWebhooks],

  run: async (client, message, args, prefix) => {
    const sub = (args[0] || "").toLowerCase();
    const tick = client.emoji.tick;
    const cross = client.emoji.cross;

    try {
      // Info
      if (!sub || sub === "info" || sub === "help") {
        return message.channel.send({ embeds: [infoEmbed(client, prefix)] });
      }

      // Setup — bare shows dashboard pointer; with args wires one type.
      if (sub === "setup") {
        if (!args[1]) {
          return message.channel.send({
            embeds: [
              new EmbedBuilder()
                .setColor(client.color)
                .setTitle("Logging setup")
                .setDescription(
                  `**Recommended:** \`${prefix}logging auto\` — builds everything in seconds.\n\n` +
                  `**Manual:** \`${prefix}logging setup <type> #channel\`\n` +
                  `> Types: ${TYPES.map((t) => `\`${t}\``).join(" ")}\n` +
                  `> Example: \`${prefix}logging setup message #message-logs\`\n\n` +
                  `Full web-dashboard setup lives in the support server.`
                ),
            ],
          });
        }
        const type = args[1].toLowerCase();
        const channel = message.mentions.channels.first() || message.guild.channels.cache.get(args[2]);
        if (!TYPES.includes(type) || !channel) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Usage: \`${prefix}logging setup <${TYPES.join("|")}> #channel\``)],
          });
        }
        await manualSetup(client, message.guild, type, channel);
        return message.channel.send({
          embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${tick} | **${TYPE_LABEL[type]}** will now be sent to ${channel} via webhook.`)],
        });
      }

      // Auto setup
      if (sub === "auto") {
        const status = await message.channel.send({
          embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${client.emoji.system} | Creating Server Logs category + 7 channels…`)],
        }).catch(() => null);
        try {
          await autoSetup(client, message.guild);
          const done = new EmbedBuilder()
            .setColor(client.color)
            .setDescription(`${tick} | Logging is live — 7 private channels under **Server Logs** (admins-only), delivered via webhooks.`);
          if (status) await status.edit({ embeds: [done] }).catch(() => {});
          else await message.channel.send({ embeds: [done] }).catch(() => {});
        } catch (err) {
          const fail = new EmbedBuilder().setColor(client.color).setDescription(`${cross} | ${err.message}`);
          if (status) await status.edit({ embeds: [fail] }).catch(() => {});
          else await message.channel.send({ embeds: [fail] }).catch(() => {});
        }
        return;
      }

      // Config
      if (sub === "config") {
        const doc = await getConfig(message.guild.id, true);
        if (!doc || !Object.keys(doc.channels || {}).length) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Logging is not set up. Run \`${prefix}logging auto\` first.`)],
          });
        }
        const fields = TYPES.filter((t) => doc.channels?.[t]).map((t) => ({
          name: `${doc.types?.[t] === false ? "🔴" : "🟢"} ${TYPE_LABEL[t]}`,
          value: channelLine(message.guild, doc.channels[t]),
          inline: true,
        }));
        return message.channel.send({
          embeds: [
            new EmbedBuilder()
              .setColor(client.color)
              .setTitle(`Logging config — ${doc.enabled === false ? "disabled" : "enabled"}`)
              .addFields(fields.length ? fields : [{ name: "Channels", value: "_None_" }]),
          ],
        });
      }

      // Enable / disable (all or one type)
      if (sub === "enable" || sub === "disable") {
        const on = sub === "enable";
        const type = (args[1] || "").toLowerCase();
        const doc = await Logging.findOne({ guildId: message.guild.id });
        if (!doc) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Logging is not set up. Run \`${prefix}logging auto\` first.`)],
          });
        }
        if (type) {
          if (!TYPES.includes(type)) {
            return message.channel.send({
              embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Unknown type. Choose: ${TYPES.join(", ")}`)],
            });
          }
          doc.types = { ...(doc.types || {}), [type]: on };
        } else {
          doc.enabled = on;
        }
        await doc.save();
        dropCache(message.guild.id);
        return message.channel.send({
          embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${tick} | ${type ? `**${TYPE_LABEL[type]}**` : "Logging"} ${on ? "enabled" : "disabled"}.`)],
        });
      }

      // Reset (two-step)
      if (sub === "reset") {
        if ((args[1] || "").toLowerCase() !== "confirm") {
          return message.channel.send({
            embeds: [
              new EmbedBuilder()
                .setColor(client.color)
                .setDescription(`${client.emoji.warn} | This clears the logging config${(await getConfig(message.guild.id))?.autoCreated ? " and **deletes** the auto-created Server Logs channels" : ""}.\nRun \`${prefix}logging reset confirm\` to proceed.`),
            ],
          });
        }
        const result = await resetLogging(client, message.guild);
        if (result.cleared) {
          return message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${tick} | Logging configuration cleared.`)]
          });
        }
        return message.channel.send({
          embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Reset failed: ${result.error || "nothing to reset"}`)]
        });
      }

      return message.channel.send({ embeds: [infoEmbed(client, prefix)] });
    } catch (err) {
      console.error("[LOGGING]", err?.message || err);
      return message.channel.send({
        embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong. Please try again.`)],
      }).catch(() => {});
    }
  },

  // ---------- slash path (info + auto only) ----------
  data: new SlashCommandBuilder()
    .setName("logging")
    .setDescription("Server logging info and auto setup")
    .addSubcommand((s) => s.setName("info").setDescription("How to use server logging"))
    .addSubcommand((s) => s.setName("auto").setDescription("Auto-create Server Logs channels + webhooks")),

  slashRun: async (client, interaction) => {
    const sub = interaction.options.getSubcommand();
    const tick = client.emoji.tick;
    const cross = client.emoji.cross;

    if (sub === "info") {
      return interaction.reply({ embeds: [infoEmbed(client, "/")] });
    }

    // auto
    await interaction.deferReply();
    try {
      await autoSetup(client, interaction.guild);
      return interaction.editReply({
        embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${tick} | Logging is live — 7 private channels under **Server Logs** (admins-only), delivered via webhooks.`)],
      });
    } catch (err) {
      return interaction.editReply({
        embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | ${err.message}`)],
      });
    }
  },
};
