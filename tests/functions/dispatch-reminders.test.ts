import { describe, expect, test } from 'vitest';
import {
  buildReminderDispatchKey,
  findDueReminders,
  verifyCronSecret,
} from '../../supabase/functions/dispatch-reminders/logic';
import type { CalendarEventRow } from '@/lib/types/domain';

function makeEvent(
  overrides: Partial<CalendarEventRow> = {}
): CalendarEventRow {
  return {
    id: 'evt-1',
    source_id: null,
    created_by: 'user-maya',
    title: 'Vet Visit for Mabel',
    description: 'Annual checkup',
    location: 'Neighborhood Vet',
    color: null,
    category: 'pet',
    start_at: '2026-12-20T15:15:00.000Z',
    end_at: '2026-12-20T16:00:00.000Z',
    all_day: false,
    timezone: 'UTC',
    rrule: null,
    recurrence_id: null,
    sync_to_google: false,
    google_event_id: null,
    google_etag: null,
    attachments: [],
    reminder_offsets: [15],
    source_list_item_id: null,
    cancelled: false,
    created_at: '2026-12-19T12:00:00.000Z',
    updated_at: '2026-12-19T12:00:00.000Z',
    ...overrides,
  };
}

describe('dispatch-reminders logic', () => {
  test('findDueReminders fires exactly once inside the 1-minute window and skips reminders already in reminder_dispatches', () => {
    const event = makeEvent();
    const beforeWindow = new Date('2026-12-20T14:59:59.000Z');
    const inWindow = new Date('2026-12-20T15:00:30.000Z');
    const afterWindow = new Date('2026-12-20T15:01:01.000Z');

    // Too early: reminderAt is 15:00:00Z, window at 14:59:59Z is [14:58:59Z, 14:59:59Z]
    expect(findDueReminders([event], beforeWindow, new Set())).toEqual([]);

    // Inside window: reminderAt 15:00:00Z is in [14:59:30Z, 15:00:30Z]
    const due = findDueReminders([event], inWindow, new Set());
    expect(due).toHaveLength(1);
    expect(due[0]).toMatchObject({
      eventId: 'evt-1',
      occurrenceStart: '2026-12-20T15:15:00.000Z',
      userId: 'user-maya',
      offsetMinutes: 15,
    });

    // Already recorded in reminder_dispatches -> skipped
    const alreadyDispatched = new Set([
      buildReminderDispatchKey(
        'evt-1',
        '2026-12-20T15:15:00.000Z',
        'user-maya',
        15
      ),
    ]);
    expect(findDueReminders([event], inWindow, alreadyDispatched)).toEqual([]);

    // Past window: window at 15:01:01Z is [15:00:01Z, 15:01:01Z]
    expect(findDueReminders([event], afterWindow, new Set())).toEqual([]);
  });

  test('findDueReminders skips attendees whose rsvp_status is declined', () => {
    const event = makeEvent();
    const now = new Date('2026-12-20T15:00:10.000Z');

    const due = findDueReminders([event], now, new Set(), {
      attendees: [
        {
          event_id: 'evt-1',
          user_id: 'user-maya',
          rsvp_status: 'accepted',
        },
        {
          event_id: 'evt-1',
          user_id: 'user-sheridan',
          rsvp_status: 'declined',
        },
      ],
    });

    expect(due.map((r) => r.userId)).toEqual(['user-maya']);
  });

  test('findDueReminders respects calendar and push_google_synced_reminders notification prefs', () => {
    const googleEvent = makeEvent({
      id: 'evt-google',
      source_id: 'source-google-1',
      sync_to_google: true,
    });
    const now = new Date('2026-12-20T15:00:10.000Z');

    const due = findDueReminders([googleEvent], now, new Set(), {
      attendees: [
        {
          event_id: 'evt-google',
          user_id: 'user-maya',
          rsvp_status: 'accepted',
        },
        {
          event_id: 'evt-google',
          user_id: 'user-sheridan',
          rsvp_status: 'tentative',
        },
      ],
      profiles: [
        {
          id: 'user-maya',
          notification_prefs: {
            calendar: true,
            push_google_synced_reminders: false,
          },
        },
        {
          id: 'user-sheridan',
          notification_prefs: {
            calendar: true,
            push_google_synced_reminders: true,
          },
        },
      ],
    });

    expect(due.map((r) => r.userId)).toEqual(['user-sheridan']);
    expect(due[0]?.isGoogleSyncedEvent).toBe(true);
  });

  test('findDueReminders expands recurring events and skips cancelled events or cancelled overrides', () => {
    const parent = makeEvent({
      id: 'evt-recurring',
      start_at: '2026-12-13T15:15:00.000Z',
      end_at: '2026-12-13T16:00:00.000Z',
      rrule: 'FREQ=WEEKLY',
    });
    const cancelledOverride = makeEvent({
      id: 'evt-override-cancelled',
      start_at: '2026-12-20T15:15:00.000Z',
      end_at: '2026-12-20T16:00:00.000Z',
      recurrence_id: 'evt-recurring::2026-12-20T15:15:00.000Z',
      cancelled: true,
    });
    const now = new Date('2026-12-20T15:00:00.000Z');

    // Without cancelled override, weekly recurrence fires on Dec 20
    expect(findDueReminders([parent], now, new Set())).toHaveLength(1);

    // With cancelled override for Dec 20, recurrence is suppressed
    expect(
      findDueReminders([parent, cancelledOverride], now, new Set())
    ).toEqual([]);
  });

  test('verifyCronSecret compares secrets strictly and rejects missing values', () => {
    expect(verifyCronSecret('super-secret-token', 'super-secret-token')).toBe(
      true
    );
    expect(verifyCronSecret('super-secret-tokeN', 'super-secret-token')).toBe(
      false
    );
    expect(verifyCronSecret('short', 'super-secret-token')).toBe(false);
    expect(verifyCronSecret(null, 'super-secret-token')).toBe(false);
    expect(verifyCronSecret('super-secret-token', undefined)).toBe(false);
    expect(verifyCronSecret('', '')).toBe(false);
  });
});
