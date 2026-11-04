require('dotenv').config();

module.exports = {
  PORT: process.env.PORT || 3000,
  MONGODB_URI: process.env.MONGODB_URI,
  NODE_ENV: process.env.NODE_ENV || 'development',

  DISCORD: {
    TOKEN: process.env.DISCORD_BOT_TOKEN,
    CLIENT_ID: process.env.DISCORD_CLIENT_ID,
    GUILD_ID: process.env.DISCORD_GUILD_ID,
    SUCCESS_ROLE_ID: process.env.DISCORD_SUCCESS_ROLE_ID,
    LOG_WEBHOOK_URL: process.env.DISCORD_LOG_WEBHOOK_URL,
    ADMIN_CHANNEL_ID: process.env.DISCORD_ADMIN_CHANNEL_ID,
  },

  RAZORPAY: {
    KEY_ID: process.env.RAZORPAY_KEY_ID,
    KEY_SECRET: process.env.RAZORPAY_KEY_SECRET,
    WEBHOOK_SECRET: process.env.RAZORPAY_WEBHOOK_SECRET,
  },

  PAYPAL: {
    CLIENT_ID: process.env.PAYPAL_CLIENT_ID,
    CLIENT_SECRET: process.env.PAYPAL_CLIENT_SECRET,
    WEBHOOK_ID: process.env.PAYPAL_WEBHOOK_ID,
    MODE: process.env.PAYPAL_MODE || 'sandbox',
  },

  NOWPAYMENTS: {
    API_KEY: process.env.NOWPAYMENTS_API_KEY,
    IPN_SECRET: process.env.NOWPAYMENTS_IPN_SECRET,
  },

  EXTERNAL_WEBHOOK_URL: process.env.EXTERNAL_WEBHOOK_URL,
  MANUAL_UPI_ID: process.env.MANUAL_UPI_ID,
};
