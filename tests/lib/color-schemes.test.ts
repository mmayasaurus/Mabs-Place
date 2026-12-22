import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { parseBorderStyle } from '@/lib/border-style';
import {
  COLOR_SCHEMES,
  COLOR_SCHEME_STORAGE_KEY,
  getDefaultColorScheme,
  parseColorScheme,
  resolveColorScheme,
} from '@/lib/color-schemes';
import { getNoFlashThemeScript } from '@/lib/theme';

describe('color schemes and paired borders', () => {
  test('defines 9 complete color schemes with light/dark preview tokens and valid paired borders', () => {
    expect(COLOR_SCHEMES).toHaveLength(9);
    expect(COLOR_SCHEMES.map((s) => s.id)).toEqual([
      'wisteria',
      'moss',
      'iron',
      'starlight',
      'yarn',
      'tidepool',
      'amethyst',
      'evergreen',
      'graphite',
    ]);

    for (const scheme of COLOR_SCHEMES) {
      expect(parseBorderStyle(scheme.defaultBorder)).toBe(scheme.defaultBorder);
      for (const mode of ['light', 'dark'] as const) {
        const tokens = scheme.preview[mode];
        for (const value of Object.values(tokens)) {
          expect(value).toMatch(/^#[0-9A-Fa-f]{6}$/);
        }
      }
    }
  });

  test('defaults Maya to wisteria and Sheridan to iron and resolves overrides safely', () => {
    expect(getDefaultColorScheme('maya')).toBe('wisteria');
    expect(getDefaultColorScheme('sheridan')).toBe('iron');
    expect(parseColorScheme('starlight')).toBe('starlight');
    expect(parseColorScheme('tidepool')).toBe('tidepool');
    expect(parseColorScheme('amethyst')).toBe('amethyst');
    expect(parseColorScheme('evergreen')).toBe('evergreen');
    expect(parseColorScheme('graphite')).toBe('graphite');
    expect(parseColorScheme('puke-green')).toBeNull();
    expect(resolveColorScheme('yarn', 'sheridan')).toBe('yarn');
    expect(resolveColorScheme(null, 'sheridan')).toBe('iron');
    expect(resolveColorScheme('invalid', 'maya')).toBe('wisteria');
  });

  test('no-flash boot script applies stored color scheme before first paint', () => {
    const script = getNoFlashThemeScript();
    expect(script).toContain(COLOR_SCHEME_STORAGE_KEY);
    expect(script).toContain('dataset.colorScheme');
  });

  test('globals.css defines all 9 color schemes, all 10 borders, and removes legacy tan/olive colors', () => {
    const css = readFileSync(
      join(process.cwd(), 'src/app/globals.css'),
      'utf8'
    );
    expect(css).not.toContain('#FAF7F2');
    expect(css).not.toContain('#A8B44A');

    for (const scheme of COLOR_SCHEMES) {
      expect(css).toContain(`[data-color-scheme="${scheme.id}"]`);
      expect(css).toContain(`.dark[data-color-scheme="${scheme.id}"]`);
    }

    for (const border of [
      'vines',
      'nails',
      'ferns',
      'constellations',
      'yarn',
      'waves',
      'stitches',
    ]) {
      if (border !== 'vines') {
        expect(css).toContain(`[data-border-theme="${border}"]`);
      }
      const svgBase = border === 'vines' ? 'vine' : border;
      expect(
        existsSync(join(process.cwd(), `public/images/${svgBase}-border-light.svg`))
      ).toBe(true);
      expect(
        existsSync(join(process.cwd(), `public/images/${svgBase}-border-dark.svg`))
      ).toBe(true);
    }

    for (const cssOnlyBorder of ['clean', 'double', 'glow']) {
      expect(css).toContain(`[data-border-theme="${cssOnlyBorder}"]`);
    }
  });
});
