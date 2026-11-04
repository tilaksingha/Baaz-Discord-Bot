const { MessageFlags, SlashCommandBuilder } = require("discord.js");

module.exports = {
  slashDisabled: true, // TEMPORARILY REMOVED-SLASH (owner cleanup, keep for later restore) — prefix run kept
  name: "serverlist",
  aliases: ["slist"],
  description: "Lists servers the bot is in with name, ID, and member count (plain text, sorted).",
  category: "Owner",
  ownerOnly: true,

  run: async (client, message) => {
    const guilds = client.guilds.cache
      .map(g => ({
        name: g.name,
        id: g.id,
        count: g.memberCount,
      }))
      .sort((a, b) => b.count - a.count);

    const chunkSize = 10;
    for (let i = 0; i < guilds.length; i += chunkSize) {
      const chunk = guilds.slice(i, i + chunkSize);

      const list = chunk
        .map(
          (g, index) =>
            `${i + index + 1}. ${g.name} | ID: ${g.id} | Members: ${g.count}`
        )
        .join("\n");

      await message.channel.send(`\`\`\`\n${list}\n\`\`\``);
    }
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("serverlist")
    .setDescription("Lists servers the bot is in with name, ID, and member count (plain text, sorted)."),

  slashRun: async (client, interaction) => {
    if (!client.config.ownerIDS.includes(interaction.user.id)) {
      return interaction.reply({ content: "� You are not authorized to use this command.", flags: MessageFlags.Ephemeral });
    }
    await interaction.deferReply();
    const guilds = client.guilds.cache
      .map((g) => ({ name: g.name, id: g.id, count: g.memberCount }))
      .sort((a, b) => b.count - a.count);

    const chunkSize = 10;
    const chunks = [];
    for (let i = 0; i < guilds.length; i += chunkSize) {
      const chunk = guilds.slice(i, i + chunkSize);
      const list = chunk.map((g, index) => `${i + index + 1}. ${g.name} | ID: ${g.id} | Members: ${g.count}`).join("\n");
      chunks.push(`\`\`\`\n${list}\n\`\`\``);
    }
    if (!chunks.length) return interaction.editReply("No servers found.");
    await interaction.editReply(chunks[0]);
    for (let i = 1; i < chunks.length; i++) {
      await interaction.followUp(chunks[i]);
    }
  },
};