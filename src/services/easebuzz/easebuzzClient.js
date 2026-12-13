const axios = require("axios");
const config = require("../../config");
const {
  generateEasyCollectHash,
  generateRetrieveHash,
  normalize,
} = require("./easebuzzHash");
const qs = require("querystring");

/**
 * Create EasyCollect Payment Link
 */
const createEasyCollectLink = async (paymentData) => {
  console.log(
    `[EasebuzzClient] Creating EasyCollect Link for merchant_txn: ${paymentData.merchant_txn}`,
  );

  // Requirement 3, 5, 8, 9: Ensure EXACT same values used in API request are used in the hash
  // by fully normalizing the data object BEFORE hashing and sending.
  const normalizedData = {
    merchant_txn: normalize(paymentData.merchant_txn),
    name: normalize(paymentData.name),
    email: normalize(paymentData.email),
    phone: normalize(paymentData.phone),
    amount: normalize(paymentData.amount),
    udf1: normalize(paymentData.udf1),
    udf2: normalize(paymentData.udf2),
    udf3: normalize(paymentData.udf3),
    udf4: normalize(paymentData.udf4),
    udf5: normalize(paymentData.udf5),
    message: normalize(paymentData.message),
  };

  const hash = generateEasyCollectHash(normalizedData);
  console.log(
    `[EasebuzzClient] Generated EasyCollect hash for merchant_txn: ${normalizedData.merchant_txn}`,
  );

  const payload = {
    key: normalize(config.easebuzz.key),
    merchant_txn: normalizedData.merchant_txn,
    name: normalizedData.name,
    phone: normalizedData.phone,
    amount: normalizedData.amount,
    hash: hash,
  };

  if (normalizedData.email) {
    payload.email = normalizedData.email;
  }

  if (normalizedData.message) {
    payload.message = normalizedData.message;
  }

  for (const field of ["udf1", "udf2", "udf3", "udf4", "udf5"]) {
    if (normalizedData[field]) {
      payload[field] = normalizedData[field];
    }
  }
  payload.operation = [
    { type: "sms", template: "Default sms template" },
    { type: "whatsapp", template: "default_whatsapp_template" },
  ];

  const redactedPayload = {
    ...payload,
    key: "REDACTED_KEY",
    hash: "REDACTED_HASH",
  };
  console.log(
    `[EasebuzzClient] Final JSON Request Body (REDACTED):\n${JSON.stringify(redactedPayload, null, 2)}`,
  );

  try {
    const url =
      config.easebuzz.env === "prod"
        ? "https://dashboard.easebuzz.in/easycollect/v1/create"
        : "https://testdashboard.easebuzz.in/easycollect/v1/create";

    console.log(`[EasebuzzClient] Sending POST request to ${url}`);
    const response = await axios.post(url, payload, {
      headers: {
        "Content-Type": "application/json",
      },
    });

    console.log(
      `[EasebuzzClient] Received response. Success flag: ${response.data ? response.data.status : "undefined"}`,
    );

    if (response.data && response.data.status === true) {
      return {
        success: true,
        paymentUrl: response.data.data.payment_url,
      };
    } else {
      console.warn(
        `[EasebuzzClient] Link creation failed. Response data:`,
        JSON.stringify(response.data),
      );
      return {
        success: false,
        error: response.data.message || response.data,
      };
    }
  } catch (error) {
    console.error(
      "[EasebuzzClient] Create Link API Error:",
      error.response ? JSON.stringify(error.response.data) : error.message,
    );
    throw new Error("Failed to create payment link");
  }
};

const retrieveTransaction = async (txnid) => {
  console.log(`[EasebuzzClient] Retrieving transaction for txnid: ${txnid}`);
  const hash = generateRetrieveHash(txnid);
  console.log(`[EasebuzzClient] Generated retrieve hash for txnid: ${txnid}`);

  const payload = {
    key: normalize(config.easebuzz.key),
    txnid: normalize(txnid),
    hash: hash,
  };

  try {
    const url = `${config.easebuzz.dashboardUrl}/transaction/v2.1/retrieve`;
    console.log(`[EasebuzzClient] Sending POST request to ${url} for retrieve`);

    const response = await axios.post(url, qs.stringify(payload), {
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
    });

    console.log(
      `[EasebuzzClient] Received retrieve response. Status flag: ${response.data ? response.data.status : "undefined"}`,
    );

    // SAFE DEBUG LOGGING
    if (response.data) {
      const safeData = JSON.parse(JSON.stringify(response.data));
      if (safeData.key) safeData.key = "REDACTED";
      if (safeData.hash) safeData.hash = "REDACTED";
      console.log(`[EasebuzzClient] RAW RETRIEVE RESPONSE: ${JSON.stringify(safeData, null, 2)}`);
    }

    if (response.data && response.data.status === true) {
      return { success: true, data: response.data.msg };
    } else {
      console.warn(`[EasebuzzClient] Retrieve failed for txnid: ${txnid}`);
      return { success: false, error: response.data };
    }
  } catch (error) {
    console.error(
      "[EasebuzzClient] Error retrieving transaction from Easebuzz:",
      error.response ? JSON.stringify(error.response.data) : error.message,
    );
    throw new Error("Failed to retrieve transaction");
  }
};

module.exports = {
  createEasyCollectLink,
  retrieveTransaction,
};
