const { EmbedBuilder, MessageFlags, PermissionsBitField, SlashCommandBuilder } = require("discord.js");
const { hierarchyCheck, resolveMember, dmTarget, modLog, parseDuration, formatDuration } = require("../../utils/moderation.js");

// Usage: timeout @user <duration 10s/5m/2h/7d> [reason]  (max 28d, default 10m)

async function doTimeout(client, guild, invoker, invokerTag, targetInput, ms, reason) {
  const me = guild.members.me;
  const target = await resolveMember(guild, targetInput);
  if (!target) return { error: "Member not found. Mention a member or provide a valid user ID." };
  if (target.user.bot) return { error: "Bots can't be timed out." };
  const blocked = hierarchyCheck(invoker, target, me);
  if (blocked) return { error: blocked };
  if (target.isCommunicationDisabled()) {
    return { error: "That member is already timed out. Use `unmute` first." };
  }
  await dmTarget(target.user, new EmbedBuilder().setColor(client.color)
    .setTitle(`Timed out in ${guild.name}`)
    .setDescription(`**Duration:** ${formatDuration(ms)}\n**Reason:** ${reason}`));
  await target.timeout(ms, `${reason} — by ${invokerTag}`).catch((e) => {
    throw new Error(`Timeout failed: ${e.message?.split("\n")[0] || "unknown error"}`);
  });
  return { user: target.user };
}

module.exports = {
  name: "timeout",
  aliases: ["mute"],
  description: "Timeout a member (max 28 days).",
  category: "Moderation",
  cooldown: 5,
  userPermissions: [PermissionsBitField.Flags.ModerateMembers],
  botPermissions: [PermissionsBitField.Flags.ModerateMembers],

  run: async (client, message, args) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    if (!args[0]) {
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${cross} | Usage: \`timeout @user <duration> [reason]\`\nExample: \`timeout @user 10m spamming\``)] });
    }
    const ms = args[1] ? parseDuration(args[1]) : 10 * 60 * 1000;
    if (!ms) {
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${cross} | Bad duration. Use \`10s\` / \`5m\` / \`2h\` / \`7d\` (max 28d).`)] });
    }
    const reason = args.slice(args[1] && parseDuration(args[1]) ? 2 : 1).join(" ") || "No reason";
    try {
      const { error, user } = await doTimeout(client, message.guild, message.member, message.author.tag, args[0], ms, reason);
      if (error) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | ${error}`)] });
      }
      await modLog(client, message.guild.id, "Member Timed Out",
        `> **User:** ${user.tag} (\`${user.id}\`)\n> **By:** ${message.author.tag}\n> **Duration:** ${formatDuration(ms)}\n> **Reason:** ${reason}`);
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${tick} | Timed out **${user.tag}** for **${formatDuration(ms)}**.\n**Reason:** ${reason}`)] });
    } catch (err) {
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | ${err.message}`)] });
    }
  },

  data: new SlashCommandBuilder()
    .setName("timeout")
    .setDescription("Timeout a member (max 28 days)")
    .addUserOption((o) => o.setName("user").setDescription("Member to timeout").setRequired(true))
    .addStringOption((o) => o.setName("duration").setDescription("10s / 5m / 2h / 7d (default 10m)").setRequired(false))
    .addStringOption((o) => o.setName("reason").setDescription("Timeout reason")),

  slashRun: async (client, interaction) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    const raw = interaction.options.getString("duration") || "10m";
    const ms = parseDuration(raw);
    if (!ms) {
      return interaction.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${cross} | Bad duration. Use \`10s\` / \`5m\` / \`2h\` / \`7d\` (max 28d).`)], flags: MessageFlags.Ephemeral });
    }
    const reason = interaction.options.getString("reason") || "No reason";
    try {
      const target = interaction.options.getMember("user");
      if (!target) {
        return interaction.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | Member not found in this server.`)], flags: MessageFlags.Ephemeral });
      }
      const { error, user } = await doTimeout(client, interaction.guild, interaction.member, interaction.user.tag, target.id, ms, reason);
      if (error) {
        return interaction.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | ${error}`)], flags: MessageFlags.Ephemeral });
      }
      await modLog(client, interaction.guild.id, "Member Timed Out",
        `> **User:** ${user.tag} (\`${user.id}\`)\n> **By:** ${interaction.user.tag}\n> **Duration:** ${formatDuration(ms)}\n> **Reason:** ${reason}`);
      return interaction.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${tick} | Timed out **${user.tag}** for **${formatDuration(ms)}**.\n**Reason:** ${reason}`)] });
    } catch (err) {
      return interaction.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | ${err.message}`)], flags: MessageFlags.Ephemeral });
    }
  },
};
