const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const { getOrCreate } = require("../../utils/automod.js");

// BAAZ's own word blacklist. This is the CUSTOM engine's `words` guard: listed
// words are matched (whole-word, case-insensitive) by BAAZ while the bot is
// online. Deliberately it does NOT create or edit Discord native AutoMod rules
// — the native Spam / Mention Spam / Profanity rules provisioned by `/automod`
// are left exactly as they are.
const MAX_WORDS = 200;

function enforcementNote(client, doc, prefix) {
  const warn = client.emoji?.warn || "⚠";
  if (!doc) return "";
  if (doc.enabled === false) {
    return `\n${warn} AutoMod is **off**, so this list is not enforced yet. Run \`${prefix}automod enable\`.`;
  }
  if (doc.events && doc.events.words === false) {
    return `\n${warn} The \`words\` guard is **disabled**, so this list is not enforced. Run \`${prefix}automod enable words\`.`;
  }
  return "";
}

function guideEmbed(client, prefix) {
  return new EmbedBuilder()
    .setColor(client.color)
    .setTitle("Word blacklist — how to use")
    .setDescription(
      `BAAZ's own word filter. Messages containing a listed word are caught by ` +
      `BAAZ's AutoMod while the bot is online.\n\n` +
      `\`${prefix}blword show\` — list the blacklisted words\n` +
      `\`${prefix}blword add <word...>\` — add one or more words\n` +
      `\`${prefix}blword remove <word...>\` — remove words\n` +
      `\`${prefix}blword reset\` — clear the whole list\n\n` +
      `Words match whole words, case-insensitively. Up to ${MAX_WORDS} words.\n` +
      `This list feeds BAAZ's custom \`words\` guard — it does **not** create or edit Discord native AutoMod rules.`
    );
}

function listEmbed(client, words) {
  return new EmbedBuilder()
    .setColor(client.color)
    .setTitle(`Blacklisted words (${words.length})`)
    .setDescription(
      words.length
        ? words.map((w) => `\`${w}\``).join(", ").slice(0, 4000)
        : "_None yet — add one with `blword add <word>`._"
    );
}

module.exports = {
  name: "blword",
  aliases: [],
  description: "Manage BAAZ's custom word blacklist.",
  category: "Automod",
  cooldown: 3,
  userPermissions: [PermissionsBitField.Flags.ManageGuild],

  run: async (client, message, args, prefix) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    const sub = (args[0] || "").toLowerCase();

    // Help / guide: no config read, no write.
    if (!sub || sub === "guide" || sub === "help") {
      return message.reply({ embeds: [guideEmbed(client, prefix)] });
    }

    const doc = await getOrCreate(message.guild.id);
    const words = Array.isArray(doc.words) ? doc.words : [];

    if (sub === "show" || sub === "list") {
      return message.reply({ embeds: [listEmbed(client, words)] });
    }

    // Persists and reports honestly: a failed save is never shown as a change.
    const persist = async () => { try { await doc.save(); return true; } catch { return false; } };
    const notSaved = "I could **not** save the word list — nothing was changed. Please try again.";

    if (sub === "add") {
      const add = args.slice(1).map((w) => w.toLowerCase()).filter(Boolean);
      if (!add.length) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | Usage: \`${prefix}blword add <word...>\``)] });
      }
      const existing = new Set(words);
      const added = add.filter((w) => !existing.has(w));
      if (!added.length) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | Already blacklisted: ${add.map((w) => `\`${w}\``).join(", ")}`)] });
      }
      doc.words = [...new Set([...words, ...add])].slice(0, MAX_WORDS);
      if (!(await persist())) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | ${notSaved}`)] });
      }
      const cappedNote = doc.words.length >= MAX_WORDS ? `\nThe list is at the ${MAX_WORDS}-word cap.` : "";
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${tick} | Added: ${added.map((w) => `\`${w}\``).join(", ")}${cappedNote}${enforcementNote(client, doc, prefix)}`)] });
    }

    if (sub === "remove" || sub === "delete") {
      const rm = args.slice(1).map((w) => w.toLowerCase()).filter(Boolean);
      if (!rm.length) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | Usage: \`${prefix}blword remove <word...>\``)] });
      }
      const set = new Set(rm);
      const removed = words.filter((w) => set.has(w));
      const missing = rm.filter((w) => !words.includes(w));
      if (!removed.length) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | Not in the list: ${missing.map((w) => `\`${w}\``).join(", ")}`)] });
      }
      doc.words = words.filter((w) => !set.has(w));
      if (!(await persist())) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | ${notSaved}`)] });
      }
      const missingNote = missing.length ? `\nNot found: ${missing.map((w) => `\`${w}\``).join(", ")}` : "";
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${tick} | Removed: ${removed.map((w) => `\`${w}\``).join(", ")}${missingNote}`)] });
    }

    if (sub === "reset" || sub === "clear") {
      if (!words.length) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | The word list is already empty.`)] });
      }
      const count = words.length;
      doc.words = [];
      if (!(await persist())) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | ${notSaved}`)] });
      }
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${tick} | Cleared **${count}** word(s). BAAZ's word guard now has nothing to match.`)] });
    }

    // Unknown subcommand → show the guide rather than guessing.
    return message.reply({ embeds: [guideEmbed(client, prefix)] });
  },
};
