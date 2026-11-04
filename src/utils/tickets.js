// Baaz ™ tickets core — shared engine for prefix commands, persistent
// buttons/selects and events. Single source of truth for panel rendering,
// ticket lifecycle (create/close/reopen/lock/unlock/claim/transcript/delete)
// and ticket-log delivery. No slash here (prefix-only, protects budget).

const {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  PermissionsBitField,
  StringSelectMenuBuilder,
} = require("discord.js");
const TicketConfig = require("../models/TicketConfig.js");
const TicketCategory = require("../models/TicketCategory.js");
const Ticket = require("../models/Ticket.js");

const { MAX_CATEGORIES, MAX_OPEN_PER_USER } = require("../models/TicketConfig.js");

const TICK = "<:check:1466333427304497153>";
const CROSS = "<:icons_cross:1466118143301652584>";

// ZyroX button_style ints → discord.js styles (1 grey · 2 blurple · 3 green · 4 red)
function styleToButton(n) {
  switch (Number(n)) {
    case 1: return ButtonStyle.Secondary;
    case 3: return ButtonStyle.Success;
    case 4: return ButtonStyle.Danger;
    case 2:
    default: return ButtonStyle.Primary;
  }
}

// Only pass through emojis Discord will accept on a button/select option:
// unicode emoji, or a custom emoji from THIS guild. Anything else → omit
// (a bad emoji rejects the whole panel post).
function safeEmoji(guild, raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;
  if (/^<a?:\w+:(\d+)>$/.test(s)) {
    const id = s.match(/^<a?:\w+:(\d+)>$/)[1];
    if (guild.emojis.cache.has(id)) return s;
    return null;
  }
  // unicode emoji (pictographic) — discord.js accepts the raw char
  if (/\p{Extended_Pictographic}/u.test(s)) return s.slice(0, 8);
  return null;
}

async function getOrCreateConfig(guildId) {
  let doc = await TicketConfig.findOne({ guildId }).catch(() => null);
  if (!doc) {
    doc = new TicketConfig({ guildId });
    await doc.save().catch(() => {});
  }
  return doc;
}

// Staff-only log channel (created once, reused). Returns channel or null.
async function getOrCreateLogChannel(client, guild) {
  const cfg = await getOrCreateConfig(guild.id);
  if (cfg.logChannelId) {
    const hit = guild.channels.cache.get(cfg.logChannelId)
      || await guild.channels.fetch(cfg.logChannelId).catch(() => null);
    if (hit?.isTextBased()) return hit;
  }
  const me = guild.members.me;
  if (!me?.permissions.has(PermissionsBitField.Flags.ManageChannels)) return null;
  try {
    const ch = await guild.channels.create({
      name: `${client.config.botName || "Baaz"}-ticket-logs`.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 90) || "ticket-logs",
      type: ChannelType.GuildText,
      topic: "Baaz ticket open/close/claim/transcript audit",
      reason: "Baaz tickets setup",
      permissionOverwrites: [
        { id: guild.id, deny: [PermissionsBitField.Flags.ViewChannel] },
        { id: client.user.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages] },
      ],
    });
    cfg.logChannelId = ch.id;
    await cfg.save().catch(() => {});
    return ch;
  } catch { return null; }
}

async function getOrCreateClosedCategory(guild) {
  const cfg = await getOrCreateConfig(guild.id);
  if (cfg.closedCategoryId) {
    const hit = guild.channels.cache.get(cfg.closedCategoryId)
      || await guild.channels.fetch(cfg.closedCategoryId).catch(() => null);
    if (hit && hit.type === ChannelType.GuildCategory) return hit;
  }
  if (!guild.members.me?.permissions.has(PermissionsBitField.Flags.ManageChannels)) return null;
  try {
    const cat = await guild.channels.create({
      name: "Closed Tickets",
      type: ChannelType.GuildCategory,
      reason: "Baaz tickets setup",
      permissionOverwrites: [{ id: guild.id, deny: [PermissionsBitField.Flags.ViewChannel] }],
    });
    cfg.closedCategoryId = cat.id;
    await cfg.save().catch(() => {});
    return cat;
  } catch { return null; }
}

