import { NextResponse } from 'next/server';
import { readJsonBodyWithLimit } from '@/lib/http/read-json-body';
import {
  isVisibleCalendarSource,
  normalizeEmail,
} from '@/lib/calendar/helpers';
import { parseAllowedEmails } from '@/lib/auth/allowlist';
import { requireHouseholdUser } from '@/lib/supabase/server';
import type {
  CalendarEventRow,
  CalendarSourceRow,
  EventAttendeeRow,
  HouseholdProfileRow,
} from '@/lib/types/domain';

export type AuthenticatedContext = NonNullable<
  Awaited<ReturnType<typeof requireHouseholdUser>>
>;

export async function authenticateCalendarRequest(): Promise<
  { auth: AuthenticatedContext } | { response: NextResponse }
> {
  try {
    const auth = await requireHouseholdUser();
    if (!auth) {
      return {
        response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
      };
    }
    return { auth };
  } catch {
    return {
      response: NextResponse.json(
        { error: 'Authentication is not configured.' },
        { status: 503 }
      ),
    };
  }
}

const DEFAULT_JSON_MAX_BYTES = 256_000;

export async function parseJsonBody(
  request: Request,
  maxBytes = DEFAULT_JSON_MAX_BYTES
): Promise<Record<string, unknown> | null> {
  const result = await readJsonBodyWithLimit(request, maxBytes);
  return result.ok ? result.data : null;
}

export async function loadHouseholdDirectory(
  supabase: AuthenticatedContext['supabase']
): Promise<{ profiles: HouseholdProfileRow[]; extraAllowedEmails: string[] }> {
  const { data } = await supabase
    .from('profiles')
    .select('id, display_name, email');

  const profiles = (Array.isArray(data) ? data : [])
    .map((row) => row as Record<string, unknown>)
    .filter(
      (row) => typeof row.id === 'string' && typeof row.email === 'string'
    )
    .map((row) => ({
      id: row.id as string,
      display_name:
        typeof row.display_name === 'string' ? row.display_name : '',
      email: normalizeEmail(row.email as string),
    }));

  const extraAllowedEmails = parseAllowedEmails(process.env.ALLOWED_EMAILS);
  return { profiles, extraAllowedEmails };
}

export const CALENDAR_QUERY_PAGE_SIZE = 1000;
export const ATTENDEE_QUERY_CHUNK_SIZE = 100;
const MAX_QUERY_PAGES = 100;
const ATTENDEE_CHUNK_CONCURRENCY = 5;

export interface CalendarLoadRangeOptions {
  rangeStart?: string;
  rangeEnd?: string;
}

