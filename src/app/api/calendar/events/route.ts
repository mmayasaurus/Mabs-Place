import { NextResponse, type NextRequest } from 'next/server';
import {
  appendAttachmentLinksToDescription,
  canWriteCalendarSource,
  classifyAttendees,
  enforceSyncToGoogle,
  isPartnerPrimarySource,
  normalizeReminderOffsets,
  sanitizeAttachmentList,
  type IncomingAttendee,
} from '@/lib/calendar/helpers';
import {
  expandRecurrence,
  extractUtcDateKey,
  resolveTimeZone,
} from '@/lib/calendar/recurrence';
import {
  authenticateCalendarRequest,
  buildOverrideSuppressionSet,
  loadHouseholdDirectory,
  loadVisibleCalendarData,
  parseJsonBody,
  resolveAppBaseUrl,
  type AuthenticatedContext,
} from '@/lib/calendar/server-helpers';
import {
  buildGoogleRecurringInstanceId,
  deleteGoogleEvent,
  isGoogleNeedsReconnectError,
  upsertGoogleEvent,
} from '@/lib/google/calendar-client';
import {
  getValidGoogleAccessToken,
  markGoogleNeedsReconnect,
} from '@/lib/google/tokens';
import { resolveHouseholdContactContext } from '@/lib/household/partner-contact';
import { sendHouseholdPush } from '@/lib/push/send-push';
import type {
  CalendarAttachment,
  CalendarEventRow,
  CalendarOccurrence,
  CalendarSourceRow,
  EventAttendeeRow,
} from '@/lib/types/domain';

function normalizeEventBounds(input: {
  startAtRaw: string;
  endAtRaw: string;
  allDay: boolean;
}): { ok: true; startAt: string; endAt: string } | { ok: false; error: string } {
  if (!input.startAtRaw || !input.endAtRaw) {
    return { ok: false, error: 'start_at and end_at are required.' };
  }

  if (input.allDay) {
    try {
      const startDate = extractUtcDateKey(input.startAtRaw);
      const endDate = extractUtcDateKey(input.endAtRaw);
      if (endDate < startDate) {
        return { ok: false, error: 'End date must be on or after start date.' };
      }
      return {
        ok: true,
        startAt: `${startDate}T00:00:00.000Z`,
        endAt: `${endDate}T23:59:59.999Z`,
      };
    } catch {
      return { ok: false, error: 'Invalid all-day event dates.' };
    }
  }

  const parsedStart = new Date(input.startAtRaw);
  const parsedEnd = new Date(input.endAtRaw);
  if (Number.isNaN(parsedStart.getTime()) || Number.isNaN(parsedEnd.getTime())) {
    return { ok: false, error: 'Invalid start_at or end_at timestamp.' };
  }
  if (parsedEnd.getTime() < parsedStart.getTime()) {
    return { ok: false, error: 'end_at must be on or after start_at.' };
  }
  return {
    ok: true,
    startAt: parsedStart.toISOString(),
    endAt: parsedEnd.toISOString(),
  };
}

function parseIncomingAttendees(raw: unknown): IncomingAttendee[] {
  if (!Array.isArray(raw)) return [];
  const out: IncomingAttendee[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.email !== 'string') continue;
    out.push({
      email: obj.email,
      display_name:
        typeof obj.display_name === 'string' ? obj.display_name : null,
      rsvp_status:
        typeof obj.rsvp_status === 'string'
          ? (obj.rsvp_status as IncomingAttendee['rsvp_status'])
          : undefined,
    });
  }
  return out;
}

async function resolveTargetGoogleCalendar(
  supabase: AuthenticatedContext['supabase'],
  userId: string,
  explicitSource: CalendarSourceRow | null
): Promise<CalendarSourceRow | null> {
  if (explicitSource?.provider === 'google' && explicitSource.google_calendar_id) {
    return explicitSource;
  }

  const { data: userSources } = await supabase
    .from('calendar_sources')
    .select('*')
    .eq('owner_id', userId);
  const rows = (userSources ?? []) as CalendarSourceRow[];
  const shared = rows.find(
    (s) => s.provider === 'google' && s.is_shared && s.is_enabled && s.google_calendar_id
  );
  if (shared) return shared;
  const primary = rows.find(
    (s) => s.provider === 'google' && s.is_primary && s.google_calendar_id
  );
  return primary ?? null;
}

function writeForbiddenResponse(
  source: CalendarSourceRow | null,
  userId: string
): NextResponse {
  const message = isPartnerPrimarySource(source, userId)
    ? "Your partner's primary Google calendar is view-only."
    : 'You do not have permission to edit this calendar.';
  return NextResponse.json({ error: message }, { status: 403 });
}

async function pushEventToGoogle(params: {
  userId: string;
  targetCalendarId: string;
  event: CalendarEventRow;
  attachments: CalendarAttachment[];
  attendees: Array<{
    email: string;
    display_name?: string | null;
    rsvp_status?: EventAttendeeRow['rsvp_status'];
    is_external?: boolean;
  }>;
  appBaseUrl: string;
}): Promise<
  | { ok: true; google_event_id: string; google_etag: string | null }
  | { ok: false; code: 'NEEDS_RECONNECT' | 'SYNC_FAILED' }
