const { EmbedBuilder, MessageFlags, PermissionsBitField, SlashCommandBuilder } = require("discord.js");
const { hierarchyCheck, resolveMember, dmTarget, modLog } = require("../../utils/moderation.js");

// Usage: kick @user [reason]

async function doKick(client, guild, invoker, invokerTag, targetInput, reason) {
  const me = guild.members.me;
  const target = await resolveMember(guild, targetInput);
  if (!target) return { error: "Member not found. Mention a member or provide a valid user ID." };
  const blocked = hierarchyCheck(invoker, target, me);
  if (blocked) return { error: blocked };
  await dmTarget(target.user, new EmbedBuilder().setColor(client.color)
    .setTitle(`Kicked from ${guild.name}`)
    .setDescription(`**Reason:** ${reason}`));
  await target.kick(`${reason} — by ${invokerTag}`).catch((e) => {
    throw new Error(`Kick failed: ${e.message?.split("\n")[0] || "unknown error"}`);
  });
  return { user: target.user };
}

module.exports = {
  name: "kick",
  aliases: [],
  description: "Kick a member from the server.",
  category: "Moderation",
  cooldown: 5,
  userPermissions: [PermissionsBitField.Flags.KickMembers],
  botPermissions: [PermissionsBitField.Flags.KickMembers],

  run: async (client, message, args) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    if (!args[0]) {
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${cross} | Usage: \`kick @user [reason]\``)] });
    }
    const reason = args.slice(1).join(" ") || "No reason";
    try {
      const { error, user } = await doKick(client, message.guild, message.member, message.author.tag, args[0], reason);
      if (error) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | ${error}`)] });
      }
      await modLog(client, message.guild.id, "Member Kicked",
        `> **User:** ${user.tag} (\`${user.id}\`)\n> **By:** ${message.author.tag}\n> **Reason:** ${reason}`);
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${tick} | Kicked **${user.tag}**.\n**Reason:** ${reason}`)] });
    } catch (err) {
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | ${err.message}`)] });
    }
  },

  data: new SlashCommandBuilder()
    .setName("kick")
    .setDescription("Kick a member from the server")
    .addUserOption((o) => o.setName("user").setDescription("Member to kick").setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Kick reason")),

  slashRun: async (client, interaction) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    const reason = interaction.options.getString("reason") || "No reason";
    try {
      const target = interaction.options.getMember("user");
      if (!target) {
        return interaction.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | Member not found in this server.`)], flags: MessageFlags.Ephemeral });
      }
      const { error, user } = await doKick(client, interaction.guild, interaction.member, interaction.user.tag, target.id, reason);
      if (error) {
        return interaction.reply({ embeds: [new EmbedBuilder().setColor(client.color).setDescription(`${cross} | ${error}`)], flags: MessageFlags.Ephemeral });
      }
      await modLog(client, interaction.guild.id, "Member Kicked",
        `> **User:** ${user.tag} (\`${user.id}\`)\n> **By:** ${interaction.user.tag}\n> **Reason:** ${reason}`);
      return interaction.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${tick} | Kicked **${user.tag}**.\n**Reason:** ${reason}`)] });
    } catch (err) {
      return interaction.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | ${err.message}`)], flags: MessageFlags.Ephemeral });
    }
  },
};
