// Phase 7 — userinfo (prefix-only). Ported from Olympus extra.py userinfo,
// Baaz style: badges, roles, key perms, boost/voice, banner, acknowledgement.

const { EmbedBuilder, PermissionsBitField } = require("discord.js");

// discord.js flag names → readable labels
const BADGES = {
  Staff: "Discord Staff",
  Partner: "Partnered Owner",
  HypeSquad: "HypeSquad Events",
  HypeSquadOnlineHouse1: "Bravery",
  HypeSquadOnlineHouse2: "Brilliance",
  HypeSquadOnlineHouse3: "Balance",
  BugHunterLevel1: "Bug Hunter",
  BugHunterLevel2: "Gold Bug Hunter",
  PremiumEarlySupporter: "Early Supporter",
  ActiveDeveloper: "Active Developer",
  CertifiedModerator: "Mod Alumni",
  VerifiedDeveloper: "Early Verified Dev",
  Spammer: "Spammer",
};

const KEY_PERMS = [
  "Administrator", "ManageGuild", "ManageRoles", "ManageChannels",
  "ManageMessages", "ManageNicknames", "ManageWebhooks", "ManageGuildExpressions",
  "KickMembers", "BanMembers", "MentionEveryone", "ViewAuditLog",
];

module.exports = {
  name: "userinfo",
  aliases: ["whois", "ui"],
  description: "Show a detailed user profile card.",
  category: "Info",
  cooldown: 5,

  run: async (client, message, args) => {
    const cross = "<:icons_cross:1466118143301652584>";
    try {
      const id = (args[0] || "").replace(/[<@!>]/g, "");
      const member = id
        ? message.guild.members.cache.get(id) || await message.guild.members.fetch(id).catch(() => null)
        : message.member;
      const user = member?.user || (id ? await client.users.fetch(id).catch(() => null) : message.author);
      if (!user) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | User not found.`)] });
      }
      // Force-fetch for banner + flags.
      const full = await client.users.fetch(user.id, { force: true }).catch(() => user);
      const flags = (full.flags?.toArray() || []).map((f) => BADGES[f] || null).filter(Boolean);
      const inGuild = !!member;

      const e = new EmbedBuilder().setColor(client.color)
        .setAuthor({ name: `${user.username}'s Information`, iconURL: user.displayAvatarURL() })
        .setThumbnail(user.displayAvatarURL({ size: 256 }))
        .addFields({
          name: "General",
          value: `**Name:** ${user.tag}\n**ID:** \`${user.id}\`\n**Nickname:** ${inGuild ? (member.nickname || "None") : "None"}\n` +
            `**Bot:** ${user.bot ? "Yes" : "No"}\n**Badges:** ${flags.length ? flags.join(", ") : "None"}\n` +
            `**Created:** <t:${Math.floor(user.createdTimestamp / 1000)}:R>\n**Joined:** ${inGuild && member.joinedTimestamp ? `<t:${Math.floor(member.joinedTimestamp / 1000)}:R>` : "Not in server"}`,
          inline: false,
        });
      if (inGuild) {
        const roles = [...member.roles.cache.values()].filter((r) => r.id !== message.guild.id).sort((a, b) => b.position - a.position);
        const roleStr = roles.map((r) => `${r}`).join(" ");
        e.addFields(
          {
            name: `Roles [${roles.length}]`,
            value: (roleStr || "None").slice(0, 1024),
            inline: false,
          },
          {
            name: "Extra",
            value: `**Highest:** ${roles[0] || "None"}\n**Colour:** ${member.displayHexColor}\n` +
              `**Boosting:** ${member.premiumSinceTimestamp ? `<t:${Math.floor(member.premiumSinceTimestamp / 1000)}:R>` : "No"}\n` +
              `**Voice:** ${member.voice.channel ? `${member.voice.channel}` : "None"}`,
            inline: true,
          },
          {
            name: "Key Permissions",
            value: (KEY_PERMS.filter((p) => member.permissions.has(PermissionsBitField.Flags[p])).join(", ") || "None").slice(0, 1024),
            inline: true,
          },
          {
            name: "Acknowledgement",
            value: member.id === message.guild.ownerId ? "Server Owner"
              : member.permissions.has(PermissionsBitField.Flags.Administrator) ? "Server Admin"
              : member.permissions.has(PermissionsBitField.Flags.BanMembers) || member.permissions.has(PermissionsBitField.Flags.KickMembers) ? "Server Moderator"
              : "Server Member",
            inline: true,
          },
        );
      }
      if (full.banner) e.setImage(full.bannerURL({ size: 1024 }));
      e.setFooter({ text: `Requested by ${message.author.tag}`, iconURL: message.author.displayAvatarURL() }).setTimestamp();
      return message.reply({ embeds: [e] });
    } catch (err) {
      console.error("[USERINFO]", err?.message || err);
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | Something went wrong.`)] });
    }
  },
};
