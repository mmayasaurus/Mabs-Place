import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import type { ListItemRow, PersonTag, PushCategory } from '@/lib/types/domain';

export interface LinkedCalendarEventPayload {
  title: string;
  description: string | null;
  location: string | null;
  category: string;
  start_at: string;
  end_at: string;
  all_day: true;
  timezone: string;
  sync_to_google: boolean;
  reminder_offsets: number[];
  source_list_item_id: string;
  cancelled: false;
}

export interface CalendarLinkSupabaseClient {
  from(table: 'calendar_events'): {
    insert(values: Record<string, unknown>): {
      select(columns: string): {
        single(): PromiseLike<{
          data: { id?: string } | null;
          error: { message: string } | null;
        }>;
      };
    };
    update(values: Record<string, unknown>): {
      eq(column: string, value: string): PromiseLike<{
        error: { message: string } | null;
      }>;
    };
  };
}

export interface ListCalendarPushPayload {
  category: Extract<PushCategory, 'list_tag' | 'calendar'>;
  title: string;
  body: string;
  url: string;
  tag: string;
  personTag?: PersonTag;
}

export interface SyncListItemToCalendarOptions {
  listName?: string;
  supabase?: CalendarLinkSupabaseClient | null;
  notifyPush?: (payload: ListCalendarPushPayload) => Promise<void>;
}

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const DEFAULT_LINKED_REMINDER_OFFSETS = [0];

function extractLocation(metadata: Record<string, unknown>): string | null {
  const candidates = [metadata.address, metadata.location, metadata.neighborhood];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim().length > 0) {
      return candidate.trim();
    }
  }
  return null;
}

export function buildLinkedEventPayload(
  item: ListItemRow,
  listName: string
): LinkedCalendarEventPayload {
  if (!item.due_date || !DATE_ONLY_REGEX.test(item.due_date)) {
    throw new Error('A valid YYYY-MM-DD due_date is required to build a linked event.');
  }

  const cleanListName = listName.trim() || 'Shared List';
  const descriptionParts = [`From list: ${cleanListName}`];
  if (item.notes && item.notes.trim().length > 0) {
    descriptionParts.push(item.notes.trim());
  }

  return {
    title: item.title.trim() || 'Untitled item',
    description: descriptionParts.join('\n\n'),
    location: extractLocation(item.metadata ?? {}),
    category: 'list-item',
    start_at: `${item.due_date}T00:00:00.000Z`,
    end_at: `${item.due_date}T23:59:59.999Z`,
    all_day: true,
    timezone: 'America/New_York',
    sync_to_google: false,
    reminder_offsets: item.is_checked ? [] : [...DEFAULT_LINKED_REMINDER_OFFSETS],
    source_list_item_id: item.id,
    cancelled: false,
  };
}

function resolveClient(
  provided?: CalendarLinkSupabaseClient | null
): CalendarLinkSupabaseClient | null {
  if (provided !== undefined) return provided;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
  return tryCreateBrowserSupabaseClient() as CalendarLinkSupabaseClient | null;
}

/**
 * Cancels pending reminders for a checked-off linked list item by clearing
 * reminder_offsets on the calendar event without deleting event history.
 */
export async function markLinkedRemindersCancelled(
  item: ListItemRow,
  supabaseClient?: CalendarLinkSupabaseClient | null
): Promise<{ cancelled: boolean; eventDeleted: false; eventId: string | null }> {
  if (!item.linked_event_id) {
    return { cancelled: false, eventDeleted: false, eventId: null };
  }

  const supabase = resolveClient(supabaseClient);
  if (!supabase) {
    return {
      cancelled: false,
      eventDeleted: false,
      eventId: item.linked_event_id,
    };
  }

  const { error } = await supabase
    .from('calendar_events')
    .update({ reminder_offsets: [] })
    .eq('id', item.linked_event_id);

  if (error) {
    return {
      cancelled: false,
      eventDeleted: false,
      eventId: item.linked_event_id,
    };
  }

  return {
    cancelled: true,
    eventDeleted: false,
    eventId: item.linked_event_id,
  };
}

