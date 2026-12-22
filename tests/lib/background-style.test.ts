import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
  ALL_BACKGROUND_STYLES,
  BACKGROUND_STYLE_STORAGE_KEY,
  DEFAULT_BACKGROUND_STYLE,
  getBackgroundStyleLabel,
  parseBackgroundStyle,
  resolveBackgroundStyle,
} from '@/lib/background-style';
import { getNoFlashThemeScript } from '@/lib/theme';

describe('background-style customization', () => {
  test('defines 7 background styles with valid labels and descriptions', () => {
    expect(ALL_BACKGROUND_STYLES).toHaveLength(7);
    expect(ALL_BACKGROUND_STYLES.map((entry) => entry.style)).toEqual([
      'solid',
      'dots',
      'grid',
      'mesh',
      'linen',
      'stripes',
      'stars',
    ]);
    for (const entry of ALL_BACKGROUND_STYLES) {
      expect(parseBackgroundStyle(entry.style)).toBe(entry.style);
      expect(getBackgroundStyleLabel(entry.style)).toBe(entry.label);
      expect(entry.description.length).toBeGreaterThan(0);
    }
  });

  test('parseBackgroundStyle and resolveBackgroundStyle fall back cleanly', () => {
    expect(DEFAULT_BACKGROUND_STYLE).toBe('solid');
    expect(parseBackgroundStyle('stars')).toBe('stars');
    expect(parseBackgroundStyle('polka-dots')).toBeNull();
    expect(parseBackgroundStyle(null)).toBeNull();
    expect(resolveBackgroundStyle('grid')).toBe('grid');
    expect(resolveBackgroundStyle('invalid')).toBe('solid');
    expect(resolveBackgroundStyle(undefined)).toBe('solid');
  });

  test('no-flash boot script applies stored background style before paint', () => {
    const script = getNoFlashThemeScript();
    expect(script).toContain(BACKGROUND_STYLE_STORAGE_KEY);
    expect(script).toContain('dataset.backgroundStyle');
    for (const entry of ALL_BACKGROUND_STYLES) {
      expect(script).toContain(entry.style);
    }
  });

  test('globals.css defines selectors for all 7 background styles', () => {
    const css = readFileSync(
      join(process.cwd(), 'src/app/globals.css'),
      'utf8'
    );
    for (const entry of ALL_BACKGROUND_STYLES) {
      expect(css).toContain(`[data-background-style="${entry.style}"]`);
    }
  });
});
