import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import {
  CountdownsWidget,
  computeDaysRemaining,
} from '@/components/home/countdowns-widget';

afterEach(() => {
  cleanup();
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
