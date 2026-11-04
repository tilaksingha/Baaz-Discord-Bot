const { EmbedBuilder, MessageFlags, SlashCommandBuilder, WebhookClient } = require("discord.js");
const schema = require("../../models/PremiumGuildSchema.js");
const ms = require("ms");

// ✅ Authorized Owner IDs
const authorizedOwners = ["761459615408979989"];

// ✅ Webhook to send premium activation logs (Baaz ™ — from .env via config)
const getPremiumWebhook = (client) => client?.config?.premium_log
  ? new WebhookClient({ url: client.config.premium_log })
  : new WebhookClient({
    url: "https://discord.com/api/webhooks/1499379723225010297/ZHB9W8EGqY7F8QVPVzms5pVM3iF2fIW2KmaX8Gl9vI8QY4ZjZ_7pHJa-vyRfZUX0qPdf" // fallback test webhook (do not delete — experimental phase)
  });

module.exports = {
  name: "premiumadd",
  aliases: ["addprem", "addpremium", "++"],
  description: "Add Premium Guild (Owner Only)",
  category: "Owner",
  ownerOnly: true,

  run: async (client, message, args, prefix) => {
    if (!authorizedOwners.includes(message.author.id)) return;

    const guildId = args[0];
    const durationArg = args[1];

    if (!guildId) {
      return message.reply("<:Warn:1466122055408681228> Please specify a guild ID!");
    }

    const guild = client.guilds.cache.get(guildId);
    if (!guild) {
      return message.reply("<:icons_cross:1466118143301652584> Invalid guild ID!");
    }

    try {
      // 🔄 Delete old premium record if exists
      await schema.deleteOne({ Guild: guildId });

      // � Duration logic
      let expireTime = 0;
      let isPermanent = true;
      let expireText = "Never";

      if (durationArg) {
        const duration = ms(durationArg);
        if (!duration) {
          return message.reply("<:icons_cross:1466118143301652584> Invalid time format! Use `30d`, `1y`, `12h`, etc.");
        }
        expireTime = Date.now() + duration;
        isPermanent = false;
        expireText = `<t:${Math.floor(expireTime / 1000)}:R>`;
      }

      // 💾 Save to DB
      await new schema({
        Guild: guildId,
        Expire: expireTime,
        Permanent: isPermanent,
      }).save();

      // 📢 Send embed confirmation to command user
      const confirmEmbed = new EmbedBuilder()
        .setTitle("Premium Activated!")
        .setColor("#00FF55")
        .setThumbnail(guild.iconURL({ dynamic: true, size: 4096 }) || null)
        .setDescription(`<:check:1466333427304497153> Premium successfully activated for **${guild.name}**`)
        .addFields(
          { name: "Guild ID", value: guild.id, inline: true },
          { name: "Members", value: `${guild.memberCount}`, inline: true },
          { name: "Plan", value: isPermanent ? "Permanent" : durationArg, inline: true },
          { name: "Expires", value: expireText, inline: true }
        )
        .setFooter({
          text: `Assigned by ${message.author.tag}`,
          iconURL: message.author.displayAvatarURL(),
        })
        .setTimestamp();

      await message.reply({ embeds: [confirmEmbed] });

      // 🪄 Webhook log embed
      const logEmbed = new EmbedBuilder()
        .setTitle("Premium Guild Added")
        .setColor(client.color)
        .setThumbnail(guild.iconURL({ dynamic: true, size: 4096 }) || null)
        .setDescription(`Premium has been activated for **${guild.name}**`)
        .addFields(
          { name: "Guild Name", value: guild.name, inline: true },
          { name: "Guild ID", value: guild.id, inline: true },
          { name: "Members", value: `${guild.memberCount}`, inline: true },
          { name: "Plan", value: isPermanent ? "Permanent" : durationArg, inline: true },
          { name: "Expires", value: expireText, inline: true },
          { name: "Activated By", value: `${message.author.tag} (<@${message.author.id}>)`, inline: false }
        )
        .setTimestamp();

      await getPremiumWebhook(client).send({ embeds: [logEmbed] }).catch(() => {});

    } catch (err) {
      console.error("[PREMIUM ADD ERROR]", err);
      message.reply("<:icons_cross:1466118143301652584> An error occurred while saving the data.");
    }
  },

  // ---------- slash path ----------
  data: new SlashCommandBuilder()
    .setName("premiumadd")
    .setDescription("Add Premium Guild (Owner Only)")
    .addStringOption((o) => o.setName("guildid").setDescription("Guild ID to grant premium").setRequired(true))
    .addStringOption((o) => o.setName("duration").setDescription("Duration e.g. 30d, 1y, 12h (omit for permanent)").setRequired(false)),

  slashRun: async (client, interaction, player) => {
    if (!authorizedOwners.includes(interaction.user.id)) {
      return interaction.reply({ content: "<:icons_cross:1466118143301652584> Only bot owners can use this command.", flags: MessageFlags.Ephemeral });
    }

    const guildId = interaction.options.getString("guildid");
    const durationArg = interaction.options.getString("duration");

    if (!guildId) {
      return interaction.reply({ content: "<:Warn:1466122055408681228> Please specify a guild ID!", flags: MessageFlags.Ephemeral });
    }

    const guild = client.guilds.cache.get(guildId);
    if (!guild) {
      return interaction.reply({ content: "<:icons_cross:1466118143301652584> Invalid guild ID!", flags: MessageFlags.Ephemeral });
    }

    await interaction.deferReply();

    try {
      // 🔄 Delete old premium record if exists
      await schema.deleteOne({ Guild: guildId });

      // � Duration logic
      let expireTime = 0;
      let isPermanent = true;
      let expireText = "Never";

      if (durationArg) {
        const duration = ms(durationArg);
        if (!duration) {
          return interaction.editReply({ content: "<:icons_cross:1466118143301652584> Invalid time format! Use `30d`, `1y`, `12h`, etc." });
        }
        expireTime = Date.now() + duration;
        isPermanent = false;
        expireText = `<t:${Math.floor(expireTime / 1000)}:R>`;
      }

      // 💾 Save to DB
      await new schema({
        Guild: guildId,
        Expire: expireTime,
        Permanent: isPermanent,
      }).save();

      // 📢 Send embed confirmation to command user
      const confirmEmbed = new EmbedBuilder()
        .setTitle("Premium Activated!")
        .setColor("#00FF55")
        .setThumbnail(guild.iconURL({ dynamic: true, size: 4096 }) || null)
        .setDescription(`<:check:1466333427304497153> Premium successfully activated for **${guild.name}**`)
        .addFields(
          { name: "Guild ID", value: guild.id, inline: true },
          { name: "Members", value: `${guild.memberCount}`, inline: true },
          { name: "Plan", value: isPermanent ? "Permanent" : durationArg, inline: true },
          { name: "Expires", value: expireText, inline: true }
        )
        .setFooter({
          text: `Assigned by ${interaction.user.tag}`,
          iconURL: interaction.user.displayAvatarURL(),
        })
        .setTimestamp();

      await interaction.editReply({ embeds: [confirmEmbed] });

      // 🪄 Webhook log embed
      const logEmbed = new EmbedBuilder()
        .setTitle("Premium Guild Added")
        .setColor(client.color)
        .setThumbnail(guild.iconURL({ dynamic: true, size: 4096 }) || null)
        .setDescription(`Premium has been activated for **${guild.name}**`)
        .addFields(
          { name: "Guild Name", value: guild.name, inline: true },
          { name: "Guild ID", value: guild.id, inline: true },
          { name: "Members", value: `${guild.memberCount}`, inline: true },
          { name: "Plan", value: isPermanent ? "Permanent" : durationArg, inline: true },
          { name: "Expires", value: expireText, inline: true },
          { name: "Activated By", value: `${interaction.user.tag} (<@${interaction.user.id}>)`, inline: false }
        )
        .setTimestamp();

      await getPremiumWebhook(client).send({ embeds: [logEmbed] }).catch(() => {});

    } catch (err) {
      console.error("[PREMIUM ADD ERROR]", err);
      return interaction.editReply({ content: "<:icons_cross:1466118143301652584> An error occurred while saving the data." });
    }
  },
};