export async function restoreLinkedReminders(
  item: ListItemRow,
  supabaseClient?: CalendarLinkSupabaseClient | null
): Promise<{ restored: boolean; eventId: string | null }> {
  if (!item.linked_event_id) {
    return { restored: false, eventId: null };
  }
  const supabase = resolveClient(supabaseClient);
  if (!supabase) {
    return { restored: false, eventId: item.linked_event_id };
  }
  const { error } = await supabase
    .from('calendar_events')
    .update({ reminder_offsets: [...DEFAULT_LINKED_REMINDER_OFFSETS] })
    .eq('id', item.linked_event_id);
  return { restored: !error, eventId: item.linked_event_id };
}

export async function unlinkCalendarEvent(
  eventId: string | null | undefined,
  supabaseClient?: CalendarLinkSupabaseClient | null
): Promise<boolean> {
  if (!eventId) return false;
  const supabase = resolveClient(supabaseClient);
  if (!supabase) return false;
  const { error } = await supabase
    .from('calendar_events')
    .update({ cancelled: true, reminder_offsets: [] })
    .eq('id', eventId);
  return !error;
}

/**
 * Keeps a list item synchronized with its linked calendar_events row.
 * When a linked item is checked off, pending reminders are cancelled without
 * deleting event history. When unlinked or due date is cleared, cancels the event.
 */
export async function syncListItemToCalendar(
  item: ListItemRow,
  userId: string,
  options: SyncListItemToCalendarOptions = {}
): Promise<string | null> {
  const supabase = resolveClient(options.supabase);
  if (!supabase) {
    return item.linked_event_id ?? null;
  }

  if (item.linked_event_id && item.is_checked) {
    await markLinkedRemindersCancelled(item, supabase);
    return item.linked_event_id;
  }

  if (!item.add_to_calendar || !item.due_date || !DATE_ONLY_REGEX.test(item.due_date)) {
    if (item.linked_event_id) {
      await unlinkCalendarEvent(item.linked_event_id, supabase);
    }
    return null;
  }

  const payload = buildLinkedEventPayload(
    item,
    options.listName ?? 'Shared List'
  );

  if (item.linked_event_id) {
    const { error } = await supabase
      .from('calendar_events')
      .update({ ...payload })
      .eq('id', item.linked_event_id);
    return error ? null : item.linked_event_id;
  }

  const { data, error } = await supabase
    .from('calendar_events')
    .insert({
      ...payload,
      source_id: null,
      created_by: userId || null,
    })
    .select('id')
    .single();

  if (error || !data?.id) {
    return null;
  }

  const pushPayload = buildListCalendarPushPayload(
    item,
    options.listName ?? 'Shared List',
    data.id
  );
  if (options.notifyPush) {
    try {
      await options.notifyPush(pushPayload);
    } catch {
      // Best-effort push notification never blocks calendar linking.
    }
  } else if (
    options.supabase === undefined &&
    typeof window !== 'undefined' &&
    typeof fetch === 'function'
  ) {
    await sendListCalendarPushBestEffort(pushPayload);
  }

  return data.id;
}

function buildListCalendarPushPayload(
  item: ListItemRow,
  listName: string,
  eventId: string
): ListCalendarPushPayload {
  const cleanTitle = item.title.trim() || 'Untitled item';
  const cleanListName = listName.trim() || 'Shared List';
  if (item.person_tag) {
    return {
      category: 'list_tag',
      personTag: item.person_tag,
      title: `Tagged on "${cleanTitle}"`,
      body: `Added to ${cleanListName} & Calendar (${item.due_date})`,
      url: `/lists?list=${encodeURIComponent(item.list_id)}`,
      tag: `list-tag:${item.id}`,
    };
  }
  return {
    category: 'calendar',
    title: `Added "${cleanTitle}" to Calendar`,
    body: `From ${cleanListName} · ${item.due_date}`,
    url: '/calendar',
    tag: `list-cal:${eventId}`,
  };
}

async function sendListCalendarPushBestEffort(
  payload: ListCalendarPushPayload
): Promise<void> {
  try {
    await fetch('/api/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    // Best-effort push notification never blocks calendar linking.
  }
}
