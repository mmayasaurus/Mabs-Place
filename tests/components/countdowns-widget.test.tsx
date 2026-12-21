import 'fake-indexeddb/auto';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { MABS_DB_NAME, closeMabsDb } from '@/lib/offline/db';
import { readCache, writeCache } from '@/lib/offline/sync-engine';
import {
  CountdownsWidget,
  computeDaysRemaining,
} from '@/components/home/countdowns-widget';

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
});

test('computeDaysRemaining handles future, today, and past calendar dates without UTC drift', () => {
  const now = new Date(2026, 11, 19, 23, 30); // Dec 19, 2026 11:30 PM local
  expect(computeDaysRemaining('2026-12-25', now)).toBe(6);
  expect(computeDaysRemaining('2026-12-19', now)).toBe(0);
  expect(computeDaysRemaining('2026-12-15', now)).toBe(-4);
  expect(computeDaysRemaining('2026-12-20T00:00:00Z', now)).toBe(1);
});

test('CountdownsWidget renders days-remaining pills cleanly for upcoming, today, and past dates', () => {
  const formatLocalDate = (offsetDays: number) => {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  render(
    <CountdownsWidget
      currentUserId="user-maya"
      initialCountdowns={[
        {
          id: 'cd-1',
          title: 'Cabin Trip',
          target_date: formatLocalDate(5),
          color: 'sage',
          icon: 'plane',
          notes: null,
          created_by: 'user-maya',
          created_at: '2026-12-19T12:00:00.000Z',
          updated_at: '2026-12-19T12:00:00.000Z',
        },
        {
          id: 'cd-2',
          title: 'Date Night',
          target_date: formatLocalDate(0),
          color: 'blush',
          icon: 'heart',
          notes: null,
          created_by: 'user-maya',
          created_at: '2026-12-19T12:00:00.000Z',
          updated_at: '2026-12-19T12:00:00.000Z',
        },
        {
          id: 'cd-3',
          title: 'Move-in Day',
          target_date: formatLocalDate(-3),
          color: 'olive',
          icon: 'home',
          notes: null,
          created_by: 'user-maya',
          created_at: '2026-12-19T12:00:00.000Z',
          updated_at: '2026-12-19T12:00:00.000Z',
        },
      ]}
    />
  );

  expect(screen.getByText('5 days left')).toBeInTheDocument();
  expect(screen.getByText('Today!')).toBeInTheDocument();
  expect(screen.getByText('3 days ago')).toBeInTheDocument();
});

test('CountdownsWidget does not resurrect stale cached countdown when authoritative server fetch succeeds', async () => {
  await writeCache('countdowns', [
    {
      id: 'cd-deleted',
      title: 'Cancelled Trip',
      target_date: '2027-01-15',
      color: 'sage',
      icon: 'plane',
      notes: null,
      created_by: 'user-maya',
      created_at: '2026-12-18T12:00:00.000Z',
      updated_at: '2026-12-18T12:00:00.000Z',
    },
  ]);

  render(
    <CountdownsWidget
      currentUserId="user-maya"
      initialCountdowns={[]}
      serverLoaded
    />
  );

  await waitFor(async () => {
    const cached = await readCache('countdowns');
    expect(cached).toHaveLength(0);
  });
  expect(screen.queryByText('Cancelled Trip')).not.toBeInTheDocument();
});

test('CountdownsWidget renders multiple compact single-line countdowns across xs, sm, and tall', () => {
  const formatLocalDate = (offsetDays: number) => {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  const makeItem = (id: string, title: string, offsetDays: number) => ({
    id,
    title,
    target_date: formatLocalDate(offsetDays),
    color: 'sage',
    icon: 'gift',
    notes: null,
    created_by: 'user-maya',
    created_at: '2026-12-19T12:00:00.000Z',
    updated_at: '2026-12-19T12:00:00.000Z',
  });

  const fourItems = [
    makeItem('c-1', 'Birthday', 5),
    makeItem('c-2', 'Anniversary', 0),
    makeItem('c-3', 'Flight', 12),
    makeItem('c-4', 'Move-in', -3),
  ];

  const { unmount } = render(
    <CountdownsWidget
      currentUserId="user-maya"
      size="sm"
      initialCountdowns={fourItems}
    />
  );

  expect(screen.getByText('Birthday')).toBeInTheDocument();
  expect(screen.getByText('Anniversary')).toBeInTheDocument();
  expect(screen.getByText('Flight')).toBeInTheDocument();
  expect(screen.queryByText('Move-in')).not.toBeInTheDocument();
  expect(screen.getByText('5d')).toBeInTheDocument();
  expect(screen.getByText('Today')).toBeInTheDocument();
  expect(screen.getByText('12d')).toBeInTheDocument();
  expect(screen.getByText('+1 more')).toBeInTheDocument();
  unmount();

  const { unmount: unmountXs } = render(
    <CountdownsWidget
      currentUserId="user-maya"
      size="xs"
      initialCountdowns={fourItems}
    />
  );
  expect(screen.getByText('Anniversary')).toBeInTheDocument();
  expect(screen.getByText('Birthday')).toBeInTheDocument();
  expect(screen.queryByText('Flight')).not.toBeInTheDocument();
  expect(screen.getByText('Today')).toBeInTheDocument();
  expect(screen.getByText('5d')).toBeInTheDocument();
  unmountXs();

  const sevenItems = [
    makeItem('t-1', 'One', 1),
    makeItem('t-2', 'Two', 2),
    makeItem('t-3', 'Three', 3),
    makeItem('t-4', 'Four', 4),
    makeItem('t-5', 'Five', 5),
    makeItem('t-6', 'Six', 6),
    makeItem('t-7', 'Seven', 7),
  ];
  render(
    <CountdownsWidget
      currentUserId="user-maya"
      size="tall"
      initialCountdowns={sevenItems}
    />
  );
  for (const label of ['One', 'Two', 'Three', 'Four', 'Five', 'Six']) {
    expect(screen.getByText(label)).toBeInTheDocument();
  }
  expect(screen.queryByText('Seven')).not.toBeInTheDocument();
});
