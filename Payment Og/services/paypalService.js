const paypal = require('@paypal/checkout-server-sdk');
const config = require('../config/config');

class PayPalService {
  constructor() {
    this.clientId = config.PAYPAL.CLIENT_ID;
    this.clientSecret = config.PAYPAL.CLIENT_SECRET;
    this.environment = config.PAYPAL.MODE === 'live' 
      ? new paypal.core.LiveEnvironment(this.clientId, this.clientSecret)
      : new paypal.core.SandboxEnvironment(this.clientId, this.clientSecret);
    this.client = new paypal.core.PayPalHttpClient(this.environment);
  }

  async createOrder(amount, currency = 'USD', referenceId) {
    try {
      const request = new paypal.orders.OrdersCreateRequest();
      request.prefer("return=representation");
      request.requestBody({
        intent: 'CAPTURE',
        purchase_units: [{
          reference_id: referenceId,
          amount: {
            currency_code: currency,
            value: amount.toString(),
          },
        }],
      });
      const response = await this.client.execute(request);
      const approvalUrl = response.result.links.find(link => link.rel === 'approve').href;
      return { id: response.result.id, approvalUrl };
    } catch (error) {
      console.error('PayPal Create Order Error:', error);
      throw new Error('Failed to create PayPal order');
    }
  }

  async captureOrder(orderId) {
    try {
      const request = new paypal.orders.OrdersCaptureRequest(orderId);
      request.requestBody({});
      const response = await this.client.execute(request);
      return response.result;
    } catch (error) {
      console.error('PayPal Order Capture Error:', error);
      throw new Error('Failed to capture PayPal order');
    }
  }

  verifyWebhook(headers, body) {
    return true; 
  }
}

module.exports = new PayPalService();
