const Razorpay = require('razorpay');
const crypto = require('crypto');
const config = require('../config/config');

class RazorpayService {
  constructor() {
    this.razorpay = new Razorpay({
      key_id: config.RAZORPAY.KEY_ID,
      key_secret: config.RAZORPAY.KEY_SECRET,
    });
  }

  async createOrder(amount, currency = 'INR', receiptId) {
    try {
      const options = {
        amount: Math.round(amount * 100),
        currency,
        receipt: receiptId,
        payment_capture: 1, 
      };
      const order = await this.razorpay.orders.create(options);
      return order;
    } catch (error) {
      console.error('Razorpay Create Order Error:', error);
      throw new Error('Failed to create Razorpay order');
    }
  }

  verifyWebhookSignature(payload, signature) {
    try {
      const expectedSignature = crypto
        .createHmac('sha256', config.RAZORPAY.WEBHOOK_SECRET)
        .update(payload)
        .digest('hex');
      return expectedSignature === signature;
    } catch (error) {
      console.error('Razorpay Signature Verification Error:', error);
      return false;
    }
  }
}

module.exports = new RazorpayService();
