import { redirect } from 'next/navigation';
import { CalendarView } from '@/components/calendar/calendar-view';
import { normalizeEmail } from '@/lib/calendar/helpers';
import { loadVisibleCalendarData } from '@/lib/calendar/server-helpers';
import {
  createSupabaseServiceClient,
  requireHouseholdUser,
} from '@/lib/supabase/server';
import type { HouseholdProfileRow } from '@/lib/types/domain';

export default async function CalendarPage() {
  const auth = await requireHouseholdUser();
  if (!auth) {
    redirect('/login');
  }

  const [profilesRes, calendarResult] = await Promise.all([
    auth.supabase.from('profiles').select('id, display_name, email'),
    loadVisibleCalendarData(auth.supabase, auth.user.id)
      .then((data) => ({ ok: true as const, data }))
      .catch(() => ({ ok: false as const })),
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

  const serverLoaded = calendarResult.ok;
  const visibleSources = calendarResult.ok ? calendarResult.data.sources : [];
  const initialEvents = calendarResult.ok ? calendarResult.data.events : [];
  const attendeesByEvent = calendarResult.ok
    ? calendarResult.data.attendeesByEvent
    : {};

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
