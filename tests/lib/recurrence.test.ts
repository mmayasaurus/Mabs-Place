import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
  expandRecurrence,
  extractUtcDateKey,
  zonedWallClockToUtc,
} from '@/lib/calendar/recurrence';
import type { CalendarEventRow } from '@/lib/types/domain';

function makeEvent(overrides: Partial<CalendarEventRow> = {}): CalendarEventRow {
  return {
    id: 'evt-1',
    source_id: null,
    created_by: 'user-maya',
    title: 'Weekly Check-In',
    description: null,
    location: null,
    color: '#5F8575',
    category: 'general',
    start_at: '2026-03-01T14:00:00.000Z', // 09:00 AM EST (UTC-5)
    end_at: '2026-03-01T15:00:00.000Z',   // 10:00 AM EST (UTC-5)
    all_day: false,
    timezone: 'America/New_York',
    rrule: 'FREQ=WEEKLY;BYDAY=SU',
    recurrence_id: null,
    sync_to_google: false,
    google_event_id: null,
    google_etag: null,
    attachments: [],
    reminder_offsets: [15],
    source_list_item_id: null,
    cancelled: false,
    created_at: '2026-02-01T00:00:00.000Z',
    updated_at: '2026-02-01T00:00:00.000Z',
    ...overrides,
  };
}

function getLocalClock(iso: string, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(iso));

  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') map[part.type] = part.value;
  }
  const hour = map.hour === '24' ? '00' : map.hour;
  return {
    date: `${map.year}-${map.month}-${map.day}`,
    time: `${hour}:${map.minute}`,
  };
}

