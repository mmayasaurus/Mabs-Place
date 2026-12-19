import { describe, expect, test, vi } from 'vitest';
import {
  ATTENDEE_QUERY_CHUNK_SIZE,
  buildReminderDispatchKey,
  chunkArray,
  dispatchDueReminders,
  findDueReminders,
  verifyCronSecret,
} from '../../supabase/functions/dispatch-reminders/logic';
import type { CalendarEventRow } from '../../supabase/functions/dispatch-reminders/types';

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

  test('findDueReminders suppresses non-Google events when calendar pref is false', () => {
    const event = makeEvent({
      id: 'evt-native',
      source_id: null,
      sync_to_google: false,
    });
    const now = new Date('2026-12-20T15:00:10.000Z');

    const due = findDueReminders([event], now, new Set(), {
      profiles: [
        {
          id: 'user-maya',
          notification_prefs: {
            calendar: false,
            push_google_synced_reminders: true,
          },
        },
      ],
    });

    expect(due).toEqual([]);
  });

  test('findDueReminders skips disabled calendar_sources and treats native sources as non-Google', () => {
    const disabledGoogleEvent = makeEvent({
      id: 'evt-disabled-src',
      source_id: 'src-disabled',
      sync_to_google: false,
    });
    const nativeSourceEvent = makeEvent({
      id: 'evt-native-src',
      source_id: 'src-native',
      sync_to_google: false,
    });
    const enabledGoogleEvent = makeEvent({
      id: 'evt-google-src',
      source_id: 'src-google',
      sync_to_google: false,
    });
    const now = new Date('2026-12-20T15:00:10.000Z');

    const due = findDueReminders(
      [disabledGoogleEvent, nativeSourceEvent, enabledGoogleEvent],
      now,
      new Set(),
      {
        sources: [
          { id: 'src-disabled', provider: 'google', is_enabled: false },
          { id: 'src-native', provider: 'native', is_enabled: true },
          { id: 'src-google', provider: 'google', is_enabled: true },
        ],
        profiles: [
          {
            id: 'user-maya',
            notification_prefs: {
              calendar: true,
              push_google_synced_reminders: false,
            },
          },
        ],
      }
    );

    expect(due.map((r) => ({ id: r.eventId, google: r.isGoogleSyncedEvent }))).toEqual([
      { id: 'evt-native-src', google: false },
    ]);
  });

  test('dispatchDueReminders returns early without claiming reminder_dispatches when vapidConfig is missing', async () => {
    const due = findDueReminders(
      [makeEvent()],
      new Date('2026-12-20T15:00:10.000Z'),
      new Set()
    );
    expect(due).toHaveLength(1);

    const claimSlot = vi.fn();
    const updateSlotStatus = vi.fn();
    const loadSubscriptions = vi.fn();
    const sendPush = vi.fn();
    const pruneSubscriptions = vi.fn();

    const summary = await dispatchDueReminders(due, {
      vapidConfig: null,
      checkedCount: 1,
      claimSlot,
      updateSlotStatus,
      loadSubscriptions,
      sendPush,
      pruneSubscriptions,
    });

    expect(summary).toEqual({
      checked: 1,
      due: 1,
      dispatched: 0,
      skipped: 1,
      pruned: 0,
    });
    expect(claimSlot).not.toHaveBeenCalled();
    expect(updateSlotStatus).not.toHaveBeenCalled();
    expect(loadSubscriptions).not.toHaveBeenCalled();
    expect(sendPush).not.toHaveBeenCalled();
    expect(pruneSubscriptions).not.toHaveBeenCalled();
  });

  test('chunkArray splits large event ID lists cleanly for attendee queries', () => {
    const ids = Array.from({ length: ATTENDEE_QUERY_CHUNK_SIZE + 5 }, (_, i) => `e-${i}`);
    const chunks = chunkArray(ids, ATTENDEE_QUERY_CHUNK_SIZE);
    expect(chunks).toHaveLength(2);
    expect(chunks[0]).toHaveLength(ATTENDEE_QUERY_CHUNK_SIZE);
    expect(chunks[1]).toHaveLength(5);
  });

  test('findDueReminders anchors all-day events at offset=0 to 09:00 local time across EST and EDT', () => {
    const winterAllDay = makeEvent({
      id: 'evt-all-day-est',
      title: 'Winter Errand',
      all_day: true,
      timezone: 'America/New_York',
      start_at: '2026-12-20T00:00:00.000Z',
      end_at: '2026-12-20T23:59:59.999Z',
      reminder_offsets: [0],
    });
    const summerAllDay = makeEvent({
      id: 'evt-all-day-edt',
      title: 'Summer Picnic',
      all_day: true,
      timezone: 'America/New_York',
      start_at: '2026-07-20T00:00:00.000Z',
      end_at: '2026-07-20T23:59:59.999Z',
      reminder_offsets: [0],
    });

    // EST (UTC-5): must NOT fire at 00:00Z, MUST fire at 14:00Z (09:00 EST)
    expect(
      findDueReminders([winterAllDay], new Date('2026-12-20T00:00:10.000Z'), new Set())
    ).toEqual([]);
    expect(
      findDueReminders([winterAllDay], new Date('2026-12-20T13:59:00.000Z'), new Set())
    ).toEqual([]);
    const estDue = findDueReminders(
      [winterAllDay],
      new Date('2026-12-20T14:00:10.000Z'),
      new Set()
    );
    expect(estDue).toHaveLength(1);
    expect(estDue[0]?.eventId).toBe('evt-all-day-est');

    // EDT (UTC-4): must NOT fire at 00:00Z, MUST fire at 13:00Z (09:00 EDT)
    expect(
      findDueReminders([summerAllDay], new Date('2026-07-20T00:00:10.000Z'), new Set())
    ).toEqual([]);
    expect(
      findDueReminders([summerAllDay], new Date('2026-07-20T12:59:00.000Z'), new Set())
    ).toEqual([]);
    const edtDue = findDueReminders(
      [summerAllDay],
      new Date('2026-07-20T13:00:10.000Z'),
      new Set()
    );
    expect(edtDue).toHaveLength(1);
    expect(edtDue[0]?.eventId).toBe('evt-all-day-edt');
  });

  test('findDueReminders suppresses parent occurrence when non-cancelled override has empty reminder_offsets', () => {
    const parent = makeEvent({
      id: 'evt-series',
      start_at: '2026-12-13T15:15:00.000Z',
      end_at: '2026-12-13T16:00:00.000Z',
      rrule: 'FREQ=WEEKLY',
      reminder_offsets: [15],
    });
    const mutedOverride = makeEvent({
      id: 'evt-override-muted',
      start_at: '2026-12-20T15:15:00.000Z',
      end_at: '2026-12-20T16:00:00.000Z',
      recurrence_id: 'evt-series::2026-12-20T15:15:00.000Z',
      reminder_offsets: [],
      cancelled: false,
    });
    expect(
      findDueReminders(
        [parent, mutedOverride],
        new Date('2026-12-20T15:00:10.000Z'),
        new Set()
      )
    ).toEqual([]);
  });
});
