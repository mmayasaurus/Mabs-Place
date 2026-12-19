import { StrictMode } from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ThemeProvider } from '@/components/theme-provider';
import { THEME_STORAGE_KEY } from '@/lib/theme';

function mockMatchMedia(prefersDark: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-color-scheme: dark)' ? prefersDark : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.classList.remove('dark');
  document.documentElement.style.colorScheme = '';
  mockMatchMedia(false);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test('ThemeProvider never removes .dark during mount when localStorage is dark', () => {
  window.localStorage.setItem(THEME_STORAGE_KEY, 'dark');
  document.documentElement.classList.add('dark');
  document.documentElement.style.colorScheme = 'dark';

  const toggleSpy = vi.spyOn(document.documentElement.classList, 'toggle');
  const removeSpy = vi.spyOn(document.documentElement.classList, 'remove');

  render(
    <StrictMode>
      <ThemeProvider>
        <div>content</div>
      </ThemeProvider>
    </StrictMode>,
  );

  expect(toggleSpy).not.toHaveBeenCalledWith('dark', false);
  expect(removeSpy).not.toHaveBeenCalledWith('dark');
  expect(document.documentElement.classList.contains('dark')).toBe(true);
  expect(document.documentElement.style.colorScheme).toBe('dark');
});

test('ThemeProvider never removes .dark during mount when system prefers dark', () => {
  mockMatchMedia(true);
  document.documentElement.classList.add('dark');
  document.documentElement.style.colorScheme = 'dark';

  const toggleSpy = vi.spyOn(document.documentElement.classList, 'toggle');
  const removeSpy = vi.spyOn(document.documentElement.classList, 'remove');

  render(
    <StrictMode>
      <ThemeProvider>
        <div>content</div>
      </ThemeProvider>
    </StrictMode>,
  );

  expect(toggleSpy).not.toHaveBeenCalledWith('dark', false);
  expect(removeSpy).not.toHaveBeenCalledWith('dark');
  expect(document.documentElement.classList.contains('dark')).toBe(true);
  expect(document.documentElement.style.colorScheme).toBe('dark');
});
