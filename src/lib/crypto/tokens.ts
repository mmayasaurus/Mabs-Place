import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const CIPHER_VERSION = 'v1';
const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH_BYTES = 12;
const AUTH_TAG_LENGTH_BYTES = 16;
const KEY_HEX_REGEX = /^[0-9a-fA-F]{64}$/;
const BASE64URL_REGEX = /^[A-Za-z0-9_-]*$/;

function parseKeyHex(keyHex: string): Buffer {
  if (!KEY_HEX_REGEX.test(keyHex)) {
    throw new Error(
      'TOKEN_ENCRYPTION_KEY must be a 64-character hex string (32 bytes).'
    );
  }
  return Buffer.from(keyHex, 'hex');
}

export function encryptSecret(plaintext: string, keyHex: string): string {
  const key = parseKeyHex(keyHex);
  const iv = randomBytes(IV_LENGTH_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH_BYTES,
  });

  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return [
    CIPHER_VERSION,
    iv.toString('base64url'),
    authTag.toString('base64url'),
    encrypted.toString('base64url'),
  ].join(':');
}

export function decryptSecret(ciphertext: string, keyHex: string): string {
  const key = parseKeyHex(keyHex);
  const parts = ciphertext.split(':');
  if (parts.length !== 4) {
    throw new Error('Malformed encrypted token payload.');
  }

  const [version, ivB64, authTagB64, payloadB64] = parts;
  if (version !== CIPHER_VERSION) {
    throw new Error(`Unsupported encrypted token version: ${version}`);
  }
  if (
    !BASE64URL_REGEX.test(ivB64) ||
    !BASE64URL_REGEX.test(authTagB64) ||
    !BASE64URL_REGEX.test(payloadB64)
  ) {
    throw new Error('Invalid base64url encoding in encrypted token payload.');
  }

  const iv = Buffer.from(ivB64, 'base64url');
  const authTag = Buffer.from(authTagB64, 'base64url');
  const encrypted = Buffer.from(payloadB64, 'base64url');

  if (iv.length !== IV_LENGTH_BYTES) {
    throw new Error('Invalid IV length in encrypted token payload.');
  }
  if (authTag.length !== AUTH_TAG_LENGTH_BYTES) {
    throw new Error('Invalid auth tag length in encrypted token payload.');
  }

  const decipher = createDecipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH_BYTES,
  });
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}
