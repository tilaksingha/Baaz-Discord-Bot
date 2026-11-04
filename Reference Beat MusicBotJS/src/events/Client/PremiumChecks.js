const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionsBitField,
  EmbedBuilder,
  MessageFlags
} = require("discord.js");
const config = require("../../config.js");

/**
 * Gather Server Owner, all Server Administrators (human users),
 * and the original subscriber/buyer (if known).
 */
async function getGuildRecipients(guild, client, item) {
  const recipients = new Map(); // userId -> { user, roleTitle, isOwner }

  // 1. Fetch Server Owner
  let ownerUser = null;
  try {
    const ownerMember = await guild.fetchOwner().catch(() => null);
    if (ownerMember?.user && !ownerMember.user.bot) {
      ownerUser = ownerMember.user;
    }
  } catch {}

  if (!ownerUser && guild.ownerId) {
    try {
      const fetched = await client.users.fetch(guild.ownerId).catch(() => null);
      if (fetched && !fetched.bot) {
        ownerUser = fetched;
      }
    } catch {}
  }

  if (ownerUser) {
    recipients.set(ownerUser.id, {
      user: ownerUser,
      roleTitle: "Server Owner",
      isOwner: true
    });
  }

  // 2. Fetch Guild Members (cache or fetch if not too large)
  try {
    if (guild.memberCount && guild.memberCount <= 5000) {
      await guild.members.fetch().catch(() => null);
    }
  } catch {}

  // 3. Find all human members with Administrator permission
  if (guild.members?.cache) {
    for (const member of guild.members.cache.values()) {
      if (member.user && !member.user.bot) {
        if (member.permissions.has(PermissionsBitField.Flags.Administrator)) {
          if (!recipients.has(member.user.id)) {
            recipients.set(member.user.id, {
              user: member.user,
              roleTitle: "Server Administrator",
              isOwner: false
            });
          }
        }
      }
    }
  }

  // 4. Also scan roles that have Administrator permission
  if (guild.roles?.cache) {
    const adminRoles = guild.roles.cache.filter(r =>
      r.permissions.has(PermissionsBitField.Flags.Administrator)
    );
    for (const role of adminRoles.values()) {
      for (const member of role.members.values()) {
        if (member.user && !member.user.bot && !recipients.has(member.user.id)) {
          recipients.set(member.user.id, {
            user: member.user,
            roleTitle: "Server Administrator",
            isOwner: false
          });
        }
      }
    }
  }

  // 5. If addedBy exists, also notify the purchaser
  if (item?.addedBy && !recipients.has(item.addedBy)) {
    try {
      const buyerUser = await client.users.fetch(item.addedBy).catch(() => null);
      if (buyerUser && !buyerUser.bot) {
        recipients.set(buyerUser.id, {
          user: buyerUser,
          roleTitle: "Premium Subscriber",
          isOwner: false
        });
      }
    } catch {}
  }

  return Array.from(recipients.values());
}

/**
 * Build 24-hour expiration warning message (Components V2 & fallback Embed)
 */
