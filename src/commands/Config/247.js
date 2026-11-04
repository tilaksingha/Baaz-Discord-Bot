const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
  PermissionsBitField,
  SlashCommandBuilder
} = require("discord.js");

const reconnectAuto = require("../../models/reconnect.js");

module.exports = {
  name: "24/7",
  aliases: ["247", "tfs", "twentyfourseven"],
  description: "Toggle 24/7 mode in your voice channel",
  botPermissions: PermissionFlagsBits.Speak,
  cooldowns: 5,
  category: "Config",
  inVc: true,
  sameVc: true,
  voteOnly: false,
  premium: true,

  run: async (client, message) => {
    const tick = "<:check:1466333427304497153>";
    const cross = "<:icons_cross:1466118143301652584>";

    const voiceChannel = message.member.voice.channel;
    const botPerms = voiceChannel.permissionsFor(message.guild.members.me);

    // Bot Permission Checks
    if (!botPerms?.has(PermissionsBitField.Flags.ViewChannel))
      return message.reply(`${cross} | I need **View Channel** permission.`);
    if (!botPerms?.has(PermissionsBitField.Flags.Connect))
      return message.reply(`${cross} | I need **Connect** permission.`);
    if (!botPerms?.has(PermissionsBitField.Flags.Speak))
      return message.reply(`${cross} | I need **Speak** permission.`);

    // OWNER + MANAGE GUILD ONLY
    const botOwners = client.config?.owners || ["761459615408979989"];
    if (
      !message.member.permissions.has(PermissionsBitField.Flags.ManageGuild) &&
      !botOwners.includes(message.author.id)
    ) {
      return message.reply(
        `${cross} | Only **Manage Server** members or **Bot Owners** can use 24/7.`
      );
    }

    // Buttons
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("enable_247")
        .setLabel("Enable")
        .setStyle(ButtonStyle.Success)
        .setEmoji(tick),

      new ButtonBuilder()
        .setCustomId("disable_247")
        .setLabel("Disable")
        .setStyle(ButtonStyle.Danger)
        .setEmoji(cross)
    );

    const msg = await message.channel.send({
      embeds: [
        new EmbedBuilder()
          .setColor(client.color)
          .setDescription(`**Choose what to do with 24/7 mode in \`${voiceChannel.name}\`:**`)
      ],
      components: [row],
    });

    const collector = msg.createMessageComponentCollector({
      componentType: ComponentType.Button,
      time: 15000,
      max: 1,
    });

    collector.on("collect", async (interaction) => {
      if (interaction.user.id !== message.author.id) {
        return interaction.reply({
          content: `${cross} | Only the command user can interact.`,
          flags: MessageFlags.Ephemeral,
        });
      }

      const data = await reconnectAuto.findOne({ GuildId: message.guild.id });

      try {

        // ENABLE 24/7
        if (interaction.customId === "enable_247") {
          if (data) {
            return interaction.update({
              embeds: [
                new EmbedBuilder()
                  .setColor(client.color)
                  .setDescription(`${cross} | 24/7 mode is already **enabled**.`)
              ],
              components: [],
            });
          }

          await reconnectAuto.create({
            GuildId: message.guild.id,
            TextId: message.channel.id,
            VoiceId: voiceChannel.id,
          });

          // ✔ SAFE — ALWAYS USE createConnection()
          await client.manager.createConnection({
            guildId: message.guild.id,
            voiceChannel: voiceChannel.id,
            textChannel: message.channel.id,
            deaf: true,
          });

          return interaction.update({
            embeds: [
              new EmbedBuilder()
                .setColor(client.color)
                .setDescription(`${tick} | 24/7 mode has been **enabled**.`)
            ],
            components: [],
          });
        }

        // DISABLE 24/7
        if (interaction.customId === "disable_247") {
          if (!data) {
            return interaction.update({
              embeds: [
                new EmbedBuilder()
                  .setColor(client.color)
                  .setDescription(`${cross} | 24/7 mode is already **disabled**.`)
              ],
              components: [],
            });
          }

          await reconnectAuto.findOneAndDelete({ GuildId: message.guild.id });

          return interaction.update({
            embeds: [
              new EmbedBuilder()
                .setColor(client.color)
                .setDescription(`${tick} | 24/7 mode has been **disabled**.`)
            ],
            components: [],
          });
        }

      } catch (e) {
        console.error("24/7 interaction error:", e);
      }
    });

    collector.on("end", async (collected) => {
      if (collected.size === 0) {
        try {
          const fetched = await message.channel.messages.fetch(msg.id).catch(() => null);
          if (!fetched) return;

          await fetched.edit({
            embeds: [
              new EmbedBuilder()
                .setColor(client.color)
                .setDescription(`${cross} | You didn’t choose any option in time. Session ended.`)
            ],
            components: [],
          });
        } catch (err) {
          if (err.code !== 10008) console.error("24/7 collector end error:", err);
        }
      }
    });
  },

  // ---------- slash path (single /247 — same Enable/Disable buttons as prefix) ----------
  data: new SlashCommandBuilder()
    .setName("247")
    .setDescription("Toggle 24/7 mode in your voice channel"),

  slashRun: async (client, interaction, player) => {
    const tick = "<:check:1466333427304497153>";
    const cross = "<:icons_cross:1466118143301652584>";

    const voiceChannel = interaction.member?.voice?.channel;
    if (!voiceChannel) {
      return interaction.reply({ content: `${cross} | You need to be in a voice channel.`, flags: MessageFlags.Ephemeral });
    }
    const botPerms = voiceChannel.permissionsFor(interaction.guild.members.me);

    // Bot Permission Checks
    if (!botPerms?.has(PermissionsBitField.Flags.ViewChannel))
      return interaction.reply({ content: `${cross} | I need **View Channel** permission.`, flags: MessageFlags.Ephemeral });
    if (!botPerms?.has(PermissionsBitField.Flags.Connect))
      return interaction.reply({ content: `${cross} | I need **Connect** permission.`, flags: MessageFlags.Ephemeral });
    if (!botPerms?.has(PermissionsBitField.Flags.Speak))
      return interaction.reply({ content: `${cross} | I need **Speak** permission.`, flags: MessageFlags.Ephemeral });

    // OWNER + MANAGE GUILD ONLY
    const botOwners = client.config?.owners || ["761459615408979989"];
    if (
      !interaction.member.permissions.has(PermissionsBitField.Flags.ManageGuild) &&
      !botOwners.includes(interaction.user.id)
    ) {
      return interaction.reply({
        content: `${cross} | Only **Manage Server** members or **Bot Owners** can use 24/7.`,
        flags: MessageFlags.Ephemeral,
      });
    }

    // Same Enable/Disable buttons as prefix (.247)
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("enable_247")
        .setLabel("Enable")
        .setStyle(ButtonStyle.Success)
        .setEmoji(tick),

      new ButtonBuilder()
        .setCustomId("disable_247")
        .setLabel("Disable")
        .setStyle(ButtonStyle.Danger)
        .setEmoji(cross)
    );

    await interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(client.color)
          .setDescription(`**Choose what to do with 24/7 mode in \`${voiceChannel.name}\`:**`)
      ],
      components: [row],
    });

    const msg = await interaction.fetchReply();

    const collector = msg.createMessageComponentCollector({
      componentType: ComponentType.Button,
      time: 15000,
      max: 1,
    });

    collector.on("collect", async (btn) => {
      if (btn.user.id !== interaction.user.id) {
        return btn.reply({
          content: `${cross} | Only the command user can interact.`,
          flags: MessageFlags.Ephemeral,
        });
      }

      try {
        const data = await reconnectAuto.findOne({ GuildId: interaction.guild.id });

        // ENABLE 24/7
        if (btn.customId === "enable_247") {
          if (data) {
            return btn.update({
              embeds: [
                new EmbedBuilder()
                  .setColor(client.color)
                  .setDescription(`${cross} | 24/7 mode is already **enabled**.`)
              ],
              components: [],
            });
          }

          await reconnectAuto.create({
            GuildId: interaction.guild.id,
            TextId: interaction.channelId,
            VoiceId: voiceChannel.id,
          });

          // ✔ SAFE — ALWAYS USE createConnection()
          await client.manager.createConnection({
            guildId: interaction.guild.id,
            voiceChannel: voiceChannel.id,
            textChannel: interaction.channelId,
            deaf: true,
          });

          return btn.update({
            embeds: [
              new EmbedBuilder()
                .setColor(client.color)
                .setDescription(`${tick} | 24/7 mode has been **enabled**.`)
            ],
            components: [],
          });
        }

        // DISABLE 24/7
        if (btn.customId === "disable_247") {
          if (!data) {
            return btn.update({
              embeds: [
                new EmbedBuilder()
                  .setColor(client.color)
                  .setDescription(`${cross} | 24/7 mode is already **disabled**.`)
              ],
              components: [],
            });
          }

          await reconnectAuto.findOneAndDelete({ GuildId: interaction.guild.id });

          return btn.update({
            embeds: [
              new EmbedBuilder()
                .setColor(client.color)
                .setDescription(`${tick} | 24/7 mode has been **disabled**.`)
            ],
            components: [],
          });
        }
      } catch (e) {
        console.error("24/7 slash error:", e);
      }
    });

    collector.on("end", async (collected) => {
      if (collected.size === 0) {
        await interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor(client.color)
              .setDescription(`${cross} | You didn’t choose any option in time. Session ended.`)
          ],
          components: [],
        }).catch(() => {});
      }
    });
  },
};
