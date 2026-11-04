const axios = require('axios');
const crypto = require('crypto');
const config = require('../config/config');

class NOWPaymentsService {
  constructor() {
    this.apiKey = config.NOWPAYMENTS.API_KEY;
    this.ipnSecret = config.NOWPAYMENTS.IPN_SECRET;
    this.baseUrl = 'https://api.nowpayments.io/v1';
  }

  async createInvoice(amount, currency = 'USD', orderId) {
    try {
      const response = await axios.post(`${this.baseUrl}/invoice`, {
        price_amount: amount,
        price_currency: currency,
        pay_currency: 'ltc', // Fixed to Litecoin
        order_id: orderId,
        ipn_callback_url: config.EXTERNAL_WEBHOOK_URL + '/webhooks/nowpayments', // Assumed external webhook handle
      }, {
        headers: { 'x-api-key': this.apiKey },
      });
      return { id: response.data.id, invoiceUrl: response.data.invoice_url };
    } catch (error) {
      console.error('NOWPayments Create Invoice Error:', error.response?.data || error.message);
      throw new Error('Failed to create NOWPayments invoice');
    }
  }

  verifyIPNSignature(data, signature) {
    try {
      const hmac = crypto.createHmac('sha512', this.ipnSecret);
      // Ensure data keys are sorted as per NOWPayments docs for signature check
      const sortedPayload = JSON.stringify(data, Object.keys(data).sort());
      hmac.update(sortedPayload);
      const expected = hmac.digest('hex');
      return expected === signature;
    } catch (error) {
      console.warn('NOWPayments IPN signature check failed:', error);
      return false;
    }
  }
}

module.exports = new NOWPaymentsService();
