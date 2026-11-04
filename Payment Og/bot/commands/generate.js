const { EmbedBuilder, AttachmentBuilder } = require('discord.js');
const QRCode = require('qrcode');
const config = require('../../config/config');

module.exports = async (interaction) => {
  const amount = interaction.options.getNumber('amount');
  const currency = interaction.options.getString('currency') || 'INR';
  const upiId = config.MANUAL_UPI_ID;

  if (!upiId) {
    return interaction.reply({ content: 'Manual UPI ID not configured in .env!', ephemeral: true });
  }

  const upiUrl = `upi://pay?pa=${upiId}&pn=Payment&am=${amount}&cu=${currency}&tn=Manual_Payment`;
  
  try {
    const qrBuffer = await QRCode.toBuffer(upiUrl);
    const attachment = new AttachmentBuilder(qrBuffer, { name: 'qr.png' });

    const embed = new EmbedBuilder()
      .setTitle('Payment QR Code')
      .setDescription(`Scan the QR code below to pay **${amount} ${currency}**\nUPI ID: \`${upiId}\``)
      .setImage('attachment://qr.png')
      .setColor(0x00FF00);

    await interaction.reply({ embeds: [embed], files: [attachment] });
  } catch (error) {
    console.error('QR Generation Error:', error);
    await interaction.reply({ content: 'Failed to generate QR code.', ephemeral: true });
  }
};