async function ticketLog(client, guild, title, description, fields) {
  try {
    const cfg = await TicketConfig.findOne({ guildId: guild.id }).lean().catch(() => null);
    if (!cfg?.logChannelId) return;
    const ch = guild.channels.cache.get(cfg.logChannelId)
      || await guild.channels.fetch(cfg.logChannelId).catch(() => null);
    if (!ch?.isTextBased()) return;
    const e = new EmbedBuilder().setColor(client.color).setTitle(title).setDescription(description).setTimestamp();
    if (fields?.length) e.addFields(fields.slice(0, 10));
    await ch.send({ embeds: [e] }).catch(() => {});
  } catch {}
}

// Build the public ticket panel (embed + components) from stored config.
async function buildPanel(client, guild) {
  const cfg = await TicketConfig.findOne({ guildId: guild.id }).lean().catch(() => null);
  const cats = await TicketCategory.find({ guildId: guild.id }).sort({ _id: 1 }).lean().catch(() => []);
  const color = /^#[0-9a-fA-F]{6}$/.test(String(cfg?.embedColor || "")) ? cfg.embedColor : client.color;
  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle(cfg?.embedTitle || "Support Tickets")
    .setDescription(cfg?.embedDescription || "Click a button or select an option below to open a ticket. Staff will be with you shortly.")
    .setFooter({ text: client.config.brandFooter || "Baaz ™ is Love" });
  if (cfg?.embedThumbnailUrl) embed.setThumbnail(cfg.embedThumbnailUrl);
  if (cfg?.embedImageUrl) embed.setImage(cfg.embedImageUrl);

  const rows = [];
  if (!cats.length) return { embed, rows };

  if ((cfg?.panelType || "button") === "dropdown") {
    const menu = new StringSelectMenuBuilder()
      .setCustomId("ticket_panel_select")
      .setPlaceholder("Select a category to open a ticket…");
    for (const c of cats.slice(0, 25)) {
      const opt = { label: String(c.name).slice(0, 100), value: String(c._id) };
      const em = safeEmoji(guild, c.emoji);
      if (em) opt.emoji = em;
      else opt.description = "Open a ticket".slice(0, 100);
      menu.addOptions(opt);
    }
    rows.push(new ActionRowBuilder().addComponents(menu));
  } else {
    let row = new ActionRowBuilder();
    for (const c of cats.slice(0, MAX_CATEGORIES)) {
      if (row.components.length >= 5) { rows.push(row); row = new ActionRowBuilder(); }
      const b = new ButtonBuilder()
        .setCustomId(`ticket_create_${c._id}`)
        .setLabel(String(c.name).slice(0, 80))
        .setStyle(styleToButton(c.buttonStyle));
      const em = safeEmoji(guild, c.emoji);
      if (em) b.setEmoji(em);
      row.addComponents(b);
    }
    if (row.components.length) rows.push(row);
  }
  return { embed, rows };
}

// In-ticket action rows. open=true → Lock/Unlock/Claim/Close/Transcript,
// closed → Reopen/Transcript/Delete.
function ticketActionsRow(closed) {
  if (closed) {
    return [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("ticket_reopen").setLabel("Reopen").setStyle(ButtonStyle.Success).setEmoji("🔓"),
      new ButtonBuilder().setCustomId("ticket_transcript").setLabel("Transcript").setStyle(ButtonStyle.Primary).setEmoji("📝"),
      new ButtonBuilder().setCustomId("ticket_delete").setLabel("Delete").setStyle(ButtonStyle.Danger).setEmoji("🗑️"),
    )];
  }
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("ticket_lock").setLabel("Lock").setStyle(ButtonStyle.Secondary).setEmoji("🔒"),
      new ButtonBuilder().setCustomId("ticket_unlock").setLabel("Unlock").setStyle(ButtonStyle.Secondary).setEmoji("🔓"),
      new ButtonBuilder().setCustomId("ticket_claim").setLabel("Claim").setStyle(ButtonStyle.Primary).setEmoji("🤝"),
    ),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("ticket_close").setLabel("Close").setStyle(ButtonStyle.Danger).setEmoji("🔐"),
      new ButtonBuilder().setCustomId("ticket_transcript").setLabel("Transcript").setStyle(ButtonStyle.Primary).setEmoji("📝"),
    ),
  ];
}

