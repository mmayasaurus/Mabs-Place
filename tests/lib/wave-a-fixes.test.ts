import 'fake-indexeddb/auto';
import { describe, expect, test, vi } from 'vitest';
import { sanitizeNextPath } from '@/lib/auth/next-path';
import { getLocalDateKey } from '@/lib/date';
import {
  calculateBoardFeet,
  calculateFabricRequirement,
  convertWoodLength,
} from '@/lib/tools/calculator';
import { buildCallHref } from '@/components/layout/partner-call-bar';
import {
  clearDeadLetterMutations,
  computeSafeClientUpdatedAt,
  enqueueMutation,
  flushQueue,
  getDeadLetterCount,
  getPendingMutationCount,
} from '@/lib/offline/sync-engine';
import { findDueReminders } from '../../supabase/functions/dispatch-reminders/logic';

describe('Wave A regression tests', () => {
  test('sanitizeNextPath blocks open redirects, control chars, and auth loops', () => {
    const origin = 'https://mabs-place.vercel.app';
    expect(sanitizeNextPath('/calendar?view=week#today', origin)).toBe(
      '/calendar?view=week#today'
    );
    expect(sanitizeNextPath('//evil.com/phish', origin)).toBe('/');
    expect(sanitizeNextPath('/\\evil.com', origin)).toBe('/');
    expect(sanitizeNextPath('/calendar\r\nSet-Cookie: a=b', origin)).toBe('/');
    expect(sanitizeNextPath('https://evil.com/', origin)).toBe('/');
    expect(sanitizeNextPath('/login', origin)).toBe('/');
    expect(sanitizeNextPath('/auth/callback?code=123', origin)).toBe('/');
  });

  test('getLocalDateKey formats local YYYY-MM-DD', () => {
    const d = new Date(2026, 11, 20, 23, 30, 0);
    expect(getLocalDateKey(d)).toBe('2026-12-20');
  });

  test('calculator handles NaN safely and avoids 1 foot 12 inch rounding', () => {
    expect(
      calculateFabricRequirement({
        pieceWidthIn: Number.NaN,
        pieceHeightIn: 10,
        seamAllowanceIn: 0.5,
        pieceCount: 2,
        fabricWidthIn: 45,
      })
    ).toBeNull();
    expect(
      calculateBoardFeet({
        thicknessIn: 1,
        widthIn: 6,
        lengthFt: 8,
        quantity: Number.NaN,
      }).boardFeet
    ).toBe(4);
    expect(convertWoodLength({ raw: '11.99', fromUnit: 'in' })?.feetAndInches).toBe(
      "1' 0\""
    );
  });

  test('buildCallHref normalizes dotted and 10-digit US FaceTime handles', () => {
    expect(buildCallHref('facetime', '555.010.2000')).toBe(
      'facetime://+15550102000'
    );
    expect(buildCallHref('facetime-audio', '(555) 010-2000')).toBe(
      'facetime-audio://+15550102000'
    );
    expect(buildCallHref('facetime', 'partner@example.com')).toBe(
      'facetime://partner@example.com'
    );
  });

  test('computeSafeClientUpdatedAt stays strictly ahead of future remote timestamps', () => {
    const future = new Date(Date.now() + 60_000).toISOString();
    const result = computeSafeClientUpdatedAt(future);
    expect(Date.parse(result)).toBeGreaterThan(Date.parse(future));
  });

  test('flushQueue quarantines permanent Postgres errors immediately', async () => {
    await enqueueMutation({
      id: 'mut-poison',
      entity: 'list_items',
      op: 'upsert',
      recordId: '11111111-1111-4111-8111-111111119999',
      payload: { title: 'Bad FK' },
      clientUpdatedAt: new Date().toISOString(),
    });
    const res = await flushQueue(
      vi.fn(async () => {
        const err = new Error('foreign key violation') as Error & { code: string };
        err.code = '23503';
        throw err;
      })
    );
    expect(res).toEqual({ flushed: 0, failed: 1 });
    expect(await getPendingMutationCount()).toBe(0);
    expect(await getDeadLetterCount()).toBe(1);
    await clearDeadLetterMutations();
  });

  test('findDueReminders fires all-day reminders for UTC+10 timezones and notifies whole household on shared sources', () => {
    const event = {
      id: 'evt-sydney',
      source_id: 'src-shared',
      created_by: 'user-maya',
      title: 'Morning Coffee',
      description: null,
      location: null,
      color: null,
      category: null,
      start_at: '2026-12-20T00:00:00.000Z',
      end_at: '2026-12-20T23:59:59.999Z',
      all_day: true,
      timezone: 'Australia/Sydney', // AEDT UTC+11 -> 09:00 local = 2026-12-19T22:00:00Z
      rrule: null,
      recurrence_id: null,
      sync_to_google: false,
      google_event_id: null,
      google_etag: null,
      attachments: [],
      reminder_offsets: [0],
      source_list_item_id: null,
      cancelled: false,
      created_at: '2026-12-18T00:00:00.000Z',
      updated_at: '2026-12-18T00:00:00.000Z',
    };
    const due = findDueReminders(
      [event],
      new Date('2026-12-19T22:00:10.000Z'),
      new Set(),
      {
        sources: [
          {
            id: 'src-shared',
            provider: 'native',
            is_enabled: true,
            is_shared: true,
          },
        ],
        profiles: [
          { id: 'user-maya', notification_prefs: null },
          { id: 'user-sheridan', notification_prefs: null },
        ],
      }
    );
    expect(due.map((d) => d.userId).sort()).toEqual([
      'user-maya',
      'user-sheridan',
    ]);
  });
});
