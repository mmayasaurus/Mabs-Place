import { NextResponse, type NextRequest } from 'next/server';
import {
  canWriteCalendarSource,
  isValidRsvpStatus,
  isVisibleCalendarSource,
  normalizeEmail,
} from '@/lib/calendar/helpers';
import {
  authenticateCalendarRequest,
  loadHouseholdDirectory,
  parseJsonBody,
} from '@/lib/calendar/server-helpers';
import {
  isGoogleNeedsReconnectError,
  updateGoogleRsvp,
} from '@/lib/google/calendar-client';
import {
  getValidGoogleAccessToken,
  markGoogleNeedsReconnect,
} from '@/lib/google/tokens';
import type {
  CalendarEventRow,
  CalendarSourceRow,
  EventAttendeeRow,
} from '@/lib/types/domain';

async function handleRsvpUpdate(request: NextRequest) {
  const authResult = await authenticateCalendarRequest();
  if ('response' in authResult) return authResult.response;
  const { supabase, user } = authResult.auth;

  const body = await parseJsonBody(request);
  if (!body) {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const eventId = typeof body.event_id === 'string' ? body.event_id.trim() : '';
  const status = body.status;
  if (!eventId) {
    return NextResponse.json(
      { error: 'event_id is required.' },
      { status: 400 }
    );
  }
  if (!isValidRsvpStatus(status)) {
    return NextResponse.json(
      {
        error:
          'status must be accepted, tentative, declined, or needsAction.',
      },
      { status: 400 }
    );
  }

  const { data: eventRaw, error: eventErr } = await supabase
    .from('calendar_events')
    .select('*')
    .eq('id', eventId)
    .maybeSingle();
  if (eventErr) {
    return NextResponse.json(
      { error: 'Failed to load calendar event.' },
      { status: 500 }
    );
  }
  if (!eventRaw) {
    return NextResponse.json({ error: 'Event not found.' }, { status: 404 });
  }

  const event = eventRaw as CalendarEventRow;
  let source: CalendarSourceRow | null = null;
  if (event.source_id) {
    const { data: srcRaw } = await supabase
      .from('calendar_sources')
      .select('*')
      .eq('id', event.source_id)
      .maybeSingle();
    source = (srcRaw as CalendarSourceRow | null) ?? null;
    if (!source || !isVisibleCalendarSource(source, user.id)) {
      return NextResponse.json({ error: 'Event not found.' }, { status: 404 });
    }
  }

  const ownEmail = normalizeEmail(user.email ?? '');
  const targetEmail =
    typeof body.email === 'string' && body.email.trim()
      ? normalizeEmail(body.email)
      : ownEmail;

  if (!targetEmail) {
    return NextResponse.json(
      { error: 'Unable to determine attendee email.' },
      { status: 400 }
    );
  }

  // Users may always update their own RSVP; updating another person's requires write access.
  if (targetEmail !== ownEmail && !canWriteCalendarSource(source, user.id)) {
    return NextResponse.json(
      { error: 'You can only update your own RSVP on this calendar.' },
      { status: 403 }
    );
  }

  const { profiles, extraAllowedEmails } = await loadHouseholdDirectory(supabase);
  const matchedProfile = profiles.find(
    (profile) => normalizeEmail(profile.email) === targetEmail
  );
  const householdEmails = new Set([
    ...profiles.map((p) => normalizeEmail(p.email)),
    ...extraAllowedEmails.map(normalizeEmail),
  ]);

  const { data: savedRaw, error: upsertErr } = await supabase
    .from('event_attendees')
    .upsert(
      {
        event_id: event.id,
        user_id: matchedProfile?.id ?? (targetEmail === ownEmail ? user.id : null),
        email: targetEmail,
        display_name: matchedProfile?.display_name?.trim() || null,
        is_external: !householdEmails.has(targetEmail),
        rsvp_status: status,
        responded_at: new Date().toISOString(),
      },
      { onConflict: 'event_id,email' }
    )
    .select('*')
    .single();

  if (upsertErr || !savedRaw) {
    return NextResponse.json(
      { error: 'Failed to save RSVP status.' },
      { status: 500 }
    );
  }

  const attendee = savedRaw as EventAttendeeRow;
  let googleSync: Record<string, unknown> | null = null;

  const canSyncRsvpToGoogle =
    Boolean(event.google_event_id) &&
    Boolean(source && (source.owner_id === user.id || source.is_shared)) &&
    (event.sync_to_google || source?.provider === 'google');

  if (canSyncRsvpToGoogle && event.google_event_id && source) {
    let tokenResult: Awaited<ReturnType<typeof getValidGoogleAccessToken>> | null =
      null;
    try {
      tokenResult = await getValidGoogleAccessToken(user.id);
    } catch {
      tokenResult = null;
    }

    if (!tokenResult) {
      googleSync = { ok: false, code: 'SYNC_FAILED' };
    } else if (!tokenResult.ok) {
      googleSync = { ok: false, code: 'NEEDS_RECONNECT' };
    } else {
      const targetCalendarId = source.google_calendar_id ?? 'primary';

      try {
        await updateGoogleRsvp(
          tokenResult.accessToken,
          targetCalendarId,
          event.google_event_id,
          targetEmail,
          status
        );
        googleSync = { ok: true };
      } catch (err) {
        if (isGoogleNeedsReconnectError(err)) {
          await markGoogleNeedsReconnect(user.id, err.reason ?? err.code).catch(
            () => {}
          );
          googleSync = { ok: false, code: 'NEEDS_RECONNECT' };
        } else {
          googleSync = { ok: false, code: 'SYNC_FAILED' };
        }
      }
    }
  }

  return NextResponse.json({ attendee, google_sync: googleSync }, { status: 200 });
}

export async function POST(request: NextRequest) {
  return handleRsvpUpdate(request);
}

export async function PATCH(request: NextRequest) {
  return handleRsvpUpdate(request);
}
