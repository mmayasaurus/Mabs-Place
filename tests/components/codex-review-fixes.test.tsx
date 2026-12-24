import 'fake-indexeddb/auto';
import fs from 'node:fs';
import path from 'node:path';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

let mockPathname = '/';

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
}));

import { AppShell } from '@/components/layout/app-shell';
import { ThemeProvider } from '@/components/theme-provider';
import { TodayRollupWidget } from '@/components/home/today-rollup-widget';
import { MabelCareWidget } from '@/components/home/mabel-care-widget';
import { QuickCaptureModal } from '@/components/home/quick-capture-modal';
import { reconcilePopHistory } from '@/lib/navigation/history-stack';
import { syncMetaThemeColor } from '@/lib/theme';
import { normalizePlaceMetadata } from '@/lib/lists/schemas';
import { getLocalDateKey } from '@/lib/date';
import * as clientUtils from '@/lib/home/client-utils';
import { MABS_DB_NAME, closeMabsDb } from '@/lib/offline/db';
import type { ListRow } from '@/lib/types/domain';

async function resetDb(): Promise<void> {
  await closeMabsDb();
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(MABS_DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  });
}

beforeEach(async () => {
  mockPathname = '/';
  window.sessionStorage.clear();
  document.head.querySelectorAll('meta[name="theme-color"]').forEach((el) => el.remove());
  await resetDb();
});

afterEach(async () => {
  cleanup();
  window.sessionStorage.clear();
  await resetDb();
  vi.restoreAllMocks();
});

