const { PermissionFlagsBits, EmbedBuilder, SlashCommandBuilder } = require("discord.js");

module.exports = {
  name: "purgeall",
  aliases: ['pall'],
  description: "Delete all fetched messages",
  category: "Purge",
  userPermissions: PermissionFlagsBits.ManageMessages,
  botPermissions: PermissionFlagsBits.ManageMessages,
  cooldowns: 5,

  run: async (client, message, args) => {
    if (message.deletable) await message.delete().catch(() => {});

    const fetched = await message.channel.messages.fetch({ limit: 100 });
    
    const filtered = fetched.filter(m => true);

    await message.channel.bulkDelete(filtered, true).catch(() => {});

    return message.channel.send({
      embeds: [
        new EmbedBuilder()
          .setColor(client.color)
          .setDescription(`Deleted ${filtered.size} messages.`),
      ],
    }).then(msg => setTimeout(() => msg.delete().catch(() => {}), 4000));
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("purgeall")
    .setDescription("Delete all fetched messages"),

  slashRun: async (client, interaction, player) => {
    await interaction.deferReply();

    const fetched = await interaction.channel.messages.fetch({ limit: 100 });

    const filtered = fetched.filter(m => true);

    await interaction.channel.bulkDelete(filtered, true).catch(() => {});

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setColor(client.color)
          .setDescription(`Deleted ${filtered.size} messages.`),
      ],
    });
    setTimeout(() => interaction.deleteReply().catch(() => {}), 4000);
  },
};
