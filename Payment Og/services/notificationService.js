const axios = require('axios');
const config = require('../config/config');

class NotificationService {
  constructor() {
    this.externalWebhookUrl = config.EXTERNAL_WEBHOOK_URL;
  }

  async sendPaymentEvent(eventData) {
    if (!this.externalWebhookUrl) return;
    try {
      const payload = {
        event_time: new Date(),
        userId: eventData.userId,
        paymentId: eventData.paymentId,
        amount: eventData.amount,
        currency: eventData.currency,
        method: eventData.method,
        status: eventData.status,
        metadata: eventData.metadata || {}
      };

      await axios.post(this.externalWebhookUrl, payload, {
        headers: { 'Content-Type': 'application/json' },
      });
      console.log('Payment notification sent successfully to external URL');
    } catch (error) {
      console.error('Failed to notify external webhook:', error.message);
    }
  }
}

module.exports = new NotificationService();
