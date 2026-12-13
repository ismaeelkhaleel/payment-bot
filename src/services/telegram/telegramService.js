const TelegramBot = require('node-telegram-bot-api');
const config = require('../../config');

let paymentBot = null;
let notificationBot = null;

if (config.telegram.paymentBotToken) {
  paymentBot = new TelegramBot(config.telegram.paymentBotToken, { polling: true });
  console.log('[PaymentBot] Bot initialized successfully');
} else {
  console.warn('[PaymentBot] WARNING: TELEGRAM_PAYMENT_BOT_TOKEN is missing.');
}

if (config.telegram.notificationBotToken) {
  notificationBot = new TelegramBot(config.telegram.notificationBotToken, { polling: false }); // No polling needed, it only sends messages
  console.log('[NotificationBot] Bot initialized successfully (Send-Only Mode)');
} else {
  console.warn('[NotificationBot] WARNING: TELEGRAM_NOTIFICATION_BOT_TOKEN is missing. Notification bot not initialized.');
}

const sendNotification = async (message) => {
  console.log(`[TelegramService] Attempting to send notification`);
  if (notificationBot && config.telegram.notificationChatIds && config.telegram.notificationChatIds.length > 0) {
    const chatIds = config.telegram.notificationChatIds;
    console.log(`[TelegramService] Dispatching to ${chatIds.length} recipients...`);
    const deliveryPromises = chatIds.map(chatId => 
      notificationBot.sendMessage(chatId, message, { parse_mode: 'HTML' })
    );

    const results = await Promise.allSettled(deliveryPromises);
    
    // Check if ALL deliveries failed
    const allFailed = results.every(result => result.status === 'rejected');
    
    if (allFailed) {
      console.error('[TelegramService] Error sending Telegram notification: All delivery attempts failed.');
      throw new Error('Telegram delivery failed to all recipients'); // Re-throw to release claim
    } else {
      // Log individual failures if some succeeded
      let successCount = 0;
      results.forEach((result, index) => {
        if (result.status === 'rejected') {
          console.error(`[TelegramService] Error sending Telegram notification to ${chatIds[index]}:`, result.reason.message || result.reason);
        } else {
          successCount++;
        }
      });
      console.log(`[TelegramService] Notifications dispatched successfully to ${successCount} recipients.`);
    }
  } else {
    console.warn('[TelegramService] Notification bot or notification chat IDs not configured. Skipping notification.');
    throw new Error('Telegram not configured');
  }
};

module.exports = {
  paymentBot,
  notificationBot,
  sendNotification
};
