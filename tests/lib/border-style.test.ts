import { describe, expect, test } from 'vitest';
import {
  ALL_BORDER_STYLES,
  getBorderStyleLabel,
  getDefaultBorderStyle,
  parseBorderStyle,
  resolveBorderStyle,
} from '@/lib/border-style';

describe('border-style preference helpers', () => {
  test('defaults Sheridan to forged nails and Maya to twisted vines', () => {
    expect(getDefaultBorderStyle('sheridan')).toBe('nails');
    expect(getDefaultBorderStyle('maya')).toBe('vines');
  });

  test('parseBorderStyle accepts all 10 styles and rejects unknown values', () => {
    expect(ALL_BORDER_STYLES).toHaveLength(10);
    for (const style of [
      'vines',
      'nails',
      'ferns',
      'constellations',
      'yarn',
      'clean',
      'waves',
      'stitches',
      'double',
      'glow',
    ] as const) {
      expect(parseBorderStyle(style)).toBe(style);
      expect(getBorderStyleLabel(style).length).toBeGreaterThan(0);
    }
    expect(getBorderStyleLabel('clean')).toBe('Clean Hairline');
    expect(getBorderStyleLabel('waves')).toBe('Ocean Waves');
    expect(getBorderStyleLabel('stitches')).toBe('Hand-Stitched');
    expect(getBorderStyleLabel('double')).toBe('Double Frame');
    expect(getBorderStyleLabel('glow')).toBe('Soft Aura');
    expect(parseBorderStyle('sparkles')).toBeNull();
    expect(parseBorderStyle(null)).toBeNull();
    expect(parseBorderStyle(undefined)).toBeNull();
  });

  test('resolveBorderStyle honors explicit overrides and falls back to person default', () => {
    expect(resolveBorderStyle(null, 'sheridan')).toBe('nails');
    expect(resolveBorderStyle(null, 'maya')).toBe('vines');
    expect(resolveBorderStyle('vines', 'sheridan')).toBe('vines');
    expect(resolveBorderStyle('nails', 'maya')).toBe('nails');
    expect(resolveBorderStyle('constellations', 'maya')).toBe('constellations');
    expect(resolveBorderStyle('unknown', 'sheridan')).toBe('nails');
  });
});
