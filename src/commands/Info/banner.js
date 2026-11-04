// Phase 7 — banner (prefix-only). `banner server` or `banner user [@u]`.
// Ported from Olympus extra.py banner group, Baaz style.

const { EmbedBuilder } = require("discord.js");

module.exports = {
  name: "banner",
  aliases: ["bnr"],
  description: "Show the server banner or a user's banner.",
  category: "Info",
  cooldown: 5,

  run: async (client, message, args) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const sub = (args[0] || "server").toLowerCase();
    try {
      if (sub === "server" || sub === "guild") {
        const url = message.guild.bannerURL?.({ size: 1024 });
        if (!url) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | This server doesn't have a banner.`)] });
        }
        const animated = message.guild.banner?.startsWith("a_");
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setAuthor({ name: message.guild.name, iconURL: message.guild.iconURL() || client.user.displayAvatarURL() })
          .setDescription(animated ? "[PNG] [JPG] [WEBP] [GIF]".replace("[PNG]", `[PNG](${url.replace(/\.\w+(\?.*)?$/, ".png$1")})`) : `[PNG](${url})`)
          .setImage(url)
          .setFooter({ text: `Requested by ${message.author.tag}`, iconURL: message.author.displayAvatarURL() })] });
      }
      if (sub === "user" || sub === "member") {
        const id = (args[1] || "").replace(/[<@!>]/g, "") || message.author.id;
        const user = message.guild.members.cache.get(id)?.user
          || await message.guild.members.fetch(id).then((m) => m.user).catch(() => null)
          || await client.users.fetch(id).catch(() => null);
        if (!user) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | User not found. Usage: \`banner user [@user]\``)] });
        }
        const full = await client.users.fetch(user.id, { force: true }).catch(() => null);
        const url = full?.bannerURL?.({ size: 1024 });
        if (!url) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | ${user} doesn't have a banner.`)] });
        }
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setAuthor({ name: user.tag, iconURL: user.displayAvatarURL() })
          .setImage(url)
          .setFooter({ text: `Requested by ${message.author.tag}`, iconURL: message.author.displayAvatarURL() })] });
      }
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${cross} | Usage: \`banner server\` or \`banner user [@user]\``)] });
    } catch (err) {
      console.error("[BANNER]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },
};