describe('Codex review wave fixes and Wave 3 features', () => {
  test('reconcilePopHistory and AppShell popstate keep custom Back button pointing backward', () => {
    expect(reconcilePopHistory(['/', '/lists', '/settings'], '/lists')).toEqual([
      '/',
      '/lists',
    ]);
    expect(reconcilePopHistory(['/', '/lists?tab=todo'], '/lists?tab=grocery')).toEqual([
      '/',
      '/lists?tab=grocery',
    ]);

    mockPathname = '/';
    const { rerender } = render(
      <ThemeProvider>
        <AppShell partnerContact={{ partnerName: 'Sheridan', phone: null, facetimeHandle: null }}>
          <div>Body</div>
        </AppShell>
      </ThemeProvider>
    );

    mockPathname = '/calendar';
    rerender(
      <ThemeProvider>
        <AppShell partnerContact={{ partnerName: 'Sheridan', phone: null, facetimeHandle: null }}>
          <div>Body</div>
        </AppShell>
      </ThemeProvider>
    );

    mockPathname = '/settings';
    rerender(
      <ThemeProvider>
        <AppShell partnerContact={{ partnerName: 'Sheridan', phone: null, facetimeHandle: null }}>
          <div>Body</div>
        </AppShell>
      </ThemeProvider>
    );

    expect(screen.getByRole('link', { name: 'Go back' })).toHaveAttribute(
      'href',
      '/calendar'
    );

    // Simulate native browser Back / iOS edge-swipe back to /calendar
    window.history.pushState({}, '', '/calendar');
    mockPathname = '/calendar';
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    rerender(
      <ThemeProvider>
        <AppShell partnerContact={{ partnerName: 'Sheridan', phone: null, facetimeHandle: null }}>
          <div>Body</div>
        </AppShell>
      </ThemeProvider>
    );

    expect(screen.getByRole('link', { name: 'Go back' })).toHaveAttribute(
      'href',
      '/'
    );
  });

  test('syncMetaThemeColor collapses dual media-tagged theme-color metas for dark mode', () => {
    const lightMeta = document.createElement('meta');
    lightMeta.name = 'theme-color';
    lightMeta.media = '(prefers-color-scheme: light)';
    lightMeta.content = '#F3F1FA';
    const darkMeta = document.createElement('meta');
    darkMeta.name = 'theme-color';
    darkMeta.media = '(prefers-color-scheme: dark)';
    darkMeta.content = '#161522';
    document.head.append(lightMeta, darkMeta);

    syncMetaThemeColor('wisteria', 'dark');

    const remaining = document.head.querySelectorAll<HTMLMetaElement>(
      'meta[name="theme-color"]'
    );
    expect(remaining).toHaveLength(1);
    expect(remaining[0].hasAttribute('media')).toBe(false);
    expect(remaining[0].content.toLowerCase()).toBe('#161522');
  });

  test('globals.css and sw.js keep updated theme selectors, honest offline fallback, and zero legacy colors', () => {
    const css = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/globals.css'),
      'utf8'
    );
    const sw = fs.readFileSync(
      path.resolve(process.cwd(), 'public/sw.js'),
      'utf8'
    );

    expect(css).toContain('[data-background-style="dots"].mabs-app-canvas');
    expect(css).not.toMatch(/#FAF7F2|#A8B44A/i);
    expect(sw).not.toMatch(/#FAF7F2|#A8B44A/i);
    expect(sw).toContain('Go Home');
  });

  test('TodayRollupWidget renders due items, next event, and Mabel fed/litter handoff summary', () => {
    const todayKey = getLocalDateKey(new Date());
    const nowIso = new Date().toISOString();
    const tomorrowStart = new Date(Date.now() + 3_600_000).toISOString();
    const tomorrowEnd = new Date(Date.now() + 7_200_000).toISOString();

    render(
      <TodayRollupWidget
        lists={[
          {
            id: 'list-todo',
            slug: 'things-to-do',
            name: 'Things to Do',
            type: 'todo',
            icon: 'check',
            color: 'sage',
            is_default: true,
            sort_order: 0,
            created_by: null,
            created_at: nowIso,
            updated_at: nowIso,
          },
        ]}
        items={[
          {
            id: 'item-1',
            list_id: 'list-todo',
            title: 'Pick up prescription',
            notes: null,
            url: null,
            is_checked: false,
            checked_at: null,
            checked_by: null,
            due_date: todayKey,
            person_tag: 'both',
            metadata: {},
            add_to_calendar: false,
            linked_event_id: null,
            memory_note: null,
            memory_photos: [],
            sort_order: 0,
            created_by: null,
            updated_by: null,
            created_at: nowIso,
            updated_at: nowIso,
          },
        ]}
        calendarEvents={[
          {
            id: 'evt-1',
            source_id: null,
            created_by: null,
            title: 'Dinner reservation',
            description: null,
            location: null,
            color: null,
            category: null,
            start_at: tomorrowStart,
            end_at: tomorrowEnd,
            all_day: false,
            timezone: 'UTC',
            rrule: null,
            recurrence_id: null,
            sync_to_google: false,
            google_event_id: null,
            google_etag: null,
            attachments: [],
            reminder_offsets: [],
            source_list_item_id: null,
            cancelled: false,
            created_at: nowIso,
            updated_at: nowIso,
          },
        ]}
        careLogs={[
          {
            id: 'log-fed',
            care_type: 'fed',
            note: null,
            logged_by: 'user-maya',
            logged_at: new Date(Date.now() - 2 * 3_600_000).toISOString(),
            created_at: nowIso,
            updated_at: nowIso,
          },
        ]}
        careSchedules={[
          {
            care_type: 'fed',
            interval_hours: 12,
            label: 'Feeding',
            updated_by: null,
            updated_at: nowIso,
          },
          {
            care_type: 'litter',
            interval_hours: 24,
            label: 'Litter box',
            updated_by: null,
            updated_at: nowIso,
          },
        ]}
        profilesById={{ 'user-maya': 'Maya' }}
      />
    );

    expect(screen.getByText('Pick up prescription')).toBeInTheDocument();
    expect(screen.getByText('Dinner reservation')).toBeInTheDocument();
    expect(screen.getByText(/Fed by Maya/i)).toBeInTheDocument();
    expect(screen.getByText(/Litter: not logged yet/i)).toBeInTheDocument();
  });

  test('MabelCareWidget displays next-due handoff text and never renders a Meds button', () => {
    vi.spyOn(clientUtils, 'tryCreateBrowserSupabaseClient').mockReturnValue(null);
    const nowIso = new Date().toISOString();

    render(
      <MabelCareWidget
        initialLogs={[
          {
            id: 'care-1',
            care_type: 'fed',
            note: null,
            logged_by: 'user-maya',
            logged_at: new Date(Date.now() - 4 * 3_600_000).toISOString(),
            created_at: nowIso,
            updated_at: nowIso,
          },
        ]}
        initialSchedules={[
          {
            care_type: 'fed',
            interval_hours: 12,
            label: 'Feeding',
            updated_by: null,
            updated_at: nowIso,
          },
          {
            care_type: 'litter',
            interval_hours: 24,
            label: 'Litter box',
            updated_by: null,
            updated_at: nowIso,
          },
        ]}
        currentUserId="user-maya"
        currentUserName="Maya"
        profilesById={{ 'user-maya': 'Maya' }}
      />
    );

    expect(screen.getByText(/Fed by Maya/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /meds/i })).not.toBeInTheDocument();
  });

  test('normalizePlaceMetadata defaults visitStatus to idea and normalizes planned/visited', () => {
    expect(normalizePlaceMetadata({}).visitStatus).toBe('idea');
    expect(normalizePlaceMetadata({ visitStatus: 'planned' }).visitStatus).toBe(
      'planned'
    );
    expect(normalizePlaceMetadata({ visit_status: 'visited' }).visitStatus).toBe(
      'visited'
    );
    expect(normalizePlaceMetadata({ visitStatus: 'invalid' }).visitStatus).toBe(
      'idea'
    );
  });

  test('QuickCaptureModal switches tabs and submits a list item', async () => {
    const onAddListItem = vi.fn(async () => true);
    const onClose = vi.fn();
    const lists: ListRow[] = [
      {
        id: 'list-groceries',
        slug: 'groceries',
        name: 'Groceries',
        type: 'grocery',
        icon: 'shopping-basket',
        color: 'olive',
        is_default: true,
        sort_order: 0,
        created_by: null,
        created_at: '2026-12-24T12:00:00.000Z',
        updated_at: '2026-12-24T12:00:00.000Z',
      },
    ];

    render(
      <QuickCaptureModal
        open
        lists={lists}
        onClose={onClose}
        onAddListItem={onAddListItem}
      />
    );

    expect(screen.getByRole('tab', { name: /list item/i })).toBeInTheDocument();
    expect(
      screen.getByRole('tab', { name: /calendar event/i })
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/item title/i), {
      target: { value: 'Oat milk' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^add item$/i }));

    await waitFor(() => {
      expect(onAddListItem).toHaveBeenCalledWith(lists[0], {
        title: 'Oat milk',
        dueDate: null,
        personTag: null,
      });
    });
    expect(onClose).toHaveBeenCalled();
  });
});
