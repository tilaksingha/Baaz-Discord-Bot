const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, AttachmentBuilder } = require('discord.js');
const { v4: uuidv4 } = require('uuid');
const QRCode = require('qrcode');
const Payment = require('../../models/payment');
const razorpayService = require('../../services/razorpayService');
const paypalService = require('../../services/paypalService');
const nowpaymentsService = require('../../services/nowpaymentsService');
const logger = require('../../services/loggerService');
const config = require('../../config/config');

module.exports = async (interaction) => {
  const userId = interaction.user.id;
  const orderId = uuidv4();
  const amount = 10; // Default example amount (e.g., $10 or ₹10 depending on context)
  const currency = 'USD'; // For PayPal, NOWPayments (converted internally or assumed USD)
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

  const embed = new EmbedBuilder()
    .setTitle('Select Payment Method')
    .setDescription(`Order ID: \`${orderId}\`\nAmount: \`${amount} ${currency}\``)
    .setColor(0x00AEFF)
    .setTimestamp();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`pay_razorpay_${orderId}`).setLabel('UPI (Razorpay)').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`pay_paypal_${orderId}`).setLabel('PayPal').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`pay_nowpayments_${orderId}`).setLabel('Crypto (LTC)').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId(`pay_manual_${orderId}`).setLabel('Manual / QR').setStyle(ButtonStyle.Secondary)
  );

  await interaction.reply({ embeds: [embed], components: [row], ephemeral: true });

  const filter = (i) => i.user.id === userId && i.customId.includes(orderId);
  const collector = interaction.channel.createMessageComponentCollector({ filter, time: 60000 });

  collector.on('collect', async (i) => {
    const method = i.customId.split('_')[1];
    await i.deferUpdate();

    try {
      let result;
      let finalMethod = method;

      if (method === 'razorpay') {
        result = await razorpayService.createOrder(amount * 80, 'INR', orderId); // Convert example USD amount to INR for Razorpay
        finalMethod = 'razorpay';
      } else if (method === 'paypal') {
        result = await paypalService.createOrder(amount, 'USD', orderId);
        finalMethod = 'paypal';
      } else if (method === 'nowpayments') {
        result = await nowpaymentsService.createInvoice(amount, 'USD', orderId);
        finalMethod = 'nowpayments';
      } else if (method === 'manual') {
        finalMethod = 'manual';
      }

      const paymentDoc = await Payment.create({
        orderId,
        userId,
        amount,
        currency,
        method: finalMethod,
        providerOrderId: result?.id || null,
        invoiceUrl: result?.invoiceUrl || result?.approvalUrl || '',
        expiresAt,
        status: finalMethod === 'manual' ? 'review' : 'pending'
      });

      if (finalMethod === 'manual') {
        let qrAttachment = null;
        let qrText = `Order ID: \`${orderId}\`\nPlease send the payment via UPI/Bank/Crypto and upload the proof here.`;

        if (config.MANUAL_UPI_ID) {
          const upiUrl = `upi://pay?pa=${config.MANUAL_UPI_ID}&pn=Payment&am=${amount * 80}&cu=INR&tn=Order_${orderId}`;
          const qrBuffer = await QRCode.toBuffer(upiUrl);
          qrAttachment = new AttachmentBuilder(qrBuffer, { name: 'payment-qr.png' });
          qrText = `Order ID: \`${orderId}\`\nScan the QR code below to pay via UPI (INR)\nThen upload the screenshot here.`;
        }

        const manualEmbed = new EmbedBuilder()
          .setTitle('Manual Payment Instructions')
          .setDescription(qrText)
          .addFields({ name: 'Amount', value: config.MANUAL_UPI_ID ? `₹${amount * 80}` : `${amount} USD` })
          .setColor(0xFFFF00);
        
        if (qrAttachment) {
          manualEmbed.setImage('attachment://payment-qr.png');
        }

        await interaction.editReply({ 
          embeds: [manualEmbed], 
          files: qrAttachment ? [qrAttachment] : [],
          components: [] 
        });

        const proofFilter = (msg) => msg.author.id === userId && (msg.attachments.size > 0 || msg.content.length > 5);
        const proofCollector = interaction.channel.createMessageCollector({ proofFilter, max: 1, time: 300000 });

        proofCollector.on('collect', async (msg) => {
          const proofUrl = msg.attachments.first()?.url || msg.content;
          paymentDoc.proof = proofUrl;
          paymentDoc.status = 'review';
          await paymentDoc.save();

          await msg.reply('Proof received! An admin will verify your payment shortly.');

          // Notify Admin
          const { DISCORD } = require('../../config/config');
          const adminChannel = interaction.client.channels.cache.get(DISCORD.ADMIN_CHANNEL_ID);
          if (adminChannel) {
            const adminEmbed = new EmbedBuilder()
              .setTitle('New Manual Payment Review')
              .setDescription(`User: <@${userId}>\nAmount: ${amount} ${currency}\nOrder: ${orderId}\nMethod: MANUAL`)
              .setImage(msg.attachments.size > 0 ? proofUrl : null)
              .addFields({ name: 'Proof', value: msg.attachments.size > 0 ? 'Image Attached' : `Message: ${msg.content}` })
              .setColor(0xFF8C00);

            const adminRow = new ActionRowBuilder().addComponents(
              new ButtonBuilder().setCustomId(`approve_manual_${orderId}`).setLabel('Approve').setStyle(ButtonStyle.Success),
              new ButtonBuilder().setCustomId(`reject_manual_${orderId}`).setLabel('Reject').setStyle(ButtonStyle.Danger)
            );

            await adminChannel.send({ embeds: [adminEmbed], components: [adminRow] });
          }
        });
        return;
      }

      const paymentEmbed = new EmbedBuilder()
        .setTitle('Payment Session Created')
        .setDescription(`Method: **${method.toUpperCase()}**\nOrder ID: \`${orderId}\`\n\nPlease use the link below to complete your payment.`)
        .addFields({ name: 'Payment Link', value: result.invoiceUrl || result.approvalUrl || 'N/A' })
        .setColor(0x00FF00);

      const linkRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setLabel('Pay Now').setURL(result.invoiceUrl || result.approvalUrl || 'https://example.com').setStyle(ButtonStyle.Link)
      );

      await interaction.editReply({ embeds: [paymentEmbed], components: [linkRow] });
      logger.info(`Started payment for ${userId} with method ${method} - Order: ${orderId}`);
    } catch (error) {
      await interaction.editReply({ content: 'Error creating payment session. Please try again later.', components: [] });
      logger.error('Payment Session Creation Error:', { error: error.message, userId, orderId });
    }
  });
};
