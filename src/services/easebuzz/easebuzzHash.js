const crypto = require("crypto");
const config = require("../../config");

/**
 * Normalizes a value to a trimmed string.
 */
const normalize = (val) =>
  val === null || val === undefined ? "" : String(val).trim();

/**
 * Generate Hash for EasyCollect
 * Sequence: key|merchant_txn|name|email|phone|amount|udf1|udf2|udf3|udf4|udf5|message|salt
 */
const generateEasyCollectHash = (params) => {
  const key = normalize(config.easebuzz.key);
  const salt = normalize(config.easebuzz.salt);

  const merchant_txn = normalize(params.merchant_txn);
  const name = normalize(params.name);
  const email = normalize(params.email);
  const phone = normalize(params.phone);
  const amount = normalize(params.amount);
  const udf1 = normalize(params.udf1);
  const udf2 = normalize(params.udf2);
  const udf3 = normalize(params.udf3);
  const udf4 = normalize(params.udf4);
  const udf5 = normalize(params.udf5);
  const message = normalize(params.message);

  if (!merchant_txn) throw new Error("merchant_txn missing");
  if (!amount) throw new Error("amount missing");
  if (!name) throw new Error("name missing");
  if (!phone) throw new Error("phone missing");

  const hashString = [
    key,
    merchant_txn,
    name,
    email,
    phone,
    amount,
    udf1,
    udf2,
    udf3,
    udf4,
    udf5,
    message,
    salt,
  ].join("|");

  const redactedHashString = [
    "REDACTED_KEY",
    merchant_txn,
    name,
    email,
    phone,
    amount,
    udf1,
    udf2,
    udf3,
    udf4,
    udf5,
    message,
    "REDACTED_SALT",
  ].join("|");

  // Safe Debug Logging (Requirement 11 & 12) - NEVER log the salt or full hash string
  console.log(`[EasebuzzHash] EasyCollect Hash Generation:`);
  console.log(`- Exact Hash Sequence (REDACTED): ${redactedHashString}`);
  console.log(`- key length: ${key.length}, salt length: ${salt.length}`);
  console.log(`- merchant_txn: "${merchant_txn}"`);
  console.log(`- name: "${name}" (length: ${name.length})`);
  console.log(`- email: "${email}"`);
  console.log(`- phone: "${phone}"`);
  console.log(`- amount: "${amount}"`);
  console.log(`- message: "${message}"`);
  console.log(`- udf1-5: [${udf1}, ${udf2}, ${udf3}, ${udf4}, ${udf5}]`);

  const generatedHash = crypto
    .createHash("sha512")
    .update(hashString, "utf8")
    .digest("hex");

  console.log(`[EasebuzzHash] Generated hash length: ${generatedHash.length}`);
  console.log(`[EasebuzzHash] Generated hash: ${generatedHash}`);

  return generatedHash;
};

/**
 * Generate Hash for Transaction Requery / Retrieve
 * Sequence: key|txnid|SALT
 */
const generateRetrieveHash = (txnid) => {
  if (!txnid) throw new Error("txnid missing");
  const key = normalize(config.easebuzz.key);
  const salt = normalize(config.easebuzz.salt);
  const id = normalize(txnid);

  const hashString = `${key}|${id}|${salt}`;
  return crypto.createHash("sha512").update(hashString, "utf8").digest("hex");
};

/**
 * Verify Webhook/Response Hash
 * Sequence: salt|status|udf10|udf9|udf8|udf7|udf6|udf5|udf4|udf3|udf2|udf1|email|firstname|productinfo|amount|txnid|key
 */
const verifyResponseHash = (data, receivedHash) => {
  const salt = normalize(config.easebuzz.salt);
  const key = normalize(config.easebuzz.key);

  const hashString = [
    salt,
    normalize(data.status),
    normalize(data.udf10),
    normalize(data.udf9),
    normalize(data.udf8),
    normalize(data.udf7),
    normalize(data.udf6),
    normalize(data.udf5),
    normalize(data.udf4),
    normalize(data.udf3),
    normalize(data.udf2),
    normalize(data.udf1),
    normalize(data.email),
    normalize(data.firstname),
    normalize(data.productinfo),
    normalize(data.amount),
    normalize(data.txnid),
    key,
  ].join("|");

  const calculatedHash = crypto
    .createHash("sha512")
    .update(hashString, "utf8")
    .digest("hex");
  return calculatedHash === receivedHash;
};

module.exports = {
  generateEasyCollectHash,
  generateRetrieveHash,
  verifyResponseHash,
  normalize,
};
