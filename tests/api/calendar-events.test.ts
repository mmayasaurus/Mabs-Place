import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { encryptSecret } from '@/lib/crypto/tokens';

const TEST_KEY_HEX =
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

const mockRequireHouseholdUser = vi.fn();
const mockCreateSupabaseServiceClient = vi.fn();
const mockUpsertGoogleEvent = vi.fn();
const mockUpdateGoogleRsvp = vi.fn();
const mockDeleteGoogleEvent = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  requireHouseholdUser: () => mockRequireHouseholdUser(),
  createSupabaseServiceClient: () => mockCreateSupabaseServiceClient(),
}));

vi.mock('@/lib/google/calendar-client', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/lib/google/calendar-client')>();
  return {
    ...actual,
    upsertGoogleEvent: (...args: unknown[]) => mockUpsertGoogleEvent(...args),
    updateGoogleRsvp: (...args: unknown[]) => mockUpdateGoogleRsvp(...args),
    deleteGoogleEvent: (...args: unknown[]) => mockDeleteGoogleEvent(...args),
  };
});

import {
  DELETE as eventsDELETE,
  GET as eventsGET,
  PATCH as eventsPATCH,
  POST as eventsPOST,
} from '@/app/api/calendar/events/route';
import { POST as rsvpPOST } from '@/app/api/calendar/rsvp/route';

interface MockDbState {
  profiles: Array<Record<string, unknown>>;
  oauth_tokens: Array<Record<string, unknown>>;
  calendar_sources: Array<Record<string, unknown>>;
  calendar_events: Array<Record<string, unknown>>;
  event_attendees: Array<Record<string, unknown>>;
}

interface MockSupabaseOptions {
  maxRows?: number;
  onInQuery?: (table: keyof MockDbState, col: string, count: number) => void;
}

