import 'fake-indexeddb/auto';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { HomeDashboard } from '@/components/home/home-dashboard';
import { MABS_DB_NAME, closeMabsDb } from '@/lib/offline/db';
import type { ListRow } from '@/lib/types/domain';

function makeList(
  overrides: Partial<ListRow> & Pick<ListRow, 'id' | 'name' | 'type'>
): ListRow {
  return {
    slug: null,
    icon: 'list',
    color: 'sage',
    is_default: false,
    sort_order: 0,
    created_by: null,
    created_at: '2026-12-19T12:00:00.000Z',
    updated_at: '2026-12-19T12:00:00.000Z',
    ...overrides,
  };
}

const GROCERIES = makeList({
  id: 'list-groceries',
  slug: 'groceries',
  name: 'Groceries',
  type: 'grocery',
  is_default: true,
});

const WATCH = makeList({
  id: 'list-watch',
  slug: 'things-to-watch',
  name: 'Things to Watch',
  type: 'watch',
  is_default: true,
});

async function resetDatabase(): Promise<void> {
  await closeMabsDb();
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(MABS_DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => resolve();
  });
}

beforeEach(async () => {
  await resetDatabase();
});

afterEach(async () => {
  cleanup();
  await resetDatabase();
  vi.restoreAllMocks();
});

test('Reorder mode exposes move controls for built-in widgets and lists and updates DOM order', async () => {
  const { container } = render(
    <HomeDashboard
      currentUserId="user-maya"
      currentUserName="Maya"
      profilesById={{ 'user-maya': 'Maya', 'user-sheridan': 'Sheridan' }}
      savedWidgetOrder={null}
      initialNotes={[]}
      initialCountdowns={[]}
      initialCareLogs={[]}
      initialLists={[GROCERIES, WATCH]}
      initialListItems={[]}
    />
  );

  const getWidgetOrder = () =>
    Array.from(container.querySelectorAll('[data-widget-id]')).map((el) =>
      el.getAttribute('data-widget-id')
    );

  expect(getWidgetOrder()).toEqual([
    'widget:bulletin',
    'widget:mabel-care',
    'widget:countdowns',
    'list-groceries',
    'list-watch',
  ]);

  fireEvent.click(screen.getByRole('button', { name: /^reorder$/i }));

  expect(screen.getByRole('button', { name: /move bulletin board down/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /move mabel care up/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /move countdowns down/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /move groceries up/i })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /move bulletin board down/i }));

  await waitFor(() => {
    expect(getWidgetOrder()).toEqual([
      'widget:mabel-care',
      'widget:bulletin',
      'widget:countdowns',
      'list-groceries',
      'list-watch',
    ]);
  });

  // Moving Groceries up swaps it ahead of Countdowns
  fireEvent.click(screen.getByRole('button', { name: /move groceries up/i }));

  await waitFor(() => {
    expect(getWidgetOrder()).toEqual([
      'widget:mabel-care',
      'widget:bulletin',
      'list-groceries',
      'widget:countdowns',
      'list-watch',
    ]);
  });
});

test('Customize drawer lists built-in widgets and lists together', () => {
  render(
    <HomeDashboard
      currentUserId="user-maya"
      currentUserName="Maya"
      profilesById={{ 'user-maya': 'Maya' }}
      savedWidgetOrder={['widget:mabel-care', 'list-groceries']}
      initialNotes={[]}
      initialCountdowns={[]}
      initialCareLogs={[]}
      initialLists={[GROCERIES, WATCH]}
      initialListItems={[]}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /^customize$/i }));

  const dialog = screen.getByRole('dialog', { name: /customize home/i });
  expect(dialog).toBeInTheDocument();
  expect(screen.getByText('Available widgets & lists')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /move mabel care up in drawer/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /move groceries down in drawer/i })).toBeInTheDocument();
});
