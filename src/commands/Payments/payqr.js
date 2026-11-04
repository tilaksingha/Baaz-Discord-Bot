const {
  EmbedBuilder,
  SlashCommandBuilder,
  InteractionContextType,
  ApplicationIntegrationType,
  AttachmentBuilder,
} = require("discord.js");
const UserPayment = require("../../models/UserPayment.js");
const { buildUpiUrl, qrBuffer, parseAmount } = require("../../utils/upiQr.js");
const { sendPaymentLog } = require("../../utils/paymentLog.js");
const { executeWithInteraction } = require("../../utils/interactionHelper.js");

// QRs are generated on the CALLER's own saved UPI ID (/paysetup).
// Amount is optional — omitted amount = general QR (payer enters the amount).

function needSetupCard(client) {
  return new EmbedBuilder().setColor(client.color)
    .setTitle("No UPI ID saved yet")
    .setDescription(
      `Save yours first — it takes seconds:\n\n` +
      `\`/paysetup upi_id:name@bank\`  •  or  \`.paysetup name@bank\``
    );
}

function payPanel(client, { amount, note, upiId, upiName }) {
  const hasAmount = amount !== undefined && amount !== null;
  const upiUrl = buildUpiUrl({ upiId, name: upiName, ...(hasAmount ? { amount } : {}), note });
  return {
    embed: new EmbedBuilder()
      .setColor(client.color)
      .setTitle(hasAmount ? `Pay ₹${Number(amount).toLocaleString("en-IN")} via UPI` : "Pay via UPI — general QR")
      .setThumbnail(client.user.displayAvatarURL())
      .setDescription(
        hasAmount
          ? `Scan the QR below with **any UPI app** (GPay / PhonePe / Paytm).\n\n` +
            `**Amount** — ₹${Number(amount).toLocaleString("en-IN")}\n` +
            `**To (UPI ID)** — \`${upiId}\`` +
            (note ? `\n**Note** — ${note}` : "")
          : `Scan the QR below with **any UPI app** — you'll enter the amount there.\n\n` +
            `**To (UPI ID)** — \`${upiId}\`` +
            (note ? `\n**Note** — ${note}` : "")
      )
      .setImage("attachment://baaz-pay-qr.png")
      .setFooter({ text: `${client.config.botName || "Baaz ™"} • Payments`, iconURL: client.user.displayAvatarURL() })
      .setTimestamp(),
    upiUrl,
  };
}

async function sendQr(client, { amount, note }, ctx) {
  let saved = null;
  try {
    saved = await UserPayment.findOne({ userId: ctx.user.id }).maxTimeMS(5000);
  } catch {
    return {
      embeds: [new EmbedBuilder().setColor(client.color)
        .setDescription("❌ | Couldn't load your UPI ID — database unavailable. Try again in a bit.")],
    };
  }
  if (!saved?.upiId) {
    return { embeds: [needSetupCard(client)] };
  }
  let parsed = null;
  if (amount !== undefined && amount !== null && String(amount).trim() !== "") {
    parsed = parseAmount(amount);
    if (parsed.error) {
      sendPaymentLog(client, { action: "QR blocked — bad amount", user: ctx.user, guild: ctx.guild, upiId: saved.upiId, amount, ok: false, detail: parsed.error });
      return {
        embeds: [new EmbedBuilder().setColor(client.color).setDescription(`❌ | ${parsed.error}`)],
      };
    }
  }
  try {
    const { embed, upiUrl } = payPanel(client, {
      amount: parsed ? parsed.amount : undefined,
      note,
      upiId: saved.upiId,
      upiName: ctx.user.username,
    });
    const buf = await qrBuffer(upiUrl);
    const file = new AttachmentBuilder(buf, { name: "baaz-pay-qr.png" });
    sendPaymentLog(client, {
      action: "QR generated", user: ctx.user, guild: ctx.guild,
      upiId: saved.upiId, amount: parsed ? parsed.amount : undefined, note, ok: true,
    });
    return { embeds: [embed], files: [file] };
  } catch (err) {
    sendPaymentLog(client, { action: "QR failed", user: ctx.user, guild: ctx.guild, upiId: saved.upiId, amount, note, ok: false, detail: "QR render error" });
    return {
      embeds: [new EmbedBuilder().setColor(client.color).setDescription("❌ | Couldn't generate the QR right now. Try again in a bit.")],
    };
  }
}

module.exports = {
  name: "payqr",
  aliases: ["qr", "pay"],
  description: "Generate a UPI QR on your saved UPI ID (amount optional)",
  category: "Payments",
  cooldown: 5,
  allowDM: true, // servers + DMs (user-install)

  run: async (client, message, args) => {
    const amount = args[0];
    const note = args.slice(1).join(" ") || "";
    const payload = await sendQr(client, { amount, note }, { user: message.author, guild: message.guild });
    return message.reply(payload);
  },

  // ---------- slash path (guild + user install, guild + DM contexts) ----------
  data: new SlashCommandBuilder()
    .setName("payqr")
    .setDescription("Generate a UPI QR on your saved UPI ID — amount optional (works in DMs too)")
    .setContexts(
      InteractionContextType.Guild,
      InteractionContextType.BotDM,
      InteractionContextType.PrivateChannel
    )
    .setIntegrationTypes(
      ApplicationIntegrationType.GuildInstall,
      ApplicationIntegrationType.UserInstall
    )
    .addNumberOption((o) => o.setName("amount").setDescription("Amount in INR — leave empty for a general QR").setRequired(false).setMinValue(1).setMaxValue(100000))
    .addStringOption((o) => o.setName("note").setDescription("Payment note (optional)").setMaxLength(80)),

  slashRun: async (client, interaction) => {
    const amount = interaction.options.getNumber("amount");
    const note = interaction.options.getString("note") || "";

    return executeWithInteraction(interaction, async () => {
      return await sendQr(client, { amount, note }, { user: interaction.user, guild: interaction.guild });
    }, { defer: true });
  },
};