> {
  let tokenResult: Awaited<ReturnType<typeof getValidGoogleAccessToken>>;
  try {
    tokenResult = await getValidGoogleAccessToken(params.userId);
  } catch {
    return { ok: false, code: 'SYNC_FAILED' };
  }

  if (!tokenResult.ok) {
    return { ok: false, code: 'NEEDS_RECONNECT' };
  }

  const googleDescription = appendAttachmentLinksToDescription(
    params.event.description,
    params.attachments,
    params.appBaseUrl
  );

  try {
    const response = await upsertGoogleEvent(
      tokenResult.accessToken,
      params.targetCalendarId,
      {
        googleEventId: params.event.google_event_id,
        title: params.event.title,
        description: googleDescription,
        location: params.event.location,
        start_at: params.event.start_at,
        end_at: params.event.end_at,
        all_day: params.event.all_day,
        timezone: params.event.timezone,
        rrule: params.event.rrule,
        recurrence_id: params.event.recurrence_id,
        attendees: params.attendees,
        reminder_offsets: params.event.reminder_offsets,
      }
    );
    return {
      ok: true,
      google_event_id: response.id,
      google_etag: response.etag,
    };
  } catch (err) {
    if (isGoogleNeedsReconnectError(err)) {
      try {
        await markGoogleNeedsReconnect(params.userId, err.reason ?? err.code);
      } catch {
        // Keep local event persisted and return reconnect signal.
      }
      return { ok: false, code: 'NEEDS_RECONNECT' };
    }
    return { ok: false, code: 'SYNC_FAILED' };
  }
}

export async function GET(request: NextRequest) {
  const authResult = await authenticateCalendarRequest();
  if ('response' in authResult) return authResult.response;
  const { supabase, user } = authResult.auth;

  const { searchParams } = new URL(request.url);
  const startRaw = searchParams.get('start')?.trim() || '';
  const endRaw = searchParams.get('end')?.trim() || '';

  const hasStart = startRaw.length > 0;
  const hasEnd = endRaw.length > 0;
  if (hasStart !== hasEnd) {
    return NextResponse.json(
      { error: 'Both start and end query parameters are required together.' },
      { status: 400 }
    );
  }

  const MAX_RANGE_DAYS = 400;
  const MAX_RANGE_MS = MAX_RANGE_DAYS * 86_400_000;
  let windowStart: Date;
  let windowEnd: Date;
  const includeOccurrences = hasStart && hasEnd;

  if (hasStart && hasEnd) {
    const parsedStart = new Date(startRaw);
    const parsedEnd = new Date(endRaw);
    if (
      Number.isNaN(parsedStart.getTime()) ||
      Number.isNaN(parsedEnd.getTime())
    ) {
      return NextResponse.json(
        { error: 'Invalid start or end date parameter.' },
        { status: 400 }
      );
    }
    if (parsedEnd.getTime() < parsedStart.getTime()) {
      return NextResponse.json(
        { error: 'end must be on or after start.' },
        { status: 400 }
      );
    }
    if (parsedEnd.getTime() - parsedStart.getTime() > MAX_RANGE_MS) {
      return NextResponse.json(
        { error: `Date range cannot exceed ${MAX_RANGE_DAYS} days.` },
        { status: 400 }
      );
    }
    windowStart = parsedStart;
    windowEnd = parsedEnd;
  } else {
    const nowMs = Date.now();
    windowStart = new Date(nowMs - 30 * 86_400_000);
    windowEnd = new Date(nowMs + 90 * 86_400_000);
  }

  const padMs = 7 * 86_400_000;
  const rangeOptions = {
    rangeStart: new Date(windowStart.getTime() - padMs).toISOString(),
    rangeEnd: new Date(windowEnd.getTime() + padMs).toISOString(),
  };

  let data: Awaited<ReturnType<typeof loadVisibleCalendarData>>;
  try {
    data = await loadVisibleCalendarData(supabase, user.id, rangeOptions);
  } catch {
    return NextResponse.json(
      { error: 'Failed to load calendar events.' },
      { status: 500 }
    );
  }

  const activeEvents = data.events.filter((e) => !e.cancelled);

  let occurrences: CalendarOccurrence[] | undefined;
  if (includeOccurrences) {
    occurrences = activeEvents
      .flatMap((event) =>
        expandRecurrence(
          event,
          windowStart,
          windowEnd,
          buildOverrideSuppressionSet(event, data.events)
        )
      )
      .sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at));
  }

  return NextResponse.json(
    {
      sources: data.sources,
      events: activeEvents,
      attendeesByEvent: data.attendeesByEvent,
      ...(occurrences !== undefined ? { occurrences } : {}),
    },
    { status: 200 }
  );
}