function build24hWarningMessage(client, guild, item, recipient) {
  const supportLink = config.links?.support || "https://discord.gg/rRT8nSKVya";
  const expireTimestamp = Math.floor(item.expiresAt / 1000);
  const botName = (client.user?.username || "BEAT").toUpperCase();
  const guildIcon = guild.iconURL({ size: 1024, dynamic: true }) || client.user?.displayAvatarURL({ dynamic: true });

  const headerDisplay = new TextDisplayBuilder()
    .setContent(`### ${client.emoji?.warn || "⚠️"} **${botName} PREMIUM EXPIRES IN 24 HOURS**`);

  const infoText = [
    `Hello **${recipient.user.username}**! You are receiving this notification because you are a **${recipient.roleTitle}** of **${guild.name}**.`,
    ``,
    `The **Server Premium** subscription for **${guild.name}** will expire in **less than 24 hours**!`,
    ``,
    `- ${client.emoji?.wickarrow || "▸"} **Server Name:** \`${guild.name}\``,
    `- ${client.emoji?.wickarrow || "▸"} **Server ID:** \`${guild.id}\``,
    `- ${client.emoji?.wickarrow || "▸"} **Expires On:** <t:${expireTimestamp}:F> (<t:${expireTimestamp}:R>)`,
    `- ${client.emoji?.wickarrow || "▸"} **Status:** ⚠️ **24-Hour Expiration Warning**`,
    ``,
    `### ${client.emoji?.premium || "⭐"} **What happens when Premium expires?**`,
    `- Custom Bot Profile features (\`pfp\`, \`banner\`, \`bio\`, \`nickname\`) will be locked.`,
    `- Premium sound quality, audio enhancements, and exclusive server perks will be disabled.`,
    `- 24/7 continuous playback and custom server settings may revert to default.`,
    ``,
    `### ${client.emoji?.check || "💎"} **How to Renew:**`,
    `To maintain uninterrupted premium access for **${guild.name}**, please renew your subscription or contact our team in the **[Support Server](${supportLink})**.`
  ].join("\n");

  const bodyDisplay = new TextDisplayBuilder().setContent(infoText);

  const container = new ContainerBuilder()
    .addTextDisplayComponents(headerDisplay)
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(bodyDisplay);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setLabel("Renew / Support Server")
      .setStyle(ButtonStyle.Link)
      .setURL(supportLink)
  );

  container.addActionRowComponents(row);

  const fallbackEmbed = new EmbedBuilder()
    .setColor(config.color || "#D4AF37")
    .setTitle(`⚠️ Server Premium Expiring In 24 Hours!`)
    .setThumbnail(guildIcon)
    .setDescription(
      `Hello **${recipient.user.username}**, your **Server Premium** subscription for **${guild.name}** will expire in **less than 24 hours**!\n\n` +
      `**Server:** \`${guild.name}\` (\`${guild.id}\`)\n` +
      `**Expires:** <t:${expireTimestamp}:F> (<t:${expireTimestamp}:R>)\n\n` +
      `**Perks At Risk:**\n` +
      `• Custom Bot Profile (\`pfp\`, \`banner\`, \`bio\`, \`nickname\`)\n` +
      `• Premium Sound Quality & Server Customization Perks\n\n` +
      `Please contact the bot owner or visit our [Support Server](${supportLink}) to renew.`
    )
    .setFooter({
      text: `${botName} • Premium Expiration Alert`,
      iconURL: client.user?.displayAvatarURL({ dynamic: true })
    })
    .setTimestamp(item.expiresAt);

  return { container, fallbackEmbed, actionRow: row };
}

/**
 * Build Expiration notification message (Components V2 & fallback Embed)
 */
function buildExpiredMessage(client, guild, item, recipient) {
  const supportLink = config.links?.support || "https://discord.gg/rRT8nSKVya";
  const botName = (client.user?.username || "BEAT").toUpperCase();
  const guildIcon = guild.iconURL({ size: 1024, dynamic: true }) || client.user?.displayAvatarURL({ dynamic: true });

  const headerDisplay = new TextDisplayBuilder()
    .setContent(`### ${client.emoji?.cross || "❌"} **${botName} PREMIUM HAS EXPIRED**`);

  const infoText = [
    `Hello **${recipient.user.username}**! You are receiving this notice because you are a **${recipient.roleTitle}** of **${guild.name}**.`,
    ``,
    `The **Server Premium** subscription for **${guild.name}** has officially **expired**.`,
    ``,
    `- ${client.emoji?.wickarrow || "▸"} **Server Name:** \`${guild.name}\``,
    `- ${client.emoji?.wickarrow || "▸"} **Server ID:** \`${guild.id}\``,
    `- ${client.emoji?.wickarrow || "▸"} **Status:** ❌ **Subscription Expired**`,
    ``,
    `### ${client.emoji?.warn || "⚠️"} **What this means:**`,
    `- Custom Bot Profile features (\`pfp\`, \`banner\`, \`bio\`, \`nickname\`) have been deactivated.`,
    `- Premium sound quality and server customization features are now locked.`,
    ``,
    `### ${client.emoji?.check || "💎"} **Want to reactivate?**`,
    `To restore your premium perks immediately, please contact the bot owner or visit our **[Support Server](${supportLink})**.`
  ].join("\n");

  const bodyDisplay = new TextDisplayBuilder().setContent(infoText);

  const container = new ContainerBuilder()
    .addTextDisplayComponents(headerDisplay)
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(bodyDisplay);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setLabel("Reactivate / Support Server")
      .setStyle(ButtonStyle.Link)
      .setURL(supportLink)
  );

  container.addActionRowComponents(row);

  const fallbackEmbed = new EmbedBuilder()
    .setColor("#FF4D4D")
    .setTitle(`❌ Server Premium Has Expired!`)
    .setThumbnail(guildIcon)
    .setDescription(
      `Hello **${recipient.user.username}**, the **Server Premium** subscription for **${guild.name}** has **expired**.\n\n` +
      `**Server:** \`${guild.name}\` (\`${guild.id}\`)\n` +
      `**Status:** Expired\n\n` +
      `Custom bot profile features and premium perks have been locked.\n` +
      `To reactivate, contact the bot owner or visit the [Support Server](${supportLink}).`
    )
    .setFooter({
      text: `${botName} • Premium Expiration Alert`,
      iconURL: client.user?.displayAvatarURL({ dynamic: true })
    })
    .setTimestamp();

  return { container, fallbackEmbed, actionRow: row };
}

