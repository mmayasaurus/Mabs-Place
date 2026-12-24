import { stripExistingAttachmentBlock } from '@/lib/calendar/helpers';
import {
  addDaysToDateKey,
  extractUtcDateKey,
} from '@/lib/calendar/recurrence';
import type { CalendarAccessRole, RsvpStatus } from '@/lib/types/domain';

const GOOGLE_CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3';

export type GoogleApiErrorCode =
  | 'NEEDS_RECONNECT'
  | 'SYNC_TOKEN_EXPIRED'
  | 'NOT_FOUND'
  | 'API_ERROR';

export class GoogleCalendarApiError extends Error {
  status: number;
  code: GoogleApiErrorCode;
  reason: string | null;

  constructor(
    message: string,
    status: number,
    code: GoogleApiErrorCode,
    reason: string | null = null
  ) {
    super(message);
    this.name = 'GoogleCalendarApiError';
    this.status = status;
    this.code = code;
    this.reason = reason;
  }
}

export function isGoogleNeedsReconnectError(
  err: unknown
): err is GoogleCalendarApiError {
  return (
    err instanceof GoogleCalendarApiError && err.code === 'NEEDS_RECONNECT'
  );
}

export interface GoogleCalendarSummary {
  id: string;
  summary: string;
  primary: boolean;
  accessRole: CalendarAccessRole;
  backgroundColor: string;
  selected: boolean;
}

export interface GoogleEventAttendee {
  email: string;
  displayName?: string;
  responseStatus?: RsvpStatus;
}

export interface GoogleEventDateTime {
  date?: string;
  dateTime?: string;
  timeZone?: string;
}

export interface GoogleEventItem {
  id: string;
  etag?: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  colorId?: string;
  start?: GoogleEventDateTime;
  end?: GoogleEventDateTime;
  recurrence?: string[];
  recurringEventId?: string;
  originalStartTime?: GoogleEventDateTime;
  attendees?: GoogleEventAttendee[];
  reminders?: {
    useDefault?: boolean;
    overrides?: Array<{ method?: string; minutes?: number }>;
  };
}

export interface GoogleSyncBatch {
  events: GoogleEventItem[];
  nextSyncToken: string | null;
  resetSyncToken?: boolean;
}

export interface CalendarEventPayload {
  googleEventId?: string | null;
  title: string;
  description?: string | null;
  location?: string | null;
  start_at: string;
  end_at: string;
  all_day: boolean;
  timezone: string;
  rrule?: string | null;
  recurrence_id?: string | null;
  attendees?: Array<{
    email: string;
    display_name?: string | null;
    rsvp_status?: RsvpStatus;
    is_external?: boolean;
  }>;
  reminder_offsets?: number[];
}

export interface GoogleEventResponse {
  id: string;
  etag: string | null;
  status: string | null;
}

interface GoogleErrorPayload {
  error?: {
    code?: number;
    status?: string;
    message?: string;
    errors?: Array<{ reason?: string; message?: string }>;
    details?: Array<{ reason?: string }>;
  };
}

const INSUFFICIENT_SCOPE_REASONS = new Set([
  'insufficientPermissions',
  'ACCESS_TOKEN_SCOPE_INSUFFICIENT',
  'authError',
  'invalid_grant',
]);

async function parseGoogleApiError(
  response: Response
): Promise<GoogleCalendarApiError> {
  const payload = (await response.json().catch(() => null)) as
    | GoogleErrorPayload
    | null;
  const errObj = payload?.error;
  const message =
    errObj?.message || `Google Calendar API returned HTTP ${response.status}.`;
  const reasons = [
    ...(errObj?.errors?.map((e) => e.reason).filter(Boolean) ?? []),
    ...(errObj?.details?.map((d) => d.reason).filter(Boolean) ?? []),
  ] as string[];
  const primaryReason = reasons[0] ?? null;

  if (response.status === 401) {
    return new GoogleCalendarApiError(
      message,
      401,
      'NEEDS_RECONNECT',
      primaryReason ?? 'UNAUTHENTICATED'
    );
  }

  if (response.status === 403) {
    const isScopeError =
      reasons.some((r) => INSUFFICIENT_SCOPE_REASONS.has(r)) ||
      /insufficient (?:authentication )?scopes?|insufficient permissions/i.test(
        message
      );
    if (isScopeError) {
      return new GoogleCalendarApiError(
        message,
        403,
        'NEEDS_RECONNECT',
        primaryReason ?? 'insufficientPermissions'
      );
    }
  }

  if (response.status === 410) {
    return new GoogleCalendarApiError(
      message,
      410,
      'SYNC_TOKEN_EXPIRED',
      primaryReason ?? 'fullSyncRequired'
    );
  }

  if (response.status === 404) {
    return new GoogleCalendarApiError(
      message,
      404,
      'NOT_FOUND',
      primaryReason
    );
  }

  return new GoogleCalendarApiError(
    message,
    response.status,
    'API_ERROR',
    primaryReason
  );
}

