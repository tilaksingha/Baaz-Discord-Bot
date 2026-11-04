// Phase 6 — Tickets (prefix-only: zero slash slots used).
// One command, many verbs — mirrors automod/logging single-file style.
// Usage:
//   ticket setup [#channel] [button|dropdown]
//   ticket panel [#channel]              → (re)post the open-ticket panel
//   ticket addcat <name> [emoji] [@staff…]
//   ticket delcat <name> | ticket cats
//   ticket staff add|remove|list <category> [@roles…]
//   ticket type <button|dropdown>
//   ticket title|description|color|image|thumbnail …
//   ticket log [#channel|off] | ticket config | ticket reset confirm
// Inside a ticket channel (staff / Manage Channels):
//   ticket close|lock|unlock|claim|reopen|transcript|delete|add|remove

const {
  ChannelType,
  EmbedBuilder,
  PermissionsBitField,
  SlashCommandBuilder,
} = require("discord.js");
const TicketConfig = require("../../models/TicketConfig.js");
const TicketCategory = require("../../models/TicketCategory.js");
const Ticket = require("../../models/Ticket.js");
const {
  TICK, CROSS, MAX_CATEGORIES, MAX_OPEN_PER_USER,
  getOrCreateConfig, getOrCreateLogChannel, getOrCreateClosedCategory,
  ticketLog, buildPanel, ticketActionsRow, isTicketStaff, staffRolesFor,
  sendTranscript,
} = require("../../utils/tickets.js");

const EMOJI_RE = /^(<a?:\w+:\d+>|\p{Extended_Pictographic}.*)$/u;

function needManager(member) {
  return member.permissions.has(PermissionsBitField.Flags.ManageGuild);
}

function usageEmbed(client, prefix) {
  return new EmbedBuilder().setColor(client.color).setTitle("Ticket — how to use")
    .setDescription(
      `**Setup (Manage Server)**\n` +
      `> \`${prefix}ticket setup [#channel] [button|dropdown]\` — panel channel + style\n` +
      `> \`${prefix}ticket addcat <name> [emoji] [@staff…]\` — e.g. \`${prefix}ticket addcat Support 🎫 @Staff\`\n` +
      `> \`${prefix}ticket panel [#channel]\` — post the open-ticket panel\n\n` +
      `**Manage**\n` +
      `> \`${prefix}ticket cats\` — list categories\n` +
      `> \`${prefix}ticket delcat <name>\` — remove a category\n` +
      `> \`${prefix}ticket staff <add|remove|list> <category> [@roles…]\`\n` +
      `> \`${prefix}ticket type <button|dropdown>\` — panel style\n` +
      `> \`${prefix}ticket title|description|color|image|thumbnail …\` — panel look\n` +
      `> \`${prefix}ticket log [#channel|off]\` — audit channel\n` +
      `> \`${prefix}ticket config\` — view setup\n\n` +
      `**Inside a ticket (staff / Manage Channels)**\n` +
      `> \`${prefix}ticket close|lock|unlock|claim|reopen|transcript|delete\`\n` +
      `> \`${prefix}ticket add|remove @user\` — pull someone into the ticket`
    );
}

// Split addcat args into { name, emoji, roleIds }.
function parseCategoryArgs(message, args) {
  const roleIds = [...new Set(message.mentions.roles.map((r) => r.id))];
  const rest = [];
  let emoji = null;
  for (const tok of args) {
    if (/^<@&\d+>$/.test(tok)) continue;
    if (!emoji && EMOJI_RE.test(tok)) { emoji = tok; continue; }
    rest.push(tok);
  }
  return { name: rest.join(" ").slice(0, 50), emoji, roleIds };
}

