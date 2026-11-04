const { InteractionType, MessageFlags } = require("discord.js");

module.exports = async (client, interaction) => {
  if (interaction.type !== InteractionType.MessageComponent) return;

  const allowedCustomIds = ["play_now", "upcoming", "remove_song"];
  if (!allowedCustomIds.includes(interaction.customId)) return;

  try {
    await interaction.reply({
      content: "â—This button is no longer active or already handled.",
      flags: MessageFlags.Ephemeral,
    });
  } catch (e) {
    
  }
};