import { describe, expect, test, vi } from 'vitest';
import {
  isBlockedIpAddress,
  resolveAndValidatePublicHost,
  validateSafePublicUrl,
} from '@/lib/ai/fetch-recipe-url';
import { validateHttpsEndpoint } from '@/lib/push/validate-endpoint';
import { readJsonBodyWithLimit } from '@/lib/http/read-json-body';

describe('SSRF, push endpoint, and body-size security guards', () => {
  test('validateSafePublicUrl blocks localhost., private IPs, IPv6, credentials, and non-http schemes', () => {
    const blocked = [
      'http://localhost./',
      'http://foo.localhost/',
      'http://service.internal/',
      'http://127.0.0.1/',
      'http://169.254.169.254/latest/meta-data',
      'http://10.0.0.1/',
      'http://[::1]/',
      'http://user:pass@example.com/recipe',
      'file:///etc/passwd',
    ];
    for (const url of blocked) {
      expect(() => validateSafePublicUrl(url), `expected reject: ${url}`).toThrow();
    }

    expect(validateSafePublicUrl('https://example.com/recipe').hostname).toBe(
      'example.com'
    );
  });

  test('isBlockedIpAddress blocks private, loopback, link-local, CGNAT, and IPv4-mapped addresses', () => {
    const blockedIps = [
      '127.0.0.1',
      '10.0.0.1',
      '169.254.169.254',
      '172.16.0.1',
      '192.168.1.1',
      '100.64.0.1',
      '::1',
      'fc00::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      '::ffff:169.254.169.254',
    ];
    for (const ip of blockedIps) {
      expect(isBlockedIpAddress(ip), `expected blocked: ${ip}`).toBe(true);
    }

    expect(isBlockedIpAddress('93.184.216.34')).toBe(false);
    expect(isBlockedIpAddress('2606:2800:220:1:248:1893:25c8:1946')).toBe(false);
  });

  test('resolveAndValidatePublicHost rejects if any DNS record is private or mapped and pins public IP', async () => {
    const mixedLookup = vi.fn(async () => [
      { address: '93.184.216.34', family: 4 },
      { address: '::ffff:127.0.0.1', family: 6 },
    ]);
    await expect(
      resolveAndValidatePublicHost(
        'recipes.example.com',
        mixedLookup as unknown as Parameters<typeof resolveAndValidatePublicHost>[1]
      )
    ).rejects.toThrow();

    const publicLookup = vi.fn(async () => [
      { address: '93.184.216.34', family: 4 },
    ]);
    await expect(
      resolveAndValidatePublicHost(
        'recipes.example.com',
        publicLookup as unknown as Parameters<typeof resolveAndValidatePublicHost>[1]
      )
    ).resolves.toEqual({ address: '93.184.216.34', family: 4 });
  });

  test('validateHttpsEndpoint enforces HTTPS and allowlisted Web Push hosts', () => {
    expect(validateHttpsEndpoint('https://evil.com/push')).toBeNull();
    expect(validateHttpsEndpoint('https://localhost./push')).toBeNull();
    expect(validateHttpsEndpoint('http://web.push.apple.com/x')).toBeNull();

    expect(validateHttpsEndpoint('https://web.push.apple.com/sub')).toBe(
      'https://web.push.apple.com/sub'
    );
    expect(validateHttpsEndpoint('https://fcm.googleapis.com/fcm/send/abc')).toBe(
      'https://fcm.googleapis.com/fcm/send/abc'
    );
    expect(
      validateHttpsEndpoint('https://updates.push.services.mozilla.com/wpush/v2/abc')
    ).toBe('https://updates.push.services.mozilla.com/wpush/v2/abc');
  });

  test('readJsonBodyWithLimit returns 413 when oversized, 400 on invalid JSON, and ok on valid object', async () => {
    const oversized = new Request('http://localhost/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: 'x'.repeat(200) }),
    });
    expect(await readJsonBodyWithLimit(oversized, 64)).toEqual({
      ok: false,
      status: 413,
      error: 'Request body too large.',
    });

    const invalid = new Request('http://localhost/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not-json',
    });
    expect(await readJsonBodyWithLimit(invalid, 1024)).toEqual({
      ok: false,
      status: 400,
      error: 'Invalid JSON body.',
    });

    const valid = new Request('http://localhost/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ok: true, count: 2 }),
    });
    expect(await readJsonBodyWithLimit(valid, 1024)).toEqual({
      ok: true,
      data: { ok: true, count: 2 },
    });
  });
});
