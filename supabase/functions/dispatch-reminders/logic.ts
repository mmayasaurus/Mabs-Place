import { expandRecurrence } from '../../../src/lib/calendar/recurrence';
import type {
  CalendarEventRow,
  NotificationPrefs,
  RsvpStatus,
} from '../../../src/lib/types/domain';

export const REMINDER_WINDOW_MS = 60_000;
const MINUTE_MS = 60_000;

export interface ReminderAttendee {
  event_id: string;
  user_id: string | null;
  rsvp_status: RsvpStatus;
}

export interface ReminderProfile {
  id: string;
  notification_prefs: Partial<NotificationPrefs> | null;
}

export type CalendarEventWithOptionalAttendees = CalendarEventRow & {
  event_attendees?: ReminderAttendee[];
};

export interface DueReminder {
  dispatchKey: string;
  eventId: string;
  occurrenceStart: string;
  userId: string;
  offsetMinutes: number;
  title: string;
  body: string;
  url: string;
  tag: string;
  isGoogleSyncedEvent: boolean;
}

export interface FindDueRemindersOptions {
  attendees?: ReminderAttendee[];
  profiles?: ReminderProfile[];
}

export function buildReminderDispatchKey(
  eventId: string,
  occurrenceStart: string,
  userId: string,
  offsetMinutes: number
): string {
  return `${eventId}::${occurrenceStart}::${userId}::${offsetMinutes}`;
}

/**
 * Constant-time shared-secret comparison using Web standard TextEncoder
 * so it runs identically in Deno Edge Functions and Node/Vitest.
 */
