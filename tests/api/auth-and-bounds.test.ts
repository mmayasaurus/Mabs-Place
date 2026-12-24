import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, test, vi } from 'vitest';

const mockRequireHouseholdUser = vi.fn();
const mockCreateSupabaseServiceClient = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  requireHouseholdUser: () => mockRequireHouseholdUser(),
  createSupabaseServiceClient: () => mockCreateSupabaseServiceClient(),
}));

import { GET as echoGET, POST as echoPOST } from '@/app/api/ai/echo/route';
import {
  DELETE as pushDELETE,
  POST as pushPOST,
} from '@/app/api/push/subscribe/route';
import { GET as calEventsGET, POST as calEventsPOST } from '@/app/api/calendar/events/route';
import { GET as calSyncGET, POST as calSyncPOST } from '@/app/api/calendar/sync/route';

beforeEach(() => {
  mockRequireHouseholdUser.mockReset();
  mockCreateSupabaseServiceClient.mockReset();
});

describe('API authentication and calendar bounds checks', () => {
  test('returns 401 when unauthenticated across echo, push subscribe, calendar events, and calendar sync', async () => {
    mockRequireHouseholdUser.mockResolvedValue(null);

    expect((await echoGET()).status).toBe(401);
    expect(
      (
        await echoPOST(
          new NextRequest('http://localhost/api/ai/echo', {
            method: 'POST',
            body: JSON.stringify({ message: 'hi' }),
          })
        )
      ).status
    ).toBe(401);

    expect(
      (
        await pushPOST(
          new NextRequest('http://localhost/api/push/subscribe', {
            method: 'POST',
            body: JSON.stringify({}),
          })
        )
      ).status
    ).toBe(401);
    expect(
      (
        await pushDELETE(
          new NextRequest('http://localhost/api/push/subscribe', {
            method: 'DELETE',
            body: JSON.stringify({}),
          })
        )
      ).status
    ).toBe(401);

    expect(
      (await calEventsGET(new NextRequest('http://localhost/api/calendar/events')))
        .status
    ).toBe(401);
    expect(
      (
        await calEventsPOST(
          new NextRequest('http://localhost/api/calendar/events', {
            method: 'POST',
            body: JSON.stringify({}),
          })
        )
      ).status
    ).toBe(401);

    expect(
      (await calSyncGET(new NextRequest('http://localhost/api/calendar/sync')))
        .status
    ).toBe(401);
    expect(
      (
        await calSyncPOST(
          new NextRequest('http://localhost/api/calendar/sync', {
            method: 'POST',
            body: JSON.stringify({}),
          })
        )
      ).status
    ).toBe(401);
  });

  test('calendar events GET rejects partial, invalid, inverted, and >400-day date ranges with 400', async () => {
    mockRequireHouseholdUser.mockResolvedValue({
      user: { id: 'user-maya', email: 'maya@example.com' },
      supabase: { from: vi.fn() },
    });

    const partial = await calEventsGET(
      new NextRequest(
        'http://localhost/api/calendar/events?start=2026-12-01T00:00:00.000Z'
      )
    );
    expect(partial.status).toBe(400);

    const invalid = await calEventsGET(
      new NextRequest(
        'http://localhost/api/calendar/events?start=not-a-date&end=2026-12-10T00:00:00.000Z'
      )
    );
    expect(invalid.status).toBe(400);

    const inverted = await calEventsGET(
      new NextRequest(
        'http://localhost/api/calendar/events?start=2026-12-20T00:00:00.000Z&end=2026-12-01T00:00:00.000Z'
      )
    );
    expect(inverted.status).toBe(400);

    const tooWide = await calEventsGET(
      new NextRequest(
        'http://localhost/api/calendar/events?start=2025-01-01T00:00:00.000Z&end=2027-01-01T00:00:00.000Z'
      )
    );
    expect(tooWide.status).toBe(400);
  });
});
