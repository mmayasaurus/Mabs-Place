import { redirect } from 'next/navigation';
import { CalendarView } from '@/components/calendar/calendar-view';
import { normalizeEmail } from '@/lib/calendar/helpers';
import { loadVisibleCalendarData } from '@/lib/calendar/server-helpers';
import {
  createSupabaseServiceClient,
  getCachedHouseholdProfiles,
  requireHouseholdUser,
} from '@/lib/supabase/server';
import type { HouseholdProfileRow } from '@/lib/types/domain';

export default async function CalendarPage() {
  const auth = await requireHouseholdUser();
  if (!auth) {
    redirect('/login');
  }

  const loadOauthReconnectState = async (): Promise<boolean> => {
    try {
      const serviceClient = createSupabaseServiceClient();
      const { data: tokenRow } = await serviceClient
        .from('oauth_tokens')
        .select('needs_reconnect')
        .eq('user_id', auth.user.id)
        .maybeSingle();
      return Boolean(
        (tokenRow as { needs_reconnect?: boolean } | null)?.needs_reconnect
      );
    } catch {
      return false;
    }
  };

  const nowMs = Date.now();
  const rangeStart = new Date(nowMs - 90 * 86_400_000).toISOString();
  const rangeEnd = new Date(nowMs + 120 * 86_400_000).toISOString();

  const [cachedProfiles, calendarResult, initialNeedsReconnect] = await Promise.all([
    getCachedHouseholdProfiles(),
    loadVisibleCalendarData(auth.supabase, auth.user.id, {
      rangeStart,
      rangeEnd,
    })
      .then((data) => ({ ok: true as const, data }))
      .catch(() => ({ ok: false as const })),
    loadOauthReconnectState(),
  ]);

  const profiles: HouseholdProfileRow[] = cachedProfiles
    .filter((row) => typeof row.id === 'string' && typeof row.email === 'string')
    .map((row) => ({
      id: row.id,
      display_name: row.display_name ?? '',
      email: normalizeEmail(row.email ?? ''),
    }));

  const serverLoaded = calendarResult.ok;
  const visibleSources = calendarResult.ok ? calendarResult.data.sources : [];
  const initialEvents = calendarResult.ok ? calendarResult.data.events : [];
  const attendeesByEvent = calendarResult.ok
    ? calendarResult.data.attendeesByEvent
    : {};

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
      initialRangeStart={rangeStart}
      initialRangeEnd={rangeEnd}
    />
  );
}
