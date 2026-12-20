import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const mockWriteCache = vi.fn().mockResolvedValue(undefined);
const mockReadCache = vi.fn().mockResolvedValue([]);

vi.mock('@/lib/offline/sync-engine', () => ({
  writeCache: (...args: unknown[]) => mockWriteCache(...args),
  readCache: (...args: unknown[]) => mockReadCache(...args),
}));

vi.mock('@/lib/home/client-utils', () => ({
  tryCreateBrowserSupabaseClient: () => null,
}));

import { CalendarView } from '@/components/calendar/calendar-view';
import { EventModal } from '@/components/calendar/event-modal';
import type {
  CalendarEventRow,
  CalendarOccurrence,
  CalendarSourceRow,
  HouseholdProfileRow,
} from '@/lib/types/domain';

const PROFILES: HouseholdProfileRow[] = [
  { id: 'user-maya', display_name: 'Maya', email: 'maya@example.com' },
  { id: 'user-sheridan', display_name: 'Sheridan', email: 'sheridan@example.com' },
];

const BASE_SOURCE: CalendarSourceRow = {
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
  created_at: '2026-12-01T00:00:00.000Z',
  updated_at: '2026-12-01T00:00:00.000Z',
};

const BASE_EVENT: CalendarEventRow = {
  id: 'evt-1',
  source_id: 'src-shared',
  created_by: 'user-maya',
  title: 'Original Dinner',
  description: 'Initial notes',
  location: null,
  color: '#5F8575',
  category: 'date-night',
  start_at: '2026-12-22T23:00:00.000Z',
  end_at: '2026-12-23T01:00:00.000Z',
  all_day: false,
  timezone: 'America/New_York',
  rrule: null,
  recurrence_id: null,
  sync_to_google: true,
  google_event_id: 'g-evt-1',
  google_etag: null,
  attachments: [],
  reminder_offsets: [10],
  source_list_item_id: null,
  cancelled: false,
  created_at: '2026-12-01T00:00:00.000Z',
  updated_at: '2026-12-01T00:00:00.000Z',
};

const BASE_OCCURRENCE: CalendarOccurrence = {
  event: BASE_EVENT,
  occurrence_key: 'evt-1::2026-12-22T23:00:00.000Z',
  start_at: BASE_EVENT.start_at,
  end_at: BASE_EVENT.end_at,
  is_recurring_instance: false,
  recurrence_id: null,
  all_day_start_date: null,
  all_day_end_date: null,
};

describe('Calendar UI regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window.navigator, 'onLine', {
      configurable: true,
      get: () => true,
    });
  });

  afterEach(() => {
    cleanup();
  });

  test('EventModal preserves unsaved edits across parent re-render with fresh attendees/sources arrays', () => {
    const commonProps = {
      isOpen: true,
      onClose: vi.fn(),
      currentUserId: 'user-maya',
      currentUserEmail: 'maya@example.com',
      profiles: PROFILES,
      defaultDateKey: '2026-12-22',
      readOnly: false,
      onSave: vi.fn().mockResolvedValue(undefined),
      onDelete: vi.fn().mockResolvedValue(undefined),
      onRsvp: vi.fn().mockResolvedValue(undefined),
    };

    const { rerender } = render(
      <EventModal
        {...commonProps}
        sources={[BASE_SOURCE]}
        occurrence={BASE_OCCURRENCE}
        attendees={[]}
      />
    );

    const titleInput = screen.getByLabelText('Title') as HTMLInputElement;
    expect(titleInput.value).toBe('Original Dinner');

    fireEvent.change(titleInput, { target: { value: 'Unsaved Edited Dinner' } });
    expect(titleInput.value).toBe('Unsaved Edited Dinner');

    // Re-render parent with brand-new sources/attendees array instances & occurrence wrapper
    rerender(
      <EventModal
        {...commonProps}
        sources={[{ ...BASE_SOURCE }]}
        occurrence={{ ...BASE_OCCURRENCE }}
        attendees={[]}
      />
    );

    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe(
      'Unsaved Edited Dinner'
    );
  });

  test('CalendarView does not wipe IndexedDB cache when mounted offline with serverLoaded=true and empty events', () => {
    Object.defineProperty(window.navigator, 'onLine', {
      configurable: true,
      get: () => false,
    });

    render(
      <CalendarView
        currentUserId="user-maya"
        currentUserEmail="maya@example.com"
        profiles={PROFILES}
        initialSources={[BASE_SOURCE]}
        initialEvents={[]}
        initialAttendeesByEvent={{}}
        initialNeedsReconnect={false}
        serverLoaded={true}
      />
    );

    expect(mockWriteCache).not.toHaveBeenCalled();
    expect(mockReadCache).toHaveBeenCalledWith('calendar_events');
  });

  test('Month view avoids nested interactive elements around event pills', () => {
    const { container } = render(
      <CalendarView
        currentUserId="user-maya"
        currentUserEmail="maya@example.com"
        profiles={PROFILES}
        initialSources={[BASE_SOURCE]}
        initialEvents={[BASE_EVENT]}
        initialAttendeesByEvent={{}}
        initialNeedsReconnect={false}
        serverLoaded={true}
      />
    );

    const nestedButtons = container.querySelectorAll(
      'button button, [role="button"] button, button [role="button"]'
    );
    expect(nestedButtons).toHaveLength(0);
  });

  test('Month view prevents mobile column overflow by clipping cells and hiding secondary add buttons', () => {
    const { container } = render(
      <CalendarView
        currentUserId="user-maya"
        currentUserEmail="maya@example.com"
        profiles={PROFILES}
        initialSources={[BASE_SOURCE]}
        initialEvents={[BASE_EVENT]}
        initialAttendeesByEvent={{}}
        initialNeedsReconnect={false}
        serverLoaded={true}
      />
    );

    const monthGrid = container.querySelector('.grid.grid-cols-7.divide-x');
    expect(monthGrid).not.toBeNull();
    const dayCells = Array.from(monthGrid!.children);
    expect(dayCells).toHaveLength(42);
    for (const cell of dayCells) {
      expect(cell.className).toContain('min-w-0');
      expect(cell.className).toContain('overflow-hidden');
    }

    const secondaryAddButtons = screen.getAllByRole('button', {
      name: /^New event on /,
    });
    expect(secondaryAddButtons.length).toBe(42);
    for (const button of secondaryAddButtons) {
      expect(button.className).toContain('hidden');
      expect(button.className).toContain('sm:inline-flex');
    }
  });
});