// Staff gate for in-ticket buttons: ticket staff roles, ManageChannels, or guild owner.
function isTicketStaff(member, ticketRoles) {
  if (!member) return false;
  if (member.id === member.guild.ownerId) return true;
  if (member.permissions.has(PermissionsBitField.Flags.ManageChannels)) return true;
  const set = new Set(ticketRoles || []);
  return member.roles.cache.some((r) => set.has(r.id));
}

async function staffRolesFor(ticket) {
  if (!ticket?.categoryId) return [];
  const cat = await TicketCategory.findById(ticket.categoryId).lean().catch(() => null);
  return cat?.staffRoles || [];
}

// Create the ticket channel + docs. Returns { channel, ticket, error }.
async function createTicket(client, guild, creator, categoryId) {
  const cfg = await getOrCreateConfig(guild.id);
  const cat = await TicketCategory.findOne({ _id: categoryId, guildId: guild.id }).catch(() => null);
  if (!cat) return { error: "That ticket category no longer exists." };

  const openCount = await Ticket.countDocuments({ guildId: guild.id, creatorId: creator.id, closedAt: null }).catch(() => 0);
  if (openCount >= MAX_OPEN_PER_USER) return { error: `You already have ${MAX_OPEN_PER_USER} open tickets. Close one first.` };

  let parent = guild.channels.cache.get(cat.discordCategoryId)
    || await guild.channels.fetch(cat.discordCategoryId).catch(() => null);
  if (!parent || parent.type !== ChannelType.GuildCategory) {
    // Recreate a deleted category rather than failing the ticket.
    try {
      parent = await guild.channels.create({
        name: `${cat.name} Tickets`.slice(0, 100),
        type: ChannelType.GuildCategory,
        reason: "Baaz tickets auto-repair",
        permissionOverwrites: [{ id: guild.id, deny: [PermissionsBitField.Flags.ViewChannel] }],
      });
      cat.discordCategoryId = parent.id;
      await cat.save().catch(() => {});
    } catch { return { error: "I can't create ticket channels — I need **Manage Channels**." }; }
  }

  const me = guild.members.me;
  if (!me?.permissions.has(PermissionsBitField.Flags.ManageChannels)) {
    return { error: "I need **Manage Channels** to create your ticket." };
  }

  const num = cfg.nextNumber || 1;
  const safeName = creator.user.username.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 20) || "user";
  const overwrites = [
    { id: guild.id, deny: [PermissionsBitField.Flags.ViewChannel] },
    { id: creator.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory] },
    { id: client.user.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ManageChannels] },
    ...(cat.staffRoles || []).map((id) => ({
      id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory],
    })),
  ];
  let channel;
  try {
    channel = await guild.channels.create({
      name: `ticket-${String(num).padStart(4, "0")}-${safeName}`.slice(0, 100),
      type: ChannelType.GuildText,
      parent: parent.id,
      topic: `Ticket #${num} · ${creator.user.tag} · ${cat.name}`,
      reason: `Ticket opened by ${creator.user.tag}`,
      permissionOverwrites: overwrites,
    });
  } catch {
    return { error: "Couldn't create the ticket channel — check my permissions and role position." };
  }

  cfg.nextNumber = num + 1;
  await cfg.save().catch(() => {});
  const ticket = await Ticket.create({
    channelId: channel.id, guildId: guild.id, ticketNumber: num,
    creatorId: creator.id, categoryId: cat._id,
  }).catch(() => null);

  const pings = [`<@${creator.id}>`, ...(cat.staffRoles || []).map((id) => `<@&${id}>`)].join(" ");
  const embed = new EmbedBuilder().setColor(client.color)
    .setTitle(`Ticket #${String(num).padStart(4, "0")} · ${cat.name}`)
    .setDescription(`Welcome <@${creator.id}>! Describe your issue in detail — staff have been notified.\n\nUse the buttons below to manage this ticket (staff only).`)
    .setFooter({ text: client.config.brandFooter || "Baaz ™ is Love" })
    .setTimestamp();
  await channel.send({ content: pings, embeds: [embed], components: ticketActionsRow(false) }).catch(() => {});
  await ticketLog(client, guild, "Ticket Opened",
    `> **Ticket:** ${channel} \`#${num}\`\n> **By:** <@${creator.id}>\n> **Category:** ${cat.name}`);
  return { channel, ticket };
}

