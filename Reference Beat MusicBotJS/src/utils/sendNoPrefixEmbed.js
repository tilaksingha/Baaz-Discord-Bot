const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
} = require("discord.js");
const config = require("../config.js");

/**
 * Creates and sends/updates the persistent 7-day free No-Prefix claim embed.
 * @param {import("discord.js").Client} client 
 * @param {string} [channelId] 
 * @returns {Promise<import("discord.js").Message|null>}
 */
async function sendNoPrefixEmbed(client, channelId = null) {
  try {
    if (!client) return null;

    const targetChannelId = channelId || config.noprefix_claim_channel;
    if (!targetChannelId) {
      return null;
    }

    const channel = client.channels?.cache?.get(targetChannelId) || await client.channels?.fetch?.(targetChannelId).catch((err) => {
      if (err.code === 50001 || err.code === 10003) {
        console.warn(`[NoPrefix Claim] Cannot access channel ${targetChannelId} (${err.message}).`);
      }
      return null;
    });

    if (!channel || !channel.isTextBased()) {
      console.warn(`[NoPrefix Claim] Target channel ${targetChannelId} not found or not text-based.`);
      return null;
    }

    // Check bot permissions in target guild channel
    if (channel.guild) {
      const me = channel.guild.members.me || await channel.guild.members.fetchMe().catch(() => null);
      if (me) {
        const perms = channel.permissionsFor(me);
        if (!perms || !perms.has(["ViewChannel", "SendMessages", "EmbedLinks"])) {
          console.warn(`[NoPrefix Claim] Bot lacks required permissions (View Channel, Send Messages, Embed Links) in channel ${targetChannelId} (${channel.name || 'unknown'}).`);
          return null;
        }
      }
    }

    const headerDisplay = new TextDisplayBuilder()
      .setContent("# > Get No-Prefix Access [Free Trial]");

    const separator = new SeparatorBuilder();

    const infoDisplay = new TextDisplayBuilder()
      .setContent(
        `### <:icon_17:1546429184971112468> \`Claim Your Free No-Prefix Access For 7 Days & Type Commands Without Any Prefix.\`\n\n` +
        `› **You Can Claim This Once**\n` +
        `› **Access expires after 7 days**`
      );

    const claimButton = new ButtonBuilder()
      .setCustomId("claim_noprefix_lifetime")
      .setLabel("› Claim No-Prefix [1 Week]")
      .setStyle(ButtonStyle.Secondary);

    const buttonRow = new ActionRowBuilder().addComponents(claimButton);

    const mediaGallery = new MediaGalleryBuilder().addItems(
      new MediaGalleryItemBuilder().setURL(
        "https://media.discordapp.net/attachments/1536730325286125580/1552310188550135838/content.png?ex=6ab52505&is=6ab3d385&hm=1f0936027d5392ff80ef20986dc1eb62bcbe4ca7ded804f7ad4cb31002147cfc&=&format=webp&quality=lossless&width=320&height=384"
      )
    );

    const container = new ContainerBuilder()
      .addTextDisplayComponents(headerDisplay)
      .addSeparatorComponents(separator)
      .addTextDisplayComponents(infoDisplay)
      .addSeparatorComponents(new SeparatorBuilder())
      .addMediaGalleryComponents(mediaGallery)
      .addSeparatorComponents(new SeparatorBuilder())
      .addActionRowComponents(buttonRow);

    // Check recent messages to avoid duplicate spam on restart
    try {
      const messages = await channel.messages.fetch({ limit: 15 });
      const existingMsg = messages.find(
        (m) =>
          m.author.id === client.user.id &&
          m.components?.some((comp) =>
            comp.components?.some(
              (b) =>
                b.customId === "claim_noprefix_lifetime" ||
                b.components?.some((sub) => sub.customId === "claim_noprefix_lifetime")
            )
          )
      );

      if (existingMsg) {
        const edited = await existingMsg.edit({
          components: [container],
          embeds: [],
          flags: MessageFlags.IsComponentsV2,
        });
        console.log(`[NoPrefix Claim] Updated existing claim message in channel ${targetChannelId}.`);
        return edited;
      }
    } catch (fetchErr) {
      if (fetchErr.code === 50001 || fetchErr.code === 50013) {
        console.warn(`[NoPrefix Claim] Missing Access to fetch messages in channel ${targetChannelId}.`);
        return null;
      }
      // If other fetch error occurs, proceed to send
    }

    const sent = await channel.send({
      components: [container],
      flags: MessageFlags.IsComponentsV2,
    });
    console.log(`[NoPrefix Claim] Sent new claim message to channel ${targetChannelId}.`);
    return sent;
  } catch (error) {
    if (error.code === 50001 || error.code === 50013) {
      console.warn(`[NoPrefix Claim] Bot lacks permissions to send in channel ${channelId || config.noprefix_claim_channel} (${error.message}). Check bot permissions (View Channel, Send Messages, Embed Links).`);
    } else {
      console.error("[NoPrefix Claim] Error sending claim embed:", error.message || error);
    }
    return null;
  }
}

module.exports = sendNoPrefixEmbed;