export async function POST(request: NextRequest) {
  const authResult = await authenticateCalendarRequest();
  if ('response' in authResult) return authResult.response;
  const { supabase, user } = authResult.auth;

  const body = await parseJsonBody(request);
  if (!body) {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title) {
    return NextResponse.json({ error: 'title is required.' }, { status: 400 });
  }

  const allDay = Boolean(body.all_day);
  const bounds = normalizeEventBounds({
    startAtRaw: typeof body.start_at === 'string' ? body.start_at : '',
    endAtRaw: typeof body.end_at === 'string' ? body.end_at : '',
    allDay,
  });
  if (!bounds.ok) {
    return NextResponse.json({ error: bounds.error }, { status: 400 });
  }

  const attachmentsResult = sanitizeAttachmentList(body.attachments);
  if (!attachmentsResult.ok) {
    return NextResponse.json(
      { error: attachmentsResult.error },
      { status: 400 }
    );
  }
  const attachments = attachmentsResult.attachments;

  const sourceId =
    typeof body.source_id === 'string' && body.source_id.trim()
      ? body.source_id.trim()
      : null;

  let source: CalendarSourceRow | null = null;
  if (sourceId) {
    const { data: sourceData, error: sourceErr } = await supabase
      .from('calendar_sources')
      .select('*')
      .eq('id', sourceId)
      .maybeSingle();
    if (sourceErr) {
      return NextResponse.json(
        { error: 'Failed to load calendar source.' },
        { status: 500 }
      );
    }
    if (!sourceData) {
      return NextResponse.json(
        { error: 'Calendar source not found.' },
        { status: 404 }
      );
    }
    source = sourceData as CalendarSourceRow;
    if (!canWriteCalendarSource(source, user.id)) {
      return writeForbiddenResponse(source, user.id);
    }
  }

  const { profiles, extraAllowedEmails } = await loadHouseholdDirectory(supabase);
  const { attendees: classifiedAttendees, hasExternalGuests } = classifyAttendees(
    parseIncomingAttendees(body.attendees),
    profiles,
    extraAllowedEmails
  );

  const requestedSyncToGoogle =
    Boolean(body.sync_to_google) || source?.provider === 'google';
  const syncToGoogle = enforceSyncToGoogle(
    requestedSyncToGoogle,
    hasExternalGuests
  );

  const reminderOffsets = normalizeReminderOffsets(body.reminder_offsets);
  const timezone = resolveTimeZone(
    typeof body.timezone === 'string' ? body.timezone : 'America/New_York'
  );
  const rrule =
    typeof body.rrule === 'string' && body.rrule.trim()
      ? body.rrule.trim()
      : null;
  const recurrenceId =
    typeof body.recurrence_id === 'string' && body.recurrence_id.trim()
      ? body.recurrence_id.trim()
      : null;

  const { data: insertedRaw, error: insertErr } = await supabase
    .from('calendar_events')
    .insert({
      source_id: sourceId,
      created_by: user.id,
      title,
      description:
        typeof body.description === 'string'
          ? body.description.trim() || null
          : null,
      location:
        typeof body.location === 'string' ? body.location.trim() || null : null,
      color: typeof body.color === 'string' ? body.color.trim() || null : null,
      category:
        typeof body.category === 'string' ? body.category.trim() || null : null,
      start_at: bounds.startAt,
      end_at: bounds.endAt,
      all_day: allDay,
      timezone,
      rrule: recurrenceId ? null : rrule,
      recurrence_id: recurrenceId,
      sync_to_google: syncToGoogle,
      attachments,
      reminder_offsets: reminderOffsets,
      cancelled: false,
    })
    .select('*')
    .single();

  if (insertErr || !insertedRaw) {
    return NextResponse.json(
      { error: 'Failed to create calendar event.' },
      { status: 500 }
    );
  }

  let savedEvent = insertedRaw as CalendarEventRow;
  let savedAttendees: EventAttendeeRow[] = [];

  if (classifiedAttendees.length > 0) {
    const { data: insertedAttendees, error: attErr } = await supabase
      .from('event_attendees')
      .upsert(
        classifiedAttendees.map((att) => ({
          event_id: savedEvent.id,
          user_id: att.user_id,
          email: att.email,
          display_name: att.display_name,
          is_external: att.is_external,
          rsvp_status: att.rsvp_status,
        })),
        { onConflict: 'event_id,email' }
      )
      .select('*');

    if (attErr) {
      return NextResponse.json(
        { error: 'Event created but failed to save attendees.' },
        { status: 500 }
      );
    }
    savedAttendees = (insertedAttendees ?? []) as EventAttendeeRow[];
  }

  let googleSync: Record<string, unknown> | null = null;
  if (syncToGoogle) {
    const targetSource = await resolveTargetGoogleCalendar(
      supabase,
      user.id,
      source
    );
    const targetCalendarId = targetSource?.google_calendar_id ?? 'primary';
    const pushResult = await pushEventToGoogle({
      userId: user.id,
      targetCalendarId,
      event: savedEvent,
      attachments,
      attendees: classifiedAttendees,
      appBaseUrl: resolveAppBaseUrl(request.url),
    });
    googleSync = pushResult;

    if (pushResult.ok) {
      const linkPatch: Record<string, unknown> = {
        google_event_id: pushResult.google_event_id,
        google_etag: pushResult.google_etag,
        google_sync_state: 'synced',
        google_sync_error: null,
      };
      if (!savedEvent.source_id && targetSource?.id) {
        linkPatch.source_id = targetSource.id;
      }
      const { data: updatedEvent } = await supabase
        .from('calendar_events')
        .update(linkPatch)
        .eq('id', savedEvent.id)
        .select('*')
        .maybeSingle();
      if (updatedEvent) {
        savedEvent = updatedEvent as CalendarEventRow;
      }
    } else {
      const { data: pendingEvent } = await supabase
        .from('calendar_events')
        .update({
          google_sync_state: 'pending_push',
          google_sync_error: pushResult.code,
        })
        .eq('id', savedEvent.id)
        .select('*')
        .maybeSingle();
      if (pendingEvent) {
        savedEvent = pendingEvent as CalendarEventRow;
      }
    }
  }

  if (!savedEvent.source_id || source?.is_shared) {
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
        title: `${actorName} added "${savedEvent.title}"`,
        body: savedEvent.location || 'Open calendar for details.',
        url: '/calendar',
        tag: `calendar-event:${savedEvent.id}`,
        isGoogleSyncedEvent: syncToGoogle,
      });
    } catch {
      // Best-effort notification never blocks event creation.
    }
  }

  return NextResponse.json(
    {
      event: savedEvent,
      attendees: savedAttendees,
      sync_to_google: syncToGoogle,
      google_sync: googleSync,
    },
    { status: 201 }
  );
}

