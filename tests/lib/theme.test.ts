import { expect, test } from 'vitest';
import { getNoFlashThemeScript, resolveTheme } from '@/lib/theme';

test('resolveTheme respects system preference when mode is system', () => {
  expect(resolveTheme('system', true)).toBe('dark');
  expect(resolveTheme('system', false)).toBe('light');
});

test('resolveTheme overrides system when explicitly set', () => {
  expect(resolveTheme('light', true)).toBe('light');
  expect(resolveTheme('dark', false)).toBe('dark');
});

test('getNoFlashThemeScript returns an inline script targeting mabs-theme and .dark class', () => {
  const script = getNoFlashThemeScript();
  expect(script).toContain('mabs-theme');
  expect(script).toContain('prefers-color-scheme: dark');
  expect(script).toContain('classList');
});