/**
 * Send an alert in a server text channel as a safeguard in case DMs are closed
 */
async function sendServerChannelAlert(client, guild, item, type = "24h") {
  const supportLink = config.links?.support || "https://discord.gg/rRT8nSKVya";
  const expireTimestamp = Math.floor((item.expiresAt || Date.now()) / 1000);
  const botName = (client.user?.username || "BEAT").toUpperCase();
  const guildIcon = guild.iconURL({ size: 1024, dynamic: true }) || client.user?.displayAvatarURL({ dynamic: true });

  // Locate the best channel: Setup channel > System channel > First writable text channel
  let targetChannel = null;

  try {
    const setupData = client.db?.setup?.get(guild.id);
    if (setupData?.channelId) {
      const ch = guild.channels.cache.get(setupData.channelId);
      if (ch && ch.isTextBased() && guild.members?.me?.permissionsIn(ch)?.has([PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ViewChannel])) {
        targetChannel = ch;
      }
    }
  } catch {}

  if (!targetChannel && guild.systemChannel) {
    if (guild.members?.me?.permissionsIn(guild.systemChannel)?.has([PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ViewChannel])) {
      targetChannel = guild.systemChannel;
    }
  }

  if (!targetChannel) {
    const candidate = guild.channels.cache.find(ch =>
      ch.isTextBased() &&
      !ch.isVoiceBased() &&
      guild.members?.me?.permissionsIn(ch)?.has([PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ViewChannel]) &&
      /general|bot|commands|chat|announcement/i.test(ch.name)
    );
    if (candidate) targetChannel = candidate;
  }

  if (!targetChannel) {
    targetChannel = guild.channels.cache.find(ch =>
      ch.isTextBased() &&
      !ch.isVoiceBased() &&
      guild.members?.me?.permissionsIn(ch)?.has([PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ViewChannel])
    );
  }

  if (!targetChannel) return;

  const mentionOwner = guild.ownerId ? `<@${guild.ownerId}>` : "Server Owner";

  if (type === "24h") {
    const headerDisplay = new TextDisplayBuilder()
      .setContent(`### ${client.emoji?.warn || "⚠️"} **SERVER PREMIUM EXPIRES IN 24 HOURS**`);

    const channelText = [
      `Attention ${mentionOwner} & Server Administrators!`,
      ``,
      `The **Server Premium** subscription for **${guild.name}** is set to expire in **less than 24 hours** (<t:${expireTimestamp}:R>).`,
      ``,
      `- ${client.emoji?.wickarrow || "▸"} **Expiration Date:** <t:${expireTimestamp}:F>`,
      `- ${client.emoji?.wickarrow || "▸"} **Renewal:** Please visit our **[Support Server](${supportLink})** to renew and keep your custom bot profile & premium perks active!`
    ].join("\n");

    const bodyDisplay = new TextDisplayBuilder().setContent(channelText);

    const container = new ContainerBuilder()
      .addTextDisplayComponents(headerDisplay)
      .addSeparatorComponents(new SeparatorBuilder())
      .addTextDisplayComponents(bodyDisplay);

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setLabel("Renew Server Premium")
        .setStyle(ButtonStyle.Link)
        .setURL(supportLink)
    );
    container.addActionRowComponents(row);

    const fallbackEmbed = new EmbedBuilder()
      .setColor(config.color || "#D4AF37")
      .setTitle(`⚠️ Server Premium Expiring In 24 Hours!`)
      .setThumbnail(guildIcon)
      .setDescription(
        `Attention ${mentionOwner} & Server Administrators!\n\n` +
        `The **Server Premium** subscription for **${guild.name}** will expire in **less than 24 hours** (<t:${expireTimestamp}:R>).\n\n` +
        `**Expires:** <t:${expireTimestamp}:F>\n` +
        `Please visit our [Support Server](${supportLink}) to renew and maintain your custom bot profile & premium perks!`
      )
      .setFooter({
        text: `${botName} • Premium Expiration Alert`,
        iconURL: client.user?.displayAvatarURL({ dynamic: true })
      })
      .setTimestamp(item.expiresAt);

    await targetChannel.send({
      components: [container],
      flags: MessageFlags.IsComponentsV2
    }).catch(async () => {
      await targetChannel.send({ embeds: [fallbackEmbed], components: [row] }).catch(() => {});
    });
  } else if (type === "expired") {
    const headerDisplay = new TextDisplayBuilder()
      .setContent(`### ${client.emoji?.cross || "❌"} **SERVER PREMIUM HAS EXPIRED**`);

    const channelText = [
      `Attention ${mentionOwner} & Server Administrators!`,
      ``,
      `The **Server Premium** subscription for **${guild.name}** has officially **expired**.`,
      ``,
      `- Custom Bot Profile features and premium perks have been locked.`,
      `- To reactivate, please visit our **[Support Server](${supportLink})** to renew.`
    ].join("\n");

    const bodyDisplay = new TextDisplayBuilder().setContent(channelText);

    const container = new ContainerBuilder()
      .addTextDisplayComponents(headerDisplay)
      .addSeparatorComponents(new SeparatorBuilder())
      .addTextDisplayComponents(bodyDisplay);

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setLabel("Reactivate Premium")
        .setStyle(ButtonStyle.Link)
        .setURL(supportLink)
    );
    container.addActionRowComponents(row);

    const fallbackEmbed = new EmbedBuilder()
      .setColor("#FF4D4D")
      .setTitle(`❌ Server Premium Has Expired!`)
      .setThumbnail(guildIcon)
      .setDescription(
        `Attention ${mentionOwner} & Server Administrators!\n\n` +
        `The **Server Premium** subscription for **${guild.name}** has **expired**.\n` +
        `Custom bot profile features and premium perks have been locked.\n\n` +
        `Please visit our [Support Server](${supportLink}) to reactivate.`
      )
      .setFooter({
        text: `${botName} • Premium Expiration Alert`,
        iconURL: client.user?.displayAvatarURL({ dynamic: true })
      })
      .setTimestamp();

    await targetChannel.send({
      components: [container],
      flags: MessageFlags.IsComponentsV2
    }).catch(async () => {
      await targetChannel.send({ embeds: [fallbackEmbed], components: [row] }).catch(() => {});
    });
  }
}

