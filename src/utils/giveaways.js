// Baaz ™ giveaway engine — shared by gstart/gend/greroll/glist.
// Restart-safe by design: endings are driven by a DB sweeper (ready.js),
// never in-memory timers, so reboots can't strand a giveaway.

const { EmbedBuilder } = require("discord.js");
const Giveaway = require("../models/GiveawaySchema.js");

const MAX_WINNERS = 15;
const MAX_ACTIVE_PER_GUILD = 5;
const MAX_DURATION_MS = 30 * 86400 * 1000;
const MIN_DURATION_MS = 10 * 1000;
const SWEEP_EVERY_MS = 20 * 1000;

function debug(msg, meta) {
  try { require("../console/designerConsole").debug("GIVEAWAY", msg, meta); } catch {}
}

// "10s / 5m / 2h / 7d / 4w" → ms (10s–30d), else null.
function parseGiveawayDuration(input) {
  const m = String(input || "").trim().match(/^(\d+)\s*(s|sec|secs|m|min|mins|h|hour|hours|d|day|days|w|week|weeks)$/i);
  if (!m) return null;
  const mult = { s: 1000, m: 60000, h: 3600000, d: 86400000, w: 7 * 86400000 }[m[2].toLowerCase()[0]];
  const ms = parseInt(m[1], 10) * mult;
  if (ms < MIN_DURATION_MS || ms > MAX_DURATION_MS) return null;
  return ms;
}

// Pure: random sample without replacement, minus exclusions.
function sampleWinners(ids, n, exclude = []) {
  const pool = [...new Set(ids)].filter((id) => !exclude.includes(id));
  const out = [];
  while (pool.length && out.length < n) {
    out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  }
  return out;
}

function renderEmbed(client, doc, hostTag, state, winners = []) {
  const ends = Math.floor(doc.endsAt / 1000);
  const e = new EmbedBuilder().setColor(client.color).setTimestamp();
  if (state === "live") {
    e.setTitle(`🎉 ${doc.prize}`)
      .setDescription(
        `React with 🎉 to enter!\n\n` +
        `> **Ends:** <t:${ends}:R> (<t:${ends}:F>)\n` +
        `> **Winners:** \`${doc.winners}\`\n` +
        `> **Hosted by:** ${hostTag}`
      )
      .setFooter({ text: `Ends at • ${doc.winners} winner(s)` });
  } else {
    e.setTitle(`🎉 ENDED: ${doc.prize}`)
      .setDescription(winners.length
        ? `**Winner(s):** ${winners.map((id) => `<@${id}>`).join(" ")}\n> Hosted by ${hostTag}`
        : `No valid entries — no winners.\n> Hosted by ${hostTag}`);
  }
  return e;
}

async function fetchMessage(client, doc) {
  const channel = client.channels.cache.get(doc.channelId)
    || await client.channels.fetch(doc.channelId).catch(() => null);
  if (!channel?.isTextBased()) return null;
  return channel.messages.fetch(doc.messageId).catch(() => null);
}

// Entry pool: 🎉 reactors minus bots. Best-effort (partials fetched).
async function entryPool(message) {
  try {
    const reaction = message.reactions.cache.get("🎉")
      || message.reactions.cache.find((r) => r.emoji?.name === "🎉");
    if (!reaction) return [];
    const users = await reaction.users.fetch().catch(() => null);
    if (!users) return [];
    return [...users.values()].filter((u) => !u.bot).map((u) => u.id);
  } catch { return []; }
}

// Idempotent end: only the first caller flips ended=false→true.
async function endGiveaway(client, doc) {
  const locked = await Giveaway.findOneAndUpdate(
    { _id: doc._id, ended: false },
    { $set: { ended: true } },
    { new: true }
  ).catch(() => null);
  if (!locked) return null; // already ended elsewhere
  const message = await fetchMessage(client, locked);
  if (!message) {
    debug(`message gone, closing ${locked.messageId}`);
    return { winners: [], gone: true };
  }
  const pool = await entryPool(message);
  const winners = sampleWinners(pool, locked.winners, []);
  await Giveaway.updateOne({ _id: locked._id }, { $set: { winnerIds: winners } }).catch(() => {});
  const hostTag = `<@${locked.hostId}>`;
  await message.edit({ embeds: [renderEmbed(client, locked, hostTag, "ended", winners)] }).catch(() => {});
  await message.reply({
    content: winners.length
      ? `🎉 Congratulations ${winners.map((id) => `<@${id}>`).join(" ")} — you won **${locked.prize}**! (Hosted by ${hostTag})`
      : `🎉 Giveaway **${locked.prize}** ended with no valid entries.`,
  }).catch(() => {});
  return { winners };
}

async function rerollGiveaway(client, doc, count = 1) {
  const message = await fetchMessage(client, doc);
  if (!message) return { error: "Giveaway message not found (deleted?)." };
  const pool = await entryPool(message);
  const winners = sampleWinners(pool, count, doc.winnerIds || []);
  if (!winners.length) return { error: "No new eligible entries to reroll from." };
  await Giveaway.updateOne({ _id: doc._id }, { $addToSet: { winnerIds: { $each: winners } } }).catch(() => {});
  await message.reply({
    content: `🎉 Re-roll winner${winners.length > 1 ? "s" : ""}: ${winners.map((id) => `<@${id}>`).join(" ")} — **${doc.prize}**!`,
  }).catch(() => {});
  return { winners };
}

async function findGiveaway(guildId, messageId) {
  if (!messageId) return null;
  return Giveaway.findOne({ guildId, messageId }).catch(() => null);
}

// Restart-safe sweeper: ends due giveaways every 20s (single-flight).
let sweeping = false;
function startGiveawaySweeper(client) {
  setInterval(async () => {
    if (sweeping) return;
    sweeping = true;
    try {
      const due = await Giveaway.find({ ended: false, endsAt: { $lte: Date.now() } }).limit(20).catch(() => []);
      for (const doc of due) {
        try { await endGiveaway(client, doc); }
        catch (err) { debug(`sweep end failed — ${err?.message || err}`); }
      }
      if (due?.length) debug(`sweeper closed ${due.length} giveaway(s)`);
    } catch {}
    sweeping = false;
  }, SWEEP_EVERY_MS);
}

module.exports = {
  MAX_WINNERS,
  MAX_ACTIVE_PER_GUILD,
  parseGiveawayDuration,
  sampleWinners,
  renderEmbed,
  entryPool,
  endGiveaway,
  rerollGiveaway,
  findGiveaway,
  startGiveawaySweeper,
};
