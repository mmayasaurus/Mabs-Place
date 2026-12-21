import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockRequireHouseholdUser = vi.fn();
const mockCreatePresignedDownload = vi.fn();
const mockCreatePresignedUpload = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  requireHouseholdUser: () => mockRequireHouseholdUser(),
}));

vi.mock('@/lib/storage/r2', async () => {
  const actual = await vi.importActual<typeof import('@/lib/storage/r2')>(
    '@/lib/storage/r2'
  );
  return {
    ...actual,
    createR2StorageProvider: () => ({
      createPresignedDownload: mockCreatePresignedDownload,
      createPresignedUpload: mockCreatePresignedUpload,
    }),
  };
});

import { POST } from '@/app/api/storage/presign/route';
import { loadVisibleCalendarData } from '@/lib/calendar/server-helpers';
import { presignKeysSafe } from '@/lib/storage/server-presign';

describe('Wave C performance & scale helpers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireHouseholdUser.mockResolvedValue({
      user: { id: 'user-1', email: 'maya@example.com' },
    });
    mockCreatePresignedDownload.mockImplementation(async (key: string) =>
      `https://r2.example.com/signed/${key}`
    );
  });

  it('POST /api/storage/presign download-batch signs unique household keys', async () => {
    const req = new NextRequest('http://localhost/api/storage/presign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'download-batch',
        keys: [
          'household/image/a.webp',
          'household/image/a.webp',
          'household/image/b.webp',
        ],
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { urls: Record<string, string> };
    expect(body.urls).toEqual({
      'household/image/a.webp': 'https://r2.example.com/signed/household/image/a.webp',
      'household/image/b.webp': 'https://r2.example.com/signed/household/image/b.webp',
    });
    expect(mockCreatePresignedDownload).toHaveBeenCalledTimes(2);
  });

  it('POST /api/storage/presign download-batch handles empty, invalid, and oversized arrays', async () => {
    const emptyRes = await POST(
      new NextRequest('http://localhost/api/storage/presign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'download-batch', keys: [] }),
      })
    );
    expect(emptyRes.status).toBe(200);
    expect(await emptyRes.json()).toEqual({ urls: {} });

    const invalidRes = await POST(
      new NextRequest('http://localhost/api/storage/presign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'download-batch',
          keys: ['../secrets.txt'],
        }),
      })
    );
    expect(invalidRes.status).toBe(400);

    const tooManyRes = await POST(
      new NextRequest('http://localhost/api/storage/presign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'download-batch',
          keys: Array.from({ length: 51 }, (_, i) => `household/image/f${i}.webp`),
        }),
      })
    );
    expect(tooManyRes.status).toBe(400);
  });

  it('loadVisibleCalendarData uses embedded event_attendees and applies range .or() filter', async () => {
    const fromCalls: string[] = [];
    const orCalls: string[] = [];

    const mockSupabase = {
      from: (table: string) => {
        fromCalls.push(table);
        if (table === 'calendar_sources') {
          return {
            select: async () => ({
              data: [
                {
                  id: 'src-shared',
                  owner_id: 'user-1',
                  provider: 'google',
                  google_calendar_id: 'cal-shared',
                  name: 'Shared',
                  color: '#F2A7B5',
                  is_primary: false,
                  is_shared: true,
                  is_enabled: true,
                  access_role: 'writer',
                  sync_token: null,
                  last_synced_at: null,
                },
              ],
              error: null,
            }),
          };
        }
        const builder = {
          or: (clause: string) => {
            orCalls.push(clause);
            return builder;
          },
          order: () => builder,
          range: async () => ({
            data: [
              {
                id: 'evt-1',
                source_id: 'src-shared',
                title: 'Date Night',
                start_at: '2026-12-20T23:00:00.000Z',
                end_at: '2026-12-21T01:00:00.000Z',
                all_day: false,
                cancelled: false,
                rrule: null,
                recurrence_id: null,
                event_attendees: [
                  {
                    id: 'att-1',
                    event_id: 'evt-1',
                    email: 'partner@example.com',
                    display_name: 'Partner',
                    rsvp_status: 'accepted',
                    is_external: false,
                  },
                ],
              },
            ],
            error: null,
          }),
        };
        return {
          select: () => builder,
        };
      },
    };

    const res = await loadVisibleCalendarData(
      mockSupabase as never,
      'user-1',
      {
        rangeStart: '2026-09-01T00:00:00.000Z',
        rangeEnd: '2027-04-01T00:00:00.000Z',
      }
    );

    expect(fromCalls).toEqual(['calendar_sources', 'calendar_events']);
    expect(orCalls).toHaveLength(1);
    expect(orCalls[0]).toContain('rrule.not.is.null');
    expect(orCalls[0]).toContain('2027-04-01T00:00:00.000Z');
    expect(res.attendeesByEvent['evt-1']).toHaveLength(1);
    expect('event_attendees' in (res.events[0] as unknown as Record<string, unknown>)).toBe(false);
  });

  it('presignKeysSafe returns empty map gracefully when R2 throws', async () => {
    const { StorageConfigError } = await import('@/lib/storage/r2');
    mockCreatePresignedDownload.mockRejectedValueOnce(
      new StorageConfigError('Missing R2 env')
    );
    const urls = await presignKeysSafe(['household/image/missing.webp']);
    expect(urls).toEqual({});
  });
});