/**
 * Check for server premiums expiring in less than 24 hours and notify Server Owner & Admins
 */
const checkGuildPremiumWarnings = async (client) => {
  try {
    if (!client.isReady() || !client.db?.guildPremium) return;

    const WINDOW_24H = 24 * 60 * 60 * 1000;
    const expiringPremiums = client.db.guildPremium.findExpiringSoon(WINDOW_24H);

    if (!expiringPremiums || expiringPremiums.length === 0) {
      return;
    }

    for (const item of expiringPremiums) {
      const guildId = item.guildId;
      const guild = client.guilds?.cache?.get(guildId);

      // Multi-cluster safety check: if another cluster owns this guild, let that cluster handle it
      if (!guild) {
        if (client.cluster && typeof client.cluster.broadcastEval === "function") {
          try {
            const hasOnCluster = await client.cluster.broadcastEval(
              (c, { gId }) => Boolean(c.guilds?.cache?.has(gId)),
              { context: { gId: guildId } }
            );
            if (hasOnCluster.some(Boolean)) {
              continue;
            }
          } catch {}
        }

        // Guild is not on any cluster (e.g. bot kicked / removed).
        // Send fallback alert to subscriber if available, then mark warned to prevent repeat loops.
        if (item.addedBy) {
          try {
            const buyer = await client.users.fetch(item.addedBy).catch(() => null);
            if (buyer && !buyer.bot) {
              const expireTimestamp = Math.floor(item.expiresAt / 1000);
              const headerDisplay = new TextDisplayBuilder()
                .setContent(`### ${client.emoji?.warn || "⚠️"} **PREMIUM EXPIRING IN 24 HOURS**`);

              const bodyDisplay = new TextDisplayBuilder()
                .setContent(
                  `Hello **${buyer.username}**!\n\n` +
                  `The **Server Premium** for server ID \`${guildId}\` will expire in **less than 24 hours** (<t:${expireTimestamp}:R>).\n` +
                  `*(Note: The bot is currently not present in this server).*\n\n` +
                  `If you wish to renew, please contact the bot owner or visit our **[Support Server](${config.links?.support || "https://discord.gg/rRT8nSKVya"})**.`
                );

              const container = new ContainerBuilder()
                .addTextDisplayComponents(headerDisplay)
                .addSeparatorComponents(new SeparatorBuilder())
                .addTextDisplayComponents(bodyDisplay);

              await buyer.send({
                components: [container],
                flags: MessageFlags.IsComponentsV2
              }).catch(() => {});
            }
          } catch {}
        }

        client.db.guildPremium.markWarned24h(guildId);
        continue;
      }

      // Mark as warned immediately in DB & cache to prevent duplicate alerts across ticks
      client.db.guildPremium.markWarned24h(guildId);

      console.log(`[PremiumChecks] Sending 24h expiration warning for "${guild.name}" (${guild.id})...`);

      // 1. Gather recipients: Server Owner, all Server Admins, and original subscriber
      const recipients = await getGuildRecipients(guild, client, item);

      // 2. DM each recipient
      let sentCount = 0;
      for (const recipient of recipients) {
        try {
          const { container, fallbackEmbed, actionRow } = build24hWarningMessage(client, guild, item, recipient);

          await recipient.user.send({
            components: [container],
            flags: MessageFlags.IsComponentsV2
          }).catch(async (v2Err) => {
            await recipient.user.send({
              embeds: [fallbackEmbed],
              components: [actionRow]
            }).catch(() => {});
          });

          sentCount++;
          console.log(`[PremiumChecks] Warned ${recipient.roleTitle} ${recipient.user.tag} (${recipient.user.id}) for guild "${guild.name}".`);

          // Rate limit protection
          await new Promise(res => setTimeout(res, 350));
        } catch (dmErr) {
          console.warn(`[PremiumChecks] Could not DM ${recipient.user?.tag || recipient.user?.id}: ${dmErr.message}`);
        }
      }

      // 3. Post alert in server channel as a safeguard
      await sendServerChannelAlert(client, guild, item, "24h").catch(err => {
        console.warn(`[PremiumChecks] Could not send server channel alert: ${err.message}`);
      });

      console.log(`[PremiumChecks] 24h warning finished for "${guild.name}" (${guild.id}). Delivered to ${sentCount}/${recipients.length} recipients.`);
    }
  } catch (error) {
    console.error("[PremiumChecks] Error in checkGuildPremiumWarnings:", error);
  }
};

