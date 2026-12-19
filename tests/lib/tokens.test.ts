import { describe, expect, test } from 'vitest';
import { decryptSecret, encryptSecret } from '@/lib/crypto/tokens';

const TEST_KEY_HEX =
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const OTHER_KEY_HEX =
  'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';

describe('token encryption', () => {
  test('encryptSecret and decryptSecret round-trip with random IVs and reject tampered payloads', () => {
    const plaintext = 'ya29.test-google-refresh-token-value';
    const encryptedA = encryptSecret(plaintext, TEST_KEY_HEX);
    const encryptedB = encryptSecret(plaintext, TEST_KEY_HEX);

    expect(encryptedA).not.toBe(encryptedB);
    expect(encryptedA).not.toContain(plaintext);
    expect(decryptSecret(encryptedA, TEST_KEY_HEX)).toBe(plaintext);
    expect(decryptSecret(encryptedB, TEST_KEY_HEX)).toBe(plaintext);

    const parts = encryptedA.split(':');
    expect(parts).toHaveLength(4);
    expect(parts[0]).toBe('v1');

    // Tamper deterministically with byte 0 of the GCM auth tag
    const tagBytes = Buffer.from(parts[2], 'base64url');
    tagBytes[0] ^= 0xff;
    const tamperedTag = tagBytes.toString('base64url');
    const tamperedPayload = [parts[0], parts[1], tamperedTag, parts[3]].join(':');

    expect(() => decryptSecret(tamperedPayload, TEST_KEY_HEX)).toThrow();
    expect(() => decryptSecret(encryptedA, OTHER_KEY_HEX)).toThrow();
  });

  test('rejects invalid key lengths and malformed ciphertexts', () => {
    expect(() => encryptSecret('secret', 'deadbeef')).toThrow();
    expect(() => decryptSecret('not-a-valid-payload', TEST_KEY_HEX)).toThrow();
  });
});
