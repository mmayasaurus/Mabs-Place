import { NextResponse } from 'next/server';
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

export async function parseJsonBody(
  request: Request
): Promise<Record<string, unknown> | null> {
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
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

export async function loadVisibleCalendarData(
  supabase: AuthenticatedContext['supabase'],
  userId: string
): Promise<{
  sources: CalendarSourceRow[];
  events: CalendarEventRow[];
  attendeesByEvent: Record<string, EventAttendeeRow[]>;
}> {
  const { data: rawSources, error: sourcesError } = await supabase
    .from('calendar_sources')
    .select('*');
  if (sourcesError) {
    throw new Error('Failed to load calendar sources.');
  }

  const sources = ((rawSources ?? []) as CalendarSourceRow[]).filter((source) =>
    isVisibleCalendarSource(source, userId)
  );
  const visibleSourceIds = new Set(sources.map((s) => s.id));

  const { data: rawEvents, error: eventsError } = await supabase
    .from('calendar_events')
    .select('*')
    .order('start_at', { ascending: true });
  if (eventsError) {
    throw new Error('Failed to load calendar events.');
  }

  const events = ((rawEvents ?? []) as CalendarEventRow[]).filter((event) => {
    if (event.source_id !== null && !visibleSourceIds.has(event.source_id)) {
      return false;
    }
    // Keep non-cancelled events and cancelled recurrence overrides (to suppress base instances).
    return !event.cancelled || Boolean(event.recurrence_id);
  });

  const attendeesByEvent: Record<string, EventAttendeeRow[]> = {};
  if (events.length > 0) {
    const eventIds = events.map((e) => e.id);
    const { data: rawAttendees, error: attError } = await supabase
      .from('event_attendees')
      .select('*')
      .in('event_id', eventIds);
    if (attError) {
      throw new Error('Failed to load event attendees.');
    }
    for (const attendee of (rawAttendees ?? []) as EventAttendeeRow[]) {
      if (!attendeesByEvent[attendee.event_id]) {
        attendeesByEvent[attendee.event_id] = [];
      }
      attendeesByEvent[attendee.event_id].push(attendee);
    }
  }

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
