// Baaz ™ — NoPrefix panel distribution registry.
// Persists channel destinations + the bot's own previous announcement message ID
// so the next `.sendnoprefix` can replace it safely (never deletes other messages).

const NoPrefixDest = require("../models/NoPrefixDestSchema.js");

const KEY = "global";

// Offline tests / boot: never buffer queries against a disconnected Mongoose.
function dbConnected() {
  try {
    const mongoose = require("mongoose");
    return mongoose.connection?.readyState === 1;
  } catch {
    return false;
  }
}

async function getOrCreateDoc() {
  if (!dbConnected()) return null;
  let doc = await NoPrefixDest.findOne({ key: KEY }).catch(() => null);
  if (!doc) doc = new NoPrefixDest({ key: KEY, destinations: [] });
  return doc;
}

async function getDestinations() {
  if (!dbConnected()) return [];
  try {
    const doc = await NoPrefixDest.findOne({ key: KEY }).lean();
    return Array.isArray(doc?.destinations) ? doc.destinations.map((d) => ({ ...d })) : [];
  } catch {
    return [];
  }
}

async function ensureDestination(channelId) {
  const doc = await getOrCreateDoc();
  if (!doc) return { ensured: false, offline: true };
  const hit = doc.destinations.find((d) => d.channelId === channelId);
  if (hit) return { ensured: false, existing: true };
  doc.destinations.push({ channelId, lastMessageId: null });
  await doc.save().catch(() => {});
  return { ensured: true, existing: false };
}

async function addDestination(channelId) {
  const doc = await getOrCreateDoc();
  if (!doc) return { added: false, offline: true };
  if (doc.destinations.some((d) => d.channelId === channelId)) {
    return { added: false, exists: true };
  }
  doc.destinations.push({ channelId, lastMessageId: null });
  await doc.save();
  return { added: true };
}

async function removeDestination(channelId) {
  const doc = await getOrCreateDoc();
  if (!doc) return { removed: false, offline: true };
  const before = doc.destinations.length;
  doc.destinations = doc.destinations.filter((d) => d.channelId !== channelId);
  if (doc.destinations.length === before) return { removed: false, found: false };
  await doc.save();
  return { removed: true, found: true };
}

async function setLastMessage(channelId, messageId) {
  const doc = await getOrCreateDoc();
  if (!doc) return false;
  const dest = doc.destinations.find((d) => d.channelId === channelId);
  if (!dest) return false;
  dest.lastMessageId = messageId;
  await doc.save().catch(() => {});
  return true;
}

// Resolve config/channel fallback: legacy single channel from .env becomes a
// tracked destination on first use (so its previous announcement can be replaced).
async function resolveDestinations(client) {
  let dests = await getDestinations();
  if (!dests.length) {
    const fallbackId = client?.config?.noprefixChannelId || "1434011413705261077";
    await ensureDestination(fallbackId);
    dests = await getDestinations();
  }
  const out = [];
  for (const d of dests) {
    const channel = client?.channels?.cache?.get(d.channelId)
      || await client?.channels?.fetch(d.channelId).catch(() => null);
    out.push({ channel: channel || null, channelId: d.channelId, lastMessageId: d.lastMessageId });
  }
  return out;
}

// Delete ONLY the bot's own previous announcement in a destination. Never touches
// messages authored by anyone else, or lookalike text.
async function deletePreviousAnnouncement(client, destination) {
  const { channel, lastMessageId } = destination;
  if (!channel || !lastMessageId) return { deleted: false, reason: "none" };
  try {
    const msg = await channel.messages.fetch(lastMessageId).catch(() => null);
    if (!msg) return { deleted: false, reason: "missing" };
    if (msg.author?.id !== client.user?.id) return { deleted: false, reason: "not-ours" };
    await msg.delete().catch(() => {});
    return { deleted: true };
  } catch {
    return { deleted: false, reason: "error" };
  }
}

// Send the panel to every destination, replacing previous bot announcement.
// Isolates failures per destination; returns per-destination results.
async function distributePanel(client, payload) {
  const destinations = await resolveDestinations(client);
  const results = [];
  for (const d of destinations) {
    if (!d.channel?.isTextBased?.()) {
      results.push({ channelId: d.channelId, ok: false, reason: "channel missing / not text" });
      continue;
    }
    try {
      await deletePreviousAnnouncement(client, d);
      const sent = await d.channel.send(payload);
      await setLastMessage(d.channelId, sent?.id || null);
      results.push({ channelId: d.channelId, ok: true, messageId: sent?.id || null });
    } catch (err) {
      results.push({ channelId: d.channelId, ok: false, reason: err?.message || "send failed" });
    }
  }
  return results;
}

module.exports = {
  getDestinations,
  addDestination,
  removeDestination,
  setLastMessage,
  resolveDestinations,
  deletePreviousAnnouncement,
  distributePanel,
};
