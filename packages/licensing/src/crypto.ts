import crypto from 'node:crypto';

/**
 * Deterministically sorts object keys recursively (RFC 8785 JSON Canonicalization).
 * Guarantees identical byte output regardless of key insertion order.
 * Omits undefined values to ensure parity with JSON.stringify serialization.
 */
export function canonicalizeJson(obj: unknown): string {
  if (obj === null || typeof obj !== 'object') {
    return JSON.stringify(obj);
  }

  if (Array.isArray(obj)) {
    return '[' + obj.map(canonicalizeJson).join(',') + ']';
  }

  const record = obj as Record<string, unknown>;
  const sortedKeys = Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort();
  const entries = sortedKeys.map(
    (key) => JSON.stringify(key) + ':' + canonicalizeJson(record[key])
  );

  return '{' + entries.join(',') + '}';
}

/**
 * Generates an Ed25519 asymmetric cryptographic keypair.
 */
export function generateEd25519KeyPair(): {
  publicKeyPem: string;
  privateKeyPem: string;
} {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: {
      type: 'spki',
      format: 'pem',
    },
    privateKeyEncoding: {
      type: 'pkcs8',
      format: 'pem',
    },
  });

  return {
    publicKeyPem: publicKey,
    privateKeyPem: privateKey,
  };
}

/**
 * Signs arbitrary JavaScript object data using an Ed25519 private key.
 * Excludes any existing signature field from the signed payload.
 */
export function signObject(
  data: Record<string, unknown>,
  privateKeyPem: string,
  excludeField = 'signature'
): string {
  const payloadToSign: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (k !== excludeField && v !== undefined) {
      payloadToSign[k] = v;
    }
  }

  const canonicalString = canonicalizeJson(payloadToSign);
  const buffer = Buffer.from(canonicalString, 'utf-8');
  const signatureBuffer = crypto.sign(null, buffer, privateKeyPem);
  return signatureBuffer.toString('base64');
}

/**
 * Verifies an Ed25519 signature on an arbitrary JavaScript object.
 * Excludes the specified signature field from the verified payload.
 */
export function verifyObjectSignature(
  data: Record<string, unknown>,
  signatureBase64: string,
  publicKeyPem: string,
  excludeField = 'signature'
): boolean {
  try {
    const payloadToVerify: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data)) {
      if (k !== excludeField && v !== undefined) {
        payloadToVerify[k] = v;
      }
    }

    const canonicalString = canonicalizeJson(payloadToVerify);
    const buffer = Buffer.from(canonicalString, 'utf-8');
    const signatureBuffer = Buffer.from(signatureBase64, 'base64');

    return crypto.verify(null, buffer, publicKeyPem, signatureBuffer);
  } catch (err) {
    return false;
  }
}

/**
 * SHA-256 hash helper with optional secret salt.
 */
export function sha256(text: string, salt = 'JEWEL_SUITE_OFFLINE_ERP_SALT_2026'): string {
  return crypto.createHash('sha256').update(text + salt).digest('hex');
}
