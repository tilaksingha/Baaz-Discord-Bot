const {
  ContainerBuilder,
  TextDisplayBuilder,
  EmbedBuilder,
  MessageFlags,
} = require("discord.js");

module.exports = {
  name: "interactionCreate",
  run: async (client, interaction) => {
    let prefix = client.prefix;
    const ress = client.db.prefixes.get(interaction.guildId);
    if (ress && ress.prefix) prefix = ress.prefix;



    // Only handle component interactions (buttons, modals, select menus)
    if (interaction.isChatInputCommand?.() || interaction.isAutocomplete?.()) {
      return;
    }

    if (interaction.isModalSubmit()) {
      if (interaction.customId === 'bioset_modal' || interaction.customId.startsWith('bio_')) {
        try {
          const command = require("../../commands/Profile/bioset");
          await command.modalHandler(interaction);
        } catch (error) {
          console.error("Error handling bioset modal submission:", error);

          const errorDisplay = new TextDisplayBuilder()
            .setContent(`**${client.emoji.warn} There Was An Error Processing Your Input. Please Try Again.**`);

          const container = new ContainerBuilder()
            .addTextDisplayComponents(errorDisplay);

          await interaction.reply({
            components: [container],
            flags: MessageFlags.IsComponentsV2,
          }).catch(() => { });
        }
      }
    }

    if (interaction.isButton()) {
      if (interaction.customId === "claim_noprefix_lifetime") {
        const userId = interaction.user.id;
        const botName = (client.user?.username || "BEAT").toUpperCase();
        const botAvatar = client.user?.displayAvatarURL({ dynamic: true });

        // 1. Check if already claimed lifetime reward
        if (client.db.noprefixClaims?.hasClaimed(userId)) {
          const alreadyClaimedDisplay = new TextDisplayBuilder()
            .setContent(
              `**${client.emoji?.cross || "❌"} You Have Already Claimed Your 1-Time Lifetime 7-Day Free No-Prefix.**`
            );

          const alreadyClaimedContainer = new ContainerBuilder()
            .addTextDisplayComponents(alreadyClaimedDisplay);

          return interaction.reply({
            components: [alreadyClaimedContainer],
            flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
          });
        }

        // 2. Mark as claimed in persistent database
        client.db.noprefixClaims?.setClaimed(userId);

        // 3. Calculate 7 days
        const DURATION_MS = 7 * 24 * 60 * 60 * 1000;
        const now = Date.now();
        let expiresAt = new Date(now + DURATION_MS);

        const existing = client.db.noprefix.getGlobal(userId);
        if (existing) {
          if (existing.expiresAt) {
            const existingExp = new Date(existing.expiresAt).getTime();
            if (existingExp > now) {
              expiresAt = new Date(existingExp + DURATION_MS);
            }
          } else {
            // Already permanent
            expiresAt = null;
          }
        }

        client.db.noprefix.set(
          userId,
          "GLOBAL",
          true,
          expiresAt ? expiresAt.toISOString() : null
        );

        const expiryTimestamp = expiresAt ? Math.floor(expiresAt.getTime() / 1000) : null;

        const successDisplay = new TextDisplayBuilder()
          .setContent(
            `**<:icon_17:1546429184971112468> 7 Days Free No-Prefix Activated ! Expiring ${expiryTimestamp ? `<t:${expiryTimestamp}:R>` : "`Permanent`"}.**`
          );

        const successContainer = new ContainerBuilder()
          .addTextDisplayComponents(successDisplay);

        return interaction.reply({
          components: [successContainer],
          flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
        });
      }

      const customIdParts = interaction.customId.split('_');
      const potentialCommandName = customIdParts[0];

      let command = client.commands.get(potentialCommandName);

      if (!command) {
        const commandName = client.aliases.get(potentialCommandName);
        if (commandName) {
          command = client.commands.get(commandName);
        }
      }

      if (command && typeof command.componentsV2 === 'function') {
        try {
          await command.componentsV2(interaction, client);
          return;
        } catch (error) {
          console.error(`Error executing componentsV2 for ${potentialCommandName}:`, error);

          const errorDisplay = new TextDisplayBuilder()
            .setContent(`**${client.emoji.cross} An Error Occurred While Processing This Interaction.**`);

          const errorContainer = new ContainerBuilder()
            .addTextDisplayComponents(errorDisplay);

          const errorMessage = {
            components: [errorContainer],
            flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2
          };

          if (interaction.replied || interaction.deferred) {
            await interaction.followUp(errorMessage).catch(() => { });
          } else {
            await interaction.reply(errorMessage).catch(() => { });
          }
          return;
        }
      }

      const data = client.db.setup.get(interaction.guildId);
      if (
        data &&
        interaction.channelId === data.channelId &&
        interaction.message?.id === data.messageId
      )
        return client.emit("playerButtons", interaction, data);
    }
  },
};
