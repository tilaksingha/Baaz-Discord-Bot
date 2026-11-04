// Baaz ™ fun shared bits — % meter renderer + roast lines.
// Meters are pure random (1–100); ship-style daily seeds live in tictactoe.

const { EmbedBuilder } = require("discord.js");

const ROASTS = [
  "I'd agree with you, but then we'd both be wrong.",
  "You're the reason the gene pool needs a lifeguard.",
  "If brains were dynamite, you wouldn't have enough to blow your nose.",
  "You're like a cloud — when you disappear, it's a beautiful day.",
  "I'd roast you, but my mom said I'm not allowed to burn trash.",
  "You're the human equivalent of a software update nobody asked for.",
  "If laziness were an Olympic sport, you'd come in fourth so you wouldn't have to walk to the podium.",
  "You're proof that evolution can go in reverse.",
  "I'd call you a tool, but tools are actually useful.",
  "Your secrets are safe with me — I never even listen when you tell me things.",
  "You're like a Monday — nobody likes you.",
  "If you were any slower, you'd be going backwards.",
  "You're the reason they put instructions on shampoo bottles.",
  "I'd give you a nasty look, but you've already got one.",
  "You're about as sharp as a marble.",
  "Somewhere out there, a tree is working hard to replace the oxygen you waste.",
  "You're like a participation trophy — technically you showed up.",
  "If ignorance is bliss, you must be the happiest person alive.",
  "You're the human version of low battery mode.",
  "Keep talking — someday you'll say something intelligent.",
];

function pickRoast() {
  return ROASTS[Math.floor(Math.random() * ROASTS.length)];
}

function meterBar(pct) {
  const filled = Math.round(Math.min(100, Math.max(0, pct)) / 10);
  return "█".repeat(filled) + "░".repeat(10 - filled);
}

// Shared % meter embed: title, target text, emoji line.
function meterEmbed(client, { title, target, pct, emoji = "", footer }) {
  const p = Math.min(150, Math.max(1, pct));
  return new EmbedBuilder().setColor(client.color)
    .setTitle(title)
    .setDescription(`**${target} is ${p}%** ${emoji}\n\`${meterBar(Math.min(p, 100))}\``)
    .setFooter({ text: footer || "Baaz ™ is Love" });
}

// Shared action-command runner (hug/kiss/pat/…): resolves an optional
// target, fetches the GIF, posts the line. Keeps the 7 action files tiny.
async function actionRun(client, message, args, { fetch, selfText, otherText, needTarget, usage }) {
  const cross = "<:icons_cross:1466118143301652584>";
  const id = (args[0] || "").replace(/[<@!>]/g, "");
  const target = id
    ? message.guild.members.cache.get(id) || await message.guild.members.fetch(id).catch(() => null)
    : null;
  if (!target && needTarget) {
    return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | ${usage}`)] });
  }
  const img = await fetch().catch(() => null);
  if (!img) {
    return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | GIF service is down — try again in a bit.`)] });
  }
  const line = target
    ? `${message.author} ${otherText} ${target} `
    : selfText.replace("{me}", `${message.author}`);
  return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(line).setImage(img)] });
}

// Meter-command factory: mention/ID, name text, or yourself → 1–150% + bar.
// Used by the 11 meter files so each stays a one-liner config.
function targetOf(message, args) {
  const id = (args[0] || "").replace(/[<@!>]/g, "");
  const member = id && message.guild.members.cache.get(id);
  if (member) return member.displayName;
  const text = args.join(" ").trim().slice(0, 50);
  if (text) return text.replace(/@/g, "");
  return message.author.username;
}

function meter(name, { title, emoji, aliases = [] }) {
  return {
    name,
    aliases,
    description: `${title} meter — how much?`,
    category: "Fun And Games",
    cooldown: 3,
    run: async (client, message, args) => {
      const pct = 1 + Math.floor(Math.random() * 150);
      return message.reply({
        embeds: [meterEmbed(client, {
          title, target: targetOf(message, args), pct, emoji,
          footer: `${title} — ${message.author.username}`,
        })],
      });
    },
  };
}

module.exports = { ROASTS, pickRoast, meterBar, meterEmbed, actionRun, meter };