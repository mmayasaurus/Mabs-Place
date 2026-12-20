import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ComponentType } from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import * as MabsIcons from '@/components/icons';

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
}));

import { AppShell } from '@/components/layout/app-shell';

describe('Homemade hand-drawn icon set and border theme assets', () => {
  afterEach(() => {
    cleanup();
  });

  test('exports all 90 custom icon components rendering 24x24 SVGs', () => {
    const iconEntries = Object.entries(MabsIcons).filter(
      ([name, value]) => name !== 'HandDrawnSvg' && typeof value === 'function'
    ) as Array<[string, ComponentType<{ className?: string }>]>;

    expect(iconEntries.length).toBe(90);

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

  test('ships Safari-safe vine and forged-nails border SVGs and CSS theme rules', () => {
    const vineLight = readFileSync(
      resolve(process.cwd(), 'public/images/vine-border-light.svg'),
      'utf8'
    );
    const vineDark = readFileSync(
      resolve(process.cwd(), 'public/images/vine-border-dark.svg'),
      'utf8'
    );
    const nailsLight = readFileSync(
      resolve(process.cwd(), 'public/images/nails-border-light.svg'),
      'utf8'
    );
    const nailsDark = readFileSync(
      resolve(process.cwd(), 'public/images/nails-border-dark.svg'),
      'utf8'
    );
    const globalsCss = readFileSync(
      resolve(process.cwd(), 'src/app/globals.css'),
      'utf8'
    );

    for (const svg of [vineLight, vineDark]) {
      expect(svg).toContain('width="240"');
      expect(svg).toContain('height="240"');
      expect(svg).toContain('viewBox="0 0 240 240"');
      expect(svg).toContain('xlink:href="#edge-vine"');
      expect(svg).toContain('xlink:href="#corner-vine"');
    }

    for (const svg of [nailsLight, nailsDark]) {
      expect(svg).toContain('width="240"');
      expect(svg).toContain('height="240"');
      expect(svg).toContain('viewBox="0 0 240 240"');
      expect(svg).toContain('xlink:href="#edge-nails"');
      expect(svg).toContain('xlink:href="#corner-nails"');
    }

    expect(globalsCss).toContain('.vine-box');
    expect(globalsCss).toContain('.vine-box-sm');
    expect(globalsCss).toContain('/images/vine-border-light.svg');
    expect(globalsCss).toContain('/images/vine-border-dark.svg');
    expect(globalsCss).toContain('[data-border-theme="nails"]');
    expect(globalsCss).toContain('/images/nails-border-light.svg');
    expect(globalsCss).toContain('/images/nails-border-dark.svg');
  });

  test('AppShell sets data-border-theme="vines" by default and honors borderTheme="nails"', () => {
    const partnerContact = {
      partnerName: 'Partner',
      phone: null,
      facetimeHandle: null,
    };

    const { container, rerender } = render(
      <AppShell partnerContact={partnerContact}>
        <div>Body</div>
      </AppShell>
    );
    expect(container.firstElementChild?.getAttribute('data-border-theme')).toBe(
      'vines'
    );

    rerender(
      <AppShell partnerContact={partnerContact} borderTheme="nails">
        <div>Body</div>
      </AppShell>
    );
    expect(container.firstElementChild?.getAttribute('data-border-theme')).toBe(
      'nails'
    );

    const mobileNav = container.querySelector('nav[aria-label="Primary mobile"]');
    expect(mobileNav?.querySelectorAll('a').length).toBe(6);
    expect(mobileNav?.querySelector('a[href="/tools"]')).not.toBeNull();
  });
});
