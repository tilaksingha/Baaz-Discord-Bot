const { EmbedBuilder, MessageFlags, SlashCommandBuilder, WebhookClient } = require("discord.js");
const schema = require("../../models/PremiumGuildSchema");

// ✅ Authorized user IDs
const authorizedUsers = ["761459615408979989"];

// ✅ Webhook to log premium removals (Baaz ™ — from .env via config)
const getPremiumWebhook = (client) => client?.config?.premium_log
  ? new WebhookClient({ url: client.config.premium_log })
  : new WebhookClient({
  url: "https://discord.com/api/webhooks/1499379723225010297/ZHB9W8EGqY7F8QVPVzms5pVM3iF2fIW2KmaX8Gl9vI8QY4ZjZ_7pHJa-vyRfZUX0qPdf" // fallback test webhook (do not delete — experimental phase)
});

module.exports = {
  name: "remprem",
  aliases: ["deletepremium", "premiumremove", "--", "removeprem", "removepremium"],
  description: "Remove Premium from a guild (Owner Only)",
  category: "Owner",
  ownerOnly: true,

  run: async (client, message, args, prefix) => {
    if (!authorizedUsers.includes(message.author.id)) return;

    const guildId = args[0];
    if (!guildId) {
      return message.reply("<:Warn:1466122055408681228> Please specify a guild ID!");
    }

    try {
      const data = await schema.findOne({ Guild: guildId });

      if (!data) {
        return message.reply("<:Warn:1466122055408681228> The guild ID you provided does not have premium.");
      }

      // 🗑� Delete premium entry
      await schema.deleteOne({ Guild: guildId });

      // � Try to fetch the guild for embed info
      const guild = client.guilds.cache.get(guildId) || await client.guilds.fetch(guildId).catch(() => null);

      // ✅ Confirmation embed for the command user
      const confirmEmbed = new EmbedBuilder()
        .setTitle("Premium Removed!")
        .setColor(client.color)
        .setDescription(
          `<:icons_cross:1466118143301652584> Premium has been removed from **${
            guild ? guild.name : `Unknown Guild (${guildId})`
          }**`
        )
        .addFields({ name: "Guild ID", value: guildId, inline: true })
        .setFooter({
          text: `Removed by ${message.author.tag}`,
          iconURL: message.author.displayAvatarURL(),
        })
        .setTimestamp();

      await message.reply({ embeds: [confirmEmbed] });

      // 🪄 Webhook log embed
      const logEmbed = new EmbedBuilder()
        .setTitle("Premium Guild Removed")
        .setColor("#FF4444")
        .setThumbnail(guild?.iconURL({ dynamic: true, size: 4096 }) || null)
        .setDescription(
          `Premium has been **removed** from ${
            guild ? `**${guild.name}**` : `Guild ID: ${guildId}`
          }`
        )
        .addFields(
          { name: "Guild ID", value: guildId, inline: true },
          {
            name: "Removed By",
            value: `${message.author.tag} (<@${message.author.id}>)`,
            inline: false,
          }
        )
        .setTimestamp();

      await getPremiumWebhook(client).send({ embeds: [logEmbed] }).catch(() => {});

    } catch (err) {
      console.error("[PREMIUM REMOVE ERROR]", err);
      return message.reply("<:icons_cross:1466118143301652584> An error occurred while processing your request.");
    }
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("remprem")
    .setDescription("Remove Premium from a guild (Owner Only)")
    .addStringOption((o) => o.setName("guildid").setDescription("Guild ID to remove premium from").setRequired(true)),

  slashRun: async (client, interaction, player) => {
    if (!authorizedUsers.includes(interaction.user.id)) {
      return interaction.reply({ content: "<:icons_cross:1466118143301652584> Only bot owners can use this command.", flags: MessageFlags.Ephemeral });
    }

    const guildId = interaction.options.getString("guildid");
    if (!guildId) {
      return interaction.reply({ content: "<:Warn:1466122055408681228> Please specify a guild ID!", flags: MessageFlags.Ephemeral });
    }

    await interaction.deferReply();

    try {
      const data = await schema.findOne({ Guild: guildId });

      if (!data) {
        return interaction.editReply({ content: "<:Warn:1466122055408681228> The guild ID you provided does not have premium." });
      }

      // 🗑� Delete premium entry
      await schema.deleteOne({ Guild: guildId });

      // � Try to fetch the guild for embed info
      const guild = client.guilds.cache.get(guildId) || await client.guilds.fetch(guildId).catch(() => null);

      // ✅ Confirmation embed for the command user
      const confirmEmbed = new EmbedBuilder()
        .setTitle("Premium Removed!")
        .setColor(client.color)
        .setDescription(
          `<:icons_cross:1466118143301652584> Premium has been removed from **${
            guild ? guild.name : `Unknown Guild (${guildId})`
          }**`
        )
        .addFields({ name: "Guild ID", value: guildId, inline: true })
        .setFooter({
          text: `Removed by ${interaction.user.tag}`,
          iconURL: interaction.user.displayAvatarURL(),
        })
        .setTimestamp();

      await interaction.editReply({ embeds: [confirmEmbed] });

      // 🪄 Webhook log embed
      const logEmbed = new EmbedBuilder()
        .setTitle("Premium Guild Removed")
        .setColor("#FF4444")
        .setThumbnail(guild?.iconURL({ dynamic: true, size: 4096 }) || null)
        .setDescription(
          `Premium has been **removed** from ${
            guild ? `**${guild.name}**` : `Guild ID: ${guildId}`
          }`
        )
        .addFields(
          { name: "Guild ID", value: guildId, inline: true },
          {
            name: "Removed By",
            value: `${interaction.user.tag} (<@${interaction.user.id}>)`,
            inline: false,
          }
        )
        .setTimestamp();

      await getPremiumWebhook(client).send({ embeds: [logEmbed] }).catch(() => {});

    } catch (err) {
      console.error("[PREMIUM REMOVE ERROR]", err);
      return interaction.editReply({ content: "<:icons_cross:1466118143301652584> An error occurred while processing your request." });
    }
  },
};
