import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { encryptSecret } from '@/lib/crypto/tokens';

const TEST_KEY_HEX =
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

const mockRequireHouseholdUser = vi.fn();
const mockCreateSupabaseServiceClient = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  requireHouseholdUser: () => mockRequireHouseholdUser(),
  createSupabaseServiceClient: () => mockCreateSupabaseServiceClient(),
}));

import { GET as syncGET, POST as syncPOST } from '@/app/api/calendar/sync/route';
import { syncCalendarEvents } from '@/lib/google/calendar-client';

interface MockDbState {
  oauth_tokens: Array<Record<string, unknown>>;
  calendar_sources: Array<Record<string, unknown>>;
  calendar_events: Array<Record<string, unknown>>;
  event_attendees: Array<Record<string, unknown>>;
  profiles: Array<Record<string, unknown>>;
}

function createMockSupabase(db: MockDbState) {
  function makeBuilder(table: keyof MockDbState) {
    const filters: Array<(row: Record<string, unknown>) => boolean> = [];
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

      return rows.filter((row) => filters.every((fn) => fn(row)));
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
        if (
          table === 'calendar_events' &&
          opts?.onConflict === 'source_id,google_event_id'
        ) {
          throw new Error(
            '42P10: partial unique index cannot be used with ON CONFLICT'
          );
        }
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
      is(col: string, val: unknown) {
        filters.push((row) => (val === null ? row[col] == null : row[col] === val));
        return builder;
      },
      in(col: string, vals: unknown[]) {
        filters.push((row) => vals.includes(row[col]));
        return builder;
      },
      order() {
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

describe('/api/calendar/sync', () => {
  let db: MockDbState;
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.TOKEN_ENCRYPTION_KEY = TEST_KEY_HEX;
    process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';
    process.env.GOOGLE_CLIENT_SECRET = 'test-google-client-secret';
    process.env.ALLOWED_EMAILS = 'maya@example.com,sheridan@example.com';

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
          encrypted_access_token: encryptSecret('expired-access', TEST_KEY_HEX),
          encrypted_refresh_token: encryptSecret('revoked-refresh', TEST_KEY_HEX),
          scopes: ['https://www.googleapis.com/auth/calendar'],
          expires_at: '2020-01-01T00:00:00.000Z',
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
          sync_token: 'sync-tok-1',
          last_synced_at: '2026-12-18T12:00:00.000Z',
        },
      ],
      calendar_events: [
        {
          id: 'evt-cached-1',
          source_id: 'src-maya-primary',
          created_by: 'user-maya',
          title: 'Cached Vet Visit',
          start_at: '2026-12-20T15:00:00.000Z',
          end_at: '2026-12-20T16:00:00.000Z',
          all_day: false,
          timezone: 'America/New_York',
          cancelled: false,
          google_event_id: 'g-evt-cached-1',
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
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  test('GET and POST return 401 when unauthenticated', async () => {
    mockRequireHouseholdUser.mockResolvedValue(null);

    const getRes = await syncGET(
      new NextRequest('http://localhost/api/calendar/sync')
    );
    const postRes = await syncPOST(
      new NextRequest('http://localhost/api/calendar/sync', { method: 'POST' })
    );

    expect(getRes.status).toBe(401);
    expect(postRes.status).toBe(401);
  });

  test('returns NEEDS_RECONNECT cleanly without deleting cached events when Google refresh token is revoked (invalid_grant)', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: 'invalid_grant',
          error_description: 'Token has been expired or revoked.',
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const res = await syncPOST(
      new NextRequest('http://localhost/api/calendar/sync', { method: 'POST' })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({
      ok: false,
      code: 'NEEDS_RECONNECT',
      needs_reconnect: true,
    });
    expect(db.oauth_tokens[0].needs_reconnect).toBe(true);
    expect(db.oauth_tokens[0].last_error).toBe('invalid_grant');
    // Cached events MUST remain completely untouched!
    expect(db.calendar_events).toHaveLength(1);
    expect(db.calendar_events[0].id).toBe('evt-cached-1');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('returns NEEDS_RECONNECT cleanly without deleting cached events on Google 403 insufficientPermissions', async () => {
    db.oauth_tokens[0].encrypted_access_token = encryptSecret(
      'valid-no-cal-scope',
      TEST_KEY_HEX
    );
    db.oauth_tokens[0].expires_at = '2099-01-01T00:00:00.000Z';

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: 403,
            status: 'PERMISSION_DENIED',
            message: 'Request had insufficient authentication scopes.',
            errors: [{ reason: 'insufficientPermissions' }],
            details: [{ reason: 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' }],
          },
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const res = await syncPOST(
      new NextRequest('http://localhost/api/calendar/sync', { method: 'POST' })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({
      ok: false,
      code: 'NEEDS_RECONNECT',
      needs_reconnect: true,
    });
    expect(db.oauth_tokens[0].needs_reconnect).toBe(true);
    expect(db.calendar_events).toHaveLength(1);
    expect(db.calendar_events[0].id).toBe('evt-cached-1');
  });

  test('filters out unselected secondary Google calendars so only primary + selected shared calendar are persisted', async () => {
    db.oauth_tokens[0].encrypted_access_token = encryptSecret(
      'fresh-access-token',
      TEST_KEY_HEX
    );
    db.oauth_tokens[0].expires_at = '2099-01-01T00:00:00.000Z';

    db.calendar_sources.push({
      id: 'src-shared',
      owner_id: 'user-maya',
      provider: 'google',
      google_calendar_id: 'shared-maya-sheridan@group.calendar.google.com',
      name: 'Maya & Sheridan',
      color: '#F2A7B5',
      is_primary: false,
      is_shared: true,
      is_enabled: true,
      access_role: 'owner',
      sync_token: null,
      last_synced_at: null,
    });

    const syncedUrls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      syncedUrls.push(url);

      if (url.includes('/users/me/calendarList')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: 'primary',
                summary: 'Maya',
                primary: true,
                accessRole: 'owner',
                backgroundColor: '#5F8575',
                selected: true,
              },
              {
                id: 'shared-maya-sheridan@group.calendar.google.com',
                summary: 'Maya & Sheridan',
                primary: false,
                accessRole: 'owner',
                backgroundColor: '#F2A7B5',
                selected: true,
              },
              {
                id: 'unselected-work@group.calendar.google.com',
                summary: 'Work Calendar',
                primary: false,
                accessRole: 'owner',
                backgroundColor: '#999999',
                selected: true,
              },
              {
                id: 'holidays@group.v.calendar.google.com',
                summary: 'Holidays in United States',
                primary: false,
                accessRole: 'reader',
                backgroundColor: '#444444',
                selected: false,
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('/calendars/primary/events')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: 'g-primary-1',
                summary: 'Dentist',
                start: {
                  dateTime: '2026-12-21T15:00:00Z',
                  timeZone: 'America/New_York',
                },
                end: {
                  dateTime: '2026-12-21T16:00:00Z',
                  timeZone: 'America/New_York',
                },
              },
            ],
            nextSyncToken: 'next-primary-token',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('shared-maya-sheridan')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: 'g-shared-1',
                summary: 'Anniversary Dinner',
                start: { date: '2026-12-24' },
                end: { date: '2026-12-25' },
              },
            ],
            nextSyncToken: 'next-shared-token',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response('Unexpected URL: ' + url, { status: 500 });
    });

    const res = await syncPOST(
      new NextRequest('http://localhost/api/calendar/sync', { method: 'POST' })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);

    const persistedIds = db.calendar_sources.map((s) => s.google_calendar_id);
    expect(persistedIds).toEqual([
      'primary',
      'shared-maya-sheridan@group.calendar.google.com',
    ]);
    expect(persistedIds).not.toContain('unselected-work@group.calendar.google.com');
    expect(persistedIds).not.toContain('holidays@group.v.calendar.google.com');

    expect(syncedUrls.some((u) => u.includes('unselected-work'))).toBe(false);
    expect(syncedUrls.some((u) => u.includes('holidays'))).toBe(false);

    // Exclusive Google all-day end date 2026-12-25 becomes inclusive 2026-12-24T23:59:59.999Z
    const sharedEvt = db.calendar_events.find(
      (e) => e.google_event_id === 'g-shared-1'
    );
    expect(sharedEvt).toMatchObject({
      title: 'Anniversary Dinner',
      all_day: true,
      start_at: '2026-12-24T00:00:00.000Z',
      end_at: '2026-12-24T23:59:59.999Z',
    });
  });

  test('syncCalendarEvents resets syncToken and retries full sync on HTTP 410 Gone', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: { code: 410, message: 'Sync token is no longer valid.' },
          }),
          { status: 410, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [{ id: 'g-full-1', summary: 'Refreshed Event' }],
            nextSyncToken: 'brand-new-sync-token',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

    const batch = await syncCalendarEvents(
      'fresh-token',
      'primary',
      'expired-sync-token'
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0].toString()).toContain(
      'syncToken=expired-sync-token'
    );
    expect(fetchMock.mock.calls[1][0].toString()).not.toContain('syncToken=');
    expect(batch.resetSyncToken).toBe(true);
    expect(batch.nextSyncToken).toBe('brand-new-sync-token');
    expect(batch.events).toHaveLength(1);
  });

  test('uses lookup-then-update/insert for calendar_events and inserts cancelled recurring-series override deltas without start', async () => {
    db.oauth_tokens[0].encrypted_access_token = encryptSecret(
      'fresh-access-token',
      TEST_KEY_HEX
    );
    db.oauth_tokens[0].expires_at = '2099-01-01T00:00:00.000Z';

    // Existing recurring series parent (1 hour duration)
    db.calendar_events.push({
      id: 'evt-series-parent',
      source_id: 'src-maya-primary',
      created_by: 'user-maya',
      title: 'Weekly Therapy',
      start_at: '2026-03-01T14:00:00.000Z',
      end_at: '2026-03-01T15:00:00.000Z',
      all_day: false,
      timezone: 'America/New_York',
      rrule: 'RRULE:FREQ=WEEKLY;BYDAY=SU',
      recurrence_id: null,
      google_event_id: 'g-series-1',
      cancelled: false,
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/users/me/calendarList')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: 'primary',
                summary: 'Maya',
                primary: true,
                accessRole: 'owner',
                backgroundColor: '#5F8575',
                selected: true,
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('/calendars/primary/events')) {
        return new Response(
          JSON.stringify({
            items: [
              // Update existing event (must go through update, not upsert)
              {
                id: 'g-evt-cached-1',
                summary: 'Updated Vet Visit',
                start: {
                  dateTime: '2026-12-20T15:30:00Z',
                  timeZone: 'America/New_York',
                },
                end: {
                  dateTime: '2026-12-20T16:30:00Z',
                  timeZone: 'America/New_York',
                },
              },
              // Cancelled recurring exception WITHOUT start/end
              {
                id: 'g-series-1_20260308T130000Z',
                status: 'cancelled',
                etag: '"etag-cancelled"',
                recurringEventId: 'g-series-1',
                originalStartTime: {
                  dateTime: '2026-03-08T13:00:00.000Z',
                },
              },
            ],
            nextSyncToken: 'next-tok-2',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response('Unexpected URL', { status: 500 });
    });

    const res = await syncPOST(
      new NextRequest('http://localhost/api/calendar/sync', { method: 'POST' })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);

    const updated = db.calendar_events.find((e) => e.id === 'evt-cached-1');
    expect(updated?.title).toBe('Updated Vet Visit');
    expect(updated?.start_at).toBe('2026-12-20T15:30:00.000Z');

    const cancelledOverride = db.calendar_events.find(
      (e) => e.google_event_id === 'g-series-1_20260308T130000Z'
    );
    expect(cancelledOverride).toMatchObject({
      source_id: 'src-maya-primary',
      title: 'Weekly Therapy',
      recurrence_id: '2026-03-08T13:00:00.000Z',
      start_at: '2026-03-08T13:00:00.000Z',
      end_at: '2026-03-08T14:00:00.000Z', // Preserved 1h parent duration!
      all_day: false,
      cancelled: true,
    });
  });

  test('preserves is_enabled=false on disabled primary/shared calendars and skips syncing their events', async () => {
    db.oauth_tokens[0].encrypted_access_token = encryptSecret(
      'fresh-access-token',
      TEST_KEY_HEX
    );
    db.oauth_tokens[0].expires_at = '2099-01-01T00:00:00.000Z';
    db.calendar_sources[0].is_enabled = false;
    db.calendar_sources.push({
      id: 'src-shared-disabled',
      owner_id: 'user-maya',
      provider: 'google',
      google_calendar_id: 'shared-disabled@group.calendar.google.com',
      name: 'Disabled Shared',
      color: '#F2A7B5',
      is_primary: false,
      is_shared: true,
      is_enabled: false,
      access_role: 'owner',
      sync_token: 'tok-shared',
      last_synced_at: '2026-12-18T12:00:00.000Z',
    });

    const syncedUrls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      syncedUrls.push(url);
      if (url.includes('/users/me/calendarList')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: 'primary',
                summary: 'Maya',
                primary: true,
                accessRole: 'owner',
                backgroundColor: '#5F8575',
                selected: true,
              },
              {
                id: 'shared-disabled@group.calendar.google.com',
                summary: 'Disabled Shared',
                primary: false,
                accessRole: 'owner',
                backgroundColor: '#F2A7B5',
                selected: true,
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('Should not sync disabled calendar: ' + url, { status: 500 });
    });

    const res = await syncPOST(
      new NextRequest('http://localhost/api/calendar/sync', { method: 'POST' })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.synced_sources).toBe(0);
    expect(body.upserted_events).toBe(0);
    expect(db.calendar_sources.find((s) => s.id === 'src-maya-primary')?.is_enabled).toBe(
      false
    );
    expect(db.calendar_sources.find((s) => s.id === 'src-shared-disabled')?.is_enabled).toBe(
      false
    );
    expect(syncedUrls.some((u) => u.includes('/events'))).toBe(false);

    // Owner GET /api/calendar/sync must hide disabled sources from Calendar view
    const getRes = await syncGET(
      new NextRequest('http://localhost/api/calendar/sync')
    );
    expect(getRes.status).toBe(200);
    const getBody = await getRes.json();
    expect(getBody.sources).toEqual([]);
  });

  test('GET ?include_google=1 exposes unselected secondary Google calendars read-only without persisting them, and POST enable_calendar_ids opts in', async () => {
    db.oauth_tokens[0].encrypted_access_token = encryptSecret(
      'fresh-access-token',
      TEST_KEY_HEX
    );
    db.oauth_tokens[0].expires_at = '2099-01-01T00:00:00.000Z';

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/users/me/calendarList')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: 'primary',
                summary: 'Maya',
                primary: true,
                accessRole: 'owner',
                backgroundColor: '#5F8575',
                selected: true,
              },
              {
                id: 'secondary-hobby@group.calendar.google.com',
                summary: 'Hobby Club',
                primary: false,
                accessRole: 'owner',
                backgroundColor: '#8E7FA8',
                selected: true,
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/calendars/primary/events') || url.includes('secondary-hobby')) {
        return new Response(
          JSON.stringify({ items: [], nextSyncToken: 'tok-next' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('Unexpected URL: ' + url, { status: 500 });
    });

    const getRes = await syncGET(
      new NextRequest('http://localhost/api/calendar/sync?include_google=1')
    );
    expect(getRes.status).toBe(200);
    const getBody = await getRes.json();
    expect(getBody.google_calendars).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'secondary-hobby@group.calendar.google.com',
          summary: 'Hobby Club',
          persisted: false,
        }),
      ])
    );
    // Must NOT persist unselected secondary calendars into calendar_sources
    expect(
      db.calendar_sources.some(
        (s) => s.google_calendar_id === 'secondary-hobby@group.calendar.google.com'
      )
    ).toBe(false);

    const optInRes = await syncPOST(
      new NextRequest('http://localhost/api/calendar/sync', {
        method: 'POST',
        body: JSON.stringify({
          enable_calendar_ids: ['secondary-hobby@group.calendar.google.com'],
        }),
      })
    );
    expect(optInRes.status).toBe(200);
    expect(
      db.calendar_sources.find(
        (s) => s.google_calendar_id === 'secondary-hobby@group.calendar.google.com'
      )
    ).toMatchObject({ is_enabled: true, name: 'Hobby Club' });
  });
});