/**
 * Clean up expired server premiums and notify Server Owner & Admins
 */
const cleanExpiredGuildPremiums = async (client) => {
  try {
    if (!client.isReady() || !client.db?.guildPremium) return;

    const expiredPremiums = client.db.guildPremium.findExpired();
    if (!expiredPremiums || expiredPremiums.length === 0) {
      return;
    }

    for (const item of expiredPremiums) {
      const guildId = item.guildId;
      const guild = client.guilds?.cache?.get(guildId);

      // Remove from database and cache
      client.db.guildPremium.delete(guildId);
      console.log(`[PremiumChecks] Removed expired Server Premium for guild ${guild?.name || guildId} (${guildId}).`);

      if (!guild) {
        // Multi-cluster check
        if (client.cluster && typeof client.cluster.broadcastEval === "function") {
          try {
            const hasOnCluster = await client.cluster.broadcastEval(
              (c, { gId }) => Boolean(c.guilds?.cache?.has(gId)),
              { context: { gId: guildId } }
            );
            if (hasOnCluster.some(Boolean)) {
              continue;
            }
          } catch {}
        }

        // Bot not in guild, notify buyer if known
        if (item.addedBy) {
          try {
            const buyer = await client.users.fetch(item.addedBy).catch(() => null);
            if (buyer && !buyer.bot) {
              const headerDisplay = new TextDisplayBuilder()
                .setContent(`### ${client.emoji?.cross || "❌"} **SERVER PREMIUM HAS EXPIRED**`);

              const bodyDisplay = new TextDisplayBuilder()
                .setContent(
                  `Hello **${buyer.username}**!\n\n` +
                  `The **Server Premium** for server ID \`${guildId}\` has officially expired.\n` +
                  `If you wish to reactivate premium access, please contact the bot owner or visit our **[Support Server](${config.links?.support || "https://discord.gg/rRT8nSKVya"})**.`
                );

              const container = new ContainerBuilder()
                .addTextDisplayComponents(headerDisplay)
                .addSeparatorComponents(new SeparatorBuilder())
                .addTextDisplayComponents(bodyDisplay);

              await buyer.send({
                components: [container],
                flags: MessageFlags.IsComponentsV2
              }).catch(() => {});
            }
          } catch {}
        }
        continue;
      }

      // 1. Gather recipients: Server Owner & all Server Admins
      const recipients = await getGuildRecipients(guild, client, item);

      // 2. DM each recipient
      for (const recipient of recipients) {
        try {
          const { container, fallbackEmbed, actionRow } = buildExpiredMessage(client, guild, item, recipient);

          await recipient.user.send({
            components: [container],
            flags: MessageFlags.IsComponentsV2
          }).catch(async () => {
            await recipient.user.send({
              embeds: [fallbackEmbed],
              components: [actionRow]
            }).catch(() => {});
          });

          await new Promise(res => setTimeout(res, 350));
        } catch (err) {
          console.warn(`[PremiumChecks] Could not DM expiration notice to ${recipient.user?.tag || recipient.user?.id}: ${err.message}`);
        }
      }

      // 3. Post expiration alert in server channel
      await sendServerChannelAlert(client, guild, item, "expired").catch(err => {
        console.warn(`[PremiumChecks] Could not send server channel expired alert: ${err.message}`);
      });
    }
  } catch (error) {
    console.error("[PremiumChecks] Error in cleanExpiredGuildPremiums:", error);
  }
};