async function postPanel(client, message, channel) {
  const { embed, rows } = await buildPanel(client, message.guild);
  const cats = await TicketCategory.countDocuments({ guildId: message.guild.id });
  if (!cats) {
    return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
      .setDescription(`${CROSS} | Add a category first: \`ticket addcat <name> [emoji] [@staff…]\``)] });
  }
  let msg;
  try {
    msg = await channel.send({ embeds: [embed], components: rows });
  } catch {
    return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
      .setDescription(`${CROSS} | Can't post there — I need **View + Send + Embed Links** in ${channel}.`)] });
  }
  const cfg = await getOrCreateConfig(message.guild.id);
  // Remove the previous panel message (best-effort) so only one panel lives.
  if (cfg.panelMessageId && cfg.panelMessageId !== msg.id) {
    try {
      const oldCh = message.guild.channels.cache.get(cfg.panelChannelId)
        || await message.guild.channels.fetch(cfg.panelChannelId).catch(() => null);
      const oldMsg = oldCh?.isTextBased() && await oldCh.messages.fetch(cfg.panelMessageId).catch(() => null);
      await oldMsg?.delete().catch(() => {});
    } catch {}
  }
  cfg.panelChannelId = channel.id;
  cfg.panelMessageId = msg.id;
  await cfg.save().catch(() => {});
  return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
    .setDescription(`${TICK} | Panel posted in ${channel} — **${cats}** ${cats === 1 ? "category" : "categories"} (${cfg.panelType}).`)] });
}

