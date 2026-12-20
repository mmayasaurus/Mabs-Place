import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ComponentType } from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import * as MabsIcons from '@/components/icons';

describe('Homemade hand-drawn icon set and vine border assets', () => {
  afterEach(() => {
    cleanup();
  });

  test('exports all 79 custom icon components rendering 24x24 SVGs', () => {
    const iconEntries = Object.entries(MabsIcons).filter(
      ([name, value]) => name !== 'HandDrawnSvg' && typeof value === 'function'
    ) as Array<[string, ComponentType<{ className?: string }>]>;

    expect(iconEntries.length).toBe(79);

    for (const [name, Icon] of iconEntries) {
      const { container, unmount } = render(<Icon className="h-4 w-4" />);
      const svg = container.querySelector('svg');
      expect(svg, `${name} should render an <svg>`).not.toBeNull();
      expect(svg?.getAttribute('viewBox'), `${name} viewBox`).toBe('0 0 24 24');
      expect(svg?.getAttribute('class')).toBe('h-4 w-4');
      unmount();
    }
  });

  test('key storybook icons render full-color palette fills rather than monochrome outlines', () => {
    const paletteValues = new Set(
      Object.values(MabsIcons.ICON_PALETTE).map((hex) => hex.toLowerCase())
    );
    const featured = [
      ['Home', MabsIcons.Home],
      ['Settings', MabsIcons.Settings],
      ['Film', MabsIcons.Film],
      ['ShoppingBasket', MabsIcons.ShoppingBasket],
      ['Bell', MabsIcons.Bell],
      ['Send', MabsIcons.Send],
      ['Camera', MabsIcons.Camera],
      ['Utensils', MabsIcons.Utensils],
      ['Car', MabsIcons.Car],
      ['Cake', MabsIcons.Cake],
    ] as const;

    for (const [name, Icon] of featured) {
      const { container, unmount } = render(<Icon />);
      const fills = Array.from(container.querySelectorAll('[fill]'))
        .map((el) => el.getAttribute('fill')?.toLowerCase() ?? '')
        .filter((val) => paletteValues.has(val));
      expect(
        new Set(fills).size,
        `${name} should use at least 2 colors from ICON_PALETTE`
      ).toBeGreaterThanOrEqual(2);
      unmount();
    }
  });

  test('ships Safari-safe light and dark vine border SVGs and .vine-box CSS rules', () => {
    const lightSvg = readFileSync(
      resolve(process.cwd(), 'public/images/vine-border-light.svg'),
      'utf8'
    );
    const darkSvg = readFileSync(
      resolve(process.cwd(), 'public/images/vine-border-dark.svg'),
      'utf8'
    );
    const globalsCss = readFileSync(
      resolve(process.cwd(), 'src/app/globals.css'),
      'utf8'
    );

    for (const svg of [lightSvg, darkSvg]) {
      expect(svg).toContain('width="240"');
      expect(svg).toContain('height="240"');
      expect(svg).toContain('viewBox="0 0 240 240"');
      expect(svg).toContain('xlink:href="#edge-vine"');
      expect(svg).toContain('xlink:href="#corner-vine"');
    }

    expect(globalsCss).toContain('.vine-box');
    expect(globalsCss).toContain('.vine-box-sm');
    expect(globalsCss).toContain('/images/vine-border-light.svg');
    expect(globalsCss).toContain('/images/vine-border-dark.svg');
  });
});
