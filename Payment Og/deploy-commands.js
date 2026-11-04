const { REST, Routes, SlashCommandBuilder } = require('discord.js');
const config = require('./config/config');

const commands = [
  new SlashCommandBuilder()
    .setName('buy')
    .description('Initiate a new purchase session'),
  new SlashCommandBuilder()
    .setName('generate')
    .description('Generate a UPI QR code for a specific amount')
    .addNumberOption(option => option.setName('amount').setDescription('The amount to pay').setRequired(true))
    .addStringOption(option => option.setName('currency').setDescription('The currency (default INR)').setRequired(false)),
].map(command => command.toJSON());

const rest = new REST({ version: '10' }).setToken(config.DISCORD.TOKEN);

(async () => {
  try {
    console.log('Started refreshing application (/) commands.');

    await rest.put(
      Routes.applicationGuildCommands(config.DISCORD.CLIENT_ID, config.DISCORD.GUILD_ID),
      { body: commands },
    );

    console.log('Successfully reloaded application (/) commands.');
  } catch (error) {
    console.error(error);
  }
})();
