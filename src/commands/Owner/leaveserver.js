const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  SlashCommandBuilder
} = require("discord.js");

module.exports = {
  slashDisabled: true, // TEMPORARILY REMOVED-SLASH (owner cleanup, keep for later restore) — prefix run kept
  name: "leaveserver",
  aliases: ["gl", "gleave"],
  cooldown: 5,
  category: "owner",
  usage: "<server_id>",
  description: "Makes the bot leave a specified server.",
  args: true,
  owner: true,
  ownerOnly: true,

  execute: async (client, message, args) => {
    try {
      // ✅ OWNER CHECK
      const owners = client.config.owners || ["761459615408979989"];
      if (!owners.includes(message.author.id)) {
        return message.reply({
          embeds: [
            new EmbedBuilder()
              .setDescription("� You are not authorized to use this command.")
              .setColor("Red"),
          ],
        });
      }

      // ✅ GET SERVER
      const serverId = args[0];
      if (!serverId) {
        return message.reply("� Provide a server ID.");
      }

      let guild = client.guilds.cache.get(serverId);
      if (!guild) {
        try {
          guild = await client.guilds.fetch(serverId);
        } catch {
          return message.reply({
            embeds: [
              new EmbedBuilder()
                .setDescription(`� Server not found: \`${serverId}\``)
                .setColor("Red"),
            ],
          });
        }
      }

      // ✅ CONFIRMATION MESSAGE
      const confirmEmbed = new EmbedBuilder()
        .setTitle("⚠� Confirmation Required")
        .setDescription(
          `Are you sure you want me to leave:\n**${guild.name}** (\`${guild.id}\`)?`
        )
        .setColor(client.color);

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId("confirm_leave")
          .setLabel("Yes")
          .setStyle(ButtonStyle.Danger),

        new ButtonBuilder()
          .setCustomId("cancel_leave")
          .setLabel("Cancel")
          .setStyle(ButtonStyle.Secondary)
      );

      const msg = await message.reply({
        embeds: [confirmEmbed],
        components: [row],
      });

      // ✅ COLLECTOR
      const collector = msg.createMessageComponentCollector({
        filter: (i) => i.user.id === message.author.id,
        time: 15000,
      });

      collector.on("collect", async (interaction) => {
        try {
          if (interaction.customId === "confirm_leave") {
            await interaction.update({
              embeds: [
                new EmbedBuilder()
                  .setDescription(`🚪 Leaving **${guild.name}**...`)
                  .setColor(client.color),
              ],
              components: [],
            });

            await guild.leave();
          }

          if (interaction.customId === "cancel_leave") {
            await interaction.update({
              embeds: [
                new EmbedBuilder()
                  .setDescription("� Action cancelled.")
                  .setColor(client.color),
              ],
              components: [],
            });
          }

          collector.stop();
        } catch (err) {
          console.error("Collector Error:", err);
        }
      });

      collector.on("end", async (collected) => {
        if (collected.size === 0) {
          await msg.edit({
            embeds: [
              new EmbedBuilder()
                .setDescription("⌛ You did not respond in time.")
                .setColor("Red"),
            ],
            components: [],
          });
        }
      });

    } catch (error) {
      console.error("LeaveServer Error:", error);

      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setDescription(`� Error:\n\`\`\`${error.message}\`\`\``)
            .setColor("Red"),
        ],
      });
    }
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("leaveserver")
    .setDescription("Makes the bot leave a specified server.")
    .addStringOption((o) => o.setName("serverid").setDescription("Server ID to leave").setRequired(true)),

  slashRun: async (client, interaction) => {
    try {
      const owners = client.config.owners || client.config.ownerIDS || ["761459615408979989"];
      if (!owners.includes(interaction.user.id)) {
        return interaction.reply({
          embeds: [new EmbedBuilder().setDescription("� You are not authorized to use this command.").setColor("Red")],
          flags: MessageFlags.Ephemeral,
        });
      }
      const serverId = interaction.options.getString("serverid");
      if (!serverId) {
        return interaction.reply({ content: "� Provide a server ID.", flags: MessageFlags.Ephemeral });
      }
      let guild = client.guilds.cache.get(serverId);
      if (!guild) {
        try {
          guild = await client.guilds.fetch(serverId);
        } catch {
          return interaction.reply({
            embeds: [new EmbedBuilder().setDescription(`� Server not found: \`${serverId}\``).setColor("Red")],
          });
        }
      }
      const confirmEmbed = new EmbedBuilder()
        .setTitle("⚠� Confirmation Required")
        .setDescription(`Are you sure you want me to leave:\n**${guild.name}** (\`${guild.id}\`)?`)
        .setColor(client.color);
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("confirm_leave").setLabel("Yes").setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId("cancel_leave").setLabel("Cancel").setStyle(ButtonStyle.Secondary)
      );
      const msg = await interaction.reply({ embeds: [confirmEmbed], components: [row], fetchReply: true });
      const collector = msg.createMessageComponentCollector({
        filter: (i) => i.user.id === interaction.user.id,
        time: 15000,
      });
      collector.on("collect", async (btnInteraction) => {
        try {
          if (btnInteraction.customId === "confirm_leave") {
            await btnInteraction.update({
              embeds: [new EmbedBuilder().setDescription(`🚪 Leaving **${guild.name}**...`).setColor(client.color)],
              components: [],
            });
            await guild.leave();
          }
          if (btnInteraction.customId === "cancel_leave") {
            await btnInteraction.update({
              embeds: [new EmbedBuilder().setDescription("� Action cancelled.").setColor(client.color)],
              components: [],
            });
          }
          collector.stop();
        } catch (err) {
          console.error("Collector Error:", err);
        }
      });
      collector.on("end", async (collected) => {
        if (collected.size === 0) {
          await interaction.editReply({
            embeds: [new EmbedBuilder().setDescription("⌛ You did not respond in time.").setColor("Red")],
            components: [],
          }).catch(() => {});
        }
      });
    } catch (error) {
      console.error("LeaveServer Error:", error);
      if (interaction.replied || interaction.deferred) await interaction.editReply({ content: `� Error:\n\`\`\`${error.message}\`\`\`` }).catch(() => {});
      else await interaction.reply({ content: `� Error:\n\`\`\`${error.message}\`\`\``, flags: MessageFlags.Ephemeral }).catch(() => {});
    }
  },
};
