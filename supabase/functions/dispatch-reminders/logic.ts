import { expandRecurrence, zonedWallClockToUtc } from './recurrence.ts';
import type {
  CalendarEventRow,
  CalendarProvider,
  NotificationPrefs,
  RsvpStatus,
} from './types.ts';

export const REMINDER_WINDOW_MS = 60_000;
export const ATTENDEE_QUERY_CHUNK_SIZE = 100;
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

export interface ReminderCalendarSource {
  id: string;
  provider: CalendarProvider;
  is_enabled: boolean;
  is_shared?: boolean;
}

export interface StoredPushSubscription {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface ReminderVapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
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
  sources?: ReminderCalendarSource[];
}

export interface DispatchSummary {
  checked: number;
  due: number;
  dispatched: number;
  skipped: number;
  pruned: number;
}

export interface DispatchDependencies {
  vapidConfig: ReminderVapidConfig | null;
  checkedCount: number;
  claimSlot(reminder: DueReminder): Promise<{ claimed: boolean }>;
  updateSlotStatus(
    reminder: DueReminder,
    status: 'sent' | 'skipped' | 'failed'
  ): Promise<void>;
  loadSubscriptions(userIds: string[]): Promise<StoredPushSubscription[]>;
  sendPush(
    subscription: StoredPushSubscription,
    payload: string,
    vapidConfig: ReminderVapidConfig
  ): Promise<void>;
  pruneSubscriptions(ids: string[]): Promise<boolean>;
}

export function buildReminderDispatchKey(
  eventId: string,
  occurrenceStart: string,
  userId: string,
  offsetMinutes: number
): string {
  return `${eventId}::${occurrenceStart}::${userId}::${offsetMinutes}`;
}

export function chunkArray<T>(items: readonly T[], chunkSize: number): T[][] {
  if (chunkSize <= 0 || items.length === 0) return [];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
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
  profiles: ReminderProfile[] | undefined,
  source: ReminderCalendarSource | undefined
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

  // Native/shared events without explicit attendees notify the whole household.
  if (
    (event.source_id === null || source?.is_shared === true) &&
    profiles &&
    profiles.length > 0
  ) {
    return profiles.map((profile) => profile.id);
  }

  if (event.created_by) {
    return [event.created_by];
  }

  return [];
}

function getStatusCode(error: unknown): number | null {
  if (!error || typeof error !== 'object') return null;
  const code = (error as { statusCode?: unknown }).statusCode;
  return typeof code === 'number' ? code : null;
}

/**
 * Computes all calendar reminder notifications whose trigger time
 * (`occurrence.start_at - offsetMinutes`) falls inside the inclusive
 * 1-minute window `[now - 60s, now]`, excluding cancelled events/overrides,
 * disabled calendar sources, declined attendees, users with calendar or
 * Google-synced reminders disabled, and keys already in `alreadyDispatchedKeys`.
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

  const hasSources = Array.isArray(options.sources);
  const sourceById = new Map<string, ReminderCalendarSource>();
  if (options.sources) {
    for (const source of options.sources) {
      sourceById.set(source.id, source);
    }
  }

  const due: DueReminder[] = [];
  const emittedKeys = new Set<string>();

  for (const event of events) {
    if (event.cancelled) continue;

    let isGoogleSyncedEvent = event.sync_to_google;
    const source =
      event.source_id !== null && hasSources
        ? sourceById.get(event.source_id)
        : undefined;
    if (event.source_id !== null && hasSources) {
      if (!source || !source.is_enabled) continue;
      isGoogleSyncedEvent = source.provider === 'google' || event.sync_to_google;
    }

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
      options.profiles,
      source
    );
    if (recipientIds.length === 0) continue;

    const eligibleRecipientIds = recipientIds.filter((userId) =>
      shouldReceiveCalendarReminder(
        profileById.get(userId),
        isGoogleSyncedEvent
      )
    );
    if (eligibleRecipientIds.length === 0) continue;

    const maxOffsetMs = Math.max(...offsets) * MINUTE_MS;
    const allDayPadMs = event.all_day ? 24 * 60 * MINUTE_MS : 0;
    const searchStart = new Date(windowStartMs - allDayPadMs);
    const searchEnd = new Date(nowMs + maxOffsetMs + allDayPadMs);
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
      let occStartMs = Date.parse(occ.start_at);
      if (event.all_day && occ.all_day_start_date) {
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(occ.all_day_start_date);
        if (match) {
          occStartMs = zonedWallClockToUtc(
            {
              year: Number(match[1]),
              month: Number(match[2]),
              day: Number(match[3]),
              hour: 9,
              minute: 0,
              second: 0,
              ms: 0,
            },
            event.timezone || 'America/New_York'
          ).getTime();
        }
      }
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

/**
 * Claims unique reminder_dispatches slots and dispatches Web Push notifications.
 * Returns early without claiming any slot when VAPID configuration is missing so
 * reminders still fire once keys are configured within the same minute window.
 */
export async function dispatchDueReminders(
  dueReminders: DueReminder[],
  deps: DispatchDependencies
): Promise<DispatchSummary> {
  if (dueReminders.length === 0) {
    return {
      checked: deps.checkedCount,
      due: 0,
      dispatched: 0,
      skipped: 0,
      pruned: 0,
    };
  }

  if (!deps.vapidConfig) {
    return {
      checked: deps.checkedCount,
      due: dueReminders.length,
      dispatched: 0,
      skipped: dueReminders.length,
      pruned: 0,
    };
  }

  const userIds = Array.from(new Set(dueReminders.map((r) => r.userId)));
  const subscriptions = await deps.loadSubscriptions(userIds);
  const subsByUser = new Map<string, StoredPushSubscription[]>();
  for (const sub of subscriptions) {
    const existing = subsByUser.get(sub.user_id);
    if (existing) {
      existing.push(sub);
    } else {
      subsByUser.set(sub.user_id, [sub]);
    }
  }

  let dispatched = 0;
  let skipped = 0;
  let pruned = 0;
  const expiredSubIds = new Set<string>();

  for (const reminder of dueReminders) {
    const { claimed } = await deps.claimSlot(reminder);
    if (!claimed) {
      skipped += 1;
      continue;
    }

    const userSubs = subsByUser.get(reminder.userId) ?? [];
    if (userSubs.length === 0) {
      await deps.updateSlotStatus(reminder, 'skipped');
      skipped += 1;
      continue;
    }

    const payload = JSON.stringify({
      title: reminder.title,
      body: reminder.body,
      url: reminder.url,
      tag: reminder.tag,
    });

    const outcomes = await Promise.allSettled(
      userSubs.map((sub) => deps.sendPush(sub, payload, deps.vapidConfig!))
    );

    let sentForReminder = 0;
    outcomes.forEach((outcome, index) => {
      if (outcome.status === 'fulfilled') {
        sentForReminder += 1;
        return;
      }
      const code = getStatusCode(outcome.reason);
      if (code === 410 || code === 404) {
        const sub = userSubs[index];
        if (sub) expiredSubIds.add(sub.id);
      }
    });

    if (sentForReminder > 0) {
      await deps.updateSlotStatus(reminder, 'sent');
      dispatched += 1;
    } else {
      await deps.updateSlotStatus(reminder, 'failed');
      skipped += 1;
    }
  }

  if (expiredSubIds.size > 0) {
    const ids = Array.from(expiredSubIds);
    const ok = await deps.pruneSubscriptions(ids);
    if (ok) {
      pruned = ids.length;
    }
  }

  return {
    checked: deps.checkedCount,
    due: dueReminders.length,
    dispatched,
    skipped,
    pruned,
  };
}
