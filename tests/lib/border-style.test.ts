import { describe, expect, test } from 'vitest';
import {
  getDefaultBorderStyle,
  parseBorderStyle,
  resolveBorderStyle,
} from '@/lib/border-style';

describe('border-style preference helpers', () => {
  test('defaults Sheridan to forged nails and Maya to twisted vines', () => {
    expect(getDefaultBorderStyle('sheridan')).toBe('nails');
    expect(getDefaultBorderStyle('maya')).toBe('vines');
  });

  test('parseBorderStyle accepts only valid styles', () => {
    expect(parseBorderStyle('vines')).toBe('vines');
    expect(parseBorderStyle('nails')).toBe('nails');
    expect(parseBorderStyle('sparkles')).toBeNull();
    expect(parseBorderStyle(null)).toBeNull();
    expect(parseBorderStyle(undefined)).toBeNull();
  });

  test('resolveBorderStyle honors explicit overrides and falls back to person default', () => {
    expect(resolveBorderStyle(null, 'sheridan')).toBe('nails');
    expect(resolveBorderStyle(null, 'maya')).toBe('vines');
    expect(resolveBorderStyle('vines', 'sheridan')).toBe('vines');
    expect(resolveBorderStyle('nails', 'maya')).toBe('nails');
    expect(resolveBorderStyle('unknown', 'sheridan')).toBe('nails');
  });
});
