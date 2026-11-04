const { EmbedBuilder, MessageFlags, PermissionsBitField, SlashCommandBuilder } = require("discord.js");
const { dmTarget, modLog } = require("../../utils/moderation.js");

// Usage: unban <userID | tag> [reason]

async function findBan(guild, input) {
  const id = String(input || "").replace(/[<@!>]/g, "");
  const bans = await guild.bans.fetch().catch(() => null);
  if (!bans) throw new Error("Couldn't read the ban list.");
  return bans.find((b) => b.user.id === id || b.user.tag.toLowerCase() === String(input).toLowerCase()) || null;
}

module.exports = {
  name: "unban",
  aliases: [],
  description: "Unban a user from the server.",
  category: "Moderation",
  cooldown: 5,
  userPermissions: [PermissionsBitField.Flags.BanMembers],
  botPermissions: [PermissionsBitField.Flags.BanMembers],

  run: async (client, message, args) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    if (!args[0]) {
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${cross} | Usage: \`unban <userID | tag> [reason]\``)] });
    }
    const reason = args.slice(1).join(" ") || "No reason";
    try {
      const entry = await findBan(message.guild, args[0]);
      if (!entry) {
        return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | No ban found for \`${args[0]}\`.`)] });
      }
      await message.guild.members.unban(entry.user.id, `${reason} — by ${message.author.tag}`);
      await modLog(client, message.guild.id, "Member Unbanned",
        `> **User:** ${entry.user.tag} (\`${entry.user.id}\`)\n> **By:** ${message.author.tag}\n> **Reason:** ${reason}`);
      return message.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${tick} | Unbanned **${entry.user.tag}**.`)] });
    } catch (err) {
      return message.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | ${err.message}`)] });
    }
  },

  data: new SlashCommandBuilder()
    .setName("unban")
    .setDescription("Unban a user from the server")
    .addStringOption((o) => o.setName("user").setDescription("User ID or tag").setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Unban reason")),

  slashRun: async (client, interaction) => {
    const cross = "<:icons_cross:1466118143301652584>";
    const tick = "<:check:1466333427304497153>";
    const reason = interaction.options.getString("reason") || "No reason";
    try {
      const entry = await findBan(interaction.guild, interaction.options.getString("user", true));
      if (!entry) {
        return interaction.reply({ embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(`${cross} | No matching ban found.`)], flags: MessageFlags.Ephemeral });
      }
      await interaction.guild.members.unban(entry.user.id, `${reason} — by ${interaction.user.tag}`);
      await modLog(client, interaction.guild.id, "Member Unbanned",
        `> **User:** ${entry.user.tag} (\`${entry.user.id}\`)\n> **By:** ${interaction.user.tag}\n> **Reason:** ${reason}`);
      return interaction.reply({ embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription(`${tick} | Unbanned **${entry.user.tag}**.`)] });
    } catch (err) {
      return interaction.reply({ embeds: [new EmbedBuilder().setColor("Red").setDescription(`${cross} | ${err.message}`)], flags: MessageFlags.Ephemeral });
    }
  },
};