async function fetchAllCalendarEvents(
  supabase: AuthenticatedContext['supabase'],
  options?: CalendarLoadRangeOptions
): Promise<{
  events: CalendarEventRow[];
  embeddedAttendees: Record<string, EventAttendeeRow[]> | null;
}> {
  const seenIds = new Set<string>();
  const collected: CalendarEventRow[] = [];
  const embeddedAttendees: Record<string, EventAttendeeRow[]> = {};
  let sawEmbeddedArray = false;
  const hasRange = Boolean(options?.rangeStart && options?.rangeEnd);

  for (let page = 0; page < MAX_QUERY_PAGES; page += 1) {
    const from = page * CALENDAR_QUERY_PAGE_SIZE;
    const to = from + CALENDAR_QUERY_PAGE_SIZE - 1;
    let query = supabase
      .from('calendar_events')
      .select('*, event_attendees(*)');

    if (hasRange && typeof query.or === 'function') {
      query = query.or(
        `rrule.not.is.null,recurrence_id.not.is.null,and(start_at.lte.${options!.rangeEnd},end_at.gte.${options!.rangeStart})`
      );
    }

    const { data, error } = await query
      .order('start_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to);

    if (error) {
      throw new Error('Failed to load calendar events.');
    }

    const rows = (data ?? []) as Array<
      CalendarEventRow & { event_attendees?: EventAttendeeRow[] }
    >;
    for (const rawRow of rows) {
      if (seenIds.has(rawRow.id)) continue;
      seenIds.add(rawRow.id);
      if (Array.isArray(rawRow.event_attendees)) {
        sawEmbeddedArray = true;
        embeddedAttendees[rawRow.id] = rawRow.event_attendees;
        const { event_attendees: _embedded, ...cleanEvent } = rawRow;
        collected.push(cleanEvent);
      } else {
        collected.push(rawRow);
      }
    }

    if (rows.length < CALENDAR_QUERY_PAGE_SIZE) {
      break;
    }
  }

  return {
    events: collected,
    embeddedAttendees: sawEmbeddedArray ? embeddedAttendees : null,
  };
}

async function fetchAttendeesForEventIds(
  supabase: AuthenticatedContext['supabase'],
  eventIds: string[]
): Promise<Record<string, EventAttendeeRow[]>> {
  const attendeesByEvent: Record<string, EventAttendeeRow[]> = {};
  if (eventIds.length === 0) return attendeesByEvent;

  const chunks: string[][] = [];
  for (let i = 0; i < eventIds.length; i += ATTENDEE_QUERY_CHUNK_SIZE) {
    chunks.push(eventIds.slice(i, i + ATTENDEE_QUERY_CHUNK_SIZE));
  }

  const seenAttendeeIds = new Set<string>();

  for (let i = 0; i < chunks.length; i += ATTENDEE_CHUNK_CONCURRENCY) {
    const batch = chunks.slice(i, i + ATTENDEE_CHUNK_CONCURRENCY);
    const batchResults = await Promise.all(
      batch.map(async (chunk) => {
        const rowsForChunk: EventAttendeeRow[] = [];
        for (let page = 0; page < MAX_QUERY_PAGES; page += 1) {
          const from = page * CALENDAR_QUERY_PAGE_SIZE;
          const to = from + CALENDAR_QUERY_PAGE_SIZE - 1;
          const { data, error } = await supabase
            .from('event_attendees')
            .select('*')
            .in('event_id', chunk)
            .order('id', { ascending: true })
            .range(from, to);

          if (error) {
            throw new Error('Failed to load event attendees.');
          }

          const rows = (data ?? []) as EventAttendeeRow[];
          rowsForChunk.push(...rows);

          if (rows.length < CALENDAR_QUERY_PAGE_SIZE) {
            break;
          }
        }
        return rowsForChunk;
      })
    );

    for (const rows of batchResults) {
      for (const attendee of rows) {
        if (seenAttendeeIds.has(attendee.id)) continue;
        seenAttendeeIds.add(attendee.id);
        if (!attendeesByEvent[attendee.event_id]) {
          attendeesByEvent[attendee.event_id] = [];
        }
        attendeesByEvent[attendee.event_id].push(attendee);
      }
    }
  }

  return attendeesByEvent;
}

export async function loadVisibleCalendarData(
  supabase: AuthenticatedContext['supabase'],
  userId: string,
  options?: CalendarLoadRangeOptions
): Promise<{
  sources: CalendarSourceRow[];
  events: CalendarEventRow[];
  attendeesByEvent: Record<string, EventAttendeeRow[]>;
}> {
  const [{ data: rawSources, error: sourcesError }, eventsResult] =
    await Promise.all([
      supabase.from('calendar_sources').select('*'),
      fetchAllCalendarEvents(supabase, options),
    ]);
  if (sourcesError) {
    throw new Error('Failed to load calendar sources.');
  }

  const rawEvents = eventsResult.events;

  const rawVisibleSources = ((rawSources ?? []) as CalendarSourceRow[]).filter(
    (source) => isVisibleCalendarSource(source, userId)
  );
  // Deduplicate shared Google calendars owned by both partners so events don't double-render.
  const sharedByGoogleCalId = new Map<string, CalendarSourceRow>();
  const sources: CalendarSourceRow[] = [];
  for (const source of rawVisibleSources) {
    if (source.provider === 'google' && source.is_shared && source.google_calendar_id) {
      const existing = sharedByGoogleCalId.get(source.google_calendar_id);
      if (!existing) {
        sharedByGoogleCalId.set(source.google_calendar_id, source);
        continue;
      }
      const preferCandidate =
        (source.owner_id === userId && existing.owner_id !== userId) ||
        (source.owner_id === existing.owner_id &&
          (source.last_synced_at ?? '') > (existing.last_synced_at ?? ''));
      if (preferCandidate) {
        sharedByGoogleCalId.set(source.google_calendar_id, source);
      }
      continue;
    }
    sources.push(source);
  }
  sources.push(...sharedByGoogleCalId.values());
  const visibleSourceIds = new Set(sources.map((s) => s.id));

  const events = rawEvents.filter((event) => {
    if (event.source_id !== null && !visibleSourceIds.has(event.source_id)) {
      return false;
    }
    // Keep non-cancelled events and cancelled recurrence overrides (to suppress base instances).
    return !event.cancelled || Boolean(event.recurrence_id);
  });

  const attendeesByEvent = eventsResult.embeddedAttendees
    ? Object.fromEntries(
        events
          .map((e) => [e.id, eventsResult.embeddedAttendees![e.id] ?? []] as const)
          .filter(([, list]) => list.length > 0)
      )
    : await fetchAttendeesForEventIds(
        supabase,
        events.map((e) => e.id)
      );

  return { sources, events, attendeesByEvent };
}

export function resolveAppBaseUrl(requestUrl: string): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/+$/, '');
  }
  return new URL(requestUrl).origin;
}

export function buildOverrideSuppressionSet(
  parentEvent: CalendarEventRow,
  allEvents: CalendarEventRow[]
): Set<string> {
  const overridden = new Set<string>();
  const prefix = `${parentEvent.id}::`;

  for (const candidate of allEvents) {
    if (candidate.id === parentEvent.id || !candidate.recurrence_id) continue;
    if (candidate.recurrence_id.startsWith(prefix)) {
      overridden.add(candidate.recurrence_id.slice(prefix.length));
      continue;
    }
    if (
      parentEvent.google_event_id &&
      candidate.source_id === parentEvent.source_id &&
      candidate.google_event_id?.startsWith(`${parentEvent.google_event_id}_`)
    ) {
      overridden.add(candidate.recurrence_id);
    }
  }

  return overridden;
}
