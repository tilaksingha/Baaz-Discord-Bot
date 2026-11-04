const express = require('express');
const router = express.Router();
const Payment = require('../models/payment');
const razorpayService = require('../services/razorpayService');
const paypalService = require('../services/paypalService');
const nowpaymentsService = require('../services/nowpaymentsService');
const notificationService = require('../services/notificationService');
const logger = require('../services/loggerService');
const bot = require('../bot/index');

// Razorpay Webhook
router.post('/razorpay', express.raw({ type: 'application/json' }), async (req, res) => {
  const signature = req.headers['x-razorpay-signature'];
  const payload = req.body;

  if (!razorpayService.verifyWebhookSignature(payload.toString(), signature)) {
    return res.status(400).send('Invalid signature');
  }

  const body = JSON.parse(payload);
  const event = body.event;

  if (event === 'payment.captured') {
    const { order_id, payment_id, status, amount, currency } = body.payload.payment.entity;
    const payment = await Payment.findOneAndUpdate(
      { providerOrderId: order_id },
      { status: 'success', paymentId: payment_id, completedAt: new Date() },
      { new: true }
    );

    if (payment) {
      await bot.assignRole(payment.userId);
      await notificationService.sendPaymentEvent(payment);
      logger.info(`Razorpay Payment Success for order ${order_id}`, { userId: payment.userId });
    }
  }
  res.status(200).send('Webhook Received');
});

// PayPal Webhook
router.post('/paypal', async (req, res) => {
  const body = req.body;
  const eventType = body.event_type;

  if (eventType === 'CHECKOUT.ORDER.COMPLETED') {
    const resource = body.resource;
    const payment = await Payment.findOneAndUpdate(
      { providerOrderId: resource.id },
      { status: 'success', completedAt: new Date() },
      { new: true }
    );

    if (payment) {
      await bot.assignRole(payment.userId);
      await notificationService.sendPaymentEvent(payment);
      logger.info(`PayPal Payment Success for order ${resource.id}`, { userId: payment.userId });
    }
  }
  res.status(200).send('Webhook Received');
});

// NOWPayments Webhook
router.post('/nowpayments', async (req, res) => {
  const signature = req.headers['x-nowpayments-sig'];
  const body = req.body;

  if (!nowpaymentsService.verifyIPNSignature(body, signature)) {
    return res.status(400).send('Invalid signature');
  }

  const { order_id, payment_status } = body;
  if (payment_status === 'finished') {
    const payment = await Payment.findOneAndUpdate(
      { orderId: order_id },
      { status: 'success', completedAt: new Date() },
      { new: true }
    );

    if (payment) {
      await bot.assignRole(payment.userId);
      await notificationService.sendPaymentEvent(payment);
      logger.info(`NOWPayments Payment Success for order ${order_id}`, { userId: payment.userId });
    }
  }
  res.status(200).send('Webhook Received');
});

module.exports = router;
