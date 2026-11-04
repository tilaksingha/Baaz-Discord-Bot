const {
  EmbedBuilder,
  SlashCommandBuilder,
  InteractionContextType,
  ApplicationIntegrationType,
} = require("discord.js");
const UserPayment = require("../../models/UserPayment.js");
const { sendPaymentLog } = require("../../utils/paymentLog.js");
const { executeWithInteraction } = require("../../utils/interactionHelper.js");

// Shows the CALLER's own saved UPI ID (set via /paysetup).

async function showOwnId(client, user, guild) {
  let saved = null;
  try {
    saved = await UserPayment.findOne({ userId: user.id }).maxTimeMS(5000);
  } catch {
    return {
      embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription("❌ | Couldn't load your UPI ID — database unavailable. Try again in a bit.")],
    };
  }
  if (!saved?.upiId) {
    return {
      embeds: [new EmbedBuilder().setColor(client.color)
        .setTitle("No UPI ID saved yet")
        .setDescription(`Save yours first:\n\n\`/paysetup upi_id:name@bank\`  •  or  \`.paysetup name@bank\``)],
    };
  }
  sendPaymentLog(client, { action: "UPI ID viewed", user, guild, upiId: saved.upiId, ok: true });
  return {
    embeds: [new EmbedBuilder()
      .setColor(client.color)
      .setTitle("Your UPI ID")
      .setThumbnail(client.user.displayAvatarURL())
      .setDescription(
        `Share this to receive payments:\n\n\`${saved.upiId}\`\n\n` +
        `Make a QR anytime with \`/payqr\`.`
      )
      .setFooter({ text: `${client.config.botName || "Baaz ™"} • Payments`, iconURL: client.user.displayAvatarURL() })
      .setTimestamp()],
  };
}

module.exports = {
  name: "payid",
  aliases: ["upi", "upiid", "myupi"],
  description: "Show your saved UPI ID",
  category: "Payments",
  cooldown: 5,
  allowDM: true, // servers + DMs (user-install)

  run: async (client, message) => {
    return message.reply(await showOwnId(client, message.author, message.guild));
  },

  // ---------- slash path (guild + user install, guild + DM contexts) ----------
  data: new SlashCommandBuilder()
    .setName("payid")
    .setDescription("Show your saved UPI ID")
    .setContexts(
      InteractionContextType.Guild,
      InteractionContextType.BotDM,
      InteractionContextType.PrivateChannel
    )
    .setIntegrationTypes(
      ApplicationIntegrationType.GuildInstall,
      ApplicationIntegrationType.UserInstall
    ),

  slashRun: async (client, interaction) => {
    return executeWithInteraction(interaction, async () => {
      return await showOwnId(client, interaction.user, interaction.guild);
    }, { defer: true });
  },
};
