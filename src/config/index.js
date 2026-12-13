require('dotenv').config();

const requiredEnvVars = [
  'PORT',
  'MONGODB_URI',
  'EASEBUZZ_KEY',
  'EASEBUZZ_SALT',
  'EASEBUZZ_ENV',
  'TELEGRAM_PAYMENT_BOT_TOKEN',
  'TELEGRAM_NOTIFICATION_BOT_TOKEN',
  'TELEGRAM_ALLOWED_CHAT_IDS',
  'TELEGRAM_NOTIFICATION_CHAT_IDS',
  'EASEBUZZ_WEBHOOK_URL'
];

const missingVars = requiredEnvVars.filter((varName) => !process.env[varName] || process.env[varName].trim() === '');

if (missingVars.length > 0) {
  console.error('Missing required environment variables:');
  missingVars.forEach((varName) => console.error(`- ${varName}`));
  process.exit(1);
}

const parseChatIds = (envString) => {
  if (!envString) return [];
  const ids = envString.split(',').map(id => id.trim()).filter(id => id !== '');
  return [...new Set(ids)]; // Remove duplicates
};

const allowedChatIds = parseChatIds(process.env.TELEGRAM_ALLOWED_CHAT_IDS);
const notificationChatIds = parseChatIds(process.env.TELEGRAM_NOTIFICATION_CHAT_IDS);

if (allowedChatIds.length === 0 || notificationChatIds.length === 0) {
  console.error('TELEGRAM_ALLOWED_CHAT_IDS or TELEGRAM_NOTIFICATION_CHAT_IDS must contain at least one valid Chat ID.');
  process.exit(1);
}

console.log("--- Raw value check ---");
console.log("KEY  :", JSON.stringify( process.env.EASEBUZZ_KEY), "| length:", process.env.EASEBUZZ_KEY.length);
console.log("SALT :", JSON.stringify(process.env.EASEBUZZ_SALT), "| length:", process.env.EASEBUZZ_SALT.length);
console.log("");


const config = {
  port: process.env.PORT || 3000,
  mongodb: {
    uri: process.env.MONGODB_URI
  },
  easebuzz: {
    key: process.env.EASEBUZZ_KEY,
    salt: process.env.EASEBUZZ_SALT,
    env: process.env.EASEBUZZ_ENV || 'test',
    baseUrl: process.env.EASEBUZZ_ENV === 'prod' ? 'https://pay.easebuzz.in' : 'https://testpay.easebuzz.in',
    dashboardUrl: 'https://dashboard.easebuzz.in',
    surl: process.env.EASEBUZZ_WEBHOOK_URL,
    furl: process.env.EASEBUZZ_WEBHOOK_URL
  },
  
  telegram: {
    paymentBotToken: process.env.TELEGRAM_PAYMENT_BOT_TOKEN,
    notificationBotToken: process.env.TELEGRAM_NOTIFICATION_BOT_TOKEN,
    allowedChatIds: allowedChatIds,
    notificationChatIds: notificationChatIds
  }
};

module.exports = config;
