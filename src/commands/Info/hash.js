// Phase 7 — hash (prefix-only). Ported from Olympus general.py hash.
// Uses Node's built-in crypto — no API, no keys.

const crypto = require("crypto");
const { EmbedBuilder } = require("discord.js");

const ALGOS = ["md5", "sha1", "sha224", "sha256", "sha384", "sha512", "sha3-256", "sha3-512", "blake2b512", "blake2s256"];

module.exports = {
  name: "hash",
  aliases: ["hashit", "encode-hash"],
  description: "Hash text (md5, sha1, sha256, sha512…). Omit algo = show all.",
  category: "Info",
  cooldown: 5,

  run: async (client, message, args, prefix) => {
    const cross = "<:icons_cross:1466118143301652584>";
    try {
      let algo = (args[0] || "").toLowerCase().replace(/[^a-z0-9-]/g, "");
      let text;
      if (ALGOS.includes(algo)) {
        text = args.slice(1).join(" ");
      } else {
        algo = null;
        text = args.join(" ");
      }
      text = text.slice(0, 500);
      if (!text) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | Usage: \`${prefix}hash [${ALGOS.slice(0, 6).join("|")}|…] <text>\``)] });
      }
      const targets = algo ? [algo] : ["md5", "sha1", "sha256", "sha512"];
      const e = new EmbedBuilder().setColor(client.color)
        .setTitle(`Hash — "${text.slice(0, 50)}${text.length > 50 ? "…" : ""}"`)
        .setFooter({ text: `Requested by ${message.author.tag}`, iconURL: message.author.displayAvatarURL() });
      for (const a of targets) {
        try {
          e.addFields({ name: a, value: `\`${crypto.createHash(a).update(text).digest("hex")}\``, inline: false });
        } catch {}
      }
      return message.reply({ embeds: [e] });
    } catch (err) {
      console.error("[HASH]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },
};
