// Supabase Edge Function (Deno runtime) invoked every minute by pg_cron.
// Pure scheduling and secret-comparison logic lives in ./logic.ts so Vitest
// can unit-test it without executing Deno.serve.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { sendNotification } from 'npm:web-push@4.0.0';
import {
  buildReminderDispatchKey,
  findDueReminders,
  verifyCronSecret,
  type CalendarEventWithOptionalAttendees,
  type ReminderAttendee,
  type ReminderProfile,
} from './logic.ts';

export {
  REMINDER_WINDOW_MS,
  buildReminderDispatchKey,
  findDueReminders,
  verifyCronSecret,
  type CalendarEventWithOptionalAttendees,
  type DueReminder,
  type FindDueRemindersOptions,
  type ReminderAttendee,
  type ReminderProfile,
} from './logic.ts';

interface StoredSubscription {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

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

function getStatusCode(error: unknown): number | null {
  if (!error || typeof error !== 'object') return null;
  const code = (error as { statusCode?: unknown }).statusCode;
  return typeof code === 'number' ? code : null;
}

function readVapidConfig() {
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
  const [eventsRes, profilesRes] = await Promise.all([
    supabase
      .from('calendar_events')
      .select('*')
      .or('cancelled.eq.false,recurrence_id.not.is.null'),
    supabase.from('profiles').select('id, notification_prefs'),
  ]);

  if (eventsRes.error) {
    return jsonResponse({ error: 'Failed to load calendar events' }, 500);
  }
  if (profilesRes.error) {
    return jsonResponse({ error: 'Failed to load profiles' }, 500);
  }

  const events = (eventsRes.data ?? []) as CalendarEventWithOptionalAttendees[];
  const profiles = (profilesRes.data ?? []) as ReminderProfile[];
  const eventIds = events.filter((e) => !e.cancelled).map((e) => e.id);

  if (eventIds.length === 0) {
    return jsonResponse({ checked: 0, due: 0, dispatched: 0, skipped: 0, pruned: 0 });
  }

  const lookbackIso = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString();
  const [attendeesRes, dispatchesRes] = await Promise.all([
    supabase
      .from('event_attendees')
      .select('event_id, user_id, rsvp_status')
      .in('event_id', eventIds),
    supabase
      .from('reminder_dispatches')
      .select('event_id, occurrence_start, user_id, offset_minutes')
      .in('event_id', eventIds)
      .gte('dispatched_at', lookbackIso),
  ]);

  if (attendeesRes.error || dispatchesRes.error) {
    return jsonResponse({ error: 'Failed to load reminder state' }, 500);
  }

  const attendees = (attendeesRes.data ?? []) as ReminderAttendee[];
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

  const dueReminders = findDueReminders(events, now, alreadyDispatchedKeys, {
    attendees,
    profiles,
  });

  if (dueReminders.length === 0) {
    return jsonResponse({
      checked: eventIds.length,
      due: 0,
      dispatched: 0,
      skipped: 0,
      pruned: 0,
    });
  }

  const vapidConfig = readVapidConfig();
  const userIds = Array.from(new Set(dueReminders.map((r) => r.userId)));
  const { data: subsRaw, error: subsError } = await supabase
    .from('push_subscriptions')
    .select('id, user_id, endpoint, p256dh, auth')
    .in('user_id', userIds);

  if (subsError) {
    return jsonResponse({ error: 'Failed to load push subscriptions' }, 500);
  }

  const subsByUser = new Map<string, StoredSubscription[]>();
  for (const sub of (subsRaw ?? []) as StoredSubscription[]) {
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
    // Claim the unique dispatch slot BEFORE invoking Web Push so overlapping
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
      // 23505 = unique_violation (already claimed by another tick)
      skipped += 1;
      continue;
    }

    const userSubs = subsByUser.get(reminder.userId) ?? [];
    if (!vapidConfig || userSubs.length === 0) {
      await supabase
        .from('reminder_dispatches')
        .update({ status: 'skipped' })
        .eq('event_id', reminder.eventId)
        .eq('occurrence_start', reminder.occurrenceStart)
        .eq('user_id', reminder.userId)
        .eq('offset_minutes', reminder.offsetMinutes);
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
      userSubs.map((sub) =>
        sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payload,
          {
            vapidDetails: {
              subject: vapidConfig.subject,
              publicKey: vapidConfig.publicKey,
              privateKey: vapidConfig.privateKey,
            },
            TTL: 60 * 60,
          }
        )
      )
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
      dispatched += 1;
    } else {
      await supabase
        .from('reminder_dispatches')
        .update({ status: 'failed' })
        .eq('event_id', reminder.eventId)
        .eq('occurrence_start', reminder.occurrenceStart)
        .eq('user_id', reminder.userId)
        .eq('offset_minutes', reminder.offsetMinutes);
      skipped += 1;
    }
  }

  if (expiredSubIds.size > 0) {
    const ids = Array.from(expiredSubIds);
    const { error: deleteErr } = await supabase
      .from('push_subscriptions')
      .delete()
      .in('id', ids);
    if (!deleteErr) {
      pruned = ids.length;
    }
  }

  return jsonResponse({
    checked: eventIds.length,
    due: dueReminders.length,
    dispatched,
    skipped,
    pruned,
  });
}

if (typeof Deno !== 'undefined' && typeof Deno.serve === 'function') {
  Deno.serve(handleDispatch);
}