/**
 * Clean up expired user NoPrefix permissions
 */
const cleanExpiredPermissions = async (client) => {
  try {
    if (!client.db?.noprefix) return;
    const now = new Date().toISOString();

    const expiredNoprefix = client.db.noprefix.findExpired(now);

    if (expiredNoprefix.length === 0) {
      return;
    }

    const notifiedUsers = new Set();
    const userIds = [...new Set(expiredNoprefix.map(entry => entry.userId))];

    for (const entry of expiredNoprefix) {
      client.db.noprefix.delete(entry.id);
      console.log(
        `[Handler] Removed expired NoPrefix for user ${entry.userId}${entry.guildId ? ` in guild ${entry.guildId}` : ''}.`
      );
    }

    for (const userId of userIds) {
      if (notifiedUsers.has(userId)) continue;

      try {
        const user = await client.users.fetch(userId);
        if (user) {
          const expiredDisplay = new TextDisplayBuilder()
            .setContent(
              `# **${client.emoji?.info || "ℹ️"} Your Global No-Prefix Access Has Expired.**\n\n` +
              `You No Longer Have Permission To Use Commands Without A Prefix.\n` +
              `If You Need Continued Access, Please Contact The Bot Owner.`
            );

          const container = new ContainerBuilder()
            .addTextDisplayComponents(expiredDisplay);

          await user.send({
            components: [container],
            flags: MessageFlags.IsComponentsV2
          });

          notifiedUsers.add(userId);
          console.log(
            `[Handler] Notified user ${userId} about NoPrefix expiration.`
          );
        }
      } catch (error) {
        console.warn(
          `[Handler] Could not notify user ${userId}:`,
          error.message
        );
      }
    }
  } catch (error) {
    console.error("[Handler] Error in cleanExpiredPermissions:", error);
  }
};

let cleanupInitialized = false;

const runAllChecks = async (client) => {
  await cleanExpiredPermissions(client);
  await checkGuildPremiumWarnings(client);
  await cleanExpiredGuildPremiums(client);
};

const initializeCleanup = (client) => {
  if (!client) {
    console.error(
      "[Handler] Discord client is required to initialize the cleanup handler."
    );
    return;
  }

  if (cleanupInitialized) {
    return;
  }

  cleanupInitialized = true;

  // Run periodic check every 60 seconds
  setInterval(() => runAllChecks(client), 60 * 1000);

  // Run an initial check 5 seconds after client is ready
  if (client.isReady && client.isReady()) {
    setTimeout(() => runAllChecks(client), 5000);
  } else {
    client.once("ready", () => {
      setTimeout(() => runAllChecks(client), 5000);
    });
  }

  console.log("[Handler] Premium checks & expiration handler initialized.");
};

module.exports = initializeCleanup;
module.exports.checkGuildPremiumWarnings = checkGuildPremiumWarnings;
module.exports.cleanExpiredGuildPremiums = cleanExpiredGuildPremiums;
module.exports.cleanExpiredPermissions = cleanExpiredPermissions;