function createMockSupabase(db: MockDbState, options?: MockSupabaseOptions) {
  function makeBuilder(table: keyof MockDbState) {
    const filters: Array<(row: Record<string, unknown>) => boolean> = [];
    const orders: Array<{ col: string; ascending: boolean }> = [];
    let rangeFrom: number | null = null;
    let rangeTo: number | null = null;
    let operation: 'select' | 'insert' | 'update' | 'upsert' | 'delete' =
      'select';
    let payload: Record<string, unknown> | Array<Record<string, unknown>> | null =
      null;
    let onConflictCols: string[] = [];

    const execute = () => {
      const rows = db[table];

      if (operation === 'insert' && payload) {
        const items = Array.isArray(payload) ? payload : [payload];
        const inserted = items.map((item, idx) => {
          const created = {
            id: item.id ?? `${table}-${rows.length + idx + 1}`,
            created_at: '2026-12-19T18:00:00.000Z',
            updated_at: '2026-12-19T18:00:00.000Z',
            attachments: [],
            reminder_offsets: [],
            cancelled: false,
            ...item,
          };
          rows.push(created);
          return created;
        });
        return inserted;
      }

      if (operation === 'upsert' && payload) {
        const items = Array.isArray(payload) ? payload : [payload];
        const out: Array<Record<string, unknown>> = [];
        for (const item of items) {
          const existing =
            onConflictCols.length > 0
              ? rows.find((row) =>
                  onConflictCols.every((col) => row[col] === item[col])
                )
              : undefined;
          if (existing) {
            Object.assign(existing, item, {
              updated_at: '2026-12-19T18:05:00.000Z',
            });
            out.push(existing);
          } else {
            const created = {
              id: item.id ?? `${table}-${rows.length + 1}`,
              created_at: '2026-12-19T18:00:00.000Z',
              updated_at: '2026-12-19T18:00:00.000Z',
              ...item,
            };
            rows.push(created);
            out.push(created);
          }
        }
        return out;
      }

      if (operation === 'update' && payload && !Array.isArray(payload)) {
        const matched: Array<Record<string, unknown>> = [];
        for (const row of rows) {
          if (filters.every((fn) => fn(row))) {
            Object.assign(row, payload, {
              updated_at: '2026-12-19T18:05:00.000Z',
            });
            matched.push(row);
          }
        }
        return matched;
      }

      if (operation === 'delete') {
        const kept: Array<Record<string, unknown>> = [];
        const removed: Array<Record<string, unknown>> = [];
        for (const row of rows) {
          if (filters.every((fn) => fn(row))) removed.push(row);
          else kept.push(row);
        }
        db[table] = kept;
        return removed;
      }

      let result = rows.filter((row) => filters.every((fn) => fn(row)));
      if (orders.length > 0) {
        result = [...result].sort((a, b) => {
          for (const { col, ascending } of orders) {
            const av = a[col];
            const bv = b[col];
            if (av === bv) continue;
            if (av === undefined || av === null) return ascending ? 1 : -1;
            if (bv === undefined || bv === null) return ascending ? -1 : 1;
            const cmp = String(av).localeCompare(String(bv));
            if (cmp !== 0) return ascending ? cmp : -cmp;
          }
          return 0;
        });
      }
      if (rangeFrom !== null && rangeTo !== null) {
        const requestedEnd = rangeTo + 1;
        const cappedEnd =
          options?.maxRows !== undefined
            ? Math.min(requestedEnd, rangeFrom + options.maxRows)
            : requestedEnd;
        result = result.slice(rangeFrom, cappedEnd);
      } else if (options?.maxRows !== undefined) {
        result = result.slice(0, options.maxRows);
      }
      return result;
    };

    const builder: Record<string, unknown> = {
      select() {
        return builder;
      },
      insert(next: Record<string, unknown> | Array<Record<string, unknown>>) {
        operation = 'insert';
        payload = next;
        return builder;
      },
      upsert(
        next: Record<string, unknown> | Array<Record<string, unknown>>,
        opts?: { onConflict?: string }
      ) {
        operation = 'upsert';
        payload = next;
        onConflictCols = opts?.onConflict
          ? opts.onConflict.split(',').map((s) => s.trim())
          : [];
        return builder;
      },
      update(next: Record<string, unknown>) {
        operation = 'update';
        payload = next;
        return builder;
      },
      delete() {
        operation = 'delete';
        return builder;
      },
      eq(col: string, val: unknown) {
        filters.push((row) => row[col] === val);
        return builder;
      },
      in(col: string, vals: unknown[]) {
        options?.onInQuery?.(table, col, vals.length);
        filters.push((row) => vals.includes(row[col]));
        return builder;
      },
      order(col: string, opts?: { ascending?: boolean }) {
        orders.push({ col, ascending: opts?.ascending !== false });
        return builder;
      },
      range(from: number, to: number) {
        rangeFrom = from;
        rangeTo = to;
        return builder;
      },
      async maybeSingle() {
        const result = execute();
        return { data: result[0] ?? null, error: null };
      },
      async single() {
        const result = execute();
        if (!result[0]) return { data: null, error: { message: 'Not found' } };
        return { data: result[0], error: null };
      },
      then(
        onFulfilled: (value: { data: Record<string, unknown>[]; error: null }) => unknown,
        onRejected?: (reason: unknown) => unknown
      ) {
        return Promise.resolve({ data: execute(), error: null }).then(
          onFulfilled,
          onRejected
        );
      },
    };

    return builder;
  }

  return {
    from(table: keyof MockDbState) {
      return makeBuilder(table);
    },
  };
}

