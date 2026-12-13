const express = require('express');
const router = express.Router();
const { verifyResponseHash } = require('../services/easebuzz/easebuzzHash');
const { retrieveTransaction } = require('../services/easebuzz/easebuzzClient');
const dbTransactions = require('../db/transactions');
const { sendNotification } = require('../services/telegram/telegramService');

router.post('/easebuzz', async (req, res) => {
  console.log('\n[Webhook] Received POST request at /webhook/easebuzz');
  try {
    const payload = req.body;
    console.log('[Webhook] RAW req.body from Easebuzz:', JSON.stringify(payload, null, 2));
    
    // --- InstaCollect Flow ---
    if (payload.event === 'TRANSACTION_CREDIT' && payload.data) {
      console.log('[Webhook] Identified as InstaCollect (Static QR) Webhook');
      const { data } = payload;
      
      // TODO: Implement Authorization signature verification for InstaCollect
      // The current codebase's easebuzzHash.js does not have logic for InstaCollect's 'Authorization' header.
      // We are temporarily bypassing this check to allow the webhook to function, 
      // but this is a SECURITY GAP that must be fixed before going live.
      console.warn('[Webhook] WARNING: InstaCollect Authorization signature verification is NOT yet implemented. Trusting payload blindly.');
      
      const txnid = data.unique_transaction_reference || data.id;
      const easebuzzTxnId = data.id;
      
      // Check Database Idempotency
      let txn = await dbTransactions.getTransactionByInternalId(txnid);
      
      if (!txn) {
        console.log(`[Webhook] InstaCollect Txn not found in DB. Creating record for txnid: ${txnid}`);
        await dbTransactions.createTransaction({
          internal_txn_id: txnid,
          amount: data.amount,
          customer_name: data.remitter_full_name || 'N/A',
          customer_mobile: data.remitter_phone_number || 'N/A',
          source: 'InstaCollect QR',
          status: 'success'
        });
        txn = await dbTransactions.getTransactionByInternalId(txnid);
      } else {
         await dbTransactions.updateTransactionStatus(txnid, 'success', easebuzzTxnId);
      }
      
      if (txn && txn.notification_sent === 1) {
        console.log(`[Webhook] Idempotency catch: Transaction ${txnid} already processed successfully. Ignoring.`);
        return res.status(200).send('OK');
      }

      console.log(`[Webhook] Claiming notification lock for txnid: ${txnid}`);
      const rowsAffected = await dbTransactions.claimNotification(txnid);
      
      if (rowsAffected === 1) {
        console.log(`[Webhook] Lock claimed successfully. Formatting message.`);
        const txnDate = data.transaction_date ? new Date(data.transaction_date) : new Date();
        const currentTime = txnDate.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

        const message = `<b>Payment Successful (QR Code)</b>\n\n` +
                        `<b>Customer:</b> ${data.remitter_full_name || 'N/A'}\n` +
                        `<b>Mobile:</b> ${data.remitter_phone_number || 'N/A'}\n` +
                        `<b>Amount:</b> ₹${data.amount}\n` +
                        `<b>Mode:</b> ${data.payment_mode || 'UPI'}\n` +
                        `<b>Time:</b> ${currentTime}\n` +
                        `<b>Status:</b> Success\n` +
                        `<b>Reference:</b> ${data.unique_transaction_reference || 'N/A'}`;
        
        console.log(`[Webhook] Final formatted message:\n${message}`);
        
        try {
          await sendNotification(message);
        } catch (err) {
          console.error('Telegram notification failed, releasing claim:', err);
          await dbTransactions.releaseNotification(txnid);
        }
      }

      return res.status(200).send('OK');
    }

    // --- Payment Gateway Flow ---
    console.log('[Webhook] Identified as Payment Gateway Webhook');
    const data = payload;
    
    // 1. Verify Hash
    if (!data || !data.hash) {
      console.log('[Webhook] Rejecting request: Invalid payload or missing hash');
      return res.status(400).send('Invalid payload or missing hash');
    }

    console.log(`[Webhook] Verifying hash for txnid: ${data.txnid}`);
    const isValidHash = verifyResponseHash(data, data.hash);
    if (!isValidHash) {
      console.warn('[Webhook] Hash mismatch for txnid:', data.txnid);
      return res.status(400).send('Hash mismatch');
    }
    console.log('[Webhook] Hash verified successfully');

    const txnid = data.txnid;
    const easebuzzTxnId = data.easepayid; // Easebuzz's internal reference ID
    const status = data.status;
    
    console.log(`[Webhook] Processing txnid: ${txnid}, EasebuzzRef: ${easebuzzTxnId}, ReceivedStatus: ${status}`);

    // 2. Check Database Idempotency
    let txn = await dbTransactions.getTransactionByInternalId(txnid);

    let isExternalUnverified = false;
    if (!txn) {
      console.log(`[Webhook] Transaction not found in DB. Creating UNVERIFIED / External Source record for txnid: ${txnid}`);
      
      const safeLogData = { ...data };
      delete safeLogData.hash;
      delete safeLogData.key;
      delete safeLogData.salt;
      console.log(`[Webhook] Unverified payload data:`, JSON.stringify(safeLogData, null, 2));

      isExternalUnverified = true;
      // UNVERIFIED: We do not assume this is a Static QR because the exact product and webhook schema is unverified.
      await dbTransactions.createTransaction({
        internal_txn_id: txnid,
        amount: data.amount,
        customer_name: data.firstname,
        customer_mobile: data.phone,
        source: 'UNVERIFIED / External Source',
        status: 'pending'
      });
      txn = await dbTransactions.getTransactionByInternalId(txnid);
    }

    if (txn.status === 'success' && txn.notification_sent === 1) {
      console.log(`[Webhook] Idempotency catch: Transaction ${txnid} already processed successfully. Ignoring.`);
      return res.status(200).send('OK');
    }

    // 3. Requery API to verify final status securely
    if (status === 'success') {
      console.log(`[Webhook] Initiating Easebuzz Requery for txnid: ${txnid}`);
      const retrieveResult = await retrieveTransaction(txnid);
      
      const retrieveTxn = Array.isArray(retrieveResult.data)
        ? retrieveResult.data.find(item => item && item.txnid === txnid)
        : null;

      let finalStatus = 'failed';
      if (
        retrieveResult.success &&
        retrieveTxn &&
        retrieveTxn.status === 'success'
      ) {
        finalStatus = 'success';
      }
      
      console.log(`[Webhook] Requery finished. Final Status: ${finalStatus}`);
      await dbTransactions.updateTransactionStatus(txnid, finalStatus, easebuzzTxnId);

      // 4. Send Notification if it's a new success
      if (finalStatus === 'success') {
        console.log(`[Webhook] Claiming notification lock for txnid: ${txnid}`);
        const rowsAffected = await dbTransactions.claimNotification(txnid);
        
        if (rowsAffected === 1) {
          console.log(`[Webhook] Lock claimed successfully. Formatting message.`);
          let message = '';
          const currentTime = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

          const customerMobile = txn.customer_mobile || data.phone || (retrieveTxn ? retrieveTxn.phone : '') || 'N/A';
          const customerName = txn.customer_name || data.firstname || (retrieveTxn ? retrieveTxn.firstname : '') || 'N/A';
          const txnIdToDisplay = easebuzzTxnId || txnid || 'N/A';

          message = `<b>Payment Successful (Via Link)</b>\n\n` +
                    `<b>Customer:</b> ${customerName}\n` +
                    `<b>Mobile:</b> ${customerMobile}\n` +
                    `<b>Amount:</b> ₹${data.amount}\n` +
                    `<b>Time:</b> ${currentTime}\n` +
                    `<b>Status:</b> Success\n` +
                    `<b>Transaction ID:</b> ${txnIdToDisplay}`;
          
          try {
            await sendNotification(message);
          } catch (err) {
            console.error('Telegram notification failed, releasing claim:', err);
            await dbTransactions.releaseNotification(txnid);
          }
        }
      }
    } else {
      await dbTransactions.updateTransactionStatus(txnid, status, easebuzzTxnId);
    }

    res.status(200).send('OK');
  } catch (error) {
    console.error('Webhook error:', error);
    res.status(500).send('Internal Server Error');
  }
});

module.exports = router;