module.exports = {
  name: "ticket",
  aliases: ["tickets", "t"],
  description: "Support tickets with panels, staff roles and transcripts.",
  category: "Tickets",
  cooldown: 5,
  // NOTE: no data/slashRun on purpose — prefix-only, zero slash budget.

  run: async (client, message, args, prefix) => {
    const sub = (args[0] || "").toLowerCase();
    const err = (t) => message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${CROSS} | ${t}`)] });
    const ok = (t) => message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${TICK} | ${t}`)] });

    try {
      if (!sub || sub === "help" || sub === "info") {
        return message.reply({ embeds: [usageEmbed(client, prefix)] });
      }

      // ---------- in-ticket actions ----------
      const ACTIONS = ["close", "lock", "unlock", "claim", "reopen", "transcript", "delete", "add", "remove"];
      if (ACTIONS.includes(sub)) {
        const ticket = await Ticket.findOne({ channelId: message.channel.id }).catch(() => null);
        if (!ticket) return err(`This isn't a ticket channel. Run this inside a ticket.`);
        const roles = await staffRolesFor(ticket);
        if (!isTicketStaff(message.member, roles)) return err(`Ticket staff only (or **Manage Channels**).`);
        const creator = ticket.creatorId && await message.guild.members.fetch(ticket.creatorId).catch(() => null);
        const cat = ticket.categoryId && await TicketCategory.findById(ticket.categoryId).lean().catch(() => null);

        if (sub === "lock") {
          if (ticket.closedAt) return err(`Ticket is closed — \`reopen\` it first.`);
          if (ticket.locked) return err(`Already locked.`);
          if (creator) await message.channel.permissionOverwrites.edit(creator.id, { SendMessages: false }).catch(() => {});
          ticket.locked = true;
          await ticket.save().catch(() => {});
          await ticketLog(client, message.guild, "Ticket Locked", `> **Ticket:** ${message.channel} \`#${ticket.ticketNumber}\`\n> **By:** <@${message.author.id}>`);
          return ok(`Locked — <@${ticket.creatorId}> can read but not send.`);
        }
        if (sub === "unlock") {
          if (ticket.closedAt) return err(`Ticket is closed — \`reopen\` it first.`);
          if (!ticket.locked) return err(`Already unlocked.`);
          if (creator) await message.channel.permissionOverwrites.edit(creator.id, { SendMessages: true }).catch(() => {});
          ticket.locked = false;
          await ticket.save().catch(() => {});
          await ticketLog(client, message.guild, "Ticket Unlocked", `> **Ticket:** ${message.channel} \`#${ticket.ticketNumber}\`\n> **By:** <@${message.author.id}>`);
          return ok(`Unlocked.`);
        }
        if (sub === "claim") {
          if (ticket.closedAt) return err(`Ticket is closed — \`reopen\` it first.`);
          if (ticket.claimed && ticket.claimedById !== message.author.id) return err(`Already claimed by <@${ticket.claimedById}>.`);
          ticket.claimed = true;
          ticket.claimedById = message.author.id;
          await ticket.save().catch(() => {});
          await ticketLog(client, message.guild, "Ticket Claimed", `> **Ticket:** ${message.channel} \`#${ticket.ticketNumber}\`\n> **By:** <@${message.author.id}>`);
          return ok(`Claimed by <@${message.author.id}> — they'll handle this one.`);
        }
        if (sub === "close") {
          if (ticket.closedAt) return err(`Already closed.`);
          ticket.closedAt = new Date();
          ticket.closedById = message.author.id;
          await ticket.save().catch(() => {});
          if (creator) {
            await message.channel.permissionOverwrites.edit(creator.id, { ViewChannel: false, SendMessages: false }).catch(() => {});
          }
          const closedCat = await getOrCreateClosedCategory(message.guild);
          if (closedCat) await message.channel.edit({ parent: closedCat.id }).catch(() => {});
          await ticketLog(client, message.guild, "Ticket Closed",
            `> **Ticket:** ${message.channel} \`#${ticket.ticketNumber}\`\n> **Creator:** <@${ticket.creatorId}>\n> **By:** <@${message.author.id}>\n> **Category:** ${cat?.name || "unknown"}`);
          await message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setTitle("Ticket Closed")
              .setDescription(`Closed by <@${message.author.id}>. Staff can reopen, pull a transcript, or delete below.`)
              .addFields(
                { name: "Creator", value: `<@${ticket.creatorId}>`, inline: true },
                { name: "Category", value: cat?.name || "unknown", inline: true },
              )],
            components: ticketActionsRow(true),
          }).catch(() => {});
          return;
        }
        if (sub === "reopen") {
          if (!ticket.closedAt) return err(`Ticket is already open.`);
          ticket.closedAt = null;
          ticket.closedById = null;
          ticket.locked = false;
          await ticket.save().catch(() => {});
          if (creator) {
            await message.channel.permissionOverwrites.edit(creator.id, { ViewChannel: true, SendMessages: true }).catch(() => {});
          }
          if (cat?.discordCategoryId) {
            const home = message.guild.channels.cache.get(cat.discordCategoryId)
              || await message.guild.channels.fetch(cat.discordCategoryId).catch(() => null);
            if (home) await message.channel.edit({ parent: home.id }).catch(() => {});
          }
          await ticketLog(client, message.guild, "Ticket Reopened", `> **Ticket:** ${message.channel} \`#${ticket.ticketNumber}\`\n> **By:** <@${message.author.id}>`);
          await message.channel.send({
            embeds: [new EmbedBuilder().setColor(client.color).setTitle("Ticket Reopened").setDescription(`Reopened by <@${message.author.id}>.`)],
            components: ticketActionsRow(false),
          }).catch(() => {});
          return;
        }
        if (sub === "transcript") {
          const status = await message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${client.emoji.system} | Building transcript…`)] }).catch(() => null);
          const { dmOk, count } = await sendTranscript(client, message.guild, message.author, ticket, message.channel, false);
          const done = `${TICK} | Transcript archived to logs (\`${count}\` messages)${dmOk ? " + sent to your DMs" : " — **DMs closed**, grab it from the log channel"}.`;
          if (status) await status.edit({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(done)] }).catch(() => {});
          else await ok(done);
          return;
        }
        if (sub === "delete") {
          await sendTranscript(client, message.guild, message.author, ticket, message.channel, true).catch(() => {});
          await message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${client.emoji.warn} | Transcript archived. Deleting this channel in **10 seconds**…`)] }).catch(() => {});
          setTimeout(async () => {
            await message.channel.delete("Baaz ticket deleted").catch(() => {});
            await Ticket.deleteOne({ channelId: message.channel.id }).catch(() => {});
          }, 10_000);
          return;
        }
        // add / remove member
        const target = message.mentions.members.first()
          || (args[1] && await message.guild.members.fetch(String(args[1]).replace(/[<@!>]/g, "")).catch(() => null));
        if (!target) return err(`Usage: \`${prefix}ticket ${sub} @user\``);
        if (sub === "add") {
          await message.channel.permissionOverwrites.edit(target.id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true }).catch(() => {});
          return ok(`Added ${target} to this ticket.`);
        }
        if (String(target.id) === String(ticket.creatorId)) return err(`Can't remove the ticket creator — \`close\` the ticket instead.`);
        await message.channel.permissionOverwrites.delete(target.id).catch(() => {});
        return ok(`Removed ${target} from this ticket.`);
      }

      // ---------- setup & config verbs (Manage Server) ----------
      if (!needManager(message.member)) {
        return err(`You need **Manage Server** for ticket setup. (Inside a ticket, staff can use \`close|lock|unlock|claim|reopen|transcript|delete\`.)`);
      }

      if (sub === "setup") {
        const channel = message.mentions.channels.first()
          || (args[1] && message.guild.channels.cache.get(args[1]) && !args[1].match(/^(button|dropdown)$/i) ? message.guild.channels.cache.get(args[1]) : null)
          || message.channel;
        const typeRaw = args.find((a) => /^(button|dropdown)$/i.test(a));
        const type = (typeRaw || "button").toLowerCase();
        if (!channel?.isTextBased()) return err(`Pick a valid text channel: \`${prefix}ticket setup [#channel] [button|dropdown]\``);
        const me = message.guild.members.me;
        if (!me.permissions.has(PermissionsBitField.Flags.ManageChannels)) return err(`I need **Manage Channels** to set up tickets.`);
        const cfg = await getOrCreateConfig(message.guild.id);
        cfg.panelChannelId = channel.id;
        cfg.panelType = type;
        await cfg.save().catch(() => {});
        const logCh = await getOrCreateLogChannel(client, message.guild);
        const closedCat = await getOrCreateClosedCategory(message.guild);
        return ok(`Setup saved — panel channel ${channel}, style \`${type}\`.\n` +
          `Logs ${logCh ? logCh : "_(couldn't create — give me Manage Channels)_"} · Closed category ${closedCat ? closedCat.name : "_(missing)_"}.\n` +
          `Next: \`${prefix}ticket addcat <name> [emoji] [@staff…]\` then \`${prefix}ticket panel\`.`);
      }

      if (sub === "panel" || sub === "post" || sub === "send") {
        const channel = message.mentions.channels.first()
          || (args[1] && message.guild.channels.cache.get(args[1]))
          || message.channel;
        if (!channel?.isTextBased()) return err(`Pick a valid text channel.`);
        return postPanel(client, message, channel);
      }

      if (sub === "addcat" || sub === "addcategory" || sub === "createcat") {
        const count = await TicketCategory.countDocuments({ guildId: message.guild.id });
        if (count >= MAX_CATEGORIES) return err(`Max ${MAX_CATEGORIES} categories per server.`);
        const { name, emoji, roleIds } = parseCategoryArgs(message, args.slice(1));
        if (!name) return err(`Usage: \`${prefix}ticket addcat <name> [emoji] [@staff…]\``);
        const dupe = await TicketCategory.findOne({ guildId: message.guild.id, name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") });
        if (dupe) return err(`Category **${name}** already exists.`);
        if (!message.guild.members.me.permissions.has(PermissionsBitField.Flags.ManageChannels)) return err(`I need **Manage Channels** to create the ticket category.`);
        let discordCat = null;
        try {
          discordCat = await message.guild.channels.create({
            name: `${name} Tickets`.slice(0, 100),
            type: ChannelType.GuildCategory,
            reason: `Baaz ticket category: ${name}`,
            permissionOverwrites: [{ id: message.guild.id, deny: [PermissionsBitField.Flags.ViewChannel] }],
          });
        } catch { return err(`Couldn't create the Discord category — check my permissions.`); }
        await TicketCategory.create({
          guildId: message.guild.id, name, emoji, staffRoles: roleIds,
          buttonStyle: 2, discordCategoryId: discordCat.id,
        });
        return ok(`Category **${name}** created ${emoji || ""} — staff: ${roleIds.length ? roleIds.map((id) => `<@&${id}>`).join(" ") : "_none yet (set with `staff add`)_"}.\n` +
          `Post it with \`${prefix}ticket panel\`. Users can hold **${MAX_OPEN_PER_USER}** open tickets each.`);
      }

      if (sub === "delcat" || sub === "delcategory" || sub === "removecat" || sub === "removecategory" || sub === "deletecat") {
        const q = args.slice(1).join(" ");
        if (!q) return err(`Usage: \`${prefix}ticket delcat <name>\``);
        const cat = await TicketCategory.findOne({ guildId: message.guild.id, name: new RegExp(`^${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") });
        if (!cat) return err(`No category named **${q}**. See \`${prefix}ticket cats\`.`);
        const open = await Ticket.countDocuments({ categoryId: cat._id, closedAt: null });
        if (open) return err(`**${cat.name}** still has \`${open}\` open ticket(s) — close/delete them first.`);
        await TicketCategory.deleteOne({ _id: cat._id }).catch(() => {});
        return ok(`Category **${cat.name}** removed (its empty Discord category is untouched — delete it manually if wanted).`);
      }

      if (sub === "cats" || sub === "list" || sub === "categories" || sub === "showcats") {
        const cats = await TicketCategory.find({ guildId: message.guild.id }).sort({ name: 1 }).lean();
        if (!cats.length) return err(`No categories yet. Create one: \`${prefix}ticket addcat Support 🎫 @Staff\``);
        const lines = await Promise.all(cats.map(async (c) => {
          const open = await Ticket.countDocuments({ categoryId: c._id, closedAt: null }).catch(() => 0);
          return `> ${c.emoji || "🎫"} **${c.name}** — staff: ${c.staffRoles?.length ? c.staffRoles.map((id) => `<@&${id}>`).join(" ") : "_none_"} · open: \`${open}\``;
        }));
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setTitle(`Ticket categories (${cats.length}/${MAX_CATEGORIES})`).setDescription(lines.join("\n").slice(0, 4000))] });
      }

      if (sub === "staff") {
        const action = (args[1] || "").toLowerCase();
        if (!["add", "remove", "list"].includes(action)) return err(`Usage: \`${prefix}ticket staff <add|remove|list> <category> [@roles…]\``);
        // category name = tokens between action and role mentions
        const nameToks = [];
        for (const tok of args.slice(2)) {
          if (/^<@&\d+>$/.test(tok)) continue;
          nameToks.push(tok);
        }
        // strip trailing mention-decoded names? role mentions already skipped; also skip raw role names matching mentions
        const mentionedNames = new Set(message.mentions.roles.map((r) => r.name.toLowerCase()));
        const catName = nameToks.filter((t) => !mentionedNames.has(t.toLowerCase().replace(/^@/, ""))).join(" ");
        const cat = catName && await TicketCategory.findOne({ guildId: message.guild.id, name: new RegExp(`^${catName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") });
        if (!cat) return err(`Category **${catName || "?"}** not found. See \`${prefix}ticket cats\`.`);
        if (action === "list") {
          return ok(`**${cat.name}** staff: ${cat.staffRoles?.length ? cat.staffRoles.map((id) => `<@&${id}>`).join(" ") : "_none_"}`);
        }
        const ids = [...new Set(message.mentions.roles.map((r) => r.id))];
        if (!ids.length) return err(`Mention at least one role: \`${prefix}ticket staff ${action} ${cat.name} @Staff\``);
        if (action === "add") cat.staffRoles = [...new Set([...(cat.staffRoles || []), ...ids])];
        else cat.staffRoles = (cat.staffRoles || []).filter((id) => !ids.includes(id));
        await cat.save().catch(() => {});
        return ok(`**${cat.name}** staff ${action === "add" ? "added" : "removed"}: ${ids.map((id) => `<@&${id}>`).join(" ")}`);
      }

      if (sub === "type" || sub === "style") {
        const t = (args[1] || "").toLowerCase();
        if (!["button", "dropdown"].includes(t)) return err(`Usage: \`${prefix}ticket type <button|dropdown>\` (then re-post with \`ticket panel\`)`);
        const cfg = await getOrCreateConfig(message.guild.id);
        cfg.panelType = t;
        await cfg.save().catch(() => {});
        return ok(`Panel style → \`${t}\`. Re-post with \`${prefix}ticket panel\`.`);
      }

      if (["title", "description", "desc", "color", "colour", "image", "thumbnail", "thumb"].includes(sub)) {
        const cfg = await getOrCreateConfig(message.guild.id);
        const val = args.slice(1).join(" ").trim();
        const clear = /^(none|off|remove|clear)$/i.test(val);
        if (sub === "title") {
          if (!val) return err(`Usage: \`${prefix}ticket title <text>\``);
          cfg.embedTitle = val.slice(0, 100);
        } else if (sub === "description" || sub === "desc") {
          if (!val) return err(`Usage: \`${prefix}ticket description <text>\``);
          cfg.embedDescription = val.slice(0, 1000);
        } else if (sub === "color" || sub === "colour") {
          const hex = val.replace("#", "");
          if (!/^[0-9a-fA-F]{6}$/.test(hex)) return err(`Usage: \`${prefix}ticket color #333337\``);
          cfg.embedColor = `#${hex.toUpperCase()}`;
        } else if (sub === "image") {
          if (!val) return err(`Usage: \`${prefix}ticket image <url|none>\``);
          if (clear) cfg.embedImageUrl = null;
          else if (!/^https?:\/\//i.test(val)) return err(`Give an \`http(s)\` image URL or \`none\`.`);
          else cfg.embedImageUrl = val.slice(0, 500);
        } else {
          if (!val) return err(`Usage: \`${prefix}ticket thumbnail <url|none>\``);
          if (clear) cfg.embedThumbnailUrl = null;
          else if (!/^https?:\/\//i.test(val)) return err(`Give an \`http(s)\` image URL or \`none\`.`);
          else cfg.embedThumbnailUrl = val.slice(0, 500);
        }
        await cfg.save().catch(() => {});
        return ok(`Panel look updated. Re-post with \`${prefix}ticket panel\`.`);
      }

      if (sub === "log" || sub === "logs" || sub === "logging") {
        const cfg = await getOrCreateConfig(message.guild.id);
        const off = /^(off|none|remove|clear|disable)$/i.test(args[1] || "");
        if (off) {
          cfg.logChannelId = null;
          await cfg.save().catch(() => {});
          return ok(`Ticket audit logs off.`);
        }
        const ch = message.mentions.channels.first() || (args[1] && message.guild.channels.cache.get(args[1]));
        if (ch) {
          if (!ch.isTextBased()) return err(`Pick a text channel.`);
          cfg.logChannelId = ch.id;
          await cfg.save().catch(() => {});
          return ok(`Ticket audit logs → ${ch}.`);
        }
        const cur = cfg.logChannelId ? `<#${cfg.logChannelId}>` : "_auto (created on setup)_";
        return ok(`Audit channel: ${cur}. Set with \`${prefix}ticket log #channel\` or \`off\`.`);
      }

      if (sub === "config" || sub === "status" || sub === "show" || sub === "settings") {
        const cfg = await TicketConfig.findOne({ guildId: message.guild.id }).lean().catch(() => null);
        if (!cfg) return err(`Not set up. Run \`${prefix}ticket setup\` first.`);
        const cats = await TicketCategory.countDocuments({ guildId: message.guild.id });
        const open = await Ticket.countDocuments({ guildId: message.guild.id, closedAt: null }).catch(() => 0);
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setTitle("Ticket config")
          .addFields(
            { name: "Panel", value: `${cfg.panelChannelId ? `<#${cfg.panelChannelId}>` : "_not posted_"} · \`${cfg.panelType}\``, inline: true },
            { name: "Categories", value: `\`${cats}/${MAX_CATEGORIES}\``, inline: true },
            { name: "Open tickets", value: `\`${open}\``, inline: true },
            { name: "Logs", value: cfg.logChannelId ? `<#${cfg.logChannelId}>` : "_not set_", inline: true },
            { name: "Closed category", value: cfg.closedCategoryId ? `<#${cfg.closedCategoryId}>` : "_not set_", inline: true },
            { name: "Next number", value: `\`#${cfg.nextNumber}\``, inline: true },
          )] });
      }

      if (sub === "reset") {
        if ((args[1] || "").toLowerCase() !== "confirm") {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${client.emoji.warn} | This wipes ALL ticket config, categories and ticket records (channels stay — delete them manually).\nRun \`${prefix}ticket reset confirm\` to proceed.`)] });
        }
        await TicketConfig.deleteOne({ guildId: message.guild.id }).catch(() => {});
        await TicketCategory.deleteMany({ guildId: message.guild.id }).catch(() => {});
        await Ticket.deleteMany({ guildId: message.guild.id }).catch(() => {});
        return ok(`Ticket system fully reset.`);
      }

      return message.reply({ embeds: [usageEmbed(client, prefix)] });
    } catch (e) {
      console.error("[TICKET]", e?.message || e);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${CROSS} | Something went wrong.`)] }).catch(() => {});
    }
  },

  // ---------- slash path (helper menu only — setup stays prefix-only) ----------
  data: new SlashCommandBuilder()
    .setName("tickets")
    .setDescription("How to use tickets (setup via prefix)"),

  slashRun: async (client, interaction) => {
    return interaction.reply({ embeds: [usageEmbed(client, "/")] });
  },
};
