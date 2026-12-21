import { NextResponse, type NextRequest } from 'next/server';
import {
  canWriteCalendarSource,
  formatRsvpLabel,
  isValidRsvpStatus,
  isVisibleCalendarSource,
  normalizeEmail,
} from '@/lib/calendar/helpers';
import { resolveHouseholdContactContext } from '@/lib/household/partner-contact';
import { sendHouseholdPush } from '@/lib/push/send-push';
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

  const displayName = matchedProfile?.display_name?.trim() || null;
  const rsvpPayload = {
    user_id: matchedProfile?.id ?? (targetEmail === ownEmail ? user.id : null),
    display_name: displayName,
    is_external: !householdEmails.has(targetEmail),
    rsvp_status: status,
    responded_at: new Date().toISOString(),
  };

  // Update existing row first so non-owner attendees can update their own RSVP
  // without tripping INSERT RLS checks.
  const { data: updatedRaw, error: updateErr } = await supabase
    .from('event_attendees')
    .update(rsvpPayload)
    .eq('event_id', event.id)
    .eq('email', targetEmail)
    .select('*')
    .maybeSingle();

  let savedRaw = updatedRaw;
  let saveErr = updateErr;

  if (!savedRaw && !saveErr) {
    const insertRes = await supabase
      .from('event_attendees')
      .insert({
        event_id: event.id,
        email: targetEmail,
        ...rsvpPayload,
      })
      .select('*')
      .single();
    if (insertRes.error?.code === '23505') {
      const retryRes = await supabase
        .from('event_attendees')
        .update(rsvpPayload)
        .eq('event_id', event.id)
        .eq('email', targetEmail)
        .select('*')
        .single();
      savedRaw = retryRes.data;
      saveErr = retryRes.error;
    } else {
      savedRaw = insertRes.data;
      saveErr = insertRes.error;
    }
  }

  if (saveErr || !savedRaw) {
    return NextResponse.json(
      { error: 'Failed to save RSVP status.' },
      { status: 500 }
    );
  }

  const attendee = savedRaw as EventAttendeeRow;
  let googleSync: Record<string, unknown> | null = null;

  try {
    const contactCtx = await resolveHouseholdContactContext(supabase, user);
    const actorName =
      contactCtx.currentContact.displayName?.trim() ||
      profiles.find((p) => p.id === user.id)?.display_name?.trim() ||
      'Your partner';
    await sendHouseholdPush({
      excludeUserId: user.id,
      excludeUserIds: contactCtx.currentUserIds,
      category: 'calendar',
      title: `${actorName} RSVP'd ${formatRsvpLabel(status)}`,
      body: event.title,
      url: '/calendar',
      tag: `calendar-rsvp:${event.id}:${user.id}`,
      isGoogleSyncedEvent: Boolean(
        event.sync_to_google || source?.provider === 'google'
      ),
    });
  } catch {
    // Push notification delivery is best-effort.
  }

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
