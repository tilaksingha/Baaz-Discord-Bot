const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  EmbedBuilder,
  Message,
  MessageFlags,
  PermissionFlagsBits,
  PermissionsBitField,
  SlashCommandBuilder
} = require("discord.js");
const pSchema = require("../../models/PrefixSchema.js");

module.exports = {
  name: "prefix",
  aliases: ["set-prefix", "setprefix"],
  description: "Change the bot's command prefix",
  userPermissions: PermissionFlagsBits.ManageGuild,
  botPermissions: PermissionFlagsBits.SendMessages,
  cooldowns: 5,
  category: "Config",
  premium: false,

  run: async (client, message, args) => {
    const tick = "<:check:1466333427304497153>";
    const cross = "<:icons_cross:1466118143301652584>";

    if (!message.member.permissions.has(PermissionsBitField.Flags.ManageGuild)) {
      return message.channel.send(`${cross} | You don't have permission to change the prefix.`);
    }

    const newPrefix = args[0];
    if (!newPrefix) {
      return message.channel.send({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription(`${cross} | Please provide a new prefix.`)
        ],
        allowedMentions: { repliedUser: false }
      });
    }

    if (newPrefix.length > 5) {
      return message.channel.send({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription(`${cross} | Prefix too long. Maximum 5 characters allowed.`)
        ],
        allowedMentions: { repliedUser: false }
      });
    }

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("confirm_prefix")
        .setLabel("Set Prefix")
        .setEmoji(tick)
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId("cancel_prefix")
        .setLabel("Cancel")
        .setEmoji(cross)
        .setStyle(ButtonStyle.Danger)
    );

    const msg = await message.channel.send({
      embeds: [
        new EmbedBuilder()
          .setColor(client.color)
          .setDescription(`You requested to set the prefix to \`${newPrefix}\`.\nDo you want to apply this change?`)
      ],
      components: [row],
      allowedMentions: { repliedUser: false }
    });

    const collector = msg.createMessageComponentCollector({
      componentType: ComponentType.Button,
      time: 15000,
      max: 1
    });

    collector.on("collect", async (interaction) => {
      if (interaction.user.id !== message.author.id) {
        return interaction.reply({ content: "Only the command author can respond.", flags: MessageFlags.Ephemeral });
      }

      if (interaction.customId === "confirm_prefix") {
        let data = await pSchema.findOne({ serverId: message.guild.id });

        if (!data) {
          data = new pSchema({ serverId: message.guild.id, prefix: newPrefix });
          await data.save();
        } else {
          await data.updateOne({ prefix: newPrefix });
        }

        const botMember = await message.guild.members.fetch(client.user.id).catch(() => null);
        if (botMember && botMember.manageable) {
          const newNick = `Floovi [${newPrefix}]`;
          await botMember.setNickname(newNick).catch(() => {});
        }

        await interaction.update({
          embeds: [
            new EmbedBuilder()
              .setColor(client.color)
              .setDescription(`${tick} | Prefix successfully set to \`${newPrefix}\`.`)
          ],
          components: []
        });
      } else if (interaction.customId === "cancel_prefix") {
        await interaction.update({
          embeds: [
            new EmbedBuilder()
              .setColor(client.color)
              .setDescription(`${cross} | Prefix change cancelled.`)
          ],
          components: []
        });
      }
    });

    collector.on("end", async (collected) => {
      if (collected.size === 0) {
        await msg.edit({
          embeds: [
            new EmbedBuilder()
              .setColor(client.color)
              .setDescription(`${cross} | No response received. Prefix change request timed out.`)
          ],
          components: []
        });
      }
    });
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("prefix")
    .setDescription("Change the bot's command prefix")
    .addStringOption((o) =>
      o
        .setName("new_prefix")
        .setDescription("The new prefix (max 5 characters)")
        .setRequired(true)
        .setMaxLength(5)
    ),

  slashRun: async (client, interaction, player) => {
    const tick = "<:check:1466333427304497153>";
    const cross = "<:icons_cross:1466118143301652584>";

    if (!interaction.member.permissions.has(PermissionsBitField.Flags.ManageGuild)) {
      return interaction.reply({ content: `${cross} | You don't have permission to change the prefix.`, flags: MessageFlags.Ephemeral });
    }

    const newPrefix = interaction.options.getString("new_prefix");
    if (!newPrefix) {
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription(`${cross} | Please provide a new prefix.`)
        ],
        flags: MessageFlags.Ephemeral
      });
    }

    if (newPrefix.length > 5) {
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(client.color)
            .setDescription(`${cross} | Prefix too long. Maximum 5 characters allowed.`)
        ],
        flags: MessageFlags.Ephemeral
      });
    }

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("confirm_prefix")
        .setLabel("Set Prefix")
        .setEmoji(tick)
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId("cancel_prefix")
        .setLabel("Cancel")
        .setEmoji(cross)
        .setStyle(ButtonStyle.Danger)
    );

    await interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(client.color)
          .setDescription(`You requested to set the prefix to \`${newPrefix}\`.\nDo you want to apply this change?`)
      ],
      components: [row]
    });

    const msg = await interaction.fetchReply();

    const collector = msg.createMessageComponentCollector({
      componentType: ComponentType.Button,
      time: 15000,
      max: 1
    });

    collector.on("collect", async (buttonInteraction) => {
      if (buttonInteraction.user.id !== interaction.user.id) {
        return buttonInteraction.reply({ content: "Only the command author can respond.", flags: MessageFlags.Ephemeral });
      }

      // Ack the button press, then update the original slash reply.
      await buttonInteraction.deferUpdate();

      if (buttonInteraction.customId === "confirm_prefix") {
        let data = await pSchema.findOne({ serverId: interaction.guild.id });

        if (!data) {
          data = new pSchema({ serverId: interaction.guild.id, prefix: newPrefix });
          await data.save();
        } else {
          await data.updateOne({ prefix: newPrefix });
        }

        const botMember = await interaction.guild.members.fetch(client.user.id).catch(() => null);
        if (botMember && botMember.manageable) {
          const newNick = `${client.config.botName || "Baaz ™"} [${newPrefix}]`;
          await botMember.setNickname(newNick).catch(() => {});
        }

        await interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor(client.color)
              .setDescription(`${tick} | Prefix successfully set to \`${newPrefix}\`.`)
          ],
          components: []
        });
      } else if (buttonInteraction.customId === "cancel_prefix") {
        await interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor(client.color)
              .setDescription(`${cross} | Prefix change cancelled.`)
          ],
          components: []
        });
      }
    });

    collector.on("end", async (collected) => {
      if (collected.size === 0) {
        await interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor(client.color)
              .setDescription(`${cross} | No response received. Prefix change request timed out.`)
          ],
          components: []
        }).catch(() => {});
      }
    });
  }
};