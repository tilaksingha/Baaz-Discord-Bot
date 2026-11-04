// Phase 7 — avatar (prefix-only). Ported from Olympus general.py avatar:
// format download links + Server Avatar / User Banner toggle buttons
// (author-only, 3-min collector — Baaz help-style, dies quietly).

const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageFlags } = require("discord.js");

module.exports = {
  name: "avatar",
  aliases: ["av"],
  description: "Show a user's avatar with download links, server avatar and banner.",
  category: "Info",
  cooldown: 5,

  run: async (client, message, args) => {
    const cross = "<:icons_cross:1466118143301652584>";
    try {
      const id = (args[0] || "").replace(/[<@!>]/g, "");
      const member = id
        ? message.guild.members.cache.get(id) || await message.guild.members.fetch(id).catch(() => null)
        : message.member;
      const user = member?.user || (id ? await client.users.fetch(id).catch(() => null) : message.author);
      if (!user) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | User not found.`)] });
      }
      const full = await client.users.fetch(user.id, { force: true }).catch(() => user);
      const av = user.displayAvatarURL({ size: 1024 });
      const animated = av.endsWith(".gif");
      const fmt = (ext) => user.displayAvatarURL({ extension: ext, size: 1024 });
      const bannerUrl = full.bannerURL?.({ size: 1024 }) || (full.banner ? `https://cdn.discordapp.com/banners/${user.id}/${full.banner}.png?size=1024` : null);
      const guildAv = member?.avatarURL?.({ size: 1024 }) || null;

      let desc = `[PNG](${fmt("png")}) | [JPG](${fmt("jpg")}) | [WEBP](${fmt("webp")})`;
      if (animated) desc += ` | [GIF](${fmt("gif")})`;
      if (bannerUrl) desc += ` | [Banner](${bannerUrl})`;

      const embed = new EmbedBuilder().setColor(client.color)
        .setAuthor({ name: `${user.tag}`, iconURL: av })
        .setDescription(desc)
        .setImage(av)
        .setFooter({ text: `Requested by ${message.author.tag}`, iconURL: message.author.displayAvatarURL() });

      const links = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setLabel("PNG").setStyle(ButtonStyle.Link).setURL(fmt("png")),
        new ButtonBuilder().setLabel("JPG").setStyle(ButtonStyle.Link).setURL(fmt("jpg")),
        new ButtonBuilder().setLabel("WEBP").setStyle(ButtonStyle.Link).setURL(fmt("webp")),
      );
      if (animated) links.addComponents(new ButtonBuilder().setLabel("GIF").setStyle(ButtonStyle.Link).setURL(fmt("gif")));

      const toggles = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("av_server").setLabel("Server Avatar").setStyle(ButtonStyle.Success).setDisabled(!guildAv),
        new ButtonBuilder().setCustomId("av_banner").setLabel("User Banner").setStyle(ButtonStyle.Success).setDisabled(!bannerUrl),
      );

      const msg = await message.reply({ embeds: [embed], components: [links, toggles] });
      const collector = msg.createMessageComponentCollector({
        filter: (i) => i.user.id === message.author.id,
        time: 180000,
      });
      collector.on("collect", async (i) => {
        if (i.customId === "av_server" && guildAv) {
          embed.setImage(guildAv);
        } else if (i.customId === "av_banner" && bannerUrl) {
          embed.setImage(bannerUrl);
        } else {
          return i.reply({ content: "Nothing to show here.", flags: MessageFlags.Ephemeral }).catch(() => {});
        }
        return i.update({ embeds: [embed] }).catch(() => {});
      });
      collector.on("end", () => msg.edit({ components: [links] }).catch(() => {}));
    } catch (err) {
      console.error("[AVATAR]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },
};