function mapAccessRole(raw: unknown): CalendarAccessRole {
  if (raw === 'owner') return 'owner';
  if (raw === 'writer') return 'writer';
  return 'reader';
}

export async function listUserCalendars(
  accessToken: string,
  fetchImpl: typeof fetch = fetch
): Promise<GoogleCalendarSummary[]> {
  const results: GoogleCalendarSummary[] = [];
  let pageToken: string | null = null;

  do {
    const url = new URL(`${GOOGLE_CALENDAR_API_BASE}/users/me/calendarList`);
    url.searchParams.set('maxResults', '100');
    if (pageToken) {
      url.searchParams.set('pageToken', pageToken);
    }

    const res = await fetchImpl(url.toString(), {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      throw await parseGoogleApiError(res);
    }

    const data = (await res.json()) as {
      items?: Array<{
        id?: string;
        summary?: string;
        primary?: boolean;
        accessRole?: string;
        backgroundColor?: string;
        selected?: boolean;
      }>;
      nextPageToken?: string;
    };

    for (const item of data.items ?? []) {
      if (!item.id) continue;
      results.push({
        id: item.id,
        summary: item.summary?.trim() || (item.primary ? 'Primary' : 'Calendar'),
        primary: Boolean(item.primary),
        accessRole: mapAccessRole(item.accessRole),
        backgroundColor: item.backgroundColor?.trim() || '#5F8575',
        selected: Boolean(item.selected),
      });
    }

    pageToken = data.nextPageToken ?? null;
  } while (pageToken);

  return results;
}

async function fetchEventsBatch(
  accessToken: string,
  calendarId: string,
  syncToken: string | undefined,
  fetchImpl: typeof fetch
): Promise<GoogleSyncBatch> {
  const events: GoogleEventItem[] = [];
  let pageToken: string | null = null;
  let nextSyncToken: string | null = null;

  do {
    const url = new URL(
      `${GOOGLE_CALENDAR_API_BASE}/calendars/${encodeURIComponent(
        calendarId
      )}/events`
    );
    url.searchParams.set('showDeleted', 'true');
    url.searchParams.set('singleEvents', 'false');
    url.searchParams.set('maxResults', '250');
    if (syncToken) {
      url.searchParams.set('syncToken', syncToken);
    }
    if (pageToken) {
      url.searchParams.set('pageToken', pageToken);
    }

    const res = await fetchImpl(url.toString(), {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      throw await parseGoogleApiError(res);
    }

    const data = (await res.json()) as {
      items?: GoogleEventItem[];
      nextPageToken?: string;
      nextSyncToken?: string;
    };

    if (Array.isArray(data.items)) {
      events.push(...data.items);
    }
    pageToken = data.nextPageToken ?? null;
    if (data.nextSyncToken) {
      nextSyncToken = data.nextSyncToken;
    }
  } while (pageToken);

  return { events, nextSyncToken };
}

export async function syncCalendarEvents(
  accessToken: string,
  calendarId: string,
  syncToken?: string,
  fetchImpl: typeof fetch = fetch
): Promise<GoogleSyncBatch> {
  try {
    return await fetchEventsBatch(accessToken, calendarId, syncToken, fetchImpl);
  } catch (err) {
    if (
      syncToken &&
      err instanceof GoogleCalendarApiError &&
      err.code === 'SYNC_TOKEN_EXPIRED'
    ) {
      const fullBatch = await fetchEventsBatch(
        accessToken,
        calendarId,
        undefined,
        fetchImpl
      );
      return { ...fullBatch, resetSyncToken: true };
    }
    throw err;
  }
}

function buildGoogleEventBody(event: CalendarEventPayload): Record<string, unknown> {
  const body: Record<string, unknown> = {
    summary: event.title,
  };

  if (event.description !== undefined) {
    body.description = event.description ?? '';
  }
  if (event.location !== undefined) {
    body.location = event.location ?? '';
  }

  if (event.all_day) {
    const startDate = extractUtcDateKey(event.start_at);
    const inclusiveEndDate = extractUtcDateKey(event.end_at);
    // Google Calendar uses exclusive end.date for all-day events.
    const exclusiveEndDate = addDaysToDateKey(inclusiveEndDate, 1);
    body.start = { date: startDate };
    body.end = { date: exclusiveEndDate };
  } else {
    body.start = { dateTime: event.start_at, timeZone: event.timezone };
    body.end = { dateTime: event.end_at, timeZone: event.timezone };
  }

  if (event.rrule && !event.recurrence_id) {
    const rule = event.rrule.trim();
    body.recurrence = [
      rule.toUpperCase().startsWith('RRULE:') ? rule : `RRULE:${rule}`,
    ];
  } else if (event.googleEventId && !event.recurrence_id) {
    // Explicit null clears recurrence rules when PATCHing an existing Google event.
    body.recurrence = null;
  }

  if (Array.isArray(event.attendees)) {
    // Always include attendees (even empty []) so removals propagate on Google PATCH.
    body.attendees = event.attendees.map((att) => ({
      email: att.email,
      ...(att.display_name ? { displayName: att.display_name } : {}),
      ...(att.rsvp_status ? { responseStatus: att.rsvp_status } : {}),
    }));
  }

  if (Array.isArray(event.reminder_offsets)) {
    body.reminders = {
      useDefault: false,
      overrides: event.reminder_offsets.map((minutes) => ({
        method: 'popup',
        minutes,
      })),
    };
  }

  // Intentionally omit Google `attachments` so we never require Drive OAuth scopes.
  return body;
}

export async function upsertGoogleEvent(
  accessToken: string,
  calendarId: string,
  event: CalendarEventPayload,
  fetchImpl: typeof fetch = fetch
): Promise<GoogleEventResponse> {
  const hasExternal = Boolean(event.attendees?.some((a) => a.is_external));
  const sendUpdates = hasExternal ? 'all' : 'none';
  const isUpdate = Boolean(event.googleEventId);

  const path = isUpdate
    ? `${GOOGLE_CALENDAR_API_BASE}/calendars/${encodeURIComponent(
        calendarId
      )}/events/${encodeURIComponent(event.googleEventId!)}`
    : `${GOOGLE_CALENDAR_API_BASE}/calendars/${encodeURIComponent(
        calendarId
      )}/events`;
  const url = new URL(path);
  url.searchParams.set('sendUpdates', sendUpdates);

  const res = await fetchImpl(url.toString(), {
    method: isUpdate ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(buildGoogleEventBody(event)),
    signal: AbortSignal.timeout(15_000),
  });

  if (!res.ok) {
    throw await parseGoogleApiError(res);
  }

  const data = (await res.json()) as {
    id?: string;
    etag?: string;
    status?: string;
  };
  if (!data.id) {
    throw new GoogleCalendarApiError(
      'Google Calendar response missing event id.',
      502,
      'API_ERROR'
    );
  }

  return {
    id: data.id,
    etag: data.etag ?? null,
    status: data.status ?? null,
  };
}

export async function updateGoogleRsvp(
  accessToken: string,
  calendarId: string,
  googleEventId: string,
  attendeeEmail: string,
  status: RsvpStatus,
  fetchImpl: typeof fetch = fetch
): Promise<void> {
  const eventUrl = `${GOOGLE_CALENDAR_API_BASE}/calendars/${encodeURIComponent(
    calendarId
  )}/events/${encodeURIComponent(googleEventId)}`;

  const getRes = await fetchImpl(eventUrl, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (!getRes.ok) {
    throw await parseGoogleApiError(getRes);
  }

  const existing = (await getRes.json()) as GoogleEventItem;
  const targetEmail = attendeeEmail.trim().toLowerCase();
  const currentAttendees = Array.isArray(existing.attendees)
    ? [...existing.attendees]
    : [];

  let updated = false;
  const nextAttendees = currentAttendees.map((att) => {
    if (att.email.trim().toLowerCase() === targetEmail) {
      updated = true;
      return { ...att, responseStatus: status };
    }
    return att;
  });

  if (!updated) {
    nextAttendees.push({ email: targetEmail, responseStatus: status });
  }

  const patchUrl = new URL(eventUrl);
  patchUrl.searchParams.set('sendUpdates', 'none');

  const patchRes = await fetchImpl(patchUrl.toString(), {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ attendees: nextAttendees }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!patchRes.ok) {
    throw await parseGoogleApiError(patchRes);
  }
}

export async function deleteGoogleEvent(
  accessToken: string,
  calendarId: string,
  googleEventId: string,
  fetchImpl: typeof fetch = fetch
): Promise<void> {
  const url = `${GOOGLE_CALENDAR_API_BASE}/calendars/${encodeURIComponent(
    calendarId
  )}/events/${encodeURIComponent(googleEventId)}`;

  const res = await fetchImpl(url, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(15_000),
  });

  if (res.status === 404 || res.status === 410) {
    return;
  }
  if (!res.ok) {
    throw await parseGoogleApiError(res);
  }
}

export interface MappedGoogleEvent {
  row: {
    source_id: string;
    title: string;
    description: string | null;
    location: string | null;
    start_at: string;
    end_at: string;
    all_day: boolean;
    timezone: string;
    rrule: string | null;
    recurrence_id: string | null;
    sync_to_google: true;
    google_event_id: string;
    google_etag: string | null;
    reminder_offsets: number[];
    cancelled: boolean;
  };
  attendees: GoogleEventAttendee[];
}

export function buildGoogleRecurringInstanceId(
  baseGoogleEventId: string,
  occurrenceStart: string,
  allDay: boolean
): string | null {
  const cleanBase = baseGoogleEventId.trim();
  const rawOccurrence = occurrenceStart.trim();
  if (!cleanBase || !rawOccurrence) return null;

  if (allDay) {
    try {
      const dateKey = extractUtcDateKey(rawOccurrence);
      return `${cleanBase}_${dateKey.replace(/-/g, '')}`;
    } catch {
      return null;
    }
  }

  const parsed = new Date(rawOccurrence);
  if (Number.isNaN(parsed.getTime())) return null;
  const compactUtc = parsed
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
  return `${cleanBase}_${compactUtc}`;
}

export function mapGoogleEventToDbPayload(
  googleEvent: GoogleEventItem,
  sourceId: string,
  fallbackTimeZone = 'America/New_York'
): MappedGoogleEvent | null {
  if (!googleEvent.id) return null;

  const isCancelled = googleEvent.status === 'cancelled';
  const isAllDay = Boolean(googleEvent.start?.date && !googleEvent.start?.dateTime);

  let startAt = '1970-01-01T00:00:00.000Z';
  let endAt = '1970-01-01T23:59:59.999Z';
  let timezone = fallbackTimeZone;

  if (isAllDay && googleEvent.start?.date) {
    const startKey = extractUtcDateKey(googleEvent.start.date);
    startAt = `${startKey}T00:00:00.000Z`;
    if (googleEvent.end?.date) {
      const exclusiveEnd = extractUtcDateKey(googleEvent.end.date);
      const inclusiveEnd = addDaysToDateKey(exclusiveEnd, -1);
      endAt =
        inclusiveEnd >= startKey
          ? `${inclusiveEnd}T23:59:59.999Z`
          : `${startKey}T23:59:59.999Z`;
    } else {
      endAt = `${startKey}T23:59:59.999Z`;
    }
  } else if (googleEvent.start?.dateTime) {
    const parsedStart = new Date(googleEvent.start.dateTime);
    if (!Number.isNaN(parsedStart.getTime())) {
      startAt = parsedStart.toISOString();
    }
    if (googleEvent.end?.dateTime) {
      const parsedEnd = new Date(googleEvent.end.dateTime);
      endAt =
        !Number.isNaN(parsedEnd.getTime()) && parsedEnd >= parsedStart
          ? parsedEnd.toISOString()
          : startAt;
    } else {
      endAt = startAt;
    }
    timezone = googleEvent.start.timeZone?.trim() || fallbackTimeZone;
  } else if (!isCancelled) {
    return null;
  }

  const rrule =
    googleEvent.recurrence?.find((line) =>
      line.trim().toUpperCase().startsWith('RRULE:')
    ) ?? null;

  let recurrenceId: string | null = null;
  if (googleEvent.recurringEventId && googleEvent.originalStartTime) {
    if (googleEvent.originalStartTime.date) {
      recurrenceId = extractUtcDateKey(googleEvent.originalStartTime.date);
    } else if (googleEvent.originalStartTime.dateTime) {
      const parsedOrig = new Date(googleEvent.originalStartTime.dateTime);
      if (!Number.isNaN(parsedOrig.getTime())) {
        recurrenceId = parsedOrig.toISOString();
      }
    }
  }

  const reminderOffsets = (googleEvent.reminders?.overrides ?? [])
    .map((ov) => ov.minutes)
    .filter((m): m is number => typeof m === 'number' && Number.isFinite(m) && m >= 0)
    .map((m) => Math.round(m));

  const cleanedDescription =
    typeof googleEvent.description === 'string'
      ? stripExistingAttachmentBlock(googleEvent.description) || null
      : null;

  return {
    row: {
      source_id: sourceId,
      title: googleEvent.summary?.trim() || '(No title)',
      description: cleanedDescription,
      location: googleEvent.location ?? null,
      start_at: startAt,
      end_at: endAt,
      all_day: isAllDay,
      timezone,
      rrule,
      recurrence_id: recurrenceId,
      sync_to_google: true,
      google_event_id: googleEvent.id,
      google_etag: googleEvent.etag ?? null,
      reminder_offsets: Array.from(new Set(reminderOffsets)).sort((a, b) => a - b),
      cancelled: isCancelled,
    },
    attendees: Array.isArray(googleEvent.attendees) ? googleEvent.attendees : [],
  };
}
