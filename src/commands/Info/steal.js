// Phase 7 — steal (prefix-only). Ported from Olympus steal.py, Baaz style.
// Reply to a message with emoji/sticker/image, or pass a custom emoji:
//   steal <:name:id>   → adds it directly
//   (reply) steal      → buttons: Steal as Emoji / Steal as Sticker
// Slot caps follow boost tier, like Discord itself.

const axios = require("axios");
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageFlags, PermissionsBitField } = require("discord.js");

function emojiCaps(guild) {
  switch (guild.premiumTier) {
    case 3: return [250, 250, 60];
    case 2: return [150, 150, 30];
    case 1: return [100, 100, 15];
    default: return [50, 50, 5];
  }
}

const cleanName = (n) => String(n || "stolen").replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 32) || "stolen";

async function download(url) {
  const res = await axios.get(url, { responseType: "arraybuffer", timeout: 15000, validateStatus: () => true });
  if (res.status !== 200 || !res.data?.byteLength) return null;
  if (res.data.byteLength > 8 * 1024 * 1024) return null; // Discord 8MB sticker/emoji ceiling
  return Buffer.from(res.data);
}

function parseCustomEmoji(str) {
  const m = String(str).match(/<(a)?:(\w+):(\d+)>/);
  if (!m) return null;
  return { animated: !!m[1], name: m[2], url: `https://cdn.discordapp.com/emojis/${m[3]}.${m[1] ? "gif" : "png"}` };
}

async function addAsEmoji(message, url, name, animated) {
  const guild = message.guild;
  const [maxStatic, maxAnim] = emojiCaps(guild);
  const have = [...guild.emojis.cache.values()].filter((e) => !!e.animated === !!animated).length;
  if (have >= (animated ? maxAnim : maxStatic)) return `No more ${animated ? "animated" : ""} emoji slots (boost to raise the cap).`;
  const buf = await download(url);
  if (!buf) return `Couldn't download that image.`;
  try {
    const created = await guild.emojis.create({ attachment: buf, name: cleanName(name) });
    return `Added ${created}!`;
  } catch (e) {
    return `Failed: ${String(e.message || e).split("\n")[0].slice(0, 120)}`;
  }
}

async function addAsSticker(message, url, name) {
  const guild = message.guild;
  const [, , maxStickers] = emojiCaps(guild);
  if (guild.stickers.cache.size >= maxStickers) return `No more sticker slots (boost to raise the cap).`;
  const buf = await download(url);
  if (!buf) return `Couldn't download that image.`;
  try {
    await guild.stickers.create({ file: buf, name: cleanName(name).slice(0, 30) || "stolen", tags: "⭐" });
    return `Added sticker **${cleanName(name)}**!`;
  } catch (e) {
    return `Failed: ${String(e.message || e).split("\n")[0].slice(0, 120)}`;
  }
}

module.exports = {
  name: "steal",
  aliases: ["eadd"],
  description: "Copy an emoji or sticker into this server.",
  category: "Info",
  cooldown: 5,
  userPermissions: [PermissionsBitField.Flags.ManageGuildExpressions],
  botPermissions: [PermissionsBitField.Flags.ManageGuildExpressions],

  run: async (client, message, args, prefix) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    try {
      // Direct path: steal <:name:id>
      const direct = parseCustomEmoji(args[0] || "");
      if (direct) {
        const status = await message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${client.emoji.system} | Stealing…`)] }).catch(() => null);
        const result = await addAsEmoji(message, direct.url, direct.name, direct.animated);
        const done = `${result.startsWith("Added") ? tick : cross} | ${result}`;
        if (status) await status.edit({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(done)] }).catch(() => {});
        else await message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(done)] });
        return;
      }
      // Reply path: gather attachments / stickers / custom emojis.
      const ref = message.reference?.messageId && await message.channel.messages.fetch(message.reference.messageId).catch(() => null);
      if (!ref) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | Usage: \`steal <custom-emoji>\` — or **reply** to a message holding an emoji, sticker or image, then \`steal\`.`)] });
      }
      const attachments = [...ref.attachments.values()].filter((a) => a.contentType?.startsWith("image/"));
      const stickers = [...ref.stickers.values()];
      const emojis = (ref.content.match(/<a?:\w+:\d+>/g) || []).map(parseCustomEmoji).filter(Boolean);
      if (!attachments.length && !stickers.length && !emojis.length) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Nothing stealable in that message.`)] });
      }
      const preview = attachments[0]?.url || stickers[0]?.url || emojis[0]?.url;
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("steal_emoji").setLabel("Steal as Emoji").setStyle(ButtonStyle.Primary).setEmoji("🖼️"),
        new ButtonBuilder().setCustomId("steal_sticker").setLabel("Steal as Sticker").setStyle(ButtonStyle.Success).setEmoji("⭐"),
      );
      const msg = await message.reply({
        embeds: [new EmbedBuilder().setColor(client.color).setTitle("Choose what to steal").setImage(preview || null)],
        components: [row],
      });
      const collector = msg.createMessageComponentCollector({
        filter: (i) => i.user.id === message.author.id,
        time: 180000,
      });
      collector.on("collect", async (i) => {
        await i.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});
        const asSticker = i.customId === "steal_sticker";
        const results = [];
        for (const s of stickers) {
          results.push(await (asSticker
            ? addAsSticker(message, s.url, s.name)
            : (/apng|gif/.test(s.format) ? addAsEmoji(message, s.url, s.name, true) : addAsEmoji(message, s.url, s.name, false))));
        }
        for (const a of attachments) results.push(await (asSticker ? addAsSticker(message, a.url, a.name.split(".")[0]) : addAsEmoji(message, a.url, a.name.split(".")[0], false)));
        for (const e of emojis) results.push(await (asSticker ? addAsSticker(message, e.url, e.name) : addAsEmoji(message, e.url, e.name, e.animated)));
        await i.editReply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(results.map((r) => `• ${r}`).join("\n").slice(0, 4000))] }).catch(() => {});
      });
      collector.on("end", () => msg.edit({ components: [] }).catch(() => {}));
    } catch (err) {
      console.error("[STEAL]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },
};