describe('/api/calendar/events and /api/calendar/rsvp', () => {
  let db: MockDbState;
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.TOKEN_ENCRYPTION_KEY = TEST_KEY_HEX;
    process.env.ALLOWED_EMAILS = 'maya@example.com,sheridan@example.com';
    process.env.NEXT_PUBLIC_APP_URL = 'https://mabs.example.com';

    db = {
      profiles: [
        { id: 'user-maya', email: 'maya@example.com', display_name: 'Maya' },
        {
          id: 'user-sheridan',
          email: 'sheridan@example.com',
          display_name: 'Sheridan',
        },
      ],
      oauth_tokens: [
        {
          user_id: 'user-maya',
          provider: 'google',
          encrypted_access_token: encryptSecret('maya-access', TEST_KEY_HEX),
          encrypted_refresh_token: encryptSecret('maya-refresh', TEST_KEY_HEX),
          scopes: ['https://www.googleapis.com/auth/calendar'],
          expires_at: '2099-01-01T00:00:00.000Z',
          needs_reconnect: false,
          last_error: null,
        },
      ],
      calendar_sources: [
        {
          id: 'src-maya-primary',
          owner_id: 'user-maya',
          provider: 'google',
          google_calendar_id: 'primary',
          name: 'Maya',
          color: '#5F8575',
          is_primary: true,
          is_shared: false,
          is_enabled: true,
          access_role: 'owner',
          sync_token: null,
          last_synced_at: null,
        },
        {
          id: 'src-sheridan-primary',
          owner_id: 'user-sheridan',
          provider: 'google',
          google_calendar_id: 'primary',
          name: 'Sheridan',
          color: '#A8B44A',
          is_primary: true,
          is_shared: false,
          is_enabled: true,
          access_role: 'owner',
          sync_token: null,
          last_synced_at: null,
        },
        {
          id: 'src-shared',
          owner_id: 'user-maya',
          provider: 'google',
          google_calendar_id: 'shared-cal-id',
          name: 'Maya & Sheridan',
          color: '#F2A7B5',
          is_primary: false,
          is_shared: true,
          is_enabled: true,
          access_role: 'owner',
          sync_token: null,
          last_synced_at: null,
        },
        {
          id: 'src-sheridan-private-work',
          owner_id: 'user-sheridan',
          provider: 'google',
          google_calendar_id: 'work-cal-id',
          name: 'Sheridan Work',
          color: '#777777',
          is_primary: false,
          is_shared: false,
          is_enabled: false,
          access_role: 'owner',
          sync_token: null,
          last_synced_at: null,
        },
      ],
      calendar_events: [
        {
          id: 'evt-sheridan-primary',
          source_id: 'src-sheridan-primary',
          created_by: 'user-sheridan',
          title: 'Sheridan Dentist',
          description: null,
          location: null,
          color: '#A8B44A',
          category: 'appointment',
          start_at: '2026-12-22T15:00:00.000Z',
          end_at: '2026-12-22T16:00:00.000Z',
          all_day: false,
          timezone: 'America/New_York',
          rrule: null,
          recurrence_id: null,
          sync_to_google: true,
          google_event_id: 'g-sheridan-1',
          google_etag: null,
          attachments: [],
          reminder_offsets: [],
          source_list_item_id: null,
          cancelled: false,
        },
        {
          id: 'evt-sheridan-work',
          source_id: 'src-sheridan-private-work',
          created_by: 'user-sheridan',
          title: 'Private Work Standup',
          start_at: '2026-12-22T14:00:00.000Z',
          end_at: '2026-12-22T14:30:00.000Z',
          all_day: false,
          timezone: 'America/New_York',
          cancelled: false,
        },
      ],
      event_attendees: [],
    };

    const mockSupabase = createMockSupabase(db);
    mockCreateSupabaseServiceClient.mockReturnValue(mockSupabase);
    mockRequireHouseholdUser.mockResolvedValue({
      supabase: mockSupabase,
      user: { id: 'user-maya', email: 'maya@example.com' },
    });

    mockUpsertGoogleEvent.mockResolvedValue({
      id: 'g-created-123',
      etag: '"etag-1"',
      status: 'confirmed',
    });
    mockUpdateGoogleRsvp.mockResolvedValue(undefined);
    mockDeleteGoogleEvent.mockResolvedValue(undefined);
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  test('returns 401 when unauthenticated', async () => {
    mockRequireHouseholdUser.mockResolvedValue(null);

    expect((await eventsGET(new NextRequest('http://localhost/api/calendar/events'))).status).toBe(401);
    expect(
      (
        await eventsPOST(
          new NextRequest('http://localhost/api/calendar/events', {
            method: 'POST',
            body: JSON.stringify({ title: 'Nope' }),
          })
        )
      ).status
    ).toBe(401);
    expect(
      (
        await eventsPATCH(
          new NextRequest('http://localhost/api/calendar/events', {
            method: 'PATCH',
            body: JSON.stringify({ id: 'evt-1' }),
          })
        )
      ).status
    ).toBe(401);
    expect(
      (
        await eventsDELETE(
          new NextRequest('http://localhost/api/calendar/events?id=evt-1', {
            method: 'DELETE',
          })
        )
      ).status
    ).toBe(401);
    expect(
      (
        await rsvpPOST(
          new NextRequest('http://localhost/api/calendar/rsvp', {
            method: 'POST',
            body: JSON.stringify({ event_id: 'evt-1', status: 'accepted' }),
          })
        )
      ).status
    ).toBe(401);
  });

  test('GET excludes unselected secondary calendars owned by the other partner', async () => {
    const res = await eventsGET(
      new NextRequest(
        'http://localhost/api/calendar/events?start=2026-12-20T00:00:00.000Z&end=2026-12-30T00:00:00.000Z'
      )
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    const sourceIds = body.sources.map((s: { id: string }) => s.id);
    const eventIds = body.events.map((e: { id: string }) => e.id);

    expect(sourceIds).toContain('src-sheridan-primary');
    expect(sourceIds).toContain('src-shared');
    expect(sourceIds).not.toContain('src-sheridan-private-work');
    expect(eventIds).toContain('evt-sheridan-primary');
    expect(eventIds).not.toContain('evt-sheridan-work');
  });

  test('rejects write/edit attempts against the other partner primary Google calendar with 403', async () => {
    const createRes = await eventsPOST(
      new NextRequest('http://localhost/api/calendar/events', {
        method: 'POST',
        body: JSON.stringify({
          title: 'Sneaky Edit',
          source_id: 'src-sheridan-primary',
          start_at: '2026-12-23T15:00:00.000Z',
          end_at: '2026-12-23T16:00:00.000Z',
        }),
      })
    );
    expect(createRes.status).toBe(403);

    const patchRes = await eventsPATCH(
      new NextRequest('http://localhost/api/calendar/events', {
        method: 'PATCH',
        body: JSON.stringify({
          id: 'evt-sheridan-primary',
          title: 'Changed Title',
        }),
      })
    );
    expect(patchRes.status).toBe(403);

    const deleteRes = await eventsDELETE(
      new NextRequest(
        'http://localhost/api/calendar/events?id=evt-sheridan-primary',
        { method: 'DELETE' }
      )
    );
    expect(deleteRes.status).toBe(403);
    expect(mockUpsertGoogleEvent).not.toHaveBeenCalled();
    expect(mockDeleteGoogleEvent).not.toHaveBeenCalled();
  });

  test('forces sync_to_google = true when external guest emails are included', async () => {
    const res = await eventsPOST(
      new NextRequest('http://localhost/api/calendar/events', {
        method: 'POST',
        body: JSON.stringify({
          title: 'Holiday Dinner with Friends',
          source_id: null,
          start_at: '2026-12-25T23:00:00.000Z',
          end_at: '2026-12-26T02:00:00.000Z',
          sync_to_google: false, // client tried to disable sync
          attendees: [
            { email: 'sheridan@example.com', display_name: 'Sheridan' },
            { email: 'Guest@External.org', display_name: 'Alex' },
          ],
        }),
      })
    );

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.sync_to_google).toBe(true);
    expect(body.event.sync_to_google).toBe(true);
    expect(mockUpsertGoogleEvent).toHaveBeenCalledTimes(1);
    expect(body.attendees).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          email: 'sheridan@example.com',
          is_external: false,
        }),
        expect.objectContaining({
          email: 'guest@external.org',
          is_external: true,
        }),
      ])
    );
  });

  test('appends private R2 attachment links cleanly into Google event description without requesting Drive scope', async () => {
    const attachmentKey = 'household/file/abc123-vet-notes.pdf';
    const res = await eventsPOST(
      new NextRequest('http://localhost/api/calendar/events', {
        method: 'POST',
        body: JSON.stringify({
          title: 'Mabel Vet Checkup',
          description: 'Bring vaccination card.',
          source_id: 'src-shared',
          start_at: '2026-12-23T15:00:00.000Z',
          end_at: '2026-12-23T16:00:00.000Z',
          sync_to_google: true,
          attachments: [
            {
              key: attachmentKey,
              fileName: 'vet-notes.pdf',
              mimeType: 'application/pdf',
              sizeBytes: 24576,
            },
          ],
        }),
      })
    );

    expect(res.status).toBe(201);
    expect(mockUpsertGoogleEvent).toHaveBeenCalledTimes(1);
    const [, calendarId, googlePayload] = mockUpsertGoogleEvent.mock.calls[0];
    expect(calendarId).toBe('shared-cal-id');
    expect(googlePayload.description).toContain('Bring vaccination card.');
    expect(googlePayload.description).toContain('vet-notes.pdf');
    expect(googlePayload.description).toContain(
      `https://mabs.example.com/api/storage/presign?key=${encodeURIComponent(attachmentKey)}`
    );
    expect(googlePayload.description).not.toContain('drive.google.com');
    expect(googlePayload).not.toHaveProperty('attachments');

    // Reject traversal / invalid attachment keys
    const badRes = await eventsPOST(
      new NextRequest('http://localhost/api/calendar/events', {
        method: 'POST',
        body: JSON.stringify({
          title: 'Bad Attachment',
          start_at: '2026-12-23T15:00:00.000Z',
          end_at: '2026-12-23T16:00:00.000Z',
          attachments: [
            {
              key: 'household/file/../secret.txt',
              fileName: 'secret.txt',
              mimeType: 'text/plain',
              sizeBytes: 10,
            },
          ],
        }),
      })
    );
    expect(badRes.status).toBe(400);
  });

  test('updates RSVP status (accepted/tentative/declined) for both native and Google-synced events', async () => {
    db.calendar_events.push(
      {
        id: 'evt-native',
        source_id: null,
        created_by: 'user-maya',
        title: 'Living Room Movie Night',
        start_at: '2026-12-26T01:00:00.000Z',
        end_at: '2026-12-26T03:00:00.000Z',
        all_day: false,
        timezone: 'America/New_York',
        sync_to_google: false,
        google_event_id: null,
        cancelled: false,
      },
      {
        id: 'evt-google-synced',
        source_id: 'src-shared',
        created_by: 'user-maya',
        title: 'Brunch Reservations',
        start_at: '2026-12-27T16:00:00.000Z',
        end_at: '2026-12-27T17:30:00.000Z',
        all_day: false,
        timezone: 'America/New_York',
        sync_to_google: true,
        google_event_id: 'g-brunch-1',
        cancelled: false,
      }
    );

    const nativeRes = await rsvpPOST(
      new NextRequest('http://localhost/api/calendar/rsvp', {
        method: 'POST',
        body: JSON.stringify({ event_id: 'evt-native', status: 'accepted' }),
      })
    );
    expect(nativeRes.status).toBe(200);
    expect((await nativeRes.json()).attendee).toMatchObject({
      event_id: 'evt-native',
      email: 'maya@example.com',
      rsvp_status: 'accepted',
    });
    expect(mockUpdateGoogleRsvp).not.toHaveBeenCalled();

    const tentativeRes = await rsvpPOST(
      new NextRequest('http://localhost/api/calendar/rsvp', {
        method: 'POST',
        body: JSON.stringify({
          event_id: 'evt-google-synced',
          status: 'tentative',
        }),
      })
    );
    expect(tentativeRes.status).toBe(200);
    expect((await tentativeRes.json()).attendee).toMatchObject({
      event_id: 'evt-google-synced',
      email: 'maya@example.com',
      rsvp_status: 'tentative',
    });
    expect(mockUpdateGoogleRsvp).toHaveBeenCalledWith(
      'maya-access',
      'shared-cal-id',
      'g-brunch-1',
      'maya@example.com',
      'tentative'
    );

    const declinedRes = await rsvpPOST(
      new NextRequest('http://localhost/api/calendar/rsvp', {
        method: 'POST',
        body: JSON.stringify({
          event_id: 'evt-google-synced',
          status: 'declined',
        }),
      })
    );
    expect(declinedRes.status).toBe(200);
    expect((await declinedRes.json()).attendee.rsvp_status).toBe('declined');
    expect(mockUpdateGoogleRsvp).toHaveBeenLastCalledWith(
      'maya-access',
      'shared-cal-id',
      'g-brunch-1',
      'maya@example.com',
      'declined'
    );
  });

  test('PATCH and DELETE single occurrence on Google-synced recurring series target the instance ID without duplicating', async () => {
    db.calendar_events.push({
      id: 'evt-google-rec',
      source_id: 'src-shared',
      created_by: 'user-maya',
      title: 'Weekly Dinner',
      description: null,
      location: null,
      color: '#5F8575',
      category: 'date-night',
      start_at: '2026-03-01T23:00:00.000Z',
      end_at: '2026-03-02T01:00:00.000Z',
      all_day: false,
      timezone: 'America/New_York',
      rrule: 'RRULE:FREQ=WEEKLY;BYDAY=SU',
      recurrence_id: null,
      sync_to_google: true,
      google_event_id: 'g-rec-base',
      google_etag: null,
      attachments: [],
      reminder_offsets: [15],
      source_list_item_id: null,
      cancelled: false,
    });

    mockUpsertGoogleEvent.mockResolvedValueOnce({
      id: 'g-rec-base_20260308T220000Z',
      etag: '"etag-inst"',
      status: 'confirmed',
    });

    const patchRes = await eventsPATCH(
      new NextRequest('http://localhost/api/calendar/events', {
        method: 'PATCH',
        body: JSON.stringify({
          id: 'evt-google-rec',
          edit_scope: 'single',
          occurrence_start: '2026-03-08T22:00:00.000Z',
          title: 'Special Sunday Dinner',
          start_at: '2026-03-08T22:30:00.000Z',
          end_at: '2026-03-09T00:30:00.000Z',
        }),
      })
    );

    expect(patchRes.status).toBe(200);
    expect(mockUpsertGoogleEvent).toHaveBeenCalledTimes(1);
    expect(mockUpsertGoogleEvent).toHaveBeenCalledWith(
      'maya-access',
      'shared-cal-id',
      expect.objectContaining({
        googleEventId: 'g-rec-base_20260308T220000Z',
        title: 'Special Sunday Dinner',
        recurrence_id: 'evt-google-rec::2026-03-08T22:00:00.000Z',
      })
    );

    const deleteRes = await eventsDELETE(
      new NextRequest(
        'http://localhost/api/calendar/events?id=evt-google-rec&edit_scope=single&occurrence_start=2026-03-15T22:00:00.000Z',
        { method: 'DELETE' }
      )
    );

    expect(deleteRes.status).toBe(200);
    expect(mockDeleteGoogleEvent).toHaveBeenCalledWith(
      'maya-access',
      'shared-cal-id',
      'g-rec-base_20260315T220000Z'
    );
  });

  test('PATCH and DELETE return 404 when existing.source_id is non-null but source is missing or hidden', async () => {
    db.calendar_events.push({
      id: 'evt-orphan-source',
      source_id: 'src-missing-or-hidden',
      created_by: 'user-maya',
      title: 'Orphaned Source Event',
      start_at: '2026-12-23T15:00:00.000Z',
      end_at: '2026-12-23T16:00:00.000Z',
      all_day: false,
      timezone: 'America/New_York',
      sync_to_google: false,
      google_event_id: null,
      cancelled: false,
    });

    const patchRes = await eventsPATCH(
      new NextRequest('http://localhost/api/calendar/events', {
        method: 'PATCH',
        body: JSON.stringify({
          id: 'evt-orphan-source',
          title: 'Should Not Succeed',
        }),
      })
    );
    expect(patchRes.status).toBe(404);

    const deleteRes = await eventsDELETE(
      new NextRequest(
        'http://localhost/api/calendar/events?id=evt-orphan-source',
        { method: 'DELETE' }
      )
    );
    expect(deleteRes.status).toBe(404);
  });

  test('RSVP on partner primary Google event persists locally with google_sync=null without calling Google', async () => {
    const res = await rsvpPOST(
      new NextRequest('http://localhost/api/calendar/rsvp', {
        method: 'POST',
        body: JSON.stringify({
          event_id: 'evt-sheridan-primary',
          status: 'accepted',
        }),
      })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.attendee).toMatchObject({
      event_id: 'evt-sheridan-primary',
      email: 'maya@example.com',
      rsvp_status: 'accepted',
    });
    expect(body.google_sync).toBeNull();
    expect(mockUpdateGoogleRsvp).not.toHaveBeenCalled();
  });

  test('RSVP and DELETE report SYNC_FAILED (not NEEDS_RECONNECT) when token retrieval throws a config error', async () => {
    delete process.env.TOKEN_ENCRYPTION_KEY;
    db.calendar_events.push({
      id: 'evt-owned-google',
      source_id: 'src-shared',
      created_by: 'user-maya',
      title: 'Shared Brunch',
      start_at: '2026-12-27T16:00:00.000Z',
      end_at: '2026-12-27T17:30:00.000Z',
      all_day: false,
      timezone: 'America/New_York',
      sync_to_google: true,
      google_event_id: 'g-owned-1',
      cancelled: false,
    });

    const rsvpRes = await rsvpPOST(
      new NextRequest('http://localhost/api/calendar/rsvp', {
        method: 'POST',
        body: JSON.stringify({
          event_id: 'evt-owned-google',
          status: 'tentative',
        }),
      })
    );
    expect(rsvpRes.status).toBe(200);
    expect((await rsvpRes.json()).google_sync).toEqual({
      ok: false,
      code: 'SYNC_FAILED',
    });

    const delRes = await eventsDELETE(
      new NextRequest(
        'http://localhost/api/calendar/events?id=evt-owned-google',
        { method: 'DELETE' }
      )
    );
    expect(delRes.status).toBe(200);
    expect((await delRes.json()).google_sync).toEqual({
      ok: false,
      code: 'SYNC_FAILED',
    });
  });

  test('GET paginates calendar_events past PostgREST 1,000-row limit and chunks event_attendees queries', async () => {
    const attendeeInSizes: number[] = [];
    const baseMs = Date.parse('2020-01-01T12:00:00.000Z');
    const twoDaysMs = 2 * 24 * 60 * 60 * 1000;

    db.calendar_events = Array.from({ length: 1250 }, (_, index) => {
      const start =
        index === 1249
          ? new Date('2026-12-28T18:00:00.000Z')
          : new Date(baseMs + index * twoDaysMs);
      const end = new Date(start.getTime() + 60 * 60 * 1000);
      return {
        id: `evt-page-${String(index).padStart(4, '0')}`,
        source_id: 'src-shared',
        created_by: 'user-maya',
        title: `Event ${index}`,
        start_at: start.toISOString(),
        end_at: end.toISOString(),
        all_day: false,
        timezone: 'America/New_York',
        rrule: null,
        recurrence_id: null,
        sync_to_google: true,
        google_event_id: `g-page-${index}`,
        cancelled: false,
      };
    });

    db.event_attendees = [
      {
        id: 'att-first',
        event_id: 'evt-page-0000',
        user_id: 'user-maya',
        email: 'maya@example.com',
        display_name: 'Maya',
        is_external: false,
        rsvp_status: 'accepted',
      },
      {
        id: 'att-last',
        event_id: 'evt-page-1249',
        user_id: 'user-sheridan',
        email: 'sheridan@example.com',
        display_name: 'Sheridan',
        is_external: false,
        rsvp_status: 'tentative',
      },
    ];

    mockRequireHouseholdUser.mockResolvedValue({
      user: { id: 'user-maya', email: 'maya@example.com' },
      supabase: createMockSupabase(db, {
        maxRows: 1000,
        onInQuery(table, col, count) {
          if (table === 'event_attendees' && col === 'event_id') {
            attendeeInSizes.push(count);
          }
        },
      }),
    });

    const res = await eventsGET(
      new NextRequest('http://localhost/api/calendar/events')
    );
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.events).toHaveLength(1250);
    expect(
      body.events.some(
        (evt: { id: string; start_at: string }) =>
          evt.id === 'evt-page-1249' && evt.start_at === '2026-12-28T18:00:00.000Z'
      )
    ).toBe(true);
    expect(body.attendeesByEvent['evt-page-0000']).toHaveLength(1);
    expect(body.attendeesByEvent['evt-page-1249']).toHaveLength(1);
    expect(attendeeInSizes.length).toBeGreaterThan(1);
    expect(attendeeInSizes.every((size) => size <= 100)).toBe(true);
  });
});
