const { mongoose } = require('./database');

const transactionSchema = new mongoose.Schema(
  {
    internal_txn_id: { type: String, required: true, unique: true, index: true },
    easebuzz_txn_id: { type: String, default: null },
    amount: { type: Number, required: true },
    customer_name: { type: String, default: null },
    customer_mobile: { type: String, default: null },
    reason: { type: String, default: null },
    source: { type: String, default: 'Payment Link' },
    status: { type: String, default: 'pending' },
    payment_url: { type: String, default: null },
    notification_sent: { type: Number, default: 0 }
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }
  }
);

const Transaction = mongoose.models.Transaction || mongoose.model('Transaction', transactionSchema);

const createTransaction = async (data) => {
  console.log(`[DB] Creating/Ignoring transaction record for internal_txn_id: ${data.internal_txn_id}`);
  const parsedAmount = Number(data.amount);
  const safeAmount = Number.isFinite(parsedAmount) ? parsedAmount : 0;

  try {
    const doc = await Transaction.findOneAndUpdate(
      { internal_txn_id: data.internal_txn_id },
      {
        $setOnInsert: {
          internal_txn_id: data.internal_txn_id,
          amount: safeAmount,
          customer_name: data.customer_name || null,
          customer_mobile: data.customer_mobile || null,
          reason: data.reason || null,
          source: data.source || 'Payment Link',
          payment_url: data.payment_url || null,
          status: data.status || 'pending',
          notification_sent: 0
        }
      },
      { upsert: true, returnDocument: 'after' }
    );
    return doc._id;
  } catch (err) {
    // Handle concurrent upsert race condition on unique internal_txn_id
    if (err.code === 11000) {
      const existing = await Transaction.findOne({ internal_txn_id: data.internal_txn_id }).select('_id').lean();
      return existing ? existing._id : null;
    }
    console.error('[DB] Error creating transaction:', err);
    throw err;
  }
};

const getTransactionByInternalId = async (internalTxnId) => {
  console.log(`[DB] Fetching transaction internal_txn_id: ${internalTxnId}`);
  try {
    return await Transaction.findOne({ internal_txn_id: internalTxnId }).lean();
  } catch (err) {
    console.error('[DB] Error fetching transaction:', err);
    throw err;
  }
};

const updateTransactionStatus = async (internalTxnId, status, easebuzzTxnId) => {
  console.log(`[DB] Updating status to '${status}' for internal_txn_id: ${internalTxnId}`);
  try {
    const result = await Transaction.updateOne(
      { internal_txn_id: internalTxnId },
      { $set: { status, easebuzz_txn_id: easebuzzTxnId } }
    );
    return result.modifiedCount;
  } catch (err) {
    console.error('[DB] Error updating status:', err);
    throw err;
  }
};

const claimNotification = async (internalTxnId) => {
  console.log(`[DB] Attempting to claim notification for internal_txn_id: ${internalTxnId}`);
  try {
    const result = await Transaction.updateOne(
      { internal_txn_id: internalTxnId, notification_sent: 0 },
      { $set: { notification_sent: 1 } }
    );
    console.log(`[DB] Claim notification result: ${result.modifiedCount} rows affected`);
    return result.modifiedCount; // Returns 1 if claimed, 0 if already claimed
  } catch (err) {
    console.error('[DB] Error claiming notification:', err);
    throw err;
  }
};

const releaseNotification = async (internalTxnId) => {
  console.log(`[DB] Releasing notification for internal_txn_id: ${internalTxnId}`);
  try {
    const result = await Transaction.updateOne(
      { internal_txn_id: internalTxnId },
      { $set: { notification_sent: 0 } }
    );
    return result.modifiedCount;
  } catch (err) {
    console.error('[DB] Error releasing notification:', err);
    throw err;
  }
};

module.exports = {
  Transaction,
  createTransaction,
  getTransactionByInternalId,
  updateTransactionStatus,
  claimNotification,
  releaseNotification
};
