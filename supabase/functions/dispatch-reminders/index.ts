// Supabase Edge Function (Deno runtime) invoked every minute by pg_cron.
// Self-contained imports resolve via ./deno.json; pure logic lives in ./logic.ts and ./digest.ts.

import { Buffer } from 'node:buffer';
if (!globalThis.Buffer) {
  (globalThis as { Buffer?: typeof Buffer }).Buffer = Buffer;
}

import { createClient } from '@supabase/supabase-js';
import { sendNotification } from 'web-push';
import {
  composeMorningDigestMessage,
  getLocalClockParts,
  isMorningDigestDue,
  mapWmoLabel,
} from './digest.ts';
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

interface DigestProfileRow extends ReminderProfile {
  display_name?: string | null;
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

async function fetchWeatherSummary(
  lat: number,
  lon: number,
  cityName: string
): Promise<string | null> {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(
      String(lat)
    )}&longitude=${encodeURIComponent(
      String(lon)
    )}&daily=weather_code,temperature_2m_max,temperature_2m_min&temperature_unit=fahrenheit&timezone=auto&forecast_days=1`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      daily?: {
        weather_code?: number[];
        temperature_2m_max?: number[];
        temperature_2m_min?: number[];
      };
    };
    const code = data.daily?.weather_code?.[0];
    const high = data.daily?.temperature_2m_max?.[0];
    const low = data.daily?.temperature_2m_min?.[0];
    if (typeof high !== 'number' || typeof low !== 'number') return null;
    const cond = typeof code === 'number' ? mapWmoLabel(code) : 'Forecast';
    return `${cityName}: ${cond} ${Math.round(high)}°/${Math.round(low)}°F`;
  } catch {
    return null;
  }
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
      supabase.from('profiles').select('id, display_name, notification_prefs'),
      supabase
        .from('reminder_dispatches')
        .select('event_id, occurrence_start, user_id, offset_minutes')
        .in('status', ['sent', 'skipped'])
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
  const profiles = (profilesRes.data ?? []) as DigestProfileRow[];
  const vapidConfig = readVapidConfig();

  let summary = {
    checked: 0,
    due: 0,
    dispatched: 0,
    skipped: 0,
    pruned: 0,
  };

  if (activeReminderEvents.length > 0) {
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

    summary = await dispatchDueReminders(dueReminders, {
      vapidConfig,
      checkedCount: activeReminderEvents.length,
      async claimSlot(reminder) {
        const claimedAtIso = now.toISOString();
        const staleBeforeIso = new Date(now.getTime() - 5 * 60_000).toISOString();
        const { error: claimError } = await supabase
          .from('reminder_dispatches')
          .insert({
            event_id: reminder.eventId,
            occurrence_start: reminder.occurrenceStart,
            user_id: reminder.userId,
            offset_minutes: reminder.offsetMinutes,
            status: 'pending',
            claimed_at: claimedAtIso,
          });
        if (claimError) {
          if (claimError.code === '23505') {
            const { data: reclaimed } = await supabase
              .from('reminder_dispatches')
              .update({ status: 'pending', claimed_at: claimedAtIso })
              .eq('event_id', reminder.eventId)
              .eq('occurrence_start', reminder.occurrenceStart)
              .eq('user_id', reminder.userId)
              .eq('offset_minutes', reminder.offsetMinutes)
              .eq('status', 'pending')
              .lt('claimed_at', staleBeforeIso)
              .select('event_id')
              .maybeSingle();
            return { claimed: Boolean(reclaimed) };
          }
          console.error('Failed to claim reminder dispatch slot:', claimError);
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
  }

  // Morning Mabel Digest check
  let digestsDispatched = 0;
  if (vapidConfig && profiles.length > 0) {
    try {
      const digestWindowRes = await supabase
        .from('morning_digest_dispatches')
        .select('user_id, digest_date')
        .in('status', ['sent', 'skipped'])
        .gte('dispatched_at', lookbackIso);
      const sentKeys = new Set<string>(
        ((digestWindowRes.data ?? []) as Array<{ user_id: string; digest_date: string }>).map(
          (row) => `${row.user_id}::${row.digest_date}`
        )
      );

      const dueDigestProfiles = profiles
        .map((profile) => {
          const prefs = profile.notification_prefs ?? {};
          const tz = prefs.morning_digest_timezone?.trim() || 'America/New_York';
          const { dateKey } = getLocalClockParts(now, tz);
          const alreadySent = sentKeys.has(`${profile.id}::${dateKey}`);
          if (!isMorningDigestDue(now, prefs, alreadySent)) return null;
          return { profile, tz, dateKey };
        })
        .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

      if (dueDigestProfiles.length > 0) {
        const dayStartIso = new Date(now.getTime() - 12 * 3600_000).toISOString();
        const dayEndIso = new Date(now.getTime() + 36 * 3600_000).toISOString();

        const [weatherRes, eventsRes, countdownsRes, dueItemsRes, careRes, subsRes] =
          await Promise.all([
            supabase
              .from('weather_locations')
              .select('name, latitude, longitude')
              .order('is_starred', { ascending: false })
              .order('sort_order', { ascending: true })
              .limit(1),
            supabase
              .from('calendar_events')
              .select('title, start_at, all_day')
              .eq('cancelled', false)
              .gte('start_at', dayStartIso)
              .lte('start_at', dayEndIso)
              .order('start_at', { ascending: true })
              .limit(10),
            supabase
              .from('countdowns')
              .select('title, target_date')
              .order('target_date', { ascending: true })
              .limit(5),
            supabase
              .from('list_items')
              .select('due_date')
              .eq('is_checked', false)
              .not('due_date', 'is', null),
            supabase
              .from('mabel_care_logs')
              .select('logged_at')
              .eq('care_type', 'fed')
              .gte('logged_at', dayStartIso)
              .limit(5),
            supabase
              .from('push_subscriptions')
              .select('id, user_id, endpoint, p256dh, auth')
              .in(
                'user_id',
                dueDigestProfiles.map((d) => d.profile.id)
              ),
          ]);

        const firstWeather = (
          !weatherRes.error && Array.isArray(weatherRes.data)
            ? weatherRes.data[0]
            : null
        ) as { name?: string; latitude?: number; longitude?: number } | null;

        const weatherSummary =
          firstWeather?.name &&
          typeof firstWeather.latitude === 'number' &&
          typeof firstWeather.longitude === 'number'
            ? await fetchWeatherSummary(
                firstWeather.latitude,
                firstWeather.longitude,
                firstWeather.name
              )
            : null;

        const allSubs = (
          !subsRes.error && Array.isArray(subsRes.data) ? subsRes.data : []
        ) as StoredPushSubscription[];
        const expiredIds: string[] = [];

        for (const { profile, tz, dateKey } of dueDigestProfiles) {
          const userSubs = allSubs.filter((s) => s.user_id === profile.id);
          if (userSubs.length === 0) continue;

          const claimedAtIso = now.toISOString();
          const staleBeforeIso = new Date(now.getTime() - 5 * 60_000).toISOString();
          const { error: claimErr } = await supabase
            .from('morning_digest_dispatches')
            .insert({
              user_id: profile.id,
              digest_date: dateKey,
              status: 'pending',
              claimed_at: claimedAtIso,
            });
          if (claimErr) {
            if (claimErr.code !== '23505') continue;
            const { data: reclaimed } = await supabase
              .from('morning_digest_dispatches')
              .update({ status: 'pending', claimed_at: claimedAtIso })
              .eq('user_id', profile.id)
              .eq('digest_date', dateKey)
              .eq('status', 'pending')
              .lt('claimed_at', staleBeforeIso)
              .select('user_id')
              .maybeSingle();
            if (!reclaimed) continue;
          }

          const eventTitlesToday = (eventsRes.data ?? [])
            .filter((ev: { start_at?: string; all_day?: boolean }) => {
              if (!ev.start_at) return false;
              if (ev.all_day) {
                return ev.start_at.slice(0, 10) === dateKey;
              }
              return (
                getLocalClockParts(new Date(ev.start_at), tz).dateKey === dateKey
              );
            })
            .map((ev: { title?: string }) => String(ev.title ?? '').trim())
            .filter(Boolean);

          const todayMs = Date.parse(`${dateKey}T12:00:00Z`);
          const upcomingCountdown = ((countdownsRes.data ?? []) as Array<{
            title: string;
            target_date: string;
          }>)
            .filter((c) => c.target_date >= dateKey)
            .map((c) => ({
              title: c.title,
              daysUntil: Math.round(
                (Date.parse(`${c.target_date}T12:00:00Z`) - todayMs) / 86_400_000
              ),
            }))[0] ?? null;

          const dueItemsCount = (
            (dueItemsRes.data ?? []) as Array<{ due_date?: string }>
          ).filter((item) => item.due_date === dateKey).length;

          const mabelFedToday = (
            (careRes.data ?? []) as Array<{ logged_at?: string }>
          ).some(
            (log) =>
              log.logged_at &&
              getLocalClockParts(new Date(log.logged_at), tz).dateKey === dateKey
          );

          const digest = composeMorningDigestMessage({
            userName: profile.display_name ?? null,
            weatherSummary,
            eventTitlesToday,
            nextCountdown: upcomingCountdown,
            dueItemsCount,
            mabelFedToday,
          });
          const payload = JSON.stringify({
            title: digest.title,
            body: digest.body,
            url: digest.url,
            tag: `morning-digest-${dateKey}`,
          });

          const outcomes = await Promise.allSettled(
            userSubs.map((sub) =>
              sendNotification(
                { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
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
          let sentAny = false;
          outcomes.forEach((outcome, idx) => {
            if (outcome.status === 'fulfilled') {
              sentAny = true;
              return;
            }
            const code = (outcome.reason as { statusCode?: number })?.statusCode;
            if (code === 410 || code === 404) {
              const s = userSubs[idx];
              if (s) expiredIds.push(s.id);
            }
          });
          if (sentAny) {
            await supabase
              .from('morning_digest_dispatches')
              .update({ status: 'sent' })
              .eq('user_id', profile.id)
              .eq('digest_date', dateKey);
            digestsDispatched += 1;
          } else {
            await supabase
              .from('morning_digest_dispatches')
              .update({ status: 'failed' })
              .eq('user_id', profile.id)
              .eq('digest_date', dateKey);
          }
        }

        if (expiredIds.length > 0) {
          await supabase.from('push_subscriptions').delete().in('id', expiredIds);
        }
      }
    } catch (err) {
      console.error('Morning digest dispatch error:', err);
    }
  }

  return jsonResponse({ ...summary, digestsDispatched });
}

if (typeof Deno !== 'undefined' && typeof Deno.serve === 'function') {
  Deno.serve(handleDispatch);
}
