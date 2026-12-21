import { describe, expect, test } from 'vitest';
import {
  ALL_LAYOUT_STYLES,
  DEFAULT_LAYOUT_STYLE,
  LAYOUT_STYLE_STORAGE_KEY,
  getLayoutStyleLabel,
  parseLayoutStyle,
  resolveLayoutStyle,
} from '@/lib/layout-style';
import { getNoFlashThemeScript } from '@/lib/theme';

describe('layout-style helpers and anti-flash script', () => {
  test('supports bento and classic layout styles with bento default', () => {
    expect(DEFAULT_LAYOUT_STYLE).toBe('bento');
    expect(ALL_LAYOUT_STYLES.map((entry) => entry.style)).toEqual([
      'bento',
      'classic',
    ]);
    expect(parseLayoutStyle('bento')).toBe('bento');
    expect(parseLayoutStyle('classic')).toBe('classic');
    expect(parseLayoutStyle('unknown')).toBeNull();
    expect(resolveLayoutStyle(null)).toBe('bento');
    expect(resolveLayoutStyle('classic')).toBe('classic');
    expect(resolveLayoutStyle('bogus')).toBe('bento');
    expect(getLayoutStyleLabel('bento')).toBe('Bento & Edge-to-Edge');
    expect(getLayoutStyleLabel('classic')).toBe('Classic Boxed');
  });

  test('no-flash theme script restores layout style and clean border before paint', () => {
    const script = getNoFlashThemeScript();
    expect(script).toContain(LAYOUT_STYLE_STORAGE_KEY);
    expect(script).toContain('layoutStyle');
    expect(script).toContain('clean');
  });
});