export async function PATCH(request: NextRequest) {
  const authResult = await authenticateCalendarRequest();
  if ('response' in authResult) return authResult.response;
  const { supabase, user } = authResult.auth;

  const body = await parseJsonBody(request);
  if (!body) {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const eventId = typeof body.id === 'string' ? body.id.trim() : '';
  if (!eventId) {
    return NextResponse.json({ error: 'id is required.' }, { status: 400 });
  }

  const { data: existingRaw, error: fetchErr } = await supabase
    .from('calendar_events')
    .select('*')
    .eq('id', eventId)
    .maybeSingle();
  if (fetchErr) {
    return NextResponse.json(
      { error: 'Failed to load calendar event.' },
      { status: 500 }
    );
  }
  if (!existingRaw) {
    return NextResponse.json({ error: 'Event not found.' }, { status: 404 });
  }

  const existing = existingRaw as CalendarEventRow;

  let existingSource: CalendarSourceRow | null = null;
  if (existing.source_id) {
    const { data: srcData, error: srcErr } = await supabase
      .from('calendar_sources')
      .select('*')
      .eq('id', existing.source_id)
      .maybeSingle();
    if (srcErr) {
      return NextResponse.json(
        { error: 'Failed to load calendar source.' },
        { status: 500 }
      );
    }
    if (!srcData) {
      return NextResponse.json(
        { error: 'Calendar source not found.' },
        { status: 404 }
      );
    }
    existingSource = srcData as CalendarSourceRow;
    if (!canWriteCalendarSource(existingSource, user.id)) {
      return writeForbiddenResponse(existingSource, user.id);
    }
  }

  let nextSourceId = existing.source_id;
  let nextSource = existingSource;
  if ('source_id' in body) {
    const candidateSourceId =
      typeof body.source_id === 'string' && body.source_id.trim()
        ? body.source_id.trim()
        : null;
    if (candidateSourceId !== existing.source_id) {
      if (candidateSourceId) {
        const { data: targetData } = await supabase
          .from('calendar_sources')
          .select('*')
          .eq('id', candidateSourceId)
          .maybeSingle();
        if (!targetData) {
          return NextResponse.json(
            { error: 'Target calendar source not found.' },
            { status: 404 }
          );
        }
        nextSource = targetData as CalendarSourceRow;
        if (!canWriteCalendarSource(nextSource, user.id)) {
          return writeForbiddenResponse(nextSource, user.id);
        }
      } else {
        nextSource = null;
      }
      nextSourceId = candidateSourceId;
    }
  }

  const attachmentsResult =
    'attachments' in body
      ? sanitizeAttachmentList(body.attachments)
      : { ok: true as const, attachments: existing.attachments ?? [] };
  if (!attachmentsResult.ok) {
    return NextResponse.json(
      { error: attachmentsResult.error },
      { status: 400 }
    );
  }
  const attachments = attachmentsResult.attachments;

  const allDay =
    typeof body.all_day === 'boolean' ? body.all_day : existing.all_day;
  const startAtRaw =
    typeof body.start_at === 'string' ? body.start_at : existing.start_at;
  const endAtRaw =
    typeof body.end_at === 'string' ? body.end_at : existing.end_at;
  const bounds = normalizeEventBounds({ startAtRaw, endAtRaw, allDay });
  if (!bounds.ok) {
    return NextResponse.json({ error: bounds.error }, { status: 400 });
  }

  const { profiles, extraAllowedEmails } = await loadHouseholdDirectory(supabase);
  let attendeesToPersist: ReturnType<typeof classifyAttendees> | null = null;
  let existingAttendees: EventAttendeeRow[] = [];

  if ('attendees' in body) {
    attendeesToPersist = classifyAttendees(
      parseIncomingAttendees(body.attendees),
      profiles,
      extraAllowedEmails
    );
  } else {
    const { data: currentAtt } = await supabase
      .from('event_attendees')
      .select('*')
      .eq('event_id', existing.id);
    existingAttendees = (currentAtt ?? []) as EventAttendeeRow[];
  }

  const hasExternalGuests = attendeesToPersist
    ? attendeesToPersist.hasExternalGuests
    : existingAttendees.some((att) => att.is_external);

  const requestedSyncToGoogle =
    typeof body.sync_to_google === 'boolean'
      ? body.sync_to_google
      : existing.sync_to_google;
  const syncToGoogle = enforceSyncToGoogle(
    requestedSyncToGoogle || nextSource?.provider === 'google',
    hasExternalGuests
  );

  const editScope =
    body.edit_scope === 'single' ? 'single' : 'series';
  const occurrenceStart =
    typeof body.occurrence_start === 'string' && body.occurrence_start.trim()
      ? body.occurrence_start.trim()
      : null;

  const nextTitle =
    typeof body.title === 'string' && body.title.trim()
      ? body.title.trim()
      : existing.title;
  const nextDescription =
    'description' in body
      ? typeof body.description === 'string'
        ? body.description.trim() || null
        : null
      : existing.description;
  const nextLocation =
    'location' in body
      ? typeof body.location === 'string'
        ? body.location.trim() || null
        : null
      : existing.location;
  const nextColor =
    'color' in body
      ? typeof body.color === 'string'
        ? body.color.trim() || null
        : null
      : existing.color;
  const nextCategory =
    'category' in body
      ? typeof body.category === 'string'
        ? body.category.trim() || null
        : null
      : existing.category;
  const nextTimezone =
    typeof body.timezone === 'string'
      ? resolveTimeZone(body.timezone)
      : existing.timezone;
  const nextReminderOffsets =
    'reminder_offsets' in body
      ? normalizeReminderOffsets(body.reminder_offsets)
      : existing.reminder_offsets ?? [];

  let savedEvent: CalendarEventRow;
  let isSingleOverride = false;
  let singleOccurrenceGoogleInstanceId: string | null = null;
  let missingGoogleInstanceId = false;

  if (editScope === 'single' && existing.rrule && occurrenceStart) {
    isSingleOverride = true;
    const rawOccurrenceStart = occurrenceStart.startsWith(`${existing.id}::`)
      ? occurrenceStart.slice(existing.id.length + 2)
      : occurrenceStart;
    const overrideKey = `${existing.id}::${rawOccurrenceStart}`;

    if (existing.google_event_id && syncToGoogle) {
      singleOccurrenceGoogleInstanceId = buildGoogleRecurringInstanceId(
        existing.google_event_id,
        rawOccurrenceStart,
        existing.all_day
      );
      if (!singleOccurrenceGoogleInstanceId) {
        missingGoogleInstanceId = true;
      }
    }

    const overrideLookup = supabase
      .from('calendar_events')
      .select('id, google_event_id')
      .eq('recurrence_id', overrideKey);
    const { data: existingOverrideRaw } = await (nextSourceId
      ? overrideLookup.eq('source_id', nextSourceId)
      : overrideLookup.is('source_id', null)
    ).maybeSingle();

    const existingOverride = existingOverrideRaw as {
      id?: string;
      google_event_id?: string | null;
    } | null;

    const overridePayload = {
      source_id: nextSourceId,
      title: nextTitle,
      description: nextDescription,
      location: nextLocation,
      color: nextColor,
      category: nextCategory,
      start_at: bounds.startAt,
      end_at: bounds.endAt,
      all_day: allDay,
      timezone: nextTimezone,
      rrule: null,
      recurrence_id: overrideKey,
      sync_to_google: syncToGoogle,
      google_event_id:
        singleOccurrenceGoogleInstanceId ??
        existingOverride?.google_event_id ??
        null,
      attachments,
      reminder_offsets: nextReminderOffsets,
      cancelled: false,
    };

    let insertedOverride: unknown = null;
    let overrideErr: { code?: string; message?: string } | null = null;

    if (existingOverride?.id) {
      const res = await supabase
        .from('calendar_events')
        .update(overridePayload)
        .eq('id', existingOverride.id)
        .select('*')
        .single();
      insertedOverride = res.data;
      overrideErr = res.error as { code?: string; message?: string } | null;
    } else {
      const res = await supabase
        .from('calendar_events')
        .insert({
          ...overridePayload,
          created_by: user.id,
        })
        .select('*')
        .single();
      insertedOverride = res.data;
      overrideErr = res.error as { code?: string; message?: string } | null;

      if (overrideErr?.code === '23505') {
        const retryLookup = supabase
          .from('calendar_events')
          .select('id')
          .eq('recurrence_id', overrideKey);
        const { data: conflictRow } = await (nextSourceId
          ? retryLookup.eq('source_id', nextSourceId)
          : retryLookup.is('source_id', null)
        ).maybeSingle();
        if (conflictRow && (conflictRow as { id?: string }).id) {
          const retryUpdate = await supabase
            .from('calendar_events')
            .update(overridePayload)
            .eq('id', (conflictRow as { id: string }).id)
            .select('*')
            .single();
          insertedOverride = retryUpdate.data;
          overrideErr = retryUpdate.error as { code?: string; message?: string } | null;
        }
      }
    }

    if (overrideErr || !insertedOverride) {
      return NextResponse.json(
        { error: 'Failed to save single occurrence override.' },
        { status: 500 }
      );
    }
    savedEvent = insertedOverride as CalendarEventRow;
  } else {
    const nextRrule =
      'rrule' in body
        ? typeof body.rrule === 'string' && body.rrule.trim()
          ? body.rrule.trim()
          : null
        : existing.rrule;

    const { data: updatedRaw, error: updateErr } = await supabase
      .from('calendar_events')
      .update({
        source_id: nextSourceId,
        title: nextTitle,
        description: nextDescription,
        location: nextLocation,
        color: nextColor,
        category: nextCategory,
        start_at: bounds.startAt,
        end_at: bounds.endAt,
        all_day: allDay,
        timezone: nextTimezone,
        rrule: existing.recurrence_id ? null : nextRrule,
        sync_to_google: syncToGoogle,
        attachments,
        reminder_offsets: nextReminderOffsets,
      })
      .eq('id', existing.id)
      .select('*')
      .single();

    if (updateErr || !updatedRaw) {
      return NextResponse.json(
        { error: 'Failed to update calendar event.' },
        { status: 500 }
      );
    }
    savedEvent = updatedRaw as CalendarEventRow;
  }

  let savedAttendees: EventAttendeeRow[] = existingAttendees;
  if (attendeesToPersist) {
    const { error: deleteAttErr } = await supabase
      .from('event_attendees')
      .delete()
      .eq('event_id', savedEvent.id);

    if (deleteAttErr) {
      return NextResponse.json(
        { error: 'Event updated but failed to replace attendees.' },
        { status: 500 }
      );
    }

    if (attendeesToPersist.attendees.length > 0) {
      const { data: nextAtt, error: insertAttErr } = await supabase
        .from('event_attendees')
        .insert(
          attendeesToPersist.attendees.map((att) => ({
            event_id: savedEvent.id,
            user_id: att.user_id,
            email: att.email,
            display_name: att.display_name,
            is_external: att.is_external,
            rsvp_status: att.rsvp_status,
          }))
        )
        .select('*');
      if (insertAttErr) {
        return NextResponse.json(
          { error: 'Event updated but failed to save attendees.' },
          { status: 500 }
        );
      }
      savedAttendees = (nextAtt ?? []) as EventAttendeeRow[];
    } else {
      savedAttendees = [];
    }
  } else if (savedEvent.id !== existing.id && existingAttendees.length > 0) {
    const { data: copiedAtt, error: copyAttErr } = await supabase
      .from('event_attendees')
      .insert(
        existingAttendees.map((att) => ({
          event_id: savedEvent.id,
          user_id: att.user_id,
          email: att.email,
          display_name: att.display_name,
          is_external: att.is_external,
          rsvp_status: att.rsvp_status,
        }))
      )
      .select('*');
    if (copyAttErr) {
      return NextResponse.json(
        { error: 'Event override saved but failed to copy attendees.' },
        { status: 500 }
      );
    }
    savedAttendees = (copiedAtt ?? []) as EventAttendeeRow[];
  }

  let googleSync: Record<string, unknown> | null = null;
  if (syncToGoogle) {
    if (isSingleOverride && missingGoogleInstanceId) {
      // Never POST a duplicate standalone event when instance ID derivation fails.
      googleSync = { ok: false, code: 'SYNC_FAILED' };
      const { data: failedEvent } = await supabase
        .from('calendar_events')
        .update({
          google_sync_state: 'failed',
          google_sync_error: 'MISSING_GOOGLE_INSTANCE_ID',
        })
        .eq('id', savedEvent.id)
        .select('*')
        .maybeSingle();
      if (failedEvent) {
        savedEvent = failedEvent as CalendarEventRow;
      }
    } else {
      const targetSource = await resolveTargetGoogleCalendar(
        supabase,
        user.id,
        nextSource
      );
      const targetCalendarId = targetSource?.google_calendar_id ?? 'primary';
      const pushResult = await pushEventToGoogle({
        userId: user.id,
        targetCalendarId,
        event: savedEvent,
        attachments,
        attendees: savedAttendees,
        appBaseUrl: resolveAppBaseUrl(request.url),
      });
      googleSync = pushResult;

      if (pushResult.ok) {
        const linkPatch: Record<string, unknown> = {
          google_event_id: pushResult.google_event_id,
          google_etag: pushResult.google_etag,
          google_sync_state: 'synced',
          google_sync_error: null,
        };
        if (!savedEvent.source_id && targetSource?.id) {
          linkPatch.source_id = targetSource.id;
        }
        const { data: syncedEvent } = await supabase
          .from('calendar_events')
          .update(linkPatch)
          .eq('id', savedEvent.id)
          .select('*')
          .maybeSingle();
        if (syncedEvent) {
          savedEvent = syncedEvent as CalendarEventRow;
        }
      } else {
        const { data: pendingEvent } = await supabase
          .from('calendar_events')
          .update({
            google_sync_state: 'pending_push',
            google_sync_error: pushResult.code,
          })
          .eq('id', savedEvent.id)
          .select('*')
          .maybeSingle();
        if (pendingEvent) {
          savedEvent = pendingEvent as CalendarEventRow;
        }
      }
    }
  }

  if (!savedEvent.source_id || nextSource?.is_shared) {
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
        title: `${actorName} updated "${savedEvent.title}"`,
        body: savedEvent.location || 'Open calendar to see what changed.',
        url: '/calendar',
        tag: `calendar-event:${savedEvent.id}`,
        isGoogleSyncedEvent: syncToGoogle,
      });
    } catch {
      // Best-effort notification never blocks event updates.
    }
  }

  return NextResponse.json(
    {
      event: savedEvent,
      attendees: savedAttendees,
      sync_to_google: syncToGoogle,
      google_sync: googleSync,
    },
    { status: 200 }
  );
}

