const {
  EmbedBuilder,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionsBitField,
  MessageFlags,
  AuditLogEvent
} = require("discord.js");
const config = require("../../config.js");
const {
  links: { support }
} = config;

const moment = require("moment");

module.exports = {
  name: "guildCreate",
  run: async (client, guild) => {
    let ownerId = guild.ownerId;
    let ownerName = "Unknown";
    let own = null;

    try {
      own = await guild.fetchOwner().catch(() => null);
      if (own) {
        ownerId = own.id || ownerId;
        ownerName = own.user?.username || own.displayName || own.user?.tag || "Unknown";
      }
    } catch {
      // ignore
    }

    let totalGuilds = client.guilds.cache.size;
    let totalUsers = client.guilds.cache.reduce((acc, g) => acc + (g.memberCount || 0), 0) || client.users.cache.size;

    if (client.cluster && typeof client.cluster.broadcastEval === "function") {
      try {
        const clusterStats = await client.cluster.broadcastEval((c) => ({
          guilds: c.guilds.cache.size,
          users: c.guilds.cache.reduce((acc, g) => acc + (g.memberCount || 0), 0)
        }));
        if (Array.isArray(clusterStats) && clusterStats.length > 0) {
          totalGuilds = clusterStats.reduce((acc, c) => acc + (c.guilds || 0), 0);
          totalUsers = clusterStats.reduce((acc, c) => acc + (c.users || 0), 0);
        }
      } catch {
        // Fallback to cache
      }
    }

    let inviteUrl = null;
    try {
      if (guild.vanityURLCode) {
        inviteUrl = `https://discord.gg/${guild.vanityURLCode}`;
      } else {
        const existingInvites = await guild.invites?.fetch().catch(() => null);
        if (existingInvites && existingInvites.size > 0) {
          const inv = existingInvites.find(i => !i.expiresAt) || existingInvites.first();
          inviteUrl = inv?.url || null;
        }
        if (!inviteUrl) {
          const channel = guild.channels?.cache?.find(c =>
            c.isTextBased() &&
            guild.members?.me?.permissionsIn(c)?.has(PermissionsBitField.Flags.CreateInstantInvite)
          );
          if (channel) {
            const newInv = await channel.createInvite({ maxAge: 0, maxUses: 0 }).catch(() => null);
            inviteUrl = newInv?.url || null;
          }
        }
      }
    } catch {
      // ignore
    }

    if (inviteUrl) {
      client.guildInvites = client.guildInvites || new Map();
      client.guildInvites.set(guild.id, inviteUrl);
    }

    const botName = (client.user?.username || "BEAT").toUpperCase();
    const botAvatar = client.user?.displayAvatarURL({ dynamic: true });
    const guildIcon = guild.iconURL({ size: 1024, dynamic: true }) || botAvatar;

    const headerDisplay = new TextDisplayBuilder()
      .setContent(`### ${client.emoji?.info || "🟢"} ADDED TO A SERVER !`);

    const serverDetails = [
      `- ${client.emoji?.wickarrow || "▸"} **SERVER NAME:** \`${guild.name || "Unknown"}\``,
      `- ${client.emoji?.wickarrow || "▸"} **SERVER ID:** \`${guild.id || "N/A"}\``,
      `- ${client.emoji?.wickarrow || "▸"} **SERVER OWNER:** \`${ownerName.toUpperCase()}\` [ \`${ownerId || "N/A"}\` ]`,
      `- ${client.emoji?.wickarrow || "▸"} **SERVER MEMBERS:** \`${(guild.memberCount || 0).toLocaleString()}\` MEMBERS`
    ];
    const serverInfoDisplay = new TextDisplayBuilder()
      .setContent(serverDetails.join("\n"));

    const statsDisplay = new TextDisplayBuilder()
      .setContent(
        `- ${client.emoji?.wickarrow || "▸"} **CLUSTER STATS:** \`${totalGuilds.toLocaleString()}\` SERVERS | \`${totalUsers.toLocaleString()}\` USERS`
      );

    const logContainer = new ContainerBuilder()
      .addTextDisplayComponents(headerDisplay)
      .addSeparatorComponents(new SeparatorBuilder())
      .addTextDisplayComponents(serverInfoDisplay)
      .addSeparatorComponents(new SeparatorBuilder())
      .addTextDisplayComponents(statsDisplay);

    let joinRow = null;
    if (inviteUrl) {
      joinRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setLabel("Join Server")
          .setStyle(ButtonStyle.Link)
          .setURL(inviteUrl)
      );
      logContainer.addActionRowComponents(joinRow);
    }

    const fallbackEmbed = new EmbedBuilder()
      .setTitle(`${client.emoji?.info || "🟢"} ADDED TO A SERVER !`)
      .setThumbnail(guildIcon)
      .addFields(
        {
          name: "> SERVER NAME",
          value: `\`${guild.name || "Unknown"}\``,
          inline: false,
        },
        {
          name: "> SERVER ID",
          value: `\`${guild.id || "N/A"}\``,
          inline: false,
        },
        {
          name: "> SERVER OWNER",
          value: `\`${ownerName.toUpperCase()}\` [ \`${ownerId || "N/A"}\` ]\n[ <@${ownerId || "0"}> ]`,
          inline: false,
        },
        {
          name: "> SERVER MEMBERS",
          value: `\`${(guild.memberCount || 0).toLocaleString()}\` MEMBERS`,
          inline: true,
        },
        {
          name: "> CLUSTER STATS",
          value: `\`${totalGuilds.toLocaleString()}\` SERVERS | \`${totalUsers.toLocaleString()}\` USERS`,
          inline: true,
        }
      )
      .setTimestamp();

    const channelId = config.join_leave_channel || "1551515495298105394";
    let sentToChannel = false;

    try {
      const logChannel = client.channels.cache.get(channelId) || await client.channels.fetch(channelId).catch(() => null);
      if (logChannel && typeof logChannel.send === "function") {
        await logChannel.send({
          components: [logContainer],
          flags: MessageFlags.IsComponentsV2
        }).catch(async (err) => {
          console.error(`[JoinLeave Log] Failed to send components V2 to channel ${channelId}, using fallback embed:`, err.message);
          await logChannel.send({ embeds: [fallbackEmbed], components: joinRow ? [joinRow] : [] });
        });
        sentToChannel = true;
      }
    } catch (chanErr) {
      console.error(`[JoinLeave Log] Failed to send join log to channel ${channelId}:`, chanErr.message);
    }

    const giveawayManager = require("../../utils/giveawayManager");
    await giveawayManager.syncGiveaways(client, guild);

    try {
      if (own && own.user) {
        const recipient = own.user;

        const welcomeHeader = new TextDisplayBuilder()
          .setContent(`### ${client.emoji.check} Thank You For Choosing ${client.user.username}!`);

        const separator1 = new SeparatorBuilder();

        const infoDisplay = new TextDisplayBuilder()
          .setContent(
            `${client.user.username} Has Been Successfully Added To \`${guild.name}\`\n\n` +
            `You Can Report Any Issues At My **[Support Server](${support})** Following The Needed Steps. You Can Also Reach Out To My **[Developers](${support})** If You Want To Know More About Me.`
          );

        const container = new ContainerBuilder()
          .addTextDisplayComponents(welcomeHeader)
          .addSeparatorComponents(separator1)
          .addTextDisplayComponents(infoDisplay);

        await recipient.send({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        }).catch((err) => {
          console.log(`Could not send welcome DM to ${recipient.username}: ${err.message}`);
        });
      }
    } catch (error) {
      console.error('Error sending welcome DM:', error);
    }
  },
};