export function verifyCronSecret(
  provided: string | null,
  expected: string | undefined
): boolean {
  if (!provided || !expected) return false;
  const encoder = new TextEncoder();
  const a = encoder.encode(provided);
  const b = encoder.encode(expected);
  let diff = a.length ^ b.length;
  const maxLen = Math.max(a.length, b.length);
  for (let i = 0; i < maxLen; i += 1) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

function buildOverrideSuppressionSet(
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

function formatReminderBody(
  title: string,
  offsetMinutes: number,
  allDay: boolean
): string {
  if (offsetMinutes === 0) {
    return allDay ? `${title} is today.` : `${title} is starting now.`;
  }
  if (offsetMinutes % 1440 === 0) {
    const days = offsetMinutes / 1440;
    return `${title} in ${days} ${days === 1 ? 'day' : 'days'}.`;
  }
  if (offsetMinutes % 60 === 0) {
    const hours = offsetMinutes / 60;
    return `${title} in ${hours} ${hours === 1 ? 'hour' : 'hours'}.`;
  }
  return `${title} in ${offsetMinutes} min.`;
}

function shouldReceiveCalendarReminder(
  profile: ReminderProfile | undefined,
  isGoogleSyncedEvent: boolean
): boolean {
  if (!profile?.notification_prefs) return true;
  const prefs = profile.notification_prefs;
  if (prefs.calendar === false) return false;
  if (isGoogleSyncedEvent && prefs.push_google_synced_reminders === false) {
    return false;
  }
  return true;
}

function resolveEventRecipientIds(
  event: CalendarEventWithOptionalAttendees,
  eventAttendees: ReminderAttendee[],
  profiles: ReminderProfile[] | undefined
): string[] {
  const internalAttendees = eventAttendees.filter(
    (att) => typeof att.user_id === 'string' && att.user_id.trim().length > 0
  );

  if (internalAttendees.length > 0) {
    const ids = new Set<string>();
    for (const att of internalAttendees) {
      if (att.rsvp_status === 'declined') continue;
      if (att.user_id) ids.add(att.user_id);
    }
    return Array.from(ids);
  }

  if (event.created_by) {
    return [event.created_by];
  }

  if (event.source_id === null && profiles && profiles.length > 0) {
    return profiles.map((profile) => profile.id);
  }

  return [];
}

/**
 * Computes all calendar reminder notifications whose trigger time
 * (`occurrence.start_at - offsetMinutes`) falls inside the inclusive
 * 1-minute window `[now - 60s, now]`, excluding cancelled events/overrides,
 * declined attendees, users with calendar/Google-synced reminders disabled,
 * and keys already present in `alreadyDispatchedKeys`.
 */
export function findDueReminders(
  events: CalendarEventWithOptionalAttendees[],
  now: Date,
  alreadyDispatchedKeys: Set<string>,
  options: FindDueRemindersOptions = {}
): DueReminder[] {
  const nowMs = now.getTime();
  if (Number.isNaN(nowMs)) return [];
  const windowStartMs = nowMs - REMINDER_WINDOW_MS;

  const attendeesByEvent = new Map<string, ReminderAttendee[]>();
  if (options.attendees) {
    for (const attendee of options.attendees) {
      const existing = attendeesByEvent.get(attendee.event_id);
      if (existing) {
        existing.push(attendee);
      } else {
        attendeesByEvent.set(attendee.event_id, [attendee]);
      }
    }
  }

  const profileById = new Map<string, ReminderProfile>();
  if (options.profiles) {
    for (const profile of options.profiles) {
      profileById.set(profile.id, profile);
    }
  }

  const due: DueReminder[] = [];
  const emittedKeys = new Set<string>();

  for (const event of events) {
    if (event.cancelled) continue;
    const rawOffsets = Array.isArray(event.reminder_offsets)
      ? event.reminder_offsets
      : [];
    const offsets = Array.from(
      new Set(
        rawOffsets.filter(
          (value): value is number =>
            typeof value === 'number' && Number.isFinite(value) && value >= 0
        )
      )
    );
    if (offsets.length === 0) continue;

    const eventAttendees =
      attendeesByEvent.get(event.id) ??
      (Array.isArray(event.event_attendees) ? event.event_attendees : []);
    const recipientIds = resolveEventRecipientIds(
      event,
      eventAttendees,
      options.profiles
    );
    if (recipientIds.length === 0) continue;

    const isGoogleSyncedEvent =
      event.source_id !== null || event.sync_to_google;
    const eligibleRecipientIds = recipientIds.filter((userId) =>
      shouldReceiveCalendarReminder(
        profileById.get(userId),
        isGoogleSyncedEvent
      )
    );
    if (eligibleRecipientIds.length === 0) continue;

    const maxOffsetMs = Math.max(...offsets) * MINUTE_MS;
    const searchStart = new Date(windowStartMs);
    const searchEnd = new Date(nowMs + maxOffsetMs);
    const overriddenIds = event.rrule
      ? buildOverrideSuppressionSet(event, events)
      : undefined;
    const occurrences = expandRecurrence(
      event,
      searchStart,
      searchEnd,
      overriddenIds
    );

    const safeTitle = event.title.trim() || 'Upcoming event';

    for (const occ of occurrences) {
      const occStartMs = Date.parse(occ.start_at);
      if (Number.isNaN(occStartMs)) continue;

      for (const offsetMinutes of offsets) {
        const reminderAtMs = occStartMs - offsetMinutes * MINUTE_MS;
        if (reminderAtMs < windowStartMs || reminderAtMs > nowMs) continue;

        for (const userId of eligibleRecipientIds) {
          const dispatchKey = buildReminderDispatchKey(
            event.id,
            occ.start_at,
            userId,
            offsetMinutes
          );
          if (
            alreadyDispatchedKeys.has(dispatchKey) ||
            emittedKeys.has(dispatchKey)
          ) {
            continue;
          }
          emittedKeys.add(dispatchKey);

          due.push({
            dispatchKey,
            eventId: event.id,
            occurrenceStart: occ.start_at,
            userId,
            offsetMinutes,
            title: safeTitle,
            body: formatReminderBody(safeTitle, offsetMinutes, event.all_day),
            url: '/calendar',
            tag: `reminder:${event.id}:${occ.start_at}:${offsetMinutes}`,
            isGoogleSyncedEvent,
          });
        }
      }
    }
  }

  return due;
}
