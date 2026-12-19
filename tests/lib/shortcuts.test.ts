import { expect, test } from 'vitest';
import {
  DEFAULT_SHORTCUTS,
  isSafeShortcutUrl,
  resolveShortcutUrl,
} from '@/lib/shortcuts/defaults';

test('resolveShortcutUrl builds pre-addressed Cash App and PayPal partner links and falls back cleanly when handle unset', () => {
  const cashAppTemplate = 'https://cash.app/${cashapp}';
  const paypalTemplate = 'https://www.paypal.com/paypalme/{paypal}';

  expect(resolveShortcutUrl(cashAppTemplate, { cashapp: '$MayaT' })).toBe(
    'https://cash.app/$MayaT'
  );
  expect(resolveShortcutUrl(cashAppTemplate, { cashapp: '  $$Maya_T  ' })).toBe(
    'https://cash.app/$Maya_T'
  );
  expect(
    resolveShortcutUrl(cashAppTemplate, {
      cashapp: 'https://cash.app/$MayaTag?ref=share',
    })
  ).toBe('https://cash.app/$MayaTag');
  expect(resolveShortcutUrl(cashAppTemplate, { cashapp: null })).toBe(
    'https://cash.app'
  );
  expect(resolveShortcutUrl(cashAppTemplate, { cashapp: '   $  ' })).toBe(
    'https://cash.app'
  );

  expect(resolveShortcutUrl(paypalTemplate, { paypal: 'SheridanM' })).toBe(
    'https://www.paypal.com/paypalme/SheridanM'
  );
  expect(resolveShortcutUrl(paypalTemplate, { paypal: '  @Sheridan.M  ' })).toBe(
    'https://www.paypal.com/paypalme/Sheridan.M'
  );
  expect(
    resolveShortcutUrl(paypalTemplate, {
      paypal: 'https://www.paypal.me/SheridanM/',
    })
  ).toBe('https://www.paypal.com/paypalme/SheridanM');
  expect(
    resolveShortcutUrl(paypalTemplate, {
      paypal: 'https://www.paypal.com/paypalme/SheridanM?locale=en_US',
    })
  ).toBe('https://www.paypal.com/paypalme/SheridanM');
  expect(resolveShortcutUrl(paypalTemplate, { paypal: undefined })).toBe(
    'https://www.paypal.com'
  );
  expect(resolveShortcutUrl(paypalTemplate, { paypal: '  @  ' })).toBe(
    'https://www.paypal.com'
  );

  expect(resolveShortcutUrl('uber://', { cashapp: '$MayaT' })).toBe('uber://');
  expect(resolveShortcutUrl('findmy://', {})).toBe('findmy://');
});

test('includes all 8 default shortcuts: Cash App, PayPal, Instacart, Uber, Lyft, Uber Eats, DoorDash, Apple Find My', () => {
  expect(DEFAULT_SHORTCUTS).toHaveLength(8);
  expect(DEFAULT_SHORTCUTS.map((shortcut) => shortcut.label)).toEqual([
    'Cash App',
    'PayPal',
    'Instacart',
    'Uber',
    'Lyft',
    'Uber Eats',
    'DoorDash',
    'Apple Find My',
  ]);
  expect(DEFAULT_SHORTCUTS.map((shortcut) => shortcut.url_template)).toEqual([
    'https://cash.app/${cashapp}',
    'https://www.paypal.com/paypalme/{paypal}',
    'https://www.instacart.com/',
    'uber://',
    'lyft://',
    'ubereats://',
    'doordash://',
    'findmy://',
  ]);
  for (const shortcut of DEFAULT_SHORTCUTS) {
    expect(isSafeShortcutUrl(shortcut.url_template)).toBe(true);
  }
});

test('isSafeShortcutUrl allows web and iOS app schemes and blocks dangerous schemes', () => {
  expect(isSafeShortcutUrl('https://www.instacart.com/')).toBe(true);
  expect(isSafeShortcutUrl('http://example.com/path')).toBe(true);
  expect(isSafeShortcutUrl('findmy://')).toBe(true);
  expect(isSafeShortcutUrl('uber://')).toBe(true);
  expect(isSafeShortcutUrl('lyft://')).toBe(true);
  expect(isSafeShortcutUrl('tel:+15550102000')).toBe(true);
  expect(isSafeShortcutUrl('facetime://partner@example.com')).toBe(true);
  expect(isSafeShortcutUrl('facetime-audio://+15550102000')).toBe(true);
  expect(isSafeShortcutUrl('cashme://pay')).toBe(true);
  expect(isSafeShortcutUrl('doordash://')).toBe(true);
  expect(isSafeShortcutUrl('ubereats://')).toBe(true);

  expect(isSafeShortcutUrl('javascript:alert(1)')).toBe(false);
  expect(isSafeShortcutUrl('  JaVaScRiPt:alert(1)')).toBe(false);
  expect(isSafeShortcutUrl('data:text/html,<script>alert(1)</script>')).toBe(
    false
  );
  expect(isSafeShortcutUrl('vbscript:msgbox(1)')).toBe(false);
  expect(isSafeShortcutUrl('//evil.example/steal')).toBe(false);
  expect(isSafeShortcutUrl('')).toBe(false);
  expect(isSafeShortcutUrl('ftp://example.com/file')).toBe(false);
});

test('resolveShortcutUrl neutralizes unsafe URLs and URL-encodes special handle characters', () => {
  expect(resolveShortcutUrl('javascript:alert(1)', {})).toBe('#');
  expect(resolveShortcutUrl('data:text/html,hi', {})).toBe('#');
  expect(
    resolveShortcutUrl('https://cash.app/${cashapp}', {
      cashapp: 'maya/evil?x=1',
    })
  ).toBe('https://cash.app/$maya%2Fevil%3Fx%3D1');
  expect(
    resolveShortcutUrl('https://www.paypal.com/paypalme/{paypal}', {
      paypal: 'sheridan/foo?bar=1',
    })
  ).toBe('https://www.paypal.com/paypalme/sheridan%2Ffoo%3Fbar%3D1');
});
