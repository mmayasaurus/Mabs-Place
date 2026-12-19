import { describe, expect, test } from 'vitest';
import { isEmailAllowed, parseAllowedEmails } from '@/lib/auth/allowlist';

describe('allowlist', () => {
  test('parseAllowedEmails normalizes whitespace, casing, and empty entries', () => {
    expect(
      parseAllowedEmails('  Maya@Example.COM , , sheridan@example.com  ')
    ).toEqual(['maya@example.com', 'sheridan@example.com']);
    expect(parseAllowedEmails(undefined)).toEqual([]);
    expect(parseAllowedEmails('')).toEqual([]);
    expect(parseAllowedEmails(' ,  , ')).toEqual([]);
  });

  test('isEmailAllowed matches case-insensitively and rejects outsiders', () => {
    const allowed = parseAllowedEmails('maya@example.com, sheridan@example.com');

    expect(isEmailAllowed('maya@example.com', allowed)).toBe(true);
    expect(isEmailAllowed('  MAYA@EXAMPLE.COM  ', allowed)).toBe(true);
    expect(isEmailAllowed('Sheridan@Example.com', allowed)).toBe(true);
    expect(isEmailAllowed('  sheridan@example.com\n', allowed)).toBe(true);

    expect(isEmailAllowed('intruder@gmail.com', allowed)).toBe(false);
    expect(isEmailAllowed('', allowed)).toBe(false);
    expect(isEmailAllowed('   ', allowed)).toBe(false);
    expect(isEmailAllowed(null, allowed)).toBe(false);
    expect(isEmailAllowed(undefined, allowed)).toBe(false);
  });

  test('isEmailAllowed fails closed when allowlist is empty', () => {
    expect(isEmailAllowed('maya@example.com', [])).toBe(false);
  });
});