describe('expandRecurrence', () => {
  test('expandRecurrence preserves local wall-clock hour across America/New_York DST spring-forward and fall-back', () => {
    const springEvent = makeEvent({
      id: 'evt-spring',
      start_at: '2026-03-01T14:00:00.000Z', // Sun Mar 1, 09:00 EST
      end_at: '2026-03-01T15:00:00.000Z',
      timezone: 'America/New_York',
      rrule: 'FREQ=WEEKLY;BYDAY=SU',
    });

    const springOccurrences = expandRecurrence(
      springEvent,
      new Date('2026-03-01T00:00:00.000Z'),
      new Date('2026-03-22T23:59:59.999Z')
    );

    expect(springOccurrences).toHaveLength(4);
    expect(
      springOccurrences.map((occ) => getLocalClock(occ.start_at, 'America/New_York'))
    ).toEqual([
      { date: '2026-03-01', time: '09:00' }, // EST (UTC-5) -> 14:00Z
      { date: '2026-03-08', time: '09:00' }, // EDT (UTC-4) -> 13:00Z (spring-forward!)
      { date: '2026-03-15', time: '09:00' }, // EDT (UTC-4) -> 13:00Z
      { date: '2026-03-22', time: '09:00' }, // EDT (UTC-4) -> 13:00Z
    ]);
    expect(springOccurrences[0].start_at).toBe('2026-03-01T14:00:00.000Z');
    expect(springOccurrences[1].start_at).toBe('2026-03-08T13:00:00.000Z');
    expect(springOccurrences[1].end_at).toBe('2026-03-08T14:00:00.000Z');

    const fallEvent = makeEvent({
      id: 'evt-fall',
      start_at: '2026-10-25T13:00:00.000Z', // Sun Oct 25, 09:00 EDT
      end_at: '2026-10-25T14:00:00.000Z',
      timezone: 'America/New_York',
      rrule: 'FREQ=WEEKLY;BYDAY=SU',
    });

    const fallOccurrences = expandRecurrence(
      fallEvent,
      new Date('2026-10-25T00:00:00.000Z'),
      new Date('2026-11-15T23:59:59.999Z')
    );

    expect(fallOccurrences).toHaveLength(4);
    expect(
      fallOccurrences.map((occ) => getLocalClock(occ.start_at, 'America/New_York'))
    ).toEqual([
      { date: '2026-10-25', time: '09:00' }, // EDT (UTC-4) -> 13:00Z
      { date: '2026-11-01', time: '09:00' }, // EST (UTC-5) -> 14:00Z (fall-back!)
      { date: '2026-11-08', time: '09:00' }, // EST (UTC-5) -> 14:00Z
      { date: '2026-11-15', time: '09:00' }, // EST (UTC-5) -> 14:00Z
    ]);
    expect(fallOccurrences[0].start_at).toBe('2026-10-25T13:00:00.000Z');
    expect(fallOccurrences[1].start_at).toBe('2026-11-01T14:00:00.000Z');
    expect(fallOccurrences[1].end_at).toBe('2026-11-01T15:00:00.000Z');
  });

  test('handles daily recurrence across spring-forward preserving 08:30 local time', () => {
    const dailyEvent = makeEvent({
      id: 'evt-daily',
      start_at: '2026-03-07T13:30:00.000Z', // 08:30 EST
      end_at: '2026-03-07T14:00:00.000Z',
      timezone: 'America/New_York',
      rrule: 'RRULE:FREQ=DAILY;COUNT=3',
    });

    const occurrences = expandRecurrence(
      dailyEvent,
      new Date('2026-03-07T00:00:00.000Z'),
      new Date('2026-03-10T23:59:59.999Z')
    );

    expect(
      occurrences.map((occ) => getLocalClock(occ.start_at, 'America/New_York'))
    ).toEqual([
      { date: '2026-03-07', time: '08:30' },
      { date: '2026-03-08', time: '08:30' },
      { date: '2026-03-09', time: '08:30' },
    ]);
  });

  test('handles all_day events strictly by UTC YYYY-MM-DD prefix without shifting earlier in America/New_York', () => {
    const linkedListEvent = makeEvent({
      id: 'evt-list-item',
      title: 'Vet Appointment Reminder',
      start_at: '2026-03-08T00:00:00.000Z',
      end_at: '2026-03-08T23:59:59.999Z',
      all_day: true,
      timezone: 'America/New_York',
      rrule: null,
    });

    expect(extractUtcDateKey(linkedListEvent.start_at)).toBe('2026-03-08');

    const single = expandRecurrence(
      linkedListEvent,
      new Date('2026-03-08T05:00:00.000Z'),
      new Date('2026-03-09T03:59:59.999Z')
    );
    expect(single).toHaveLength(1);
    expect(single[0].all_day_start_date).toBe('2026-03-08');
    expect(single[0].all_day_end_date).toBe('2026-03-08');
    expect(single[0].start_at).toBe('2026-03-08T00:00:00.000Z');
    expect(single[0].end_at).toBe('2026-03-08T23:59:59.999Z');

    const recurringAllDay = makeEvent({
      id: 'evt-all-day-rec',
      start_at: '2026-03-01T00:00:00.000Z',
      end_at: '2026-03-01T23:59:59.999Z',
      all_day: true,
      timezone: 'America/New_York',
      rrule: 'FREQ=MONTHLY;BYMONTHDAY=1',
    });

    const monthly = expandRecurrence(
      recurringAllDay,
      new Date('2026-03-01T00:00:00.000Z'),
      new Date('2026-05-05T00:00:00.000Z')
    );
    expect(monthly.map((occ) => occ.all_day_start_date)).toEqual([
      '2026-03-01',
      '2026-04-01',
      '2026-05-01',
    ]);
  });

  test('skips cancelled events and handles zonedWallClockToUtc cleanly', () => {
    const cancelled = makeEvent({ cancelled: true });
    expect(
      expandRecurrence(
        cancelled,
        new Date('2026-03-01T00:00:00.000Z'),
        new Date('2026-04-01T00:00:00.000Z')
      )
    ).toEqual([]);

    const utc = zonedWallClockToUtc(
      { year: 2026, month: 3, day: 8, hour: 9, minute: 0, second: 0, ms: 0 },
      'America/New_York'
    );
    expect(utc.toISOString()).toBe('2026-03-08T13:00:00.000Z');
  });

  test('recurrence module contains zero Node-only imports for Edge Function reuse', () => {
    const source = readFileSync(
      resolve(process.cwd(), 'src/lib/calendar/recurrence.ts'),
      'utf8'
    );
    expect(source).not.toMatch(/from\s+['"]node:/);
    expect(source).not.toMatch(/require\(['"]node:/);
    expect(source).not.toMatch(/\bprocess\.env\b/);
  });
});
