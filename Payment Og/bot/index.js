const { Client, GatewayIntentBits, Partials, Collection, EmbedBuilder, ActivityType } = require('discord.js');
const fs = require('fs');
const path = require('path');
const config = require('../config/config');
const logger = require('../services/loggerService');

class DiscordBot {
  constructor() {
    this.client = new Client({
      intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.GuildMembers,
      ],
      partials: [Partials.Channel, Partials.GuildMember]
    });

    this.commands = new Collection();
  }

  async start() {
    if (!config.DISCORD.TOKEN) {
      console.warn('Bot token not provided. Bot won\'t start.');
      return;
    }

    this.client.once('ready', () => {
      console.log(`Bot logged in as ${this.client.user.tag}`);
      this.client.user.setActivity('Payments', { type: ActivityType.Watching });
    });

    // Load commands (Simplified for version 1, normally separate files)
    this.loadCommands();

    this.client.on('interactionCreate', async (interaction) => {
      // Handle Slash Commands
      if (interaction.isCommand()) {
        const command = this.commands.get(interaction.commandName);
        if (!command) return;
        try {
          await command.execute(interaction);
        } catch (error) {
          console.error('Command Execution Error:', error);
          await interaction.reply({ content: 'There was an error while executing this command!', ephemeral: true });
        }
        return;
      }

      // Handle Button Interactions (Manual Approval)
      if (interaction.isButton()) {
        const [action, type, orderId] = interaction.customId.split('_');
        if (type !== 'manual') return;

        const Payment = require('../models/payment');
        const payment = await Payment.findOne({ orderId });
        if (!payment) return interaction.reply({ content: 'Payment session not found.', ephemeral: true });

        if (action === 'approve') {
          payment.status = 'success';
          payment.approvedBy = interaction.user.id;
          payment.completedAt = new Date();
          await payment.save();

          await this.assignRole(payment.userId);
          
          const embed = EmbedBuilder.from(interaction.message.embeds[0])
            .setColor(0x00FF00)
            .setTitle('Payment Approved')
            .addFields({ name: 'Approved By', value: `<@${interaction.user.id}>` });
          
          await interaction.update({ embeds: [embed], components: [] });
          
          // Notify User
          try {
            const user = await this.client.users.fetch(payment.userId);
            await user.send(`Your payment for Order ID \`${orderId}\` has been approved! The role has been assigned.`);
          } catch (err) {
            console.error('Failed to notify user of manual approval:', err.message);
          }
        } else if (action === 'reject') {
          payment.status = 'failed';
          payment.approvedBy = interaction.user.id;
          await payment.save();

          const embed = EmbedBuilder.from(interaction.message.embeds[0])
            .setColor(0xFF0000)
            .setTitle('Payment Rejected')
            .addFields({ name: 'Rejected By', value: `<@${interaction.user.id}>` });
          
          await interaction.update({ embeds: [embed], components: [] });

          // Notify User
          try {
            const user = await this.client.users.fetch(payment.userId);
            await user.send(`Your payment for Order ID \`${orderId}\` has been rejected by an admin.`);
          } catch (err) {
            console.error('Failed to notify user of manual rejection:', err.message);
          }
        }
      }
    });

    await this.client.login(config.DISCORD.TOKEN);
  }

  loadCommands() {
    // We will populate this with separate command logic
    const buyCommand = {
      name: 'buy',
      description: 'Start a new purchase session',
      execute: require('./commands/buy')
    };
    const generateCommand = {
      name: 'generate',
      description: 'Generate a UPI QR code for a specific amount',
      execute: require('./commands/generate')
    };
    this.commands.set(buyCommand.name, buyCommand);
    this.commands.set(generateCommand.name, generateCommand);
  }

  // Triggered after successful payment
  async assignRole(userId) {
    try {
      const guild = await this.client.guilds.fetch(config.DISCORD.GUILD_ID);
      const member = await guild.members.fetch(userId);
      const roleId = config.DISCORD.SUCCESS_ROLE_ID;

      if (!roleId) return;
      if (!member.roles.cache.has(roleId)) {
        await member.roles.add(roleId);
        logger.info(`Assigned role to user ${userId}`, { userId, roleId });
      }
    } catch (error) {
      logger.error(`Error assigning role to user ${userId}:`, { error: error.message });
    }
  }
}

module.exports = new DiscordBot();
