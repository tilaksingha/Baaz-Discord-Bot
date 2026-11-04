# Reference Source Audit — Payment OG

**Source location:** `Payment Og/` (inside BAAZ workspace)  
**Audit date:** 2026-11-03  
**Audited by:** Documentation foundation batch

---

## 1. Actual Technology Stack & Versions

| Layer | Technology | Version |
|-------|-----------|---------|
| Language | Node.js | Not specified |
| Discord library | discord.js | ^14.26.2 |
| Database | mongoose | ^9.4.1 |
| Web framework | express | ^5.2.1 |
| Logging | winston | ^3.19.0 |
| Rate limiting | express-rate-limit | ^8.3.2 |
| Security headers | helmet | ^8.1.0 |
| Payments | razorpay | ^2.9.6 |
| Payments | @paypal/checkout-server-sdk | ^1.0.3 |
| Payments | qrcode | ^1.5.4 |
| Crypto | crypto-js | ^4.2.0 |
| HTTP client | axios | ^1.14.0 |
| UUID | uuid | ^13.0.0 |
| Entry point | `index.js` | — |

---

## 2. Architecture & Design Patterns

```
Payment Og/
├── bot/
│   ├── commands/
│   │   ├── buy.js
│   │   ├── generate.js
│   │   └── index.js
│   ├── config/
│   │   └── config.js
│   ├── models/
│   │   └── payment.js
│   ├── routes/
│   │   └── webhooks.js
│   ├── services/
│   │   ├── loggerService.js
│   │   ├── notificationService.js
│   │   ├── nowpaymentsService.js
│   │   ├── paypalService.js
│   │   └── razorpayService.js
│   ├── deploy-commands.js
│   └── index.js
├── package.json
├── package-lock.json
└── README.md
```

**Patterns:**
- **Service-layer architecture** — business logic separated into services (razorpayService, paypalService, nowpaymentsService, notificationService, loggerService)
- **Webhook-based payment verification** — Razorpay, PayPal, and NOWPayments webhook endpoints with signature validation
- **Express API routes** — REST endpoints for payment webhooks
- **Mongoose models** — payment schema with automatic expiration for payment sessions
- **Discord bot + web server** — single process runs both Discord bot and Express webhook server
- **Rate limiting** — express-rate-limit on API routes
- **Security headers** — helmet for secure HTTP headers

---

## 3. Relevant Folder/File Locations

Key files for BAAZ reference:
- `bot/services/razorpayService.js` — Razorpay order creation + webhook verification
- `bot/services/paypalService.js` — PayPal order creation + capture + webhook
- `bot/services/nowpaymentsService.js` — Cryptocurrency invoice + IPN verification
- `bot/services/loggerService.js` — Winston multi-transport logging (console + JSON webhook)
- `bot/services/notificationService.js` — Discord notification on payment success
- `bot/models/payment.js` — Mongoose payment schema
- `bot/routes/webhooks.js` — Express webhook routes
- `bot/config/config.js` — Environment configuration

---

## 4. Feature Implementations Worth Studying

| Feature | Relevance to BAAZ |
|---------|-------------------|
| Multi-provider payment handling | Razorpay, PayPal, NOWPayments — if BAAZ ever adds payments |
| Transaction state management | Order creation, capture, verification, expiration |
| Webhook signature validation | Security pattern for webhook endpoints |
| Winston multi-transport logging | Console + JSON webhook logging — BAAZ uses custom loggingEngine |
| Role assignment on success | Discord role assignment after payment — potential premium pattern |
| Rate limiting + helmet | API security patterns |

---

## 5. Reusable Concepts for BAAZ

- **Service-layer separation** — BAAZ already has some service-like utils (`loggingEngine.js`, `playlistManager.js`, `verification.js`)
- **Webhook security** — signature validation pattern if BAAZ adds webhook endpoints
- **Payment session expiration** — Mongoose TTL pattern for temporary records
- **Role assignment on success** — relevant if BAAZ adds premium features
- **Multi-transport logging** — Winston pattern could inform BAAZ logging improvements

---

## 6. Compatibility Concerns

| Concern | Detail |
|---------|--------|
| No payment features in BAAZ | BAAZ has limited payment code (UPI QR only) — no Razorpay/PayPal/NOWPayments |
| Version differences | Payment OG uses discord.js ^14.26.2, mongoose ^9.4.1 — BAAZ uses discord.js ^14.12.1 (14.26.4 installed), mongoose ^8.2.1 — close but not identical |
| Express web server | Payment OG runs Express; BAAZ does not (Express is in dependencies but not confirmed used) |

---

## 7. Dependencies & Security Concerns

- Payment API keys (Razorpay, PayPal, NOWPayments) — sensitive credentials
- Webhook signature validation — critical for payment security
- Rate limiting — prevents abuse
- Helmet — secure headers

---

## 8. What Should NOT Be Copied

- Payment provider integrations (Razorpay, PayPal, NOWPayments) — BAAZ should not introduce payments without a separate decision
- Express web server architecture — BAAZ is a Discord bot, not a web service
- Payment source code — do not copy into BAAZ

---

## 9. Possible BAAZ Integration Opportunities

| Opportunity | Relevance |
|-------------|-----------|
| Premium/paid feature patterns | Role assignment on payment success — if BAAZ adds premium tiers |
| Logging service pattern | Winston multi-transport could inform BAAZ logging improvements |
| Webhook security pattern | If BAAZ adds any webhook endpoints |

---

## 10. Suggested Roadmap Candidates

- None directly — Payment OG is a reference for potential future monetization (premium_opportunities.md suggestion)
- Do not introduce payment features without separate future decision

---

## 11. Priority & Complexity

| Aspect | Rating |
|--------|--------|
| Priority for BAAZ | Low (no payment features planned) |
| Complexity to adapt | High (different domain entirely) |

---

## 12. Evidence

- README.md reviewed (53 lines)
- package.json reviewed (28 lines)
- Directory structure extracted from `file_tree.txt`
