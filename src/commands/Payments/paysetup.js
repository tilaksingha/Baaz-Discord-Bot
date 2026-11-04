const {
  EmbedBuilder,
  SlashCommandBuilder,
  InteractionContextType,
  ApplicationIntegrationType,
  MessageFlags,
} = require("discord.js");
const UserPayment = require("../../models/UserPayment.js");
const { UPI_ID_RE } = require("../../utils/upiQr.js");
const { sendPaymentLog } = require("../../utils/paymentLog.js");
const { executeWithInteraction } = require("../../utils/interactionHelper.js");

// Anyone can register their OWN UPI ID — payments are not owner-limited.

async function saveUpiId(client, user, guild, upiId) {
  if (!UPI_ID_RE.test(String(upiId || "").trim())) {
    return {
      embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription("❌ | That doesn't look like a UPI ID — it should look like `name@bank`.")],
    };
  }
  const id = upiId.trim();
  try {
    await UserPayment.findOneAndUpdate(
      { userId: user.id },
      { $set: { upiId: id, updatedAt: new Date() } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).maxTimeMS(5000);
  } catch {
    return {
      embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription("❌ | Couldn't save right now — database unavailable. Try again in a bit.")],
    };
  }
  sendPaymentLog(client, { action: "UPI ID saved", user, guild, upiId: id, ok: true });
  return {
    embeds: [new EmbedBuilder().setColor(client.color)
      .setTitle("UPI ID saved")
      .setThumbnail(client.user.displayAvatarURL())
      .setDescription(
        `Your QRs will now use:\n\n\`${id}\`\n\n` +
        `Generate one anytime with \`/payqr\` — add an amount, or leave it empty for a general QR.`
      )
      .setFooter({ text: `${client.config.botName || "Baaz ™"} • Payments`, iconURL: client.user.displayAvatarURL() })
      .setTimestamp()],
  };
}

module.exports = {
  name: "paysetup",
  aliases: ["setupupi", "setupi"],
  description: "Save your own UPI ID for personal QR codes",
  category: "Payments",
  cooldown: 5,
  allowDM: true, // servers + DMs (user-install)

  run: async (client, message, args) => {
    const upiId = args[0];
    if (!upiId) {
      const existing = await UserPayment.findOne({ userId: message.author.id }).catch(() => null);
      return message.reply({
        embeds: [new EmbedBuilder().setColor(client.color)
          .setDescription(
            existing?.upiId
              ? `Your saved UPI ID:\n\n\`${existing.upiId}\`\n\nRun \`.paysetup <new-id>\` to change it, or \`.payqr [amount]\` for a QR.`
              : `No UPI ID saved yet.\n\nRun \`.paysetup <your-upi-id>\` — e.g. \`.paysetup name@bank\`.`
          )],
      });
    }
    return message.reply(await saveUpiId(client, message.author, message.guild, upiId));
  },

  // ---------- slash path (guild + user install, guild + DM contexts) ----------
  data: new SlashCommandBuilder()
    .setName("paysetup")
    .setDescription("Save your own UPI ID for personal QR codes")
    .setContexts(
      InteractionContextType.Guild,
      InteractionContextType.BotDM,
      InteractionContextType.PrivateChannel
    )
    .setIntegrationTypes(
      ApplicationIntegrationType.GuildInstall,
      ApplicationIntegrationType.UserInstall
    )
    .addStringOption((o) => o.setName("upi_id").setDescription("Your UPI ID (e.g. name@bank)").setRequired(false).setMaxLength(100)),

  slashRun: async (client, interaction) => {
    const upiId = interaction.options.getString("upi_id");

    return executeWithInteraction(interaction, async () => {
      if (!upiId) {
        const existing = await UserPayment.findOne({ userId: interaction.user.id }).maxTimeMS(5000).catch(() => null);
        return {
          embeds: [new EmbedBuilder().setColor(client.color)
            .setDescription(
              existing?.upiId
                ? `Your saved UPI ID:\n\n\`${existing.upiId}\`\n\nChange it with \`/paysetup upi_id:<new-id>\`, or make a QR with \`/payqr\`.`
                : `No UPI ID saved yet.\n\nRun \`/paysetup upi_id:<your-upi-id>\` — e.g. \`/paysetup upi_id:name@bank\`.`
            )],
        };
      }
      return await saveUpiId(client, interaction.user, interaction.guild, upiId);
    }, { defer: true, ephemeral: true });
  },
};
