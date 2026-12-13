# Easebuzz Payment Automation System

This project is a production-ready Node.js backend for managing Easebuzz payments via two Telegram bots.

## Features
- **Bot 1 (Payment Link Bot):** Allows two exactly configured authorized users to generate payment links dynamically via a conversational flow.
- **Bot 2 (Notification Bot):** Sends successful payment notifications to a configured admin group/chat for both dynamically generated payment links and static QR payments.
- **Webhook Verification:** Uses Easebuzz reverse hash verification to ensure authenticity.
- **Requery Validation:** Validates successful payments with the Easebuzz Retrieve API.
- **Idempotency:** Utilizes MongoDB to handle duplicate webhook notifications and ensure single success alerts.

## Prerequisites
- Node.js (v18+)
- NPM
- Two Telegram Bot Tokens (Create them via [@BotFather](https://t.me/BotFather))
- Easebuzz Merchant Account (`key` and `salt`)

## Installation

1. Clone or download the repository.
2. Run `npm install` to install dependencies.
3. Copy `.env.example` to `.env` and fill in the required variables.

### Environment Variables (.env)
```env
PORT=3000
MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/easebuzz_bot
EASEBUZZ_KEY=your_key
EASEBUZZ_SALT=your_salt
EASEBUZZ_WEBHOOK_URL=https://yourdomain.com/webhook/easebuzz

TELEGRAM_PAYMENT_BOT_TOKEN=bot_token_for_payment_link_generation
TELEGRAM_NOTIFICATION_BOT_TOKEN=bot_token_for_notifications

TELEGRAM_ALLOWED_CHAT_IDS=user_chat_id_1,user_chat_id_2 # Comma-separated Telegram Chat IDs for users authorized to use Bot 1 (stored as strings).
TELEGRAM_NOTIFICATION_CHAT_IDS=user_chat_id_1,user_chat_id_2 # Comma-separated Telegram Chat IDs for users authorized to receive Bot 2 notifications.
```
*Note: To get your Chat ID, you can use bots like `@userinfobot` or forward a message to `@JsonDumpBot`.*

## Running the Application

**Development (with auto-reload):**
```bash
npm run dev
```

**Production:**
```bash
npm start
```

## Easebuzz Configuration
In your Easebuzz Dashboard, you need to configure the Webhook URL (also known as SURL/FURL) to point to your live deployment:
`https://yourdomain.com/webhook/easebuzz`

**For Static QR:**
If you want notifications for static QR payments, ensure that Easebuzz is configured to send webhook notifications for ALL transactions to your webhook URL, not just API-initiated ones. Contact Easebuzz support if there isn't an option in the dashboard to enable global webhooks.

## Telegram Bot Configuration
1. Open `@BotFather` on Telegram.
2. `/newbot` to create Bot 1 (Payment Bot) and Bot 2 (Notification Bot).
3. Disable group privacy for Bot 2 if you plan to add it to a group and want it to send messages freely, or simply add it as an admin.

## Webhook URL
The backend exposes `POST /webhook/easebuzz`.
It expects `application/x-www-form-urlencoded` payloads as per Easebuzz specification.

## Production Deployment on Windows Server (IIS)
To run this Node.js app on a Windows Server using IIS:
1. Install [iisnode](https://github.com/Azure/iisnode).
2. Install URL Rewrite module for IIS.
3. Start the application using a process manager like `pm2` (recommended) or configure `iisnode` via `web.config`.
4. Set up an IIS Reverse Proxy:
   - Create a new site in IIS pointing to an empty folder.
   - Add a URL Rewrite rule to route all traffic to `http://localhost:3000`.
   - Ensure an SSL certificate is bound to the site (HTTPS is mandatory for webhooks and security).

## Testing
- **Health Check:** `GET /health` to ensure the server is running.
- **Payment Link Flow:** Start Bot 1 and click "Generate Payment Link". Provide valid amounts and numbers.
- **Static QR Notification:** Generate a payment via your existing Easebuzz static QR. A notification should arrive from Bot 2.

> **⚠️ STATIC QR STATUS: UNVERIFIED**
> If your existing Easebuzz Static QR uses the **InstaCollect** API rather than standard PG Webhooks, the webhook schema will be entirely different (`key|unique_transaction_reference|amount|status|salt`).
> **DO NOT** assume InstaCollect works out of the box with this standard PG parser. Verify the exact payload schema provided by Easebuzz for your specific QR product before relying on it in production.

## Security Notes
- Never commit `.env` to source control.
- Ensure the production environment is strictly HTTPS.
- Use a strong, updated version of Node.js.
