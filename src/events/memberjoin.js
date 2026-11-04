const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  WebhookClient
} = require("discord.js");
const MemberJoinDM = require("../models/MemberJoinDM");
const { MemberJoinQueue } = require("../utils/memberJoinQueue.js");

module.exports = async (client) => {
  // 🔹 Webhook for DM send logs (from .env via config)
  const dmWebhook = client.config.dm_log ? new WebhookClient({ url: client.config.dm_log }) : null;

  // 🔸 Webhook for config enable/disable logs (from .env via config)
  const configWebhook = client.config.config_log ? new WebhookClient({ url: client.config.config_log }) : null;

  const botName = client.config.botName || "Baaz ™";
  const brandFooter = client.config.brandFooter || "Baaz ™ is Love";
  const supportUrl = client.config.supportServer || client.config.ssLink;
  const inviteUrl = client.config.botInviteUrl || client.config.invite;
  const websiteUrl = client.config.websiteUrl;
  const hostingUrl = client.config.hostingUrl;

  // Initialize the queue
  const joinQueue = new MemberJoinQueue(client);
  client.memberJoinDMQueue = joinQueue;

  // Expose webhook logging functions for the queue
  client.memberJoinDMQueueLogSuccess = async (guildId, memberId, memberTag) => {
    if (!dmWebhook) return;
    try {
      const guild = client.guilds.cache.get(guildId);
      if (!guild) return;
      const logEmbed = new EmbedBuilder()
        .setColor(client.color)
        .setTitle(`${botName} • DM Sent`)
        .addFields(
          {
            name: "User Info",
            value: `**Tag:** ${memberTag}\n**ID:** ${memberId}\n**Created:** <t:${Math.floor(Date.now() / 1000)}:R>`,
          },
          {
            name: "Guild Info",
            value: `**Guild:** ${guild.name}\n**Members:** ${guild.memberCount}`,
          }
        )
        .setFooter({ text: brandFooter })
        .setTimestamp();
      await dmWebhook.send({ embeds: [logEmbed] }).catch(() => {});
    } catch {}
  };

  client.memberJoinDMQueueLogFailure = async (guildId, memberId, memberTag, err, terminal) => {
    if (!dmWebhook) return;
    try {
      const guild = client.guilds.cache.get(guildId);
      if (!guild) return;
      const failEmbed = new EmbedBuilder()
        .setColor(terminal ? 0xff5555 : 0xffaa00)
        .setTitle(`${botName} • DM ${terminal ? "Failed" : "Transient Failure"}`)
        .setDescription(`Failed to send welcome DM to ${memberTag} (${memberId})`)
        .addFields(
          { name: "Error", value: String(err?.message || err).slice(0, 500) },
          { name: "Guild", value: `${guild.name} (${guild.id})` },
          { name: "Type", value: terminal ? "Terminal (DMs disabled/blocked)" : "Transient (will retry)" }
        )
        .setFooter({ text: brandFooter })
        .setTimestamp();
      await dmWebhook.send({ embeds: [failEmbed] }).catch(() => {});
    } catch {}
  };

  client.on("messageCreate", async (message) => {
    if (!message.guild || message.author.bot) return;

    const prefix = client.config.prefix || ".";
    if (!message.content.startsWith(prefix)) return;

    const args = message.content.slice(prefix.length).trim().split(/ +/);
    const command = args.shift()?.toLowerCase();

    if (command === "memberjoindm") {
      const owners = client.config.ownerIDS || [];
      if (!owners.includes(message.author.id)) {
        return message.reply("� Only my owner can use this command.");
      }

      const option = args[0]?.toLowerCase();
      if (!option || !["enable", "disable", "status", "message"].includes(option)) {
        const current = await MemberJoinDM.findOne({ guildId: message.guild.id });
        const status = current?.enabled === true ? "Enabled" : "Disabled";
        return message.reply(
          `Usage: \`${prefix}memberjoindm <enable|disable|status>\`\nCurrent: **${status}**`
        );
      }

      let data = await MemberJoinDM.findOne({ guildId: message.guild.id });
      if (!data) data = new MemberJoinDM({ guildId: message.guild.id });

      // ✅ Status
      if (option === "status") {
        const queueStatus = client.memberJoinDMQueue?.getStatus?.() || {};
        const statusEmbed = new EmbedBuilder()
          .setColor(client.color)
          .setTitle("Member Join DM Status")
          .addFields(
            { name: "Guild Status", value: data?.enabled === true ? "Enabled" : "Disabled", inline: true },
            { name: "Queue Length", value: `${queueStatus.queueLength || 0} / ${queueStatus.maxQueueSize || 0}`, inline: true },
            { name: "Spike Protection", value: queueStatus.spikeProtectionActive ? "Active" : "Inactive", inline: true },
            { name: "Circuit Breaker", value: queueStatus.circuitBreakerActive ? "Active" : "Inactive", inline: true },
            { name: "Total Enqueued", value: `${queueStatus.metrics?.totalEnqueued || 0}`, inline: true },
            { name: "Total Sent", value: `${queueStatus.metrics?.totalSent || 0}`, inline: true },
            { name: "Total Failed", value: `${queueStatus.metrics?.totalFailed || 0}`, inline: true },
            { name: "Total Dropped", value: `${queueStatus.metrics?.totalDropped || 0}`, inline: true },
            { name: "Rate Limited", value: `${queueStatus.metrics?.totalRateLimited || 0}`, inline: true },
          )
          .setFooter({ text: `${botName} • Queue Diagnostics` })
          .setTimestamp();
        return message.reply({ embeds: [statusEmbed] });
      }

      // ✅ Message customization
      if (option === "message") {
        const text = args.slice(1).join(" ");
        if (!text) {
          return message.reply({
            embeds: [new EmbedBuilder().setColor(client.color)
              .setDescription(`${cross} | Usage: \`${prefix}memberjoindm message <text>\` — vars: \`{user}\` \`{username}\` \`{server}\` \`{count}\``)],
          });
        }
        if (text.length > 1000) {
          return message.reply({
            embeds: [new EmbedBuilder().setColor(client.color)
              .setDescription(`${cross} | Keep it under 1000 characters.`)] });
        }
        let dmData = await MemberJoinDM.findOne({ guildId: message.guild.id });
        if (!dmData) dmData = new MemberJoinDM({ guildId: message.guild.id });
        dmData.dmDescription = text;
        try {
          await dmData.save();
        } catch (err) {
          console.error("[MEMBERJOIN-DM] Failed to save DM message:", err);
          return message.reply("Failed to save join DM message. Please try again.");
        }
        return message.reply({
          embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(`${tick} | Join DM message saved. Preview with \`${prefix}memberjoindm status\`.`)] });
      }

      // ✅ Disable
      if (option === "disable") {
        data.enabled = false;
        try {
          await data.save();
        } catch (err) {
          console.error("[MEMBERJOIN-DM] Failed to save disable:", err);
          return message.reply("Failed to disable member join DMs. Please try again.");
        }
        message.reply("Member join DMs have been **disabled** for this server.");

        // 🟠 Log to config webhook
        const logEmbed = new EmbedBuilder()
          .setColor(0xff5555)
          .setTitle("Member Join DM Disabled")
          .setDescription(
            `**Guild:** ${message.guild.name}\n**Guild ID:** ${message.guild.id}\n**Owner:** <@${message.guild.ownerId}>`
          )
          .addFields(
            { name: "Changed By", value: `${message.author.tag} (${message.author.id})` },
            { name: "Action", value: "Disabled" }
          )
          .setFooter({ text: `${botName} • DM Settings Updated` })
          .setTimestamp();

        if (configWebhook) await configWebhook.send({ embeds: [logEmbed] }).catch(() => {});
      }

      // ✅ Enable
      else if (option === "enable") {
        data.enabled = true;
        try {
          await data.save();
        } catch (err) {
          console.error("[MEMBERJOIN-DM] Failed to save enable:", err);
          return message.reply("Failed to enable member join DMs. Please try again.");
        }
        message.reply("Member join DMs have been **enabled** for this server.");

        // 🟢 Log to config webhook
        const logEmbed = new EmbedBuilder()
          .setColor(0x55ff55)
          .setTitle("Member Join DM Enabled")
          .setDescription(
            `**Guild:** ${message.guild.name}\n**Guild ID:** ${message.guild.id}\n**Owner:** <@${message.guild.ownerId}>`
          )
          .addFields(
            { name: "Changed By", value: `${message.author.tag} (${message.author.id})` },
            { name: "Action", value: "Enabled" }
          )
          .setFooter({ text: `${botName} • DM Settings Updated` })
          .setTimestamp();

        if (configWebhook) await configWebhook.send({ embeds: [logEmbed] }).catch(() => {});
      }
    }
  });

  client.on("guildMemberAdd", async (member) => {
    try {
      // Verify the feature is enabled for this guild
      const data = await MemberJoinDM.findOne({ guildId: member.guild.id });
      if (!data || data.enabled !== true) return;

      // Build the welcome payload with optional customization
      const botName = client.config.botName || "Baaz ™";
      const brandFooter = client.config.brandFooter || "Baaz ™ is Love";
      const supportUrl = client.config.supportServer || client.config.ssLink;
      const inviteUrl = client.config.botInviteUrl || client.config.invite;
      const websiteUrl = client.config.websiteUrl;
      const hostingUrl = client.config.hostingUrl;

      const dmColor = data.dmColor || client.color;
      const dmTitle = data.dmTitle || `Welcome !! ${member.user.username}`;
      const dmDescription = data.dmDescription
        ? data.dmDescription
          .replaceAll("{user}", `<@${member.id}>`)
          .replaceAll("{username}", member.user.username)
          .replaceAll("{server}", member.guild.name)
          .replaceAll("{count}", String(member.guild.memberCount))
        : `> Thanks for joining **${member.guild.name}**!\n\n` +
          `> I'm **[${botName}](${supportUrl})**, your favorite music bot.\n\n` +
          `> You can add me to your server [Click Here](${inviteUrl})\n\n` +
          `> You are the **${member.guild.memberCount}th** member here!`;

      const welcomeEmbed = new EmbedBuilder()
        .setColor(dmColor)
        .setAuthor({
          name: `${member.guild.name}`,
          iconURL: member.guild.iconURL({ dynamic: true }),
        })
        .setTitle(dmTitle)
        .setDescription(dmDescription)
        .setThumbnail(member.user.displayAvatarURL({ dynamic: true }))
        .setFooter({
          text: `Support • Website • Invite • Hosting`,
          iconURL: client.user.displayAvatarURL(),
        })
        .setTimestamp();

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setLabel("Support")
          .setStyle(ButtonStyle.Link)
          .setURL(supportUrl),
        new ButtonBuilder()
          .setLabel("Website")
          .setStyle(ButtonStyle.Link)
          .setURL(websiteUrl),
        new ButtonBuilder()
          .setLabel("Invite")
          .setStyle(ButtonStyle.Link)
          .setURL(inviteUrl),
        new ButtonBuilder()
          .setLabel("Hosting")
          .setStyle(ButtonStyle.Link)
          .setURL(hostingUrl)
      );

      const payload = {
        content: `** **`,
        embeds: [welcomeEmbed],
        components: [row],
      };

      // Enqueue the DM job
      const result = client.memberJoinDMQueue?.enqueue?.(
        member.guild.id,
        member.id,
        member.user.tag,
        member.guild.name,
        payload
      );

      if (result?.dropped) {
        console.debug(`[MEMBERJOIN-QUEUE] DM dropped for ${member.user.tag} in ${member.guild.name}: ${result.reason}`);
      } else if (result?.success) {
        console.debug(`[MEMBERJOIN-QUEUE] DM enqueued for ${member.user.tag} in ${member.guild.name}`);
      }
    } catch (err) {
      console.error("Error in memberJoinDM event:", err);
    }
  });
};
