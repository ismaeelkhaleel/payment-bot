const { paymentBot } = require('../services/telegram/telegramService');
const config = require('../config');
const { createEasyCollectLink } = require('../services/easebuzz/easebuzzClient');
const dbTransactions = require('../db/transactions');
const crypto = require('crypto');

// State management for conversational bot
const userStates = {};

const isAdmin = (msg) => {
  if (!config.telegram.allowedChatIds || config.telegram.allowedChatIds.length === 0) return false;
  return config.telegram.allowedChatIds.includes(String(msg.chat.id));
};

const validateAmount = (amount) => {
  const num = parseFloat(amount);
  return !isNaN(num) && num > 0;
};

const validateMobile = (mobile) => {
  return /^[6-9]\d{9}$/.test(mobile.trim());
};

// NOTE: Easebuzz's EasyCollect create API strictly validates phone as a
// plain 10-digit number and REJECTS a +91-prefixed value with
// "phone validation failed". So we must send it plain, not with country code.

const getMainMenuKeyboard = () => ({
  keyboard: [['Start Payment']],
  resize_keyboard: true,
  one_time_keyboard: false
});

if (paymentBot) {
  paymentBot.onText(/\/start(?:@\w+)?/, async (msg) => {
    const chatId = String(msg.chat.id);

    console.log(`[PaymentBot] /start received from chatId: ${chatId}`);

    if (!isAdmin(msg)) {
      console.log(`[PaymentBot] Access denied for chatId: ${chatId}`);
      try {
        await paymentBot.sendMessage(chatId, '❌ You are not authorized to use this bot.');
      } catch (error) {
        console.error(`[PaymentBot] Failed to send access denied message:`, error);
      }
      return;
    }

    try {
      console.log(`[PaymentBot] Sending welcome message and Start Payment keyboard to ${chatId}`);
      const result = await paymentBot.sendMessage(
        chatId,
        '👋 Welcome to Payment Automation Bot\n\nClick below to create a payment link.',
        {
          reply_markup: {
            keyboard: [['Start Payment']],
            resize_keyboard: true,
            one_time_keyboard: false
          }
        }
      );

      console.log(`[PaymentBot] Welcome message sent successfully to ${chatId}, message_id: ${result.message_id}`);
    } catch (error) {
      console.error(`[PaymentBot] FAILED to send /start response with keyboard. Full error:`, error);
    }
  });

  paymentBot.on('message', async (msg) => {
    if (!isAdmin(msg)) return;

    const chatId = String(msg.chat.id);
    const text = msg.text || '';

    // Ignore start command here so it doesn't interfere
    if (text.startsWith('/start')) return;

    console.log(`[PaymentBot] Message received from ${chatId}: "${text}"`);

    if (text === '/cancel' || text.toLowerCase() === 'cancel') {
      console.log(`[PaymentBot] /cancel triggered by ${chatId}`);
      if (userStates[chatId]) {
        delete userStates[chatId];
        await paymentBot.sendMessage(chatId, 'Conversation cancelled. You can start again.', {
          reply_markup: getMainMenuKeyboard()
        });
      } else {
        await paymentBot.sendMessage(chatId, 'No active conversation to cancel.');
      }
      return;
    }

    if (text === 'Start Payment') {
      console.log(`[PaymentBot] Starting new payment flow for ${chatId}`);
      userStates[chatId] = { step: 'name' };
      await paymentBot.sendMessage(chatId, 'Please enter customer name:', {
        reply_markup: { remove_keyboard: true }
      });
      return;
    }

    const state = userStates[chatId];
    if (!state) return; // Not in a flow

    console.log(`[PaymentBot] Current flow step for ${chatId} is '${state.step}'`);

    if (state.step === 'name') {
      if (text.trim().length < 2) {
        console.log(`[PaymentBot] Name validation failed for ${chatId}`);
        await paymentBot.sendMessage(chatId, 'Invalid name. Please enter customer name:');
        return;
      }
      state.name = text.trim();
      state.step = 'mobile';
      console.log(`[PaymentBot] Name accepted. Moving to mobile step for ${chatId}`);
      await paymentBot.sendMessage(chatId, 'Please enter mobile number:');
      return;
    }

    if (state.step === 'mobile') {
      if (!validateMobile(text)) {
        console.log(`[PaymentBot] Mobile validation failed for ${chatId}`);
        await paymentBot.sendMessage(chatId, 'Invalid mobile number. Please enter mobile number:');
        return;
      }
      state.mobile = text.trim();
      state.step = 'amount';
      console.log(`[PaymentBot] Mobile accepted. Moving to amount step for ${chatId}`);
      await paymentBot.sendMessage(chatId, 'Please enter amount:');
      return;
    }

    if (state.step === 'amount') {
      if (!validateAmount(text)) {
        console.log(`[PaymentBot] Amount validation failed for ${chatId}`);
        await paymentBot.sendMessage(chatId, 'Invalid amount. Please enter amount:');
        return;
      }
      state.amount = parseFloat(text).toFixed(2);
      state.step = 'reason';
      console.log(`[PaymentBot] Amount accepted. Moving to reason step for ${chatId}`);
      await paymentBot.sendMessage(chatId, 'Please enter reason for payment:');
      return;
    }

    if (state.step === 'reason') {
      if (text.trim().length === 0) {
        console.log(`[PaymentBot] Reason validation failed for ${chatId}`);
        await paymentBot.sendMessage(chatId, 'Reason cannot be empty. Please enter reason for payment:');
        return;
      }
      state.reason = text.trim();

      console.log(`[PaymentBot] Form complete for ${chatId}. Initiating EasyCollect Link creation...`);
      await paymentBot.sendMessage(chatId, 'Generating payment link, please wait...');

      try {
        const txnid = 'TXN' + crypto.randomBytes(8).toString('hex');
        console.log(`[PaymentBot] Generated internal txn id: ${txnid}`);

        const txnData = {
          merchant_txn: txnid,
          amount: state.amount,
          message: state.reason,
          name: state.name,
          phone: state.mobile // Easebuzz API requires plain 10-digit, no country code
        };

        console.log(`[PaymentBot] Saving transaction ${txnid} to database`);
        await dbTransactions.createTransaction({
          internal_txn_id: txnid,
          amount: state.amount,
          customer_name: state.name,
          customer_mobile: state.mobile, // keep DB record as plain 10-digit
          reason: state.reason,
          source: 'Payment Link'
        });

        console.log(`[PaymentBot] Calling Easebuzz API for txnid: ${txnid}`);
        const result = await createEasyCollectLink(txnData);
        console.log(`[PaymentBot] Easebuzz API responded with success=${result.success} for txnid: ${txnid}`);

        if (result.success) {
          const message = `Payment Link Created\n\n` +
            `Customer: ${state.name}\n` +
            `Mobile: ${state.mobile}\n` +
            `Amount: ₹${state.amount}\n` +
            `Reason: ${state.reason}\n`+
            `Link: ${result.paymentUrl}`;

          await paymentBot.sendMessage(chatId, message, {
            reply_markup: getMainMenuKeyboard()
          });
        } else {
          console.warn(`[PaymentBot] Easebuzz link generation failed for txnid: ${txnid}`);
          await paymentBot.sendMessage(chatId, `Failed to generate link. Please check your inputs or try again later.`, {
            reply_markup: getMainMenuKeyboard()
          });
        }
      } catch (error) {
        console.error('[PaymentBot] Error generating link:', error);
        await paymentBot.sendMessage(chatId, 'An error occurred while generating the link. Please try again.', {
          reply_markup: getMainMenuKeyboard()
        });
      } finally {
        console.log(`[PaymentBot] Clearing state for ${chatId}`);
        delete userStates[chatId];
      }
    }
  });
}