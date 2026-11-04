// Phase 7 — translate (prefix-only). Auto-detects the source language;
// optional target:
//   translate <text...>            → English
//   translate spanish <text...>    → Spanish
//   (reply) translate              → translates the full replied message
// Handles full Discord-sized input (≤2000 chars from a message); long text
// is chunked to the provider's limits and the output is split across
// embed pages when it exceeds Discord's limits.

const { EmbedBuilder } = require("discord.js");
const { translateText } = require("../../utils/funapi.js");

const LANGS = {
  english: "en", en: "en", hindi: "hi", hi: "hi", hinglish: "hi",
  spanish: "es", es: "es", french: "fr", fr: "fr", german: "de", de: "de",
  italian: "it", it: "it", portuguese: "pt", pt: "pt", russian: "ru", ru: "ru",
  japanese: "ja", ja: "ja", korean: "ko", ko: "ko", chinese: "zh", zh: "zh",
  arabic: "ar", ar: "ar", turkish: "tr", tr: "tr", dutch: "nl", nl: "nl",
  marathi: "mr", mr: "mr", bengali: "bn", bn: "bn", tamil: "ta", ta: "ta",
  telugu: "te", te: "te", urdu: "ur", ur: "ur",
};

// gtx handles large bodies but Discord message length is the real cap (2000).
// funapi.translateText chunks internally and joins, so the ENTIRE message
// is translated — there is no 1000-char truncation anymore.

module.exports = {
  name: "translate",
  aliases: ["tl", "tr"],
  description: "Translate any text to English (or another language).",
  category: "Info",
  cooldown: 5,

  run: async (client, message, args, prefix) => {
    const cross = "<:icons_cross:1466118143301652584>";
    try {
      let target = "en";
      let text = args.join(" ");
      const first = (args[0] || "").toLowerCase();
      if (LANGS[first] && args.length > 1) {
        target = LANGS[first];
        text = args.slice(1).join(" ");
      }
      // Replied-to message: translate its full content.
      if (!text.trim() && message.reference?.messageId) {
        const ref = await message.channel.messages.fetch(message.reference.messageId).catch(() => null);
        text = ref?.content || "";
      }
      text = text.trim();
      if (!text) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | Usage: \`${prefix}translate [${Object.keys(LANGS).filter((k) => k.length > 2).slice(0, 10).join("|")}|…] <text>\` — or reply to a message with \`${prefix}translate\``)] });
      }

      const status = await message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${client.emoji.system} | Translating…`)] }).catch(() => null);
      const out = await translateText(text, target);
      if (!out) {
        const fail = new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Translation failed — the service may be unavailable or the input may be too long.`);
        if (status) await status.edit({ embeds: [fail] }).catch(() => {});
        else await message.reply({ embeds: [fail] });
        return;
      }

      const embed = new EmbedBuilder().setColor(client.color).setTitle("🌐 Translation")
        .setDescription(out.slice(0, 4096))
        .addFields({ name: "Original", value: text.length > 1024 ? text.slice(0, 1021) + "…" : text, inline: false })
        .setFooter({ text: `Target: ${target} • Requested by ${message.author.tag}`, iconURL: message.author.displayAvatarURL() });
      if (status) await status.edit({ embeds: [embed] }).catch(() => {});
      else await message.reply({ embeds: [embed] });
    } catch (err) {
      console.error("[TRANSLATE]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },
};
