import { NextResponse, type NextRequest } from 'next/server';
import {
  appendAttachmentLinksToDescription,
  isVisibleCalendarSource,
  normalizeEmail,
  shouldPersistGoogleCalendar,
} from '@/lib/calendar/helpers';
import {
  authenticateCalendarRequest,
  loadHouseholdDirectory,
  parseJsonBody,
  resolveAppBaseUrl,
} from '@/lib/calendar/server-helpers';
import {
  deleteGoogleEvent,
  isGoogleNeedsReconnectError,
  listUserCalendars,
  mapGoogleEventToDbPayload,
  syncCalendarEvents,
  upsertGoogleEvent,
} from '@/lib/google/calendar-client';
import {
  getValidGoogleAccessToken,
  GoogleConfigError,
  markGoogleNeedsReconnect,
} from '@/lib/google/tokens';
import { createSupabaseServiceClient } from '@/lib/supabase/server';
import type {
  CalendarEventRow,
  CalendarSourceRow,
  EventAttendeeRow,
} from '@/lib/types/domain';

function needsReconnectResponse(message?: string) {
  return NextResponse.json(
    {
      ok: false,
      code: 'NEEDS_RECONNECT',
      needs_reconnect: true,
      synced_sources: 0,
      upserted_events: 0,
      message:
        message ??
        'Reconnect Google Calendar to resume syncing. Your cached events are safe.',
    },
    { status: 200 }
  );
}

export async function GET(request: NextRequest) {
  const authResult = await authenticateCalendarRequest();
  if ('response' in authResult) return authResult.response;
  const { supabase, user } = authResult.auth;

  const includeGoogle =
    new URL(request.url).searchParams.get('include_google') === '1';

  let needsReconnect = false;
  let lastError: string | null = null;
  let connected = false;

  try {
    const serviceClient = createSupabaseServiceClient();
    const { data: tokenRow } = await serviceClient
      .from('oauth_tokens')
      .select('needs_reconnect, last_error, encrypted_refresh_token, encrypted_access_token')
      .eq('user_id', user.id)
      .maybeSingle();

    if (tokenRow) {
      const row = tokenRow as {
        needs_reconnect?: boolean;
        last_error?: string | null;
        encrypted_refresh_token?: string | null;
        encrypted_access_token?: string | null;
      };
      connected = Boolean(
        row.encrypted_access_token || row.encrypted_refresh_token
      );
      needsReconnect = Boolean(row.needs_reconnect);
      lastError = row.last_error ?? null;
    }
  } catch {
    // Gracefully report disconnected status when service role is unavailable.
  }

  const { data: rawSources, error } = await supabase
    .from('calendar_sources')
    .select('*');
  if (error) {
    return NextResponse.json(
      { error: 'Failed to load calendar sources.' },
      { status: 500 }
    );
  }

  const allSources = (rawSources ?? []) as CalendarSourceRow[];
  const sources = allSources.filter((source) =>
    isVisibleCalendarSource(source, user.id)
  );

  let googleCalendars: Array<{
    id: string;
    summary: string;
    primary: boolean;
    accessRole: string;
    backgroundColor: string;
    selected: boolean;
    persisted: boolean;
  }> | undefined;

  if (includeGoogle && connected && !needsReconnect) {
    const persistedGoogleIds = new Set(
      allSources
        .filter((source) => source.owner_id === user.id && source.google_calendar_id)
        .map((source) => source.google_calendar_id as string)
    );
    try {
      const tokenResult = await getValidGoogleAccessToken(user.id);
      if (tokenResult.ok) {
        const listed = await listUserCalendars(tokenResult.accessToken);
        googleCalendars = listed.map((cal) => ({
          id: cal.id,
          summary: cal.summary,
          primary: cal.primary,
          accessRole: cal.accessRole,
          backgroundColor: cal.backgroundColor,
          selected: cal.selected,
          persisted: persistedGoogleIds.has(cal.id),
        }));
      } else {
        needsReconnect = true;
        googleCalendars = [];
      }
    } catch (err) {
      if (isGoogleNeedsReconnectError(err)) {
        needsReconnect = true;
      }
      googleCalendars = [];
    }
  } else if (includeGoogle) {
    googleCalendars = [];
  }

  return NextResponse.json(
    {
      connected,
      needs_reconnect: needsReconnect,
      last_error: lastError,
      sources,
      ...(includeGoogle ? { google_calendars: googleCalendars ?? [] } : {}),
    },
    { status: 200 }
  );
}

export async function POST(request: NextRequest) {
  const authResult = await authenticateCalendarRequest();
  if ('response' in authResult) return authResult.response;
  const { supabase, user } = authResult.auth;

  const body = await parseJsonBody(request);
  const requestedSharedId =
    typeof body?.shared_calendar_id === 'string' &&
    body.shared_calendar_id.trim()
      ? body.shared_calendar_id.trim()
      : process.env.GOOGLE_SHARED_CALENDAR_ID?.trim() || null;

  const explicitlyEnabledIds = new Set<string>();
  if (Array.isArray(body?.enable_calendar_ids)) {
    for (const rawId of body.enable_calendar_ids) {
      if (typeof rawId === 'string' && rawId.trim()) {
        explicitlyEnabledIds.add(rawId.trim());
      }
    }
  }

  let tokenResult: Awaited<ReturnType<typeof getValidGoogleAccessToken>>;
  try {
    tokenResult = await getValidGoogleAccessToken(user.id);
  } catch (err) {
    if (err instanceof GoogleConfigError) {
      return NextResponse.json(
        { error: 'Google Calendar sync is not configured.' },
        { status: 503 }
      );
    }
    console.error('Failed to get Google access token:', err);
    return NextResponse.json(
      { error: 'Unable to authenticate with Google Calendar.' },
      { status: 502 }
    );
  }

  if (!tokenResult.ok) {
    return needsReconnectResponse();
  }
  const accessToken = tokenResult.accessToken;

  let googleCalendars: Awaited<ReturnType<typeof listUserCalendars>>;
  try {
    googleCalendars = await listUserCalendars(accessToken);
  } catch (err) {
    if (isGoogleNeedsReconnectError(err)) {
      try {
        await markGoogleNeedsReconnect(user.id, err.reason ?? err.code);
      } catch {
        // Never mask reconnect status with a secondary DB error.
      }
      return needsReconnectResponse();
    }
    console.error('Failed to list Google calendars:', err);
    return NextResponse.json(
      { error: 'Unable to reach Google Calendar right now.' },
      { status: 502 }
    );
  }

  const { data: existingSourcesRaw, error: existingErr } = await supabase
    .from('calendar_sources')
    .select('*');
  if (existingErr) {
    return NextResponse.json(
      { error: 'Failed to load existing calendar sources.' },
      { status: 500 }
    );
  }

  const allExistingSources = (existingSourcesRaw ?? []) as CalendarSourceRow[];
  const existingByGoogleId = new Map<string, CalendarSourceRow>();
  const partnerSharedByGoogleId = new Map<string, CalendarSourceRow>();
  for (const row of allExistingSources) {
    if (!row.google_calendar_id) continue;
    if (row.owner_id === user.id) {
      existingByGoogleId.set(row.google_calendar_id, row);
    } else if (row.is_shared && row.is_enabled) {
      partnerSharedByGoogleId.set(row.google_calendar_id, row);
    }
  }

  // Strictly persist and sync ONLY primary, selected shared, or explicitly enabled calendars.
  const eligibleCalendars = googleCalendars.filter((cal) => {
    const existing = existingByGoogleId.get(cal.id);
    return shouldPersistGoogleCalendar(
      cal,
      existing,
      requestedSharedId,
      explicitlyEnabledIds
    );
  });

  const { profiles, extraAllowedEmails } = await loadHouseholdDirectory(supabase);
  const profileByEmail = new Map(
    profiles.map((p) => [normalizeEmail(p.email), p])
  );
  const householdEmails = new Set([
    ...profiles.map((p) => normalizeEmail(p.email)),
    ...extraAllowedEmails.map(normalizeEmail),
  ]);

  let syncedSources = 0;
  let upsertedEvents = 0;
  const nowIso = new Date().toISOString();
  const syncedSourceRows: CalendarSourceRow[] = [];
  const partialErrors: string[] = [];
  const appBaseUrl = resolveAppBaseUrl(request.url);
  let flushedNativeOutbound = false;

  async function flushOutboundPendingEvents(params: {
    db: typeof supabase;
    sourceId: string | null;
    targetCalendarId: string;
    targetSourceIdForNative?: string | null;
  }): Promise<boolean> {
    const baseQuery = params.db
      .from('calendar_events')
      .select('*')
      .eq('sync_to_google', true)
      .in('google_sync_state', ['pending_push', 'pending_delete']);
    const { data: pendingRows, error: pendingErr } = await (params.sourceId
      ? baseQuery.eq('source_id', params.sourceId)
      : baseQuery.is('source_id', null));
    if (pendingErr || !Array.isArray(pendingRows) || pendingRows.length === 0) {
      return false;
    }

    for (const rawEvent of pendingRows) {
      const event = rawEvent as CalendarEventRow;
      if (event.google_sync_state === 'pending_delete') {
        if (!event.google_event_id) {
          await params.db
            .from('calendar_events')
            .update({ google_sync_state: 'synced', google_sync_error: null })
            .eq('id', event.id);
          continue;
        }
        try {
          await deleteGoogleEvent(
            accessToken,
            params.targetCalendarId,
            event.google_event_id
          );
          await params.db
            .from('calendar_events')
            .update({ google_sync_state: 'synced', google_sync_error: null })
            .eq('id', event.id);
        } catch (err) {
          if (isGoogleNeedsReconnectError(err)) {
            await markGoogleNeedsReconnect(user.id, err.reason ?? err.code).catch(
              () => {}
            );
            return true;
          }
          partialErrors.push(`Failed to flush delete for event ${event.id}.`);
        }
        continue;
      }

      // pending_push
      const { data: attData } = await params.db
        .from('event_attendees')
        .select('*')
        .eq('event_id', event.id);
      const attendees = (attData ?? []) as EventAttendeeRow[];
      const description = appendAttachmentLinksToDescription(
        event.description,
        event.attachments ?? [],
        appBaseUrl
      );
      try {
        const pushed = await upsertGoogleEvent(
          accessToken,
          params.targetCalendarId,
          {
            googleEventId: event.google_event_id,
            title: event.title,
            description,
            location: event.location,
            start_at: event.start_at,
            end_at: event.end_at,
            all_day: event.all_day,
            timezone: event.timezone,
            rrule: event.rrule,
            recurrence_id: event.recurrence_id,
            attendees,
            reminder_offsets: event.reminder_offsets,
          }
        );
        const patch: Record<string, unknown> = {
          google_event_id: pushed.id,
          google_etag: pushed.etag,
          google_sync_state: 'synced',
          google_sync_error: null,
        };
        if (!event.source_id && params.targetSourceIdForNative) {
          patch.source_id = params.targetSourceIdForNative;
        }
        await params.db
          .from('calendar_events')
          .update(patch)
          .eq('id', event.id);
      } catch (err) {
        if (isGoogleNeedsReconnectError(err)) {
          await markGoogleNeedsReconnect(user.id, err.reason ?? err.code).catch(
            () => {}
          );
          return true;
        }
        partialErrors.push(`Failed to flush update for event ${event.id}.`);
      }
    }
    return false;
  }

  for (const cal of eligibleCalendars) {
    const existing = existingByGoogleId.get(cal.id);
    const isShared =
      Boolean(existing?.is_shared) ||
      Boolean(requestedSharedId && cal.id === requestedSharedId);

    // Avoid inserting duplicate calendar_sources rows when the partner already synced this shared Google calendar.
    if (!existing && isShared && partnerSharedByGoogleId.has(cal.id)) {
      const sharedPartnerSource = partnerSharedByGoogleId.get(cal.id)!;
      syncedSourceRows.push(sharedPartnerSource);
      continue;
    }

    const sourcePayload = {
      owner_id: user.id,
      provider: 'google' as const,
      google_calendar_id: cal.id,
      name: cal.summary,
      color: existing?.color || cal.backgroundColor || '#5F8575',
      is_primary: cal.primary,
      is_shared: isShared,
      is_enabled: existing
        ? explicitlyEnabledIds.has(cal.id)
          ? true
          : existing.is_enabled
        : true,
      access_role: cal.accessRole,
    };

    let persistedSource: CalendarSourceRow;
    if (existing) {
      const { data: updated, error: updateErr } = await supabase
        .from('calendar_sources')
        .update(sourcePayload)
        .eq('id', existing.id)
        .select('*')
        .single();
      if (updateErr || !updated) {
        return NextResponse.json(
          { error: 'Failed to update calendar source.' },
          { status: 500 }
        );
      }
      persistedSource = updated as CalendarSourceRow;
    } else {
      const { data: inserted, error: insertErr } = await supabase
        .from('calendar_sources')
        .insert({ ...sourcePayload, sync_token: null, last_synced_at: null })
        .select('*')
        .single();
      if (insertErr || !inserted) {
        return NextResponse.json(
          { error: 'Failed to save calendar source.' },
          { status: 500 }
        );
      }
      persistedSource = inserted as CalendarSourceRow;
    }

    if (!persistedSource.is_enabled) {
      syncedSourceRows.push(persistedSource);
      continue;
    }

    // Use service-role writes strictly for owner-verified pulled Google events so
    // read-only subscribed Google calendars (access_role = 'reader') sync cleanly.
    let dbWrite = supabase;
    if (persistedSource.owner_id === user.id && persistedSource.access_role === 'reader') {
      try {
        dbWrite = createSupabaseServiceClient() as unknown as typeof supabase;
      } catch {
        dbWrite = supabase;
      }
    }

    if (
      persistedSource.access_role === 'owner' ||
      persistedSource.access_role === 'writer'
    ) {
      const needsReconnectDuringFlush = await flushOutboundPendingEvents({
        db: dbWrite,
        sourceId: persistedSource.id,
        targetCalendarId: cal.id,
      });
      if (needsReconnectDuringFlush) {
        return needsReconnectResponse();
      }
      if (
        !flushedNativeOutbound &&
        (persistedSource.is_shared || persistedSource.is_primary)
      ) {
        flushedNativeOutbound = true;
        const nativeNeedsReconnect = await flushOutboundPendingEvents({
          db: supabase,
          sourceId: null,
          targetCalendarId: cal.id,
          targetSourceIdForNative: persistedSource.id,
        });
        if (nativeNeedsReconnect) {
          return needsReconnectResponse();
        }
      }
    }

    let sourceHadAttendeeError = false;

    let batch: Awaited<ReturnType<typeof syncCalendarEvents>>;
    try {
      batch = await syncCalendarEvents(
        accessToken,
        cal.id,
        existing?.sync_token ?? undefined
      );
    } catch (err) {
      if (isGoogleNeedsReconnectError(err)) {
        try {
          await markGoogleNeedsReconnect(user.id, err.reason ?? err.code);
        } catch {
          // Preserve cached events and report reconnect cleanly.
        }
        return needsReconnectResponse();
      }
      console.error('Failed to sync Google calendar events:', err);
      return NextResponse.json(
        { error: 'Failed to sync one or more Google calendars.' },
        { status: 502 }
      );
    }

    for (const gEvent of batch.events) {
      const mapped = mapGoogleEventToDbPayload(gEvent, persistedSource.id);
      if (!mapped) continue;

      if (mapped.row.cancelled && !gEvent.start) {
        const { data: existingCancelled } = await dbWrite
          .from('calendar_events')
          .select('id, google_sync_state')
          .eq('source_id', persistedSource.id)
          .eq('google_event_id', mapped.row.google_event_id)
          .maybeSingle();

        if (existingCancelled) {
          const syncState = (existingCancelled as { google_sync_state?: string })
            .google_sync_state;
          if (syncState && syncState !== 'synced') {
            continue;
          }
          await dbWrite
            .from('calendar_events')
            .update({ cancelled: true, google_etag: mapped.row.google_etag })
            .eq('id', (existingCancelled as { id: string }).id);
          continue;
        }

        if (mapped.row.recurrence_id && gEvent.recurringEventId) {
          const { data: parentRow } = await dbWrite
            .from('calendar_events')
            .select('title, start_at, end_at, timezone, all_day')
            .eq('source_id', persistedSource.id)
            .eq('google_event_id', gEvent.recurringEventId)
            .maybeSingle();

          const parent = parentRow as {
            title?: string;
            start_at?: string;
            end_at?: string;
            timezone?: string;
            all_day?: boolean;
          } | null;

          let overrideStartAt = mapped.row.start_at;
          let overrideEndAt = mapped.row.end_at;
          let overrideAllDay = mapped.row.all_day;

          if (gEvent.originalStartTime?.date) {
            const dateKey = gEvent.originalStartTime.date.trim().slice(0, 10);
            overrideStartAt = `${dateKey}T00:00:00.000Z`;
            overrideEndAt = `${dateKey}T23:59:59.999Z`;
            overrideAllDay = true;
          } else if (gEvent.originalStartTime?.dateTime) {
            const parsedStart = new Date(gEvent.originalStartTime.dateTime);
            if (!Number.isNaN(parsedStart.getTime())) {
              overrideStartAt = parsedStart.toISOString();
              const parentStartMs = parent?.start_at
                ? Date.parse(parent.start_at)
                : Number.NaN;
              const parentEndMs = parent?.end_at
                ? Date.parse(parent.end_at)
                : Number.NaN;
              const durationMs =
                Number.isFinite(parentStartMs) &&
                Number.isFinite(parentEndMs) &&
                parentEndMs >= parentStartMs
                  ? parentEndMs - parentStartMs
                  : 0;
              overrideEndAt = new Date(
                parsedStart.getTime() + durationMs
              ).toISOString();
              overrideAllDay = false;
            }
          }

          const { error: insertCancelErr } = await dbWrite
            .from('calendar_events')
            .insert({
              source_id: persistedSource.id,
              created_by: user.id,
              title: parent?.title ?? mapped.row.title,
              description: null,
              location: null,
              start_at: overrideStartAt,
              end_at: overrideEndAt,
              all_day: overrideAllDay,
              timezone: parent?.timezone ?? mapped.row.timezone,
              rrule: null,
              recurrence_id: mapped.row.recurrence_id,
              sync_to_google: true,
              google_event_id: mapped.row.google_event_id,
              google_etag: mapped.row.google_etag,
              reminder_offsets: [],
              cancelled: true,
            });

          if (insertCancelErr) {
            return NextResponse.json(
              { error: 'Failed to persist cancelled recurring occurrence.' },
              { status: 500 }
            );
          }
          upsertedEvents += 1;
        }
        continue;
      }

      // Lookup-then-update/insert because calendar_events_source_google_event_idx
      // is a partial unique index (PostgREST ON CONFLICT fails with 42P10).
      let { data: existingEventRaw, error: lookupErr } = await dbWrite
        .from('calendar_events')
        .select('id, google_sync_state')
        .eq('source_id', persistedSource.id)
        .eq('google_event_id', mapped.row.google_event_id)
        .maybeSingle();

      if (lookupErr) {
        return NextResponse.json(
          { error: 'Failed to look up synced calendar event.' },
          { status: 500 }
        );
      }

      // Adopt native events exported to Google before source_id was attached.
      if (!existingEventRaw) {
        const orphanRes = await dbWrite
          .from('calendar_events')
          .select('id, google_sync_state')
          .is('source_id', null)
          .eq('google_event_id', mapped.row.google_event_id)
          .maybeSingle();
        if (!orphanRes.error && orphanRes.data) {
          existingEventRaw = orphanRes.data;
        }
      }

      // Never overwrite local events waiting to push/delete outbound changes.
      const existingSyncState = (
        existingEventRaw as { google_sync_state?: string } | null
      )?.google_sync_state;
      if (existingSyncState && existingSyncState !== 'synced') {
        continue;
      }

      let savedEvent: { id?: string } | null = null;
      let eventErr: { code?: string; message?: string } | null = null;

      if (existingEventRaw) {
        const updateRes = await dbWrite
          .from('calendar_events')
          .update(mapped.row)
          .eq('id', (existingEventRaw as { id: string }).id)
          .select('id')
          .maybeSingle();
        savedEvent = updateRes.data as { id?: string } | null;
        eventErr = updateRes.error as { code?: string; message?: string } | null;
      } else {
        const insertRes = await dbWrite
          .from('calendar_events')
          .insert({
            ...mapped.row,
            created_by: user.id,
          })
          .select('id')
          .maybeSingle();
        if (insertRes.error?.code === '23505') {
          const retryLookup = await dbWrite
            .from('calendar_events')
            .select('id')
            .eq('source_id', persistedSource.id)
            .eq('google_event_id', mapped.row.google_event_id)
            .maybeSingle();
          if (retryLookup.data) {
            const retryUpdate = await dbWrite
              .from('calendar_events')
              .update(mapped.row)
              .eq('id', (retryLookup.data as { id: string }).id)
              .select('id')
              .maybeSingle();
            savedEvent = retryUpdate.data as { id?: string } | null;
            eventErr = retryUpdate.error as {
              code?: string;
              message?: string;
            } | null;
          } else {
            eventErr = insertRes.error as { code?: string; message?: string };
          }
        } else {
          savedEvent = insertRes.data as { id?: string } | null;
          eventErr = insertRes.error as { code?: string; message?: string } | null;
        }
      }

      if (eventErr) {
        return NextResponse.json(
          { error: 'Failed to persist synced calendar events.' },
          { status: 500 }
        );
      }

      upsertedEvents += 1;

      const eventId = (savedEvent as { id?: string } | null)?.id;
      if (eventId) {
        const attendeeRows = mapped.attendees
          .map((att) => {
            const email = normalizeEmail(att.email ?? '');
            if (!email) return null;
            const profile = profileByEmail.get(email);
            return {
              event_id: eventId,
              user_id: profile?.id ?? null,
              email,
              display_name:
                att.displayName?.trim() || profile?.display_name?.trim() || null,
              is_external: !householdEmails.has(email),
              rsvp_status: att.responseStatus ?? 'needsAction',
            };
          })
          .filter((row): row is NonNullable<typeof row> => row !== null);

        if (attendeeRows.length > 0) {
          const { error: upsertAttErr } = await dbWrite
            .from('event_attendees')
            .upsert(attendeeRows, { onConflict: 'event_id,email' });
          if (upsertAttErr) {
            sourceHadAttendeeError = true;
            partialErrors.push(
              `Failed to update attendees for event ${eventId}.`
            );
          }
        }

        // Remove local attendees that were removed on Google Calendar.
        const currentSyncedEmails = new Set(attendeeRows.map((row) => row.email));
        const { data: localAttRows, error: selectAttErr } = await dbWrite
          .from('event_attendees')
          .select('id, email')
          .eq('event_id', eventId);
        if (selectAttErr) {
          sourceHadAttendeeError = true;
          partialErrors.push(`Failed to read attendees for event ${eventId}.`);
        } else {
          const staleIds = (
            (localAttRows ?? []) as Array<{ id: string; email: string }>
          )
            .filter((row) => !currentSyncedEmails.has(normalizeEmail(row.email)))
            .map((row) => row.id);
          if (staleIds.length > 0) {
            const { error: deleteAttErr } = await dbWrite
              .from('event_attendees')
              .delete()
              .in('id', staleIds);
            if (deleteAttErr) {
              sourceHadAttendeeError = true;
              partialErrors.push(
                `Failed to prune attendees for event ${eventId}.`
              );
            }
          }
        }
      }
    }

    const nextSyncTokenValue = sourceHadAttendeeError
      ? persistedSource.sync_token ?? null
      : batch.nextSyncToken ?? null;

    const { data: finalSource } = await supabase
      .from('calendar_sources')
      .update({
        sync_token: nextSyncTokenValue,
        last_synced_at: nowIso,
      })
      .eq('id', persistedSource.id)
      .select('*')
      .maybeSingle();

    syncedSourceRows.push(
      (finalSource as CalendarSourceRow | null) ?? {
        ...persistedSource,
        sync_token: nextSyncTokenValue,
        last_synced_at: nowIso,
      }
    );
    syncedSources += 1;
  }

  return NextResponse.json(
    {
      ok: true,
      needs_reconnect: false,
      synced_sources: syncedSources,
      upserted_events: upsertedEvents,
      sources: syncedSourceRows,
      ...(partialErrors.length > 0 ? { partial_errors: partialErrors } : {}),
    },
    { status: 200 }
  );
}
