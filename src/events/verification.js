// Phase 6 — Verification channel hygiene. The verify channel is for
// buttons only: any human chatter there is deleted (staff with Manage
// Messages are exempt). Warns by DM at most once per 10 minutes per user
// so a chatty newcomer isn't spammed.

const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const VerificationConfig = require("../models/VerificationConfig.js");

const warnedAt = new Map(); // `${guildId}:${userId}` → ts
const WARN_MS = 10 * 60 * 1000;

module.exports = async (client) => {
  client.on("messageCreate", async (message) => {
    try {
      if (!message.guild || message.author.bot) return;
      const cfg = await VerificationConfig.findOne({ guildId: message.guild.id }).lean().catch(() => null);
      if (!cfg?.enabled || !cfg.channelId || message.channel.id !== cfg.channelId) return;
      const member = message.member || await message.guild.members.fetch(message.author.id).catch(() => null);
      if (member?.permissions.has(PermissionsBitField.Flags.ManageMessages)) return;
      await message.delete().catch(() => {});
      const key = `${message.guild.id}:${message.author.id}`;
      if (Date.now() - (warnedAt.get(key) || 0) < WARN_MS) return;
      warnedAt.set(key, Date.now());
      if (warnedAt.size > 1000) {
        const now = Date.now();
        for (const [k, v] of warnedAt) if (now - v > WARN_MS) warnedAt.delete(k);
      }
      await message.author.send({
        embeds: [new EmbedBuilder().setColor(client.color).setTitle("Message Deleted")
          .setDescription(`**${message.guild.name}**'s verification channel is buttons-only.\nUse the panel above to verify — no need to type anything.`)],
      }).catch(() => {});
    } catch {}
  });
};
