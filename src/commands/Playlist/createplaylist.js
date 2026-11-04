const { SlashCommandBuilder } = require("discord.js");
const manager = require("../../utils/playlistManager");

module.exports = {
  name: "createplaylist",
  description: "Create a new playlist for this server",
  async execute(client, message, args) {
    const name = args.join(" ");
    if (!name) return message.reply("Please provide a playlist name.");

    const success = await manager.createPlaylist(message.guild.id, name);
    if (!success)
      return message.reply("A playlist with that name already exists!");

    message.reply(`Playlist **${name}** created for this server!`);
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("createplaylist")
    .setDescription("Create a new playlist for this server")
    .addStringOption((o) =>
      o.setName("name").setDescription("Playlist name").setRequired(true)
    ),

  slashRun: async (client, interaction) => {
    await interaction.deferReply();

    const name = interaction.options.getString("name");

    const success = await manager.createPlaylist(interaction.guild.id, name);
    if (!success)
      return interaction.editReply("A playlist with that name already exists!");

    return interaction.editReply(`Playlist **${name}** created for this server!`);
  },
};
