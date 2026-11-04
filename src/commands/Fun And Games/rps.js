// Phase 7 — rock-paper-scissors (prefix-only). Vs the bot instantly, or vs
// a friend via secret DM picks (fair — neither sees the other's choice).

const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require("discord.js");

const EMOJI = { rock: "🪨", paper: "📄", scissors: "✂️" };
const BEATS = { rock: "scissors", paper: "rock", scissors: "paper" };

function result(a, b) {
  if (a === b) return "draw";
  return BEATS[a] === b ? "a" : "b";
}

function resultEmbed(client, title, aName, aPick, bName, bPick, outcome) {
  const text = outcome === "draw" ? "🤝 Draw!" : outcome === "a" ? `🎉 **${aName}** wins!` : `🎉 **${bName}** wins!`;
  return new EmbedBuilder().setColor(client.color)
    .setTitle(title)
    .setDescription(`${aName}: ${EMOJI[aPick]} **${aPick}**\n${bName}: ${EMOJI[bPick]} **${bPick}**\n\n${text}`);
}

function pickRow(prefix) {
  return [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${prefix}_rock`).setLabel("Rock").setStyle(ButtonStyle.Secondary).setEmoji("🪨"),
    new ButtonBuilder().setCustomId(`${prefix}_paper`).setLabel("Paper").setStyle(ButtonStyle.Secondary).setEmoji("📄"),
    new ButtonBuilder().setCustomId(`${prefix}_scissors`).setLabel("Scissors").setStyle(ButtonStyle.Secondary).setEmoji("✂️"),
  )];
}

async function dmPick(user, title) {
  const msg = await user.send({ content: title, components: pickRow("rps") }).catch(() => null);
  if (!msg) return null;
  try {
    const collected = await msg.awaitMessageComponent({ time: 60000 });
    const pick = collected.customId.split("_")[1];
    await collected.update({ content: `Locked in: ${EMOJI[pick]} **${pick}**`, components: [] }).catch(() => {});
    return pick;
  } catch {
    await msg.edit({ content: "Timed out.", components: [] }).catch(() => {});
    return null;
  }
}

module.exports = {
  name: "rps",
  aliases: ["rockpaperscissors", "rock-paper-scissors"],
  description: "Rock-paper-scissors vs the bot, or vs a friend (secret picks).",
  category: "Fun And Games",
  cooldown: 5,

  run: async (client, message, args, prefix) => {
    const cross = "<:icons_cross:1466118143301652584>";
    try {
      const id = (args[0] || "").replace(/[<@!>]/g, "");
      const foe = id ? message.guild.members.cache.get(id) || await message.guild.members.fetch(id).catch(() => null) : null;
      if (args[0] && !foe) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Mention someone: \`${prefix}rps\` (vs bot) or \`${prefix}rps @friend\``)] });
      }

      // ---- vs bot: instant buttons ----
      if (!foe || foe.id === client.user.id) {
        const msg = await message.reply({
          embeds: [new EmbedBuilder().setColor(client.color).setTitle("Rock-Paper-Scissors vs Baaz 🤖").setDescription("Pick your weapon!")],
          components: pickRow("rps"),
        });
        const collector = msg.createMessageComponentCollector({
          filter: (i) => i.user.id === message.author.id,
          max: 1, time: 60000,
        });
        collector.on("collect", async (i) => {
          const mine = i.customId.split("_")[1];
          const bot = ["rock", "paper", "scissors"][Math.floor(Math.random() * 3)];
          const out = result(mine, bot);
          return i.update({
            embeds: [resultEmbed(client, "Rock-Paper-Scissors vs Baaz 🤖",
              message.author.username, mine, "Baaz", bot, out === "draw" ? "draw" : out === "a" ? "a" : "b")],
            components: [],
          }).catch(() => {});
        });
        collector.on("end", (c) => { if (!c.size) msg.edit({ components: [] }).catch(() => {}); });
        return;
      }

      // ---- vs friend: secret DM picks ----
      if (foe.user.bot) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Bots can't keep secrets — play \`${prefix}rps\` vs me instead!`)] });
      }
      if (foe.id === message.author.id) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Playing yourself? Bold. Play \`${prefix}rps\` vs me!`)] });
      }
      const status = await message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${client.emoji.system} | DMing you both for secret picks… (open DMs!)`)] }).catch(() => null);
      const [mine, theirs] = await Promise.all([
        dmPick(message.author, `**RPS vs ${foe.user.username}** — pick secretly:`),
        dmPick(foe.user, `**RPS vs ${message.author.username}** — pick secretly:`),
      ]);
      if (!mine || !theirs) {
        const fail = new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Game cancelled — someone's DMs are closed or time ran out.`);
        if (status) await status.edit({ embeds: [fail] }).catch(() => {});
        else await message.reply({ embeds: [fail] });
        return;
      }
      const out = result(mine, theirs);
      const embed = resultEmbed(client, "Rock-Paper-Scissors ⚔️",
        message.author.username, mine, foe.user.username, theirs, out);
      if (status) await status.edit({ content: `${message.author} vs ${foe}`, embeds: [embed] }).catch(() => {});
      else await message.reply({ content: `${message.author} vs ${foe}`, embeds: [embed] });
    } catch (err) {
      console.error("[RPS]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },
};
