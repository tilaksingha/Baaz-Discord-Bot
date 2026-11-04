const { EmbedBuilder, MessageFlags, PermissionsBitField, SlashCommandBuilder } = require("discord.js");
const { hierarchyCheck, resolveMember, dmTarget, modLog } = require("../../utils/moderation.js");

// Usage: ban @user [deleteDays 0-7] [reason...]
//   deleteDays: recent message history to delete (default 1)

async function doBan(client, guild, invoker, targetInput, deleteDays, reason) {
  const me = guild.members.me;
  let target = await resolveMember(guild, targetInput);
  const id = String(targetInput || "").replace(/[<@!>]/g, "");
  const user = target?.user || await client.users.fetch(id).catch(() => null);
  if (!user) return { error: "User not found. Mention a member or provide a valid user ID." };

  if (target) {
    const blocked = hierarchyCheck(invoker, target, me);
    if (blocked) return { error: blocked };
  } else if (id === invoker.id) {
    return { error: "You can't moderate yourself." };
  }

  const days = Math.max(0, Math.min(7, parseInt(deleteDays) || 0));
  const auditReason = `${reason || "No reason"} — by ${invoker.user.tag}`;
  await dmTarget(user, new EmbedBuilder().setColor(client.color)
    .setTitle(`Banned from ${guild.name}`)
    .setDescription(`**Reason:** ${reason || "No reason"}`));
  await guild.members.ban(user.id, { reason: auditReason, deleteMessageSeconds: days * 86400 }).catch((e) => {
    throw new Error(`Ban failed: ${e.message?.split("\n")[0] || "unknown error"}`);
  });
  return { user };
}

module.exports = {
  name: "ban",
  aliases: [],
  description: "Ban a member or user from the server.",
  category: "Moderation",
  cooldown: 5,
  userPermissions: [PermissionsBitField.Flags.BanMembers],
  botPermissions: [PermissionsBitField.Flags.BanMembers],

  run: async (client, message, args) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    if (!args[0]) {
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${cross} | Usage: \`ban @user [deleteDays 0-7] [reason]\``)] });
    }
    let deleteDays = 1;
    let reasonStart = 1;
    if (/^\d+$/.test(args[1] || "")) {
      deleteDays = args[1];
      reasonStart = 2;
    }
    const reason = args.slice(reasonStart).join(" ") || "No reason";
    try {
      const { error, user } = await doBan(client, message.guild, message.member, args[0], deleteDays, reason);
      if (error) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | ${error}`)] });
      }
      await modLog(client, message.guild.id, "Member Banned",
        `> **User:** ${user.tag} (\`${user.id}\`)\n> **By:** ${message.author.tag}\n> **Reason:** ${reason}`);
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${tick} | Banned **${user.tag}**.\n**Reason:** ${reason}`)] });
    } catch (err) {
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | ${err.message}`)] });
    }
  },

  data: new SlashCommandBuilder()
    .setName("ban")
    .setDescription("Ban a member or user from the server")
    .addUserOption((o) => o.setName("user").setDescription("User to ban").setRequired(true))
    .addIntegerOption((o) => o.setName("delete_days").setDescription("Delete recent messages (0-7 days)").setMinValue(0).setMaxValue(7))
    .addStringOption((o) => o.setName("reason").setDescription("Ban reason")),

  slashRun: async (client, interaction) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    const user = interaction.options.getUser("user", true);
    const deleteDays = interaction.options.getInteger("delete_days") ?? 1;
    const reason = interaction.options.getString("reason") || "No reason";
    try {
      const { error } = await doBan(client, interaction.guild, interaction.member, user.id, deleteDays, reason);
      if (error) {
        return interaction.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | ${error}`)], flags: MessageFlags.Ephemeral });
      }
      await modLog(client, interaction.guild.id, "Member Banned",
        `> **User:** ${user.tag} (\`${user.id}\`)\n> **By:** ${interaction.user.tag}\n> **Reason:** ${reason}`);
      return interaction.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${tick} | Banned **${user.tag}**.\n**Reason:** ${reason}`)] });
    } catch (err) {
      return interaction.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | ${err.message}`)], flags: MessageFlags.Ephemeral });
    }
  },
};
