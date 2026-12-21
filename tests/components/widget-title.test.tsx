import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { WidgetTitle } from '@/components/home/widget-title';
import { AppShell } from '@/components/layout/app-shell';
import { ThemeProvider } from '@/components/theme-provider';

class MockResizeObserver {
  static instances: MockResizeObserver[] = [];
  callback: ResizeObserverCallback;
  constructor(cb: ResizeObserverCallback) {
    this.callback = cb;
    MockResizeObserver.instances.push(this);
  }
  observe() {}
  unobserve() {}
  disconnect() {}
  trigger() {
    this.callback([], this as unknown as ResizeObserver);
  }
}

beforeEach(() => {
  MockResizeObserver.instances = [];
  vi.stubGlobal('ResizeObserver', MockResizeObserver);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function mockHeadingGeometry(
  el: HTMLElement,
  opts: {
    getClientWidth: () => number;
    getNaturalPx: () => number;
    ratioAtNatural: number;
  }
) {
  Object.defineProperty(el, 'clientWidth', {
    configurable: true,
    get: opts.getClientWidth,
  });
  Object.defineProperty(el, 'scrollWidth', {
    configurable: true,
    get: () => {
      const currentPx = el.style.fontSize
        ? parseFloat(el.style.fontSize)
        : opts.getNaturalPx();
      return currentPx * opts.ratioAtNatural;
    },
  });
  const origGetComputedStyle = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((target, pseudo) => {
    const computed = origGetComputedStyle(target, pseudo);
    if (target === el) {
      return Object.create(computed, {
        fontSize: {
          configurable: true,
          get: () =>
            `${el.style.fontSize ? parseFloat(el.style.fontSize) : opts.getNaturalPx()}px`,
        },
        getPropertyValue: {
          configurable: true,
          value: (prop: string) =>
            prop === 'font-size'
              ? `${el.style.fontSize ? parseFloat(el.style.fontSize) : opts.getNaturalPx()}px`
              : computed.getPropertyValue(prop),
        },
      }) as CSSStyleDeclaration;
    }
    return computed;
  });
}

test('WidgetTitle omits truncate/ellipsis and leaves fontSize unset when text fits', () => {
  const { container } = render(
    <WidgetTitle as="h3" className="text-sm font-bold">
      Calendar
    </WidgetTitle>
  );
  const el = screen.getByRole('heading', { name: 'Calendar' });
  expect(el.className).not.toContain('truncate');
  expect(el.className).not.toContain('text-ellipsis');
  expect(container.querySelector('.truncate')).toBeNull();
  expect(el.style.fontSize).toBe('');
});

test('WidgetTitle shrinks fontSize proportionally when overflowing and resets when widened', () => {
  let width = 100;
  const origCreate = document.createElement.bind(document);
  vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
    const node = origCreate(tagName);
    if (tagName.toLowerCase() === 'h3') {
      // Natural fontSize 16px, width at 16px = 16 * 12.5 = 200px (2x wider than 100px)
      mockHeadingGeometry(node, {
        getClientWidth: () => width,
        getNaturalPx: () => 16,
        ratioAtNatural: 12.5,
      });
    }
    return node;
  });

  render(
    <WidgetTitle as="h3" className="text-base font-bold" minFontSizePx={8}>
      Grocery Price Compare
    </WidgetTitle>
  );

  const heading = screen.getByRole('heading', { name: 'Grocery Price Compare' });
  expect(heading.style.fontSize).toBe('8px');
  expect(heading.style.whiteSpace).toBe('nowrap');

  // Container widens so full text fits naturally at 16px (200px <= 240px)
  width = 240;
  act(() => {
    MockResizeObserver.instances.forEach((inst) => inst.trigger());
  });
  expect(heading.style.fontSize).toBe('');
  expect(heading.style.whiteSpace).toBe('nowrap');
});

test('WidgetTitle clamps at minFontSizePx and wraps cleanly on extreme overflow', () => {
  const origCreate = document.createElement.bind(document);
  vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
    const node = origCreate(tagName);
    if (tagName.toLowerCase() === 'h3') {
      // Even at 8px, 8 * 20 = 160px > 60px available
      mockHeadingGeometry(node, {
        getClientWidth: () => 60,
        getNaturalPx: () => 16,
        ratioAtNatural: 20,
      });
    }
    return node;
  });

  render(
    <WidgetTitle as="h3" className="text-base font-bold" minFontSizePx={8}>
      Super Long Custom Household Shopping List
    </WidgetTitle>
  );

  const heading = screen.getByRole('heading', {
    name: 'Super Long Custom Household Shopping List',
  });
  expect(heading.style.fontSize).toBe('8px');
  expect(heading.style.whiteSpace).toBe('normal');
  expect(heading.style.lineHeight).toBe('1.15');
});

test('AppShell applies font-bold to both desktop and mobile navigation tab links', () => {
  const { container } = render(
    <ThemeProvider>
      <AppShell
        partnerContact={{
          partnerName: 'Partner',
          phone: null,
          facetimeHandle: null,
        }}
      >
        <div>Body</div>
      </AppShell>
    </ThemeProvider>
  );

  const desktopLinks = Array.from(
    container.querySelectorAll('nav[aria-label="Primary"] a')
  );
  const mobileLinks = Array.from(
    container.querySelectorAll('nav[aria-label="Primary mobile"] a')
  );

  expect(desktopLinks).toHaveLength(6);
  expect(mobileLinks).toHaveLength(6);

  for (const link of [...desktopLinks, ...mobileLinks]) {
    expect(link.className).toContain('font-bold');
    expect(link.className).not.toContain('font-semibold');
  }
});
