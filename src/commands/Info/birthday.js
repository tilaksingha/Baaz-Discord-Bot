// Phase 7 — birthday (prefix-only). Ported from ZyroX Birthday.py, Baaz
// style: direct DD MM YYYY args (no 3-prompt interview), mongoose storage,
// daily announce + role via the sweeper in utils/birthdays.js.
// Usage:
//   birthday set <DD> <MM> [YYYY] · birthday remove · birthday check
//   birthday today · birthday upcoming · birthday setup #ch [@role]
//   birthday config · birthday reset confirm

const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const { Birthday, BirthdayGuild } = require("../../models/Birthday.js");

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS_IN = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

const fmt = (b) => `${String(b.day).padStart(2, "0")}-${String(b.month).padStart(2, "0")}${b.year ? `-${b.year}` : ""}`;

module.exports = {
  name: "birthday",
  aliases: ["bday", "bd"],
  description: "Save birthdays, get daily celebrations + birthday role.",
  category: "Info",
  cooldown: 5,

  run: async (client, message, args, prefix) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    const sub = (args[0] || "").toLowerCase();
    const err = (t) => message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | ${t}`)] });
    const ok = (t) => message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${tick} | ${t}`)] });

    try {
      if (sub === "set") {
        const day = parseInt(args[1], 10), month = parseInt(args[2], 10), year = args[3] ? parseInt(args[3], 10) : null;
        if (!day || !month || day < 1 || month < 1 || month > 12 || day > DAYS_IN[month - 1]) {
          return err(`Usage: \`${prefix}birthday set <DD> <MM> [YYYY]\` — e.g. \`${prefix}birthday set 15 08 2005\``);
        }
        if (args[3] && (!year || year < 1900 || year > new Date().getFullYear())) return err(`Year looks wrong — use YYYY, e.g. 2005.`);
        await Birthday.findOneAndUpdate(
          { userId: message.author.id },
          { $set: { day, month, year } },
          { upsert: true }
        ).catch(() => null);
        const age = year ? ` — you'll turn **${new Date().getFullYear() - year}**!` : "";
        return ok(`Saved — your birthday is **${day} ${MONTHS[month - 1]}**${year ? ` ${year}` : ""}${age}`);
      }

      if (sub === "remove" || sub === "delete" || sub === "clear") {
        const gone = await Birthday.findOneAndDelete({ userId: message.author.id }).catch(() => null);
        return gone ? ok(`Birthday removed.`) : err(`You don't have a birthday saved.`);
      }

      if (sub === "check" || sub === "me" || sub === "show" || !sub) {
        const b = await Birthday.findOne({ userId: message.author.id }).lean().catch(() => null);
        if (!b) return err(`No birthday saved. Set it: \`${prefix}birthday set <DD> <MM> [YYYY]\``);
        return ok(`Your birthday: **${b.day} ${MONTHS[b.month - 1]}**${b.year ? ` ${b.year}` : ""}`);
      }

      if (sub === "today") {
        const now = new Date();
        const all = await Birthday.find({ day: now.getDate(), month: now.getMonth() + 1 }).lean().catch(() => []);
        const here = [];
        for (const b of all) {
          if (message.guild.members.cache.get(b.userId) || await message.guild.members.fetch(b.userId).catch(() => null)) here.push(b.userId);
        }
        if (!here.length) return ok(`No birthdays today. 🎈`);
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setTitle("🎉 Birthdays Today")
          .setDescription(here.map((id) => `🎂 <@${id}>`).join("\n"))] });
      }

      if (sub === "upcoming" || sub === "next" || sub === "week") {
        const now = new Date();
        const hits = [];
        for (let off = 1; off <= 7; off++) {
          const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + off);
          const all = await Birthday.find({ day: d.getDate(), month: d.getMonth() + 1 }).lean().catch(() => []);
          for (const b of all) {
            if (message.guild.members.cache.get(b.userId) || await message.guild.members.fetch(b.userId).catch(() => null)) {
              hits.push({ off, id: b.userId });
            }
          }
          if (hits.length >= 10) break;
        }
        if (!hits.length) return ok(`Nobody's birthday in the next 7 days.`);
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setTitle("🎈 Upcoming Birthdays (7 days)")
          .setDescription(hits.slice(0, 10).map((h) => `• <@${h.id}> — in **${h.off}d**`).join("\n"))] });
      }

      if (sub === "setup") {
        if (!message.member.permissions.has(PermissionsBitField.Flags.ManageGuild)) return err(`You need **Manage Server**.`);
        const channel = message.mentions.channels.first() || (args[1] && message.guild.channels.cache.get(args[1])) || message.channel;
        const role = message.mentions.roles.first()
          || (args.find((a) => /^\d{15,25}$/.test(a.replace(/[<@&>]/g, ""))) && message.guild.roles.cache.get(args.find((a) => /^\d{15,25}$/.test(a.replace(/[<@&>]/g, ""))).replace(/[<@&>]/g, "")));
        if (!channel?.isTextBased()) return err(`Usage: \`${prefix}birthday setup [#channel] [@role]\``);
        if (role && (role.managed || message.guild.members.me.roles.highest.position <= role.position)) {
          return err(`I can't use ${role} — pick a normal role below my highest role.`);
        }
        await BirthdayGuild.findOneAndUpdate(
          { guildId: message.guild.id },
          { $set: { channelId: channel.id, ...(role ? { roleId: role.id } : {}) } },
          { upsert: true }
        ).catch(() => null);
        return ok(`Birthday announcements → ${channel}${role ? ` + role ${role}` : " (no role — add one: `birthday setup #ch @role`)"}. Checked daily.`);
      }

      if (sub === "config" || sub === "status") {
        const cfg = await BirthdayGuild.findOne({ guildId: message.guild.id }).lean().catch(() => null);
        if (!cfg?.channelId) return err(`Not set up. Run \`${prefix}birthday setup [#channel] [@role]\``);
        return ok(`Channel: <#${cfg.channelId}>\nRole: ${cfg.roleId ? `<@&${cfg.roleId}>` : "_none_"}`);
      }

      if (sub === "reset") {
        if ((args[1] || "").toLowerCase() !== "confirm") {
          return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${client.emoji.warn} | This stops birthday announcements here (saved birthdays are global and kept).\nRun \`${prefix}birthday reset confirm\`. `)] });
        }
        if (!message.member.permissions.has(PermissionsBitField.Flags.ManageGuild)) return err(`You need **Manage Server**.`);
        await BirthdayGuild.deleteOne({ guildId: message.guild.id }).catch(() => null);
        return ok(`Birthday announcements off for this server.`);
      }

      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setTitle("Birthday — how to use")
        .setDescription(
          `\`${prefix}birthday set <DD> <MM> [YYYY]\` — save yours\n` +
          `\`${prefix}birthday check\` · \`remove\` — view / delete\n` +
          `\`${prefix}birthday today\` · \`upcoming\` — who's celebrating\n` +
          `\`${prefix}birthday setup [#channel] [@role]\` — daily wishes (Manage Server)`) ] });
    } catch (e) {
      console.error("[BIRTHDAY]", e?.message || e);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] }).catch(() => {});
    }
  },
};
