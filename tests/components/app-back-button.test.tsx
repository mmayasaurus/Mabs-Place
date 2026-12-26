import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  MAX_NAV_HISTORY,
  NAV_HISTORY_STORAGE_KEY,
  getFallbackBackHref,
  parseHistoryStack,
  popHistoryEntry,
  pushHistoryEntry,
  resolveBackHref,
} from '@/lib/navigation/history-stack';

let mockPathname = '/';

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
}));

import { AppShell } from '@/components/layout/app-shell';
import { ThemeProvider } from '@/components/theme-provider';

const partnerContact = {
  partnerName: 'Partner',
  phone: null,
  facetimeHandle: null,
};

beforeEach(() => {
  mockPathname = '/';
  window.sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
  vi.restoreAllMocks();
});

test('history-stack helpers parse, push, dedupe, cap, pop, and fall back safely', () => {
  expect(parseHistoryStack(null)).toEqual([]);
  expect(parseHistoryStack('not json')).toEqual([]);
  expect(parseHistoryStack(JSON.stringify(['/', '//evil.com', 'relative', '/lists']))).toEqual([
    '/',
    '/lists',
  ]);

  let stack: string[] = [];
  stack = pushHistoryEntry(stack, '/');
  stack = pushHistoryEntry(stack, '/');
  stack = pushHistoryEntry(stack, '/lists');
  stack = pushHistoryEntry(stack, '/lists/123');
  stack = pushHistoryEntry(stack, '/settings');
  stack = pushHistoryEntry(stack, '/');
  expect(stack).toEqual(['/', '/lists', '/lists/123', '/settings', '/']);

  expect(resolveBackHref(stack, '/')).toBe('/settings');
  let popped = popHistoryEntry(stack);
  expect(popped.target).toBe('/settings');
  expect(resolveBackHref(popped.nextStack, '/settings')).toBe('/lists/123');

  popped = popHistoryEntry(popped.nextStack);
  expect(popped.target).toBe('/lists/123');
  expect(resolveBackHref(popped.nextStack, '/lists/123')).toBe('/lists');

  popped = popHistoryEntry(popped.nextStack);
  expect(popped.target).toBe('/lists');
  expect(resolveBackHref(popped.nextStack, '/lists')).toBe('/');

  popped = popHistoryEntry(popped.nextStack);
  expect(popped.target).toBe('/');
  expect(resolveBackHref(popped.nextStack, '/')).toBeNull();

  // Max cap trimming
  let big: string[] = [];
  for (let i = 0; i < MAX_NAV_HISTORY + 10; i += 1) {
    big = pushHistoryEntry(big, `/page-${i}`);
  }
  expect(big).toHaveLength(MAX_NAV_HISTORY);
  expect(big[0]).toBe('/page-10');

  // Fallbacks when cold-launched
  expect(getFallbackBackHref('/')).toBeNull();
  expect(getFallbackBackHref('/tools/cookbook')).toBe('/tools');
  expect(getFallbackBackHref('/lists/abc')).toBe('/lists');
  expect(getFallbackBackHref('/settings')).toBe('/');
});

test('AppShell disables Go back on cold launch at Home', () => {
  mockPathname = '/';
  render(
    <ThemeProvider>
      <AppShell partnerContact={partnerContact}>
        <div>Home</div>
      </AppShell>
    </ThemeProvider>
  );

  const btn = screen.getByRole('button', { name: 'Go back' });
  expect(btn).toBeDisabled();
});

test('AppShell falls back to /tools on cold launch at /tools/cookbook', () => {
  mockPathname = '/tools/cookbook';
  render(
    <ThemeProvider>
      <AppShell partnerContact={partnerContact}>
        <div>Cookbook</div>
      </AppShell>
    </ThemeProvider>
  );

  const backLink = screen.getByRole('link', { name: 'Go back' });
  expect(backLink).toHaveAttribute('href', '/tools');
});

test('AppShell tracks visited pages and pops cleanly when clicking Go back', () => {
  mockPathname = '/';
  const { rerender } = render(
    <ThemeProvider>
      <AppShell partnerContact={partnerContact}>
        <div>Page</div>
      </AppShell>
    </ThemeProvider>
  );

  mockPathname = '/calendar';
  rerender(
    <ThemeProvider>
      <AppShell partnerContact={partnerContact}>
        <div>Calendar</div>
      </AppShell>
    </ThemeProvider>
  );
  expect(screen.getByRole('link', { name: 'Go back' })).toHaveAttribute('href', '/');

  mockPathname = '/settings';
  rerender(
    <ThemeProvider>
      <AppShell partnerContact={partnerContact}>
        <div>Settings</div>
      </AppShell>
    </ThemeProvider>
  );
  const backFromSettings = screen.getByRole('link', { name: 'Go back' });
  expect(backFromSettings).toHaveAttribute('href', '/calendar');

  fireEvent.click(backFromSettings);
  mockPathname = '/calendar';
  rerender(
    <ThemeProvider>
      <AppShell partnerContact={partnerContact}>
        <div>Calendar</div>
      </AppShell>
    </ThemeProvider>
  );
  expect(screen.getByRole('link', { name: 'Go back' })).toHaveAttribute('href', '/');
  expect(
    JSON.parse(window.sessionStorage.getItem(NAV_HISTORY_STORAGE_KEY) || '[]')
  ).toEqual(['/', '/calendar']);
});

test('AppShell enables Go back on Home when arriving from another page', () => {
  mockPathname = '/lists';
  const { rerender } = render(
    <ThemeProvider>
      <AppShell partnerContact={partnerContact}>
        <div>Lists</div>
      </AppShell>
    </ThemeProvider>
  );

  mockPathname = '/';
  rerender(
    <ThemeProvider>
      <AppShell partnerContact={partnerContact}>
        <div>Home</div>
      </AppShell>
    </ThemeProvider>
  );

  expect(screen.getByRole('link', { name: 'Go back' })).toHaveAttribute(
    'href',
    '/lists'
  );
});

test('AppShell keeps Go back link mounted on click until pathname transitions', () => {
  mockPathname = '/lists';
  const { rerender } = render(
    <ThemeProvider>
      <AppShell partnerContact={partnerContact}>
        <div>Lists</div>
      </AppShell>
    </ThemeProvider>
  );

  mockPathname = '/';
  rerender(
    <ThemeProvider>
      <AppShell partnerContact={partnerContact}>
        <div>Home</div>
      </AppShell>
    </ThemeProvider>
  );

  const backLink = screen.getByRole('link', { name: 'Go back' });
  fireEvent.click(backLink);

  // Link stays mounted while navigation is in flight (never flips to disabled mid-click).
  expect(screen.getByRole('link', { name: 'Go back' })).toBeInTheDocument();
  expect(
    JSON.parse(window.sessionStorage.getItem(NAV_HISTORY_STORAGE_KEY) || '[]')
  ).toEqual(['/lists']);

  mockPathname = '/lists';
  rerender(
    <ThemeProvider>
      <AppShell partnerContact={partnerContact}>
        <div>Lists</div>
      </AppShell>
    </ThemeProvider>
  );

  expect(screen.getByRole('link', { name: 'Go back' })).toHaveAttribute(
    'href',
    '/'
  );
});
