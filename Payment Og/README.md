# Complete Payment System with Discord Integration

This is a modular, production-ready Node.js payment system supporting multiple methods (UPI, PayPal, Crypto) integrated with a Discord bot.

## Features
- **Razorpay**: UPI and card payments (Order creation + Webhook verification).
- **PayPal**: Order creation + Capture + Webhook handling.
- **NOWPayments**: Cryptocurrency (Litecoin default) with Invoice creation and IPN verification.
- **Discord Bot (v14)**: Slash commands, role assignment on success, and real-time logging via webhooks.
- **Security**: Rate limiting, Helmet (secure headers), signature validation for webhooks.
- **Database**: MongoDB/Mongoose with automatic expiration for payment sessions.
- **Logging**: Winston with multi-transport support (Console, JSON Webhook).

## Prerequisites
- Node.js v16+
- MongoDB instance (local or Cloud)
- Developer accounts for Razorpay, PayPal, and NOWPayments.
- Discord Bot application with `GuildMembers` and `GuildMessages` intents.

## Setup Instructions

1.  **Clone the repository.**
2.  **Install dependencies:**
    ```bash
    npm install
    ```
3.  **Configure environment variables:**
    -   Copy `.env.template` to `.env`.
    -   Fill in your API keys, Discord tokens, and URLs.
4.  **Deploy Slash Commands:**
    ```bash
    node deploy-commands.js
    ```
5.  **Start the server:**
    ```bash
    node index.js
    ```

## Webhook URLs
- Razorpay: `YOUR_URL/webhooks/razorpay`
- PayPal: `YOUR_URL/webhooks/paypal`
- NOWPayments: `YOUR_URL/webhooks/nowpayments`

## Modular Structure
- `bot/`: Discord bot logic and commands.
- `models/`: Mongoose schemas.
- `routes/`: Express API endpoints (Webhooks).
- `services/`: Business logic for different payment providers and logging.
- `config/`: Environment configuration.
- `utils/`: Common utilities (helpers).

## Security Note
For production, always use HTTPS to ensure webhook data and payment credentials are encrypted in transit. Verify webhook signatures for all providers as implemented in this system.