export async function DELETE(request: NextRequest) {
  const authResult = await authenticateCalendarRequest();
  if ('response' in authResult) return authResult.response;
  const { supabase, user } = authResult.auth;

  const { searchParams } = new URL(request.url);
  let eventId = searchParams.get('id')?.trim() || '';
  let editScope: 'single' | 'series' =
    searchParams.get('edit_scope') === 'single' ? 'single' : 'series';
  let occurrenceStart = searchParams.get('occurrence_start')?.trim() || null;

  if (!eventId) {
    const body = await parseJsonBody(request);
    if (body) {
      eventId = typeof body.id === 'string' ? body.id.trim() : '';
      if (body.edit_scope === 'single') editScope = 'single';
      if (typeof body.occurrence_start === 'string' && body.occurrence_start.trim()) {
        occurrenceStart = body.occurrence_start.trim();
      }
    }
  }

  if (!eventId) {
    return NextResponse.json({ error: 'id is required.' }, { status: 400 });
  }

  const { data: existingRaw, error: fetchErr } = await supabase
    .from('calendar_events')
    .select('*')
    .eq('id', eventId)
    .maybeSingle();
  if (fetchErr) {
    return NextResponse.json(
      { error: 'Failed to load calendar event.' },
      { status: 500 }
    );
  }
  if (!existingRaw) {
    return NextResponse.json({ error: 'Event not found.' }, { status: 404 });
  }

  const existing = existingRaw as CalendarEventRow;
  let source: CalendarSourceRow | null = null;
  if (existing.source_id) {
    const { data: srcData, error: srcErr } = await supabase
      .from('calendar_sources')
      .select('*')
      .eq('id', existing.source_id)
      .maybeSingle();
    if (srcErr) {
      return NextResponse.json(
        { error: 'Failed to load calendar source.' },
        { status: 500 }
      );
    }
    if (!srcData) {
      return NextResponse.json(
        { error: 'Calendar source not found.' },
        { status: 404 }
      );
    }
    source = srcData as CalendarSourceRow;
    if (!canWriteCalendarSource(source, user.id)) {
      return writeForbiddenResponse(source, user.id);
    }
  }

  if (editScope === 'single' && existing.rrule && occurrenceStart) {
    const rawOccurrenceStart = occurrenceStart.startsWith(`${existing.id}::`)
      ? occurrenceStart.slice(existing.id.length + 2)
      : occurrenceStart;
    const overrideKey = `${existing.id}::${rawOccurrenceStart}`;
    const instanceId =
      existing.google_event_id && existing.sync_to_google
        ? buildGoogleRecurringInstanceId(
            existing.google_event_id,
            rawOccurrenceStart,
            existing.all_day
          )
        : null;
    const bounds = normalizeEventBounds({
      startAtRaw: rawOccurrenceStart,
      endAtRaw: rawOccurrenceStart,
      allDay: existing.all_day,
    });
    const existingOverrideQuery = supabase
      .from('calendar_events')
      .select('id')
      .eq('recurrence_id', overrideKey);
    const existingOverrideRes = await (existing.source_id
      ? existingOverrideQuery.eq('source_id', existing.source_id)
      : existingOverrideQuery.is('source_id', null)
    ).maybeSingle();

    let overrideRowId: string | null =
      (existingOverrideRes.data as { id?: string } | null)?.id ?? null;
    let overrideErr: { code?: string; message?: string } | null = null;

    if (overrideRowId) {
      const updateRes = await supabase
        .from('calendar_events')
        .update({
          cancelled: true,
          google_event_id: instanceId,
          sync_to_google: existing.sync_to_google,
        })
        .eq('id', overrideRowId);
      overrideErr = updateRes.error as { code?: string; message?: string } | null;
    } else {
      const insertRes = await supabase
        .from('calendar_events')
        .insert({
          source_id: existing.source_id,
          created_by: user.id,
          title: existing.title,
          start_at: bounds.ok ? bounds.startAt : existing.start_at,
          end_at: bounds.ok ? bounds.endAt : existing.end_at,
          all_day: existing.all_day,
          timezone: existing.timezone,
          rrule: null,
          recurrence_id: overrideKey,
          sync_to_google: existing.sync_to_google,
          google_event_id: instanceId,
          cancelled: true,
        })
        .select('id')
        .maybeSingle();
      overrideRowId = (insertRes.data as { id?: string } | null)?.id ?? null;
      overrideErr = insertRes.error as { code?: string; message?: string } | null;

      if (overrideErr?.code === '23505') {
        const retryLookup = supabase
          .from('calendar_events')
          .select('id')
          .eq('recurrence_id', overrideKey);
        const { data: conflictRow } = await (existing.source_id
          ? retryLookup.eq('source_id', existing.source_id)
          : retryLookup.is('source_id', null)
        ).maybeSingle();
        if (conflictRow && (conflictRow as { id?: string }).id) {
          overrideRowId = (conflictRow as { id: string }).id;
          const retryUpdate = await supabase
            .from('calendar_events')
            .update({
              cancelled: true,
              google_event_id: instanceId,
              sync_to_google: existing.sync_to_google,
            })
            .eq('id', overrideRowId);
          overrideErr = retryUpdate.error as { code?: string; message?: string } | null;
        }
      }
    }

    if (overrideErr) {
      return NextResponse.json(
        { error: 'Failed to cancel single occurrence.' },
        { status: 500 }
      );
    }

    let googleSync: Record<string, unknown> | null = null;
    if (existing.google_event_id && existing.sync_to_google) {
      if (!instanceId) {
        googleSync = { ok: false, code: 'SYNC_FAILED' };
      } else {
        const targetSource = await resolveTargetGoogleCalendar(
          supabase,
          user.id,
          source
        );
        let tokenResult: Awaited<ReturnType<typeof getValidGoogleAccessToken>> | null =
          null;
        try {
          tokenResult = await getValidGoogleAccessToken(user.id);
        } catch {
          tokenResult = null;
        }
        if (!tokenResult) {
          googleSync = { ok: false, code: 'SYNC_FAILED' };
        } else if (tokenResult.ok) {
          try {
            await deleteGoogleEvent(
              tokenResult.accessToken,
              targetSource?.google_calendar_id ?? 'primary',
              instanceId
            );
            googleSync = { ok: true };
          } catch (err) {
            if (isGoogleNeedsReconnectError(err)) {
              await markGoogleNeedsReconnect(
                user.id,
                err.reason ?? err.code
              ).catch(() => {});
              googleSync = { ok: false, code: 'NEEDS_RECONNECT' };
            } else {
              googleSync = { ok: false, code: 'SYNC_FAILED' };
            }
          }
        } else {
          googleSync = { ok: false, code: 'NEEDS_RECONNECT' };
        }
      }
      if (overrideRowId && googleSync) {
        const syncOk = googleSync.ok === true;
        await supabase
          .from('calendar_events')
          .update({
            google_sync_state: syncOk ? 'synced' : 'pending_delete',
            google_sync_error: syncOk ? null : String(googleSync.code ?? 'SYNC_FAILED'),
          })
          .eq('id', overrideRowId);
      }
    }

    return NextResponse.json(
      {
        ok: true,
        id: eventId,
        edit_scope: 'single',
        cancelled: true,
        google_sync: googleSync,
      },
      { status: 200 }
    );
  }

  const { error: cancelErr } = await supabase
    .from('calendar_events')
    .update({ cancelled: true })
    .eq('id', existing.id);
  if (cancelErr) {
    return NextResponse.json(
      { error: 'Failed to delete calendar event.' },
      { status: 500 }
    );
  }

  let googleSync: Record<string, unknown> | null = null;
  if (existing.google_event_id && existing.sync_to_google) {
    const targetSource = await resolveTargetGoogleCalendar(
      supabase,
      user.id,
      source
    );
    let tokenResult: Awaited<ReturnType<typeof getValidGoogleAccessToken>> | null =
      null;
    try {
      tokenResult = await getValidGoogleAccessToken(user.id);
    } catch {
      tokenResult = null;
    }
    if (!tokenResult) {
      googleSync = { ok: false, code: 'SYNC_FAILED' };
    } else if (tokenResult.ok) {
      try {
        await deleteGoogleEvent(
          tokenResult.accessToken,
          targetSource?.google_calendar_id ?? 'primary',
          existing.google_event_id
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
    } else {
      googleSync = { ok: false, code: 'NEEDS_RECONNECT' };
    }
    if (googleSync) {
      const syncOk = googleSync.ok === true;
      await supabase
        .from('calendar_events')
        .update({
          google_sync_state: syncOk ? 'synced' : 'pending_delete',
          google_sync_error: syncOk ? null : String(googleSync.code ?? 'SYNC_FAILED'),
        })
        .eq('id', existing.id);
    }
  }

  return NextResponse.json(
    { ok: true, id: existing.id, cancelled: true, google_sync: googleSync },
    { status: 200 }
  );
}