// Collect up to 500 messages oldest-first and format a TXT transcript.
async function buildTranscript(channel) {
  const lines = [`Transcript for #${channel.name} in ${channel.guild.name}`, ""];
  let before = null;
  const all = [];
  for (let page = 0; page < 5; page++) {
    const batch = await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) }).catch(() => null);
    if (!batch?.size) break;
    const arr = [...batch.values()].sort((a, b) => a.createdTimestamp - b.createdTimestamp);
    all.unshift(...arr);
    before = arr[0]?.id;
    if (batch.size < 100) break;
  }
  for (const m of all) {
    const ts = new Date(m.createdTimestamp).toISOString().replace("T", " ").slice(0, 19);
    lines.push(`[${ts}] ${m.author.tag}: ${m.cleanContent || ""}`.slice(0, 1000));
    for (const a of m.attachments.values()) lines.push(`  [Attachment: ${a.url}]`);
  }
  if (!all.length) lines.push("(no messages)");
  return { text: lines.join("\n"), count: all.length };
}

async function sendTranscript(client, guild, requester, ticket, channel, deleteAfter) {
  const { text, count } = await buildTranscript(channel);
  const file = new AttachmentBuilder(Buffer.from(text, "utf8"), { name: `transcript-${channel.name}.txt` });
  // Always archive to the ticket log channel first (DMs can be closed).
  try {
    const cfg = await TicketConfig.findOne({ guildId: guild.id }).lean().catch(() => null);
    const logCh = cfg?.logChannelId && (guild.channels.cache.get(cfg.logChannelId)
      || await guild.channels.fetch(cfg.logChannelId).catch(() => null));
    if (logCh?.isTextBased()) {
      await logCh.send({
        content: `📝 Transcript for ${channel.name} (\`${count}\` messages, requested by <@${requester.id}>)`,
        files: [new AttachmentBuilder(Buffer.from(text, "utf8"), { name: `transcript-${channel.name}.txt` })],
      }).catch(() => {});
    }
  } catch {}
  // Then DM the requester, falling back to the ephemeral reply content.
  let dmOk = true;
  try {
    await requester.send({ content: `Transcript for **${channel.name}** in **${guild.name}** (\`${count}\` messages):`, files: [file] }).catch(() => { dmOk = false; });
  } catch { dmOk = false; }
  await ticketLog(client, guild, deleteAfter ? "Ticket Deleted" : "Transcript Generated",
    `> **Ticket:** \`#${ticket.ticketNumber}\` ${channel}\n> **By:** <@${requester.id}>\n> **Messages:** \`${count}\``);
  return { dmOk, count };
}

module.exports = {
  TICK, CROSS,
  MAX_CATEGORIES, MAX_OPEN_PER_USER,
  styleToButton, safeEmoji,
  getOrCreateConfig, getOrCreateLogChannel, getOrCreateClosedCategory,
  ticketLog, buildPanel, ticketActionsRow, isTicketStaff, staffRolesFor,
  createTicket, buildTranscript, sendTranscript,
};
