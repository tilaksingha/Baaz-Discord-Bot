const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const Greet = require("../../models/GreetSchema.js");
const { renderGreet } = require("../../utils/automationHelpers.js");

// Prefix-only (Automations category — no slash, protects the slash budget).
// Usage:
//   greet setup [#channel]   → welcome channel (current channel if omitted)
//   greet message <text...>  → custom message ({user} {username} {server} {count})
//   greet test               → preview with yourself
//   greet reset              → clear config
//   greet config             → view config

async function getOrCreate(guildId) {
  let doc = await Greet.findOne({ guildId }).catch(() => null);
  if (!doc) {
    doc = new Greet({ guildId });
    try {
      await doc.save();
    } catch {
      // If save fails, return the unsaved doc - caller will handle
    }
  }
  return doc;
}

module.exports = {
  name: "greet",
  aliases: ["welcome"],
  description: "Welcome new members in a channel.",
  category: "Automations",
  cooldown: 5,
  userPermissions: [PermissionsBitField.Flags.ManageGuild],

  run: async (client, message, args, prefix) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    const sub = (args[0] || "").toLowerCase();

    const usage = new EmbedBuilder().setColor(client.color).setDescription(
      `${cross} | Usage:\n\`${prefix}greet setup [#channel]\`\n\`${prefix}greet message <text>\` — vars: \`{user}\` \`{username}\` \`{server}\` \`{count}\`\n\`${prefix}greet test\` — preview\n\`${prefix}greet reset\` — clear\n\`${prefix}greet embed <title|description|color> <value>\` — customize welcome embed`);

    try {
      if (!sub || sub === "config" || sub === "show") {
        const doc = await Greet.findOne({ guildId: message.guild.id }).catch(() => null);
        if (!doc?.channelId) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${cross} | Greet is not set up. Use \`${prefix}greet setup #channel\`.`)] });
        }
        const fields = [
          { name: "Channel", value: `<#${doc.channelId}>` },
          { name: "Message", value: doc.message ? doc.message.slice(0, 500) : "_default_" },
        ];
        if (doc.embedTitle || doc.embedDescription || doc.embedColor) {
          fields.push(
            { name: "Embed Title", value: doc.embedTitle || "_default_", inline: true },
            { name: "Embed Description", value: doc.embedDescription ? doc.embedDescription.slice(0, 100) : "_default_", inline: true },
            { name: "Embed Color", value: doc.embedColor || "_default_", inline: true },
          );
        }
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setTitle("Greet config")
          .addFields(...fields)] });
      }

      if (sub === "setup") {
        const channel = message.mentions.channels.first()
          || (args[1] && message.guild.channels.cache.get(args[1]))
          || message.channel;
        if (!channel?.isTextBased()) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${cross} | Provide a valid text channel.`)] });
        }
        const doc = await getOrCreate(message.guild.id);
        doc.channelId = channel.id;
        try {
          await doc.save();
        } catch {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${cross} | Failed to save greet config. Please try again.`)] });
        }
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${tick} | New members will be greeted in ${channel}.`)] });
      }

      if (sub === "message") {
        const text = args.slice(1).join(" ");
        if (!text) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${cross} | Usage: \`${prefix}greet message <text>\` — vars: \`{user}\` \`{username}\` \`{server}\` \`{count}\``)] });
        }
        if (text.length > 1000) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${cross} | Keep it under 1000 characters.`)] });
        }
        const doc = await getOrCreate(message.guild.id);
        doc.message = text;
        try {
          await doc.save();
        } catch {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${cross} | Failed to save greet message. Please try again.`)] });
        }
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${tick} | Greet message saved. Preview with \`${prefix}greet test\`.`)] });
      }

      if (sub === "embed") {
        const embedSub = (args[1] || "").toLowerCase();
        const value = args.slice(2).join(" ");
        if (!embedSub || !["title", "description", "color"].includes(embedSub)) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${cross} | Usage: \`${prefix}greet embed <title|description|color> <value>\``)] });
        }
        if (!value) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${cross} | Provide a value for \`${embedSub}\`.`) ] });
        }
        if (embedSub === "color") {
          if (!/^#[0-9a-fA-F]{6}$/.test(value.trim())) {
            return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
              .setDescription(`${cross} | Color must be a hex code like \`#333337\` or \`#ffeeff\`.`)] });
          }
        }
        const doc = await getOrCreate(message.guild.id);
        doc[`embed${embedSub.charAt(0).toUpperCase() + embedSub.slice(1)}`] = value.trim();
        try {
          await doc.save();
        } catch {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${cross} | Failed to save embed \`${embedSub}\`. Please try again.`)] });
        }
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${tick} | Welcome embed \`${embedSub}\` updated. Preview with \`${prefix}greet test\`.`)] });
      }

      if (sub === "test") {
        const doc = await Greet.findOne({ guildId: message.guild.id }).catch(() => null);
        const text = renderGreet(doc?.message, message.member);
        const embedColor = doc?.embedColor || client.color;
        const embed = new EmbedBuilder()
          .setColor(embedColor)
          .setTitle(doc?.embedTitle || `Welcome, ${message.author.username}!`)
          .setDescription(doc?.embedDescription || text.slice(0, 2000))
          .setThumbnail(message.author.displayAvatarURL());
        return message.reply({ embeds: [embed] });
      }

      if (sub === "reset") {
        try {
          await Greet.deleteOne({ guildId: message.guild.id });
        } catch {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${cross} | Failed to clear greet config. Please try again.`)] });
        }
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${tick} | Greet config cleared.`)] });
      }

      return message.reply({ embeds: [usage] });
    } catch (err) {
      console.error("[GREET]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },
};
