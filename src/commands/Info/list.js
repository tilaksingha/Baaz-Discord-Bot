// Phase 7 — list (prefix-only). One command, many paged subverbs.
// Ported from Olympus extra.py list group, Baaz style: buttons ◀ ▶ ✖
// (author-only, 3-min collector). 10 entries per page.

const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, PermissionsBitField } = require("discord.js");

const PER_PAGE = 10;

async function paginate(client, message, title, entries) {
  if (!entries.length) {
    return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setTitle(title).setDescription("_Nothing here._")] });
  }
  const pages = [];
  for (let i = 0; i < entries.length; i += PER_PAGE) pages.push(entries.slice(i, i + PER_PAGE));
  let page = 0;
  const render = () => new EmbedBuilder().setColor(client.color)
    .setTitle(`${title} — ${entries.length}`)
    .setDescription(pages[page].join("\n").slice(0, 4000))
    .setFooter({ text: `Page ${page + 1}/${pages.length} • Requested by ${message.author.tag}`, iconURL: message.author.displayAvatarURL() });
  const row = () => new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("pg_prev").setLabel("◀").setStyle(ButtonStyle.Secondary).setDisabled(page === 0),
    new ButtonBuilder().setCustomId("pg_next").setLabel("▶").setStyle(ButtonStyle.Secondary).setDisabled(page === pages.length - 1),
    new ButtonBuilder().setCustomId("pg_close").setLabel("✖").setStyle(ButtonStyle.Danger),
  );
  const msg = await message.reply({ embeds: [render()], components: pages.length > 1 ? [row()] : [] });
  if (pages.length < 2) return;
  const collector = msg.createMessageComponentCollector({
    filter: (i) => i.user.id === message.author.id,
    time: 180000,
  });
  collector.on("collect", async (i) => {
    if (i.customId === "pg_close") {
      collector.stop();
      return msg.delete().catch(() => {});
    }
    page = Math.min(pages.length - 1, Math.max(0, page + (i.customId === "pg_next" ? 1 : -1)));
    return i.update({ embeds: [render()], components: [row()] }).catch(() => {});
  });
  collector.on("end", () => msg.edit({ components: [] }).catch(() => {}));
}

const line = (no, mem, extra) => `\`#${no}.\` ${mem} (\`${mem.id}\`)${extra ? ` — ${extra}` : ""}`;

module.exports = {
  name: "list",
  aliases: ["lists"],
  description: "Paged lists: boosters, bans, inrole, emojis, roles, bots, admins, mods, invoice.",
  category: "Info",
  cooldown: 5,

  run: async (client, message, args, prefix) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const sub = (args[0] || "").toLowerCase();
    const usage = new EmbedBuilder().setColor(client.color).setTitle("List — how to use")
      .setDescription(
        `\`${prefix}list boosters\` — server boosters\n` +
        `\`${prefix}list bans\` — banned users (needs View Audit Log)\n` +
        `\`${prefix}list inrole @role\` — members in a role\n` +
        `\`${prefix}list emojis\` — all emojis\n` +
        `\`${prefix}list roles\` — all roles (needs Manage Roles)\n` +
        `\`${prefix}list bots\` — all bots\n` +
        `\`${prefix}list admins\` — administrators\n` +
        `\`${prefix}list mods\` — moderators (kick/ban)\n` +
        `\`${prefix}list invoice\` — members in your voice channel`);
    try {
      if (sub === "boosters" || sub === "boost" || sub === "booster") {
        const subs = [...message.guild.members.cache.values()].filter((m) => m.premiumSinceTimestamp);
        return paginate(client, message, `Boosters in ${message.guild.name}`,
          subs.map((m, i) => line(i + 1, m, `<t:${Math.floor(m.premiumSinceTimestamp / 1000)}:R>`)));
      }
      if (sub === "bans" || sub === "ban") {
        if (!message.member.permissions.has(PermissionsBitField.Flags.ViewAuditLog)) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | You need **View Audit Log**.`)] });
        }
        const bans = await message.guild.bans.fetch().catch(() => null);
        if (!bans) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | I need **Ban Members** to see bans.`)] });
        }
        return paginate(client, message, `Banned in ${message.guild.name}`,
          [...bans.values()].map((b, i) => `\`#${i + 1}.\` ${b.user.tag} (\`${b.user.id}\`) — ${String(b.reason || "no reason").slice(0, 60)}`));
      }
      if (sub === "inrole" || sub === "inside-role" || sub === "in-role") {
        const role = message.mentions.roles.first() || (args[1] && message.guild.roles.cache.get(args[1].replace(/[<@&>]/g, "")));
        if (!role) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Usage: \`${prefix}list inrole @role\``)] });
        }
        return paginate(client, message, `Members in ${role.name}`,
          [...role.members.values()].map((m, i) => line(i + 1, m)));
      }
      if (sub === "emojis" || sub === "emoji") {
        return paginate(client, message, `Emojis in ${message.guild.name}`,
          [...message.guild.emojis.cache.values()].map((e, i) => `\`#${i + 1}.\` ${e} \`${e.name}\``));
      }
      if (sub === "roles" || sub === "role") {
        if (!message.member.permissions.has(PermissionsBitField.Flags.ManageRoles)) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | You need **Manage Roles**.`)] });
        }
        return paginate(client, message, `Roles in ${message.guild.name}`,
          [...message.guild.roles.cache.values()].sort((a, b) => b.position - a.position).map((r, i) => `\`#${i + 1}.\` ${r} \`[${r.id}]\` (\`${r.members.size}\`)`));
      }
      if (sub === "bots" || sub === "bot") {
        await message.guild.members.fetch().catch(() => {});
        const bots = [...message.guild.members.cache.values()].filter((m) => m.user.bot);
        return paginate(client, message, `Bots in ${message.guild.name}`,
          bots.map((m, i) => line(i + 1, m)));
      }
      if (sub === "admins" || sub === "admin") {
        const admins = [...message.guild.members.cache.values()].filter((m) => m.permissions.has(PermissionsBitField.Flags.Administrator));
        return paginate(client, message, `Admins in ${message.guild.name}`,
          admins.map((m, i) => line(i + 1, m)));
      }
      if (sub === "moderators" || sub === "mods" || sub === "mod") {
        const mods = [...message.guild.members.cache.values()].filter((m) =>
          !m.permissions.has(PermissionsBitField.Flags.Administrator) &&
          (m.permissions.has(PermissionsBitField.Flags.BanMembers) || m.permissions.has(PermissionsBitField.Flags.KickMembers)));
        return paginate(client, message, `Mods in ${message.guild.name}`,
          mods.map((m, i) => line(i + 1, m)));
      }
      if (sub === "invoice" || sub === "invc" || sub === "vc") {
        const vc = message.member?.voice?.channel;
        if (!vc) {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | Join a voice channel first.`)] });
        }
        return paginate(client, message, `Voice — ${vc.name}`,
          [...vc.members.values()].map((m, i) => `\`[${i + 1}]\` ${m}`));
      }
      return message.reply({ embeds: [usage] });
    } catch (err) {
      console.error("[LIST]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },
};
