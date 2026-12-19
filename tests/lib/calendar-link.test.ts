import { describe, expect, test, vi } from 'vitest';
import {
  buildLinkedEventPayload,
  markLinkedRemindersCancelled,
  syncListItemToCalendar,
  type CalendarLinkSupabaseClient,
} from '@/lib/lists/calendar-link';
import type { ListItemRow } from '@/lib/types/domain';

function makeItem(overrides: Partial<ListItemRow> = {}): ListItemRow {
  return {
    id: 'item-1',
    list_id: 'list-watch',
    title: 'Past Lives',
    notes: 'Bring popcorn',
    url: 'https://www.imdb.com/title/tt13238346',
    is_checked: false,
    checked_at: null,
    checked_by: null,
    due_date: '2026-12-24',
    person_tag: 'both',
    metadata: { location: 'Living Room' },
    add_to_calendar: true,
    linked_event_id: null,
    memory_note: null,
    memory_photos: [],
    sort_order: 1,
    created_by: 'user-maya',
    updated_by: 'user-maya',
    created_at: '2026-12-19T12:00:00.000Z',
    updated_at: '2026-12-19T12:00:00.000Z',
    ...overrides,
  };
}

function makeMockSupabase() {
  const calls: Array<{ table: string; op: string; payload?: unknown; id?: string }> = [];
  const client: CalendarLinkSupabaseClient = {
    from(table) {
      return {
        insert(values) {
          calls.push({ table, op: 'insert', payload: values });
          return {
            select() {
              return {
                async single() {
                  return { data: { id: 'evt-new-1' }, error: null };
                },
              };
            },
          };
        },
        update(values) {
          return {
            async eq(column, value) {
              calls.push({
                table,
                op: `update:${column}`,
                payload: values,
                id: value,
              });
              return { error: null };
            },
          };
        },
      };
    },
  };
  return { client, calls };
}

describe('calendar link helper', () => {
  test('buildLinkedEventPayload builds an all-day event on item.due_date with list name context', () => {
    const item = makeItem();
    const payload = buildLinkedEventPayload(item, 'Things to Watch');

    expect(payload).toMatchObject({
      title: 'Past Lives',
      all_day: true,
      start_at: '2026-12-24T00:00:00.000Z',
      end_at: '2026-12-24T23:59:59.999Z',
      location: 'Living Room',
      source_list_item_id: 'item-1',
      cancelled: false,
      category: 'list-item',
    });
    expect(payload.description).toContain('Things to Watch');
    expect(payload.description).toContain('Bring popcorn');
    expect(payload.reminder_offsets.length).toBeGreaterThan(0);
  });

  test('checking off a linked item marks pending reminders cancelled without deleting event history', async () => {
    const checkedItem = makeItem({
      is_checked: true,
      checked_at: '2026-12-20T01:00:00.000Z',
      linked_event_id: 'evt-existing-42',
    });

    const { client, calls } = makeMockSupabase();

    const result = await markLinkedRemindersCancelled(checkedItem, client);
    expect(result).toEqual({
      cancelled: true,
      eventDeleted: false,
      eventId: 'evt-existing-42',
    });

    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual({
      table: 'calendar_events',
      op: 'update:id',
      id: 'evt-existing-42',
      payload: { reminder_offsets: [] },
    });

    const syncResult = await syncListItemToCalendar(checkedItem, 'user-maya', {
      listName: 'Things to Watch',
      supabase: client,
    });
    expect(syncResult).toBe('evt-existing-42');
    expect(calls.some((c) => c.op.startsWith('delete'))).toBe(false);
    expect(calls[1]).toMatchObject({
      table: 'calendar_events',
      op: 'update:id',
      id: 'evt-existing-42',
      payload: { reminder_offsets: [] },
    });
  });

  test('syncListItemToCalendar inserts a new linked event when none exists', async () => {
    const item = makeItem({ linked_event_id: null });
    const { client, calls } = makeMockSupabase();

    const eventId = await syncListItemToCalendar(item, 'user-maya', {
      listName: 'Things to Watch',
      supabase: client,
    });

    expect(eventId).toBe('evt-new-1');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      table: 'calendar_events',
      op: 'insert',
      payload: expect.objectContaining({
        title: 'Past Lives',
        created_by: 'user-maya',
        source_id: null,
        source_list_item_id: 'item-1',
        all_day: true,
      }),
    });
  });

  test('syncListItemToCalendar returns null when add_to_calendar is false or due_date is missing', async () => {
    const { client, calls } = makeMockSupabase();
    const res1 = await syncListItemToCalendar(
      makeItem({ add_to_calendar: false }),
      'user-maya',
      { supabase: client }
    );
    const res2 = await syncListItemToCalendar(
      makeItem({ due_date: null }),
      'user-maya',
      { supabase: client }
    );
    expect(res1).toBeNull();
    expect(res2).toBeNull();
    expect(calls).toHaveLength(0);
    vi.restoreAllMocks();
  });

  test('syncListItemToCalendar dispatches best-effort list_tag push on new tagged linked event', async () => {
    const item = makeItem({ linked_event_id: null, person_tag: 'both' });
    const { client } = makeMockSupabase();
    const notifyPush = vi.fn().mockRejectedValue(new Error('network down'));

    const eventId = await syncListItemToCalendar(item, 'user-maya', {
      listName: 'Things to Watch',
      supabase: client,
      notifyPush,
    });

    expect(eventId).toBe('evt-new-1');
    expect(notifyPush).toHaveBeenCalledTimes(1);
    expect(notifyPush).toHaveBeenCalledWith(
      expect.objectContaining({
        category: 'list_tag',
        personTag: 'both',
        url: '/lists?list=list-watch',
      })
    );
  });
});
