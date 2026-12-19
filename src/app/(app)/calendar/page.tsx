import { redirect } from 'next/navigation';
import { CalendarView } from '@/components/calendar/calendar-view';
import { isVisibleCalendarSource, normalizeEmail } from '@/lib/calendar/helpers';
import {
  createSupabaseServiceClient,
  requireHouseholdUser,
} from '@/lib/supabase/server';
import type {
  CalendarEventRow,
  CalendarSourceRow,
  EventAttendeeRow,
  HouseholdProfileRow,
} from '@/lib/types/domain';

export default async function CalendarPage() {
  const auth = await requireHouseholdUser();
  if (!auth) {
    redirect('/login');
  }

  const [profilesRes, sourcesRes, eventsRes] = await Promise.all([
    auth.supabase.from('profiles').select('id, display_name, email'),
    auth.supabase.from('calendar_sources').select('*'),
    auth.supabase
      .from('calendar_events')
      .select('*')
      .order('start_at', { ascending: true }),
  ]);

  const profiles: HouseholdProfileRow[] = (
    !profilesRes.error && Array.isArray(profilesRes.data)
      ? profilesRes.data
      : []
  )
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

  const serverLoaded =
    !sourcesRes.error &&
    Array.isArray(sourcesRes.data) &&
    !eventsRes.error &&
    Array.isArray(eventsRes.data);

  const visibleSources = (
    !sourcesRes.error && Array.isArray(sourcesRes.data)
      ? (sourcesRes.data as CalendarSourceRow[])
      : []
  ).filter((source) => isVisibleCalendarSource(source, auth.user.id));

  const visibleSourceIds = new Set(visibleSources.map((s) => s.id));

  const initialEvents = (
    !eventsRes.error && Array.isArray(eventsRes.data)
      ? (eventsRes.data as CalendarEventRow[])
      : []
  ).filter((event) => {
    if (event.source_id !== null && !visibleSourceIds.has(event.source_id)) {
      return false;
    }
    return !event.cancelled || Boolean(event.recurrence_id);
  });

  const attendeesByEvent: Record<string, EventAttendeeRow[]> = {};
  if (initialEvents.length > 0) {
    const { data: rawAttendees } = await auth.supabase
      .from('event_attendees')
      .select('*')
      .in(
        'event_id',
        initialEvents.map((e) => e.id)
      );
    if (Array.isArray(rawAttendees)) {
      for (const att of rawAttendees as EventAttendeeRow[]) {
        if (!attendeesByEvent[att.event_id]) {
          attendeesByEvent[att.event_id] = [];
        }
        attendeesByEvent[att.event_id].push(att);
      }
    }
  }

  let initialNeedsReconnect = false;
  try {
    const serviceClient = createSupabaseServiceClient();
    const { data: tokenRow } = await serviceClient
      .from('oauth_tokens')
      .select('needs_reconnect')
      .eq('user_id', auth.user.id)
      .maybeSingle();
    initialNeedsReconnect = Boolean(
      (tokenRow as { needs_reconnect?: boolean } | null)?.needs_reconnect
    );
  } catch {
    initialNeedsReconnect = false;
  }

  return (
    <CalendarView
      currentUserId={auth.user.id}
      currentUserEmail={normalizeEmail(auth.user.email ?? '')}
      profiles={profiles}
      initialSources={visibleSources}
      initialEvents={initialEvents}
      initialAttendeesByEvent={attendeesByEvent}
      initialNeedsReconnect={initialNeedsReconnect}
      serverLoaded={serverLoaded}
    />
  );
}
