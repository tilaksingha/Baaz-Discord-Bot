const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const Giveaway = require("../../models/GiveawaySchema.js");
const { MAX_WINNERS, MAX_ACTIVE_PER_GUILD, parseGiveawayDuration, renderEmbed } = require("../../utils/giveaways.js");

// Prefix-only. Usage: gstart <duration> <winners> <prize...>
// Example: gstart 24h 2 Nitro Classic

module.exports = {
  name: "gstart",
  aliases: [],
  description: "Start a timed giveaway.",
  category: "Giveaways",
  cooldown: 5,
  userPermissions: [PermissionsBitField.Flags.ManageGuild],
  botPermissions: [PermissionsBitField.Flags.AddReactions],

  run: async (client, message, args, prefix) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    const ms = parseGiveawayDuration(args[0]);
    const winners = parseInt(args[1], 10);
    const prize = args.slice(2).join(" ").slice(0, 200);
    if (!ms || !winners || winners < 1 || winners > MAX_WINNERS || !prize) {
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${cross} | Usage: \`${prefix}gstart <duration> <winners 1-${MAX_WINNERS}> <prize>\`\nDuration: \`10s\`–\`30d\` (e.g. \`24h\`).`)] });
    }
    try {
      const active = await Giveaway.countDocuments({ guildId: message.guild.id, ended: false }).catch(() => 0);
      if (active >= MAX_ACTIVE_PER_GUILD) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | Max ${MAX_ACTIVE_PER_GUILD} live giveaways per server. End one first.`)] });
      }
      const doc = await Giveaway.create({
        guildId: message.guild.id,
        channelId: message.channel.id,
        messageId: "pending",
        hostId: message.author.id,
        prize, winners,
        endsAt: Date.now() + ms,
        ended: false, winnerIds: [],
      });
      const sent = await message.channel.send({ embeds: [renderEmbed(client, doc, `${message.author}`, "live")] });
      await sent.react("🎉").catch(() => null);
      doc.messageId = sent.id;
      await doc.save().catch(() => {});
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${tick} | Giveaway started in ${message.channel} — ends <t:${Math.floor(doc.endsAt / 1000)}:R>.`)] }).catch(() => {});
    } catch (err) {
      console.error("[GSTART]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Couldn't start the giveaway.`)] });
    }
  },
};
