// Supabase Edge Function (Deno runtime) invoked every minute by pg_cron.
// Self-contained imports resolve via ./deno.json; pure logic lives in ./logic.ts.

import { Buffer } from 'node:buffer';
if (!globalThis.Buffer) {
  (globalThis as { Buffer?: typeof Buffer }).Buffer = Buffer;
}

import { createClient } from '@supabase/supabase-js';
import { sendNotification } from 'web-push';
import {
  ATTENDEE_QUERY_CHUNK_SIZE,
  buildReminderDispatchKey,
  chunkArray,
  dispatchDueReminders,
  findDueReminders,
  verifyCronSecret,
  type CalendarEventWithOptionalAttendees,
  type ReminderAttendee,
  type ReminderCalendarSource,
  type ReminderProfile,
  type ReminderVapidConfig,
  type StoredPushSubscription,
} from './logic.ts';

export {
  ATTENDEE_QUERY_CHUNK_SIZE,
  REMINDER_WINDOW_MS,
  buildReminderDispatchKey,
  chunkArray,
  dispatchDueReminders,
  findDueReminders,
  verifyCronSecret,
  type CalendarEventWithOptionalAttendees,
  type DispatchDependencies,
  type DispatchSummary,
  type DueReminder,
  type FindDueRemindersOptions,
  type ReminderAttendee,
  type ReminderCalendarSource,
  type ReminderProfile,
  type ReminderVapidConfig,
  type StoredPushSubscription,
} from './logic.ts';

interface DispatchedRow {
  event_id: string;
  occurrence_start: string;
  user_id: string;
  offset_minutes: number;
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function readVapidConfig(): ReminderVapidConfig | null {
  const publicKey =
    Deno.env.get('VAPID_PUBLIC_KEY')?.trim() ??
    Deno.env.get('NEXT_PUBLIC_VAPID_PUBLIC_KEY')?.trim() ??
    '';
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY')?.trim() ?? '';
  const subject = Deno.env.get('VAPID_SUBJECT')?.trim() ?? '';

  if (!publicKey || !privateKey || !subject) return null;
  if (!subject.startsWith('mailto:') && !subject.startsWith('https://')) {
    return null;
  }
  return { publicKey, privateKey, subject };
}

async function handleDispatch(request: Request): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const expectedSecret =
    Deno.env.get('MABS_PLACE_CRON_SECRET')?.trim() ??
    Deno.env.get('CRON_SECRET')?.trim();
  const providedSecret = request.headers.get('x-cron-secret');

  if (!verifyCronSecret(providedSecret, expectedSecret)) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim();
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim();
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: 'Supabase environment not configured' }, 500);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const now = new Date();
  const lookbackIso = new Date(
    now.getTime() - 2 * 24 * 60 * 60 * 1000
  ).toISOString();

  // Fetch active events carrying reminders plus recurrence overrides in pages
  // of 500 so growing calendars never hit the PostgREST 1,000-row cap.
  const PAGE_SIZE = 500;
  async function fetchAllPages<T>(
    buildQuery: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>
  ): Promise<{ data: T[]; error: unknown }> {
    const collected: T[] = [];
    for (let page = 0; page < 40; page += 1) {
      const from = page * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      const res = await buildQuery(from, to);
      if (res.error) return { data: [], error: res.error };
      const rows = res.data ?? [];
      collected.push(...rows);
      if (rows.length < PAGE_SIZE) break;
    }
    return { data: collected, error: null };
  }

  const [reminderEventsRes, overridesRes, sourcesRes, profilesRes, dispatchesRes] =
    await Promise.all([
      fetchAllPages<CalendarEventWithOptionalAttendees>((from, to) =>
        supabase
          .from('calendar_events')
          .select('*')
          .eq('cancelled', false)
          .not('reminder_offsets', 'eq', '{}')
          .or(`rrule.not.is.null,end_at.gte.${lookbackIso}`)
          .order('id', { ascending: true })
          .range(from, to)
      ),
      fetchAllPages<CalendarEventWithOptionalAttendees>((from, to) =>
        supabase
          .from('calendar_events')
          .select('*')
          .not('recurrence_id', 'is', null)
          .order('id', { ascending: true })
          .range(from, to)
      ),
      supabase.from('calendar_sources').select('id, provider, is_enabled, is_shared'),
      supabase.from('profiles').select('id, notification_prefs'),
      supabase
        .from('reminder_dispatches')
        .select('event_id, occurrence_start, user_id, offset_minutes')
        .gte('dispatched_at', lookbackIso),
    ]);

  if (
    reminderEventsRes.error ||
    overridesRes.error ||
    sourcesRes.error ||
    profilesRes.error ||
    dispatchesRes.error
  ) {
    return jsonResponse({ error: 'Failed to load reminder data' }, 500);
  }

  const activeReminderEvents = (reminderEventsRes.data ??
    []) as CalendarEventWithOptionalAttendees[];
  const recurrenceOverrides = (overridesRes.data ??
    []) as CalendarEventWithOptionalAttendees[];
  const sources = (sourcesRes.data ?? []) as ReminderCalendarSource[];
  const profiles = (profilesRes.data ?? []) as ReminderProfile[];

  if (activeReminderEvents.length === 0) {
    return jsonResponse({
      checked: 0,
      due: 0,
      dispatched: 0,
      skipped: 0,
      pruned: 0,
    });
  }

  const reminderEventIds = activeReminderEvents.map((event) => event.id);
  const attendeeChunks = chunkArray(reminderEventIds, ATTENDEE_QUERY_CHUNK_SIZE);
  const attendees: ReminderAttendee[] = [];

  for (const chunk of attendeeChunks) {
    const { data, error } = await supabase
      .from('event_attendees')
      .select('event_id, user_id, rsvp_status')
      .in('event_id', chunk);
    if (error) {
      return jsonResponse({ error: 'Failed to load event attendees' }, 500);
    }
    attendees.push(...((data ?? []) as ReminderAttendee[]));
  }

  const alreadyDispatchedKeys = new Set<string>(
    ((dispatchesRes.data ?? []) as DispatchedRow[]).map((row) =>
      buildReminderDispatchKey(
        row.event_id,
        new Date(row.occurrence_start).toISOString(),
        row.user_id,
        row.offset_minutes
      )
    )
  );

  const eventsById = new Map<string, CalendarEventWithOptionalAttendees>();
  for (const event of activeReminderEvents) {
    eventsById.set(event.id, event);
  }
  for (const override of recurrenceOverrides) {
    if (!eventsById.has(override.id)) {
      eventsById.set(override.id, override);
    }
  }
  const events = Array.from(eventsById.values());
  const dueReminders = findDueReminders(events, now, alreadyDispatchedKeys, {
    attendees,
    profiles,
    sources,
  });

  const vapidConfig = readVapidConfig();

  const summary = await dispatchDueReminders(dueReminders, {
    vapidConfig,
    checkedCount: activeReminderEvents.length,
    async claimSlot(reminder) {
      // Claim unique dispatch slot BEFORE invoking Web Push so overlapping
      // pg_cron ticks can never double-send the same reminder.
      const { error: claimError } = await supabase
        .from('reminder_dispatches')
        .insert({
          event_id: reminder.eventId,
          occurrence_start: reminder.occurrenceStart,
          user_id: reminder.userId,
          offset_minutes: reminder.offsetMinutes,
          status: 'sent',
        });
      if (claimError) {
        if (claimError.code !== '23505') {
          console.error('Failed to claim reminder dispatch slot:', claimError);
        }
        return { claimed: false };
      }
      return { claimed: true };
    },
    async updateSlotStatus(reminder, status) {
      const { error: updateError } = await supabase
        .from('reminder_dispatches')
        .update({ status })
        .eq('event_id', reminder.eventId)
        .eq('occurrence_start', reminder.occurrenceStart)
        .eq('user_id', reminder.userId)
        .eq('offset_minutes', reminder.offsetMinutes);
      if (updateError) {
        console.error('Failed to update reminder dispatch status:', updateError);
      }
    },
    async loadSubscriptions(userIds) {
      const { data, error } = await supabase
        .from('push_subscriptions')
        .select('id, user_id, endpoint, p256dh, auth')
        .in('user_id', userIds);
      if (error) {
        throw new Error('Failed to load push subscriptions');
      }
      return (data ?? []) as StoredPushSubscription[];
    },
    async sendPush(subscription, payload, config) {
      await sendNotification(
        {
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth },
        },
        payload,
        {
          vapidDetails: {
            subject: config.subject,
            publicKey: config.publicKey,
            privateKey: config.privateKey,
          },
          TTL: 60 * 60,
        }
      );
    },
    async pruneSubscriptions(ids) {
      const { error } = await supabase
        .from('push_subscriptions')
        .delete()
        .in('id', ids);
      return !error;
    },
  });

  return jsonResponse({ ...summary });
}

if (typeof Deno !== 'undefined' && typeof Deno.serve === 'function') {
  Deno.serve(handleDispatch);
}
