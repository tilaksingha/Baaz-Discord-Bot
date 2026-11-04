const { SlashCommandBuilder } = require("discord.js");
const manager = require("../../utils/playlistManager");

module.exports = {
  name: "deleteplaylist",
  description: "Delete a playlist from this server",
  async execute(client, message, args) {
    const name = args.join(" ");
    if (!name) return message.reply("Please specify a playlist name.");

    const success = await manager.deletePlaylist(message.guild.id, name);
    if (!success) return message.reply("Playlist not found.");

    message.reply(`Deleted playlist **${name}** successfully.`);
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("deleteplaylist")
    .setDescription("Delete a playlist from this server")
    .addStringOption((o) =>
      o.setName("name").setDescription("Playlist name").setRequired(true)
    ),

  slashRun: async (client, interaction) => {
    await interaction.deferReply();

    const name = interaction.options.getString("name");

    const success = await manager.deletePlaylist(interaction.guild.id, name);
    if (!success) return interaction.editReply("Playlist not found.");

    return interaction.editReply(`Deleted playlist **${name}** successfully.`);
  },
};
