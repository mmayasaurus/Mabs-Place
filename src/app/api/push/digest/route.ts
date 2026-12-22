import { NextResponse, type NextRequest } from 'next/server';
import { sendNotification as webPushSendNotification } from 'web-push';
import {
  expandRecurrence,
  parseDateKeyToUtcDate,
  zonedWallClockToUtc,
} from '@/lib/calendar/recurrence';
import { buildOverrideSuppressionSet } from '@/lib/calendar/server-helpers';
import {
  composeMorningDigestMessage,
  getLocalClockParts,
} from '@/lib/push/morning-digest';
import { normalizeNotificationPrefs } from '@/lib/push/send-push';
import { requireHouseholdUser } from '@/lib/supabase/server';
import { mapWmoToWeatherCondition } from '@/lib/tools/weather';
import type { CalendarEventRow } from '@/lib/types/domain';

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
    const res = await fetch(url, {
      signal: AbortSignal.timeout(4000),
      cache: 'no-store',
    });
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
    const cond =
      typeof code === 'number'
        ? mapWmoToWeatherCondition(code, true).label
        : 'Forecast';
    return `${cityName}: ${cond} ${Math.round(high)}°/${Math.round(low)}°F`;
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  let auth: Awaited<ReturnType<typeof requireHouseholdUser>>;
  try {
    auth = await requireHouseholdUser();
  } catch {
    return NextResponse.json(
      { error: 'Authentication is not configured.' },
      { status: 503 }
    );
  }
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    sendPush?: boolean;
  };
  const shouldSendPush = body?.sendPush === true;

  const { supabase, user } = auth;
  const profileRes = await supabase
    .from('profiles')
    .select('display_name, notification_prefs')
    .eq('id', user.id)
    .maybeSingle();

  const profileRow = profileRes.data as {
    display_name?: string | null;
    notification_prefs?: unknown;
  } | null;
  const prefs = normalizeNotificationPrefs(profileRow?.notification_prefs);
  const timeZone = prefs.morning_digest_timezone || 'America/New_York';
  const now = new Date();
  const { dateKey: todayKey } = getLocalClockParts(now, timeZone);
  const todayUtc = parseDateKeyToUtcDate(todayKey);
  const year = todayUtc.getUTCFullYear();
  const month = todayUtc.getUTCMonth() + 1;
  const day = todayUtc.getUTCDate();
  const localDayStart = zonedWallClockToUtc(
    { year, month, day, hour: 0, minute: 0, second: 0, ms: 0 },
    timeZone
  );
  const localDayEnd = zonedWallClockToUtc(
    { year, month, day, hour: 23, minute: 59, second: 59, ms: 999 },
    timeZone
  );
  const allDayWindowStart = new Date(`${todayKey}T00:00:00.000Z`);
  const allDayWindowEnd = new Date(`${todayKey}T23:59:59.999Z`);
  const dayStartIso = new Date(
    allDayWindowStart.getTime() - 36 * 3600_000
  ).toISOString();
  const dayEndIso = new Date(
    allDayWindowEnd.getTime() + 36 * 3600_000
  ).toISOString();

  const [weatherRes, eventsRes, countdownsRes, dueItemsRes, careRes] =
    await Promise.all([
      supabase
        .from('weather_locations')
        .select('name, latitude, longitude')
        .order('is_starred', { ascending: false })
        .order('sort_order', { ascending: true })
        .limit(1),
      supabase
        .from('calendar_events')
        .select('*')
        .or(
          `rrule.not.is.null,recurrence_id.not.is.null,and(start_at.lte.${dayEndIso},end_at.gte.${dayStartIso})`
        )
        .order('start_at', { ascending: true })
        .limit(80),
      supabase
        .from('countdowns')
        .select('title, target_date')
        .gte('target_date', todayKey)
        .order('target_date', { ascending: true })
        .limit(3),
      supabase
        .from('list_items')
        .select('id')
        .eq('is_checked', false)
        .eq('due_date', todayKey),
      supabase
        .from('mabel_care_logs')
        .select('logged_at')
        .eq('care_type', 'fed')
        .gte('logged_at', dayStartIso)
        .order('logged_at', { ascending: false })
        .limit(5),
    ]);

  const firstWeather = (
    !weatherRes.error && Array.isArray(weatherRes.data)
      ? weatherRes.data[0]
      : null
  ) as { name?: string; latitude?: number; longitude?: number } | null;

  const weatherSummary =
    firstWeather &&
    typeof firstWeather.latitude === 'number' &&
    typeof firstWeather.longitude === 'number' &&
    firstWeather.name
      ? await fetchWeatherSummary(
          firstWeather.latitude,
          firstWeather.longitude,
          firstWeather.name
        )
      : null;

  const rawEvents = (
    !eventsRes.error && Array.isArray(eventsRes.data) ? eventsRes.data : []
  ) as CalendarEventRow[];
  const eventTitlesToday = rawEvents
    .flatMap((ev) =>
      expandRecurrence(
        ev,
        ev.all_day ? allDayWindowStart : localDayStart,
        ev.all_day ? allDayWindowEnd : localDayEnd,
        buildOverrideSuppressionSet(ev, rawEvents)
      )
    )
    .sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at))
    .slice(0, 10)
    .map((occ) => String(occ.event.title ?? '').trim())
    .filter(Boolean);

  const firstCountdown = (
    !countdownsRes.error && Array.isArray(countdownsRes.data)
      ? countdownsRes.data[0]
      : null
  ) as { title?: string; target_date?: string } | null;
  let nextCountdown: { title: string; daysUntil: number } | null = null;
  if (firstCountdown?.title && firstCountdown.target_date) {
    const todayMs = Date.parse(`${todayKey}T12:00:00Z`);
    const targetMs = Date.parse(`${firstCountdown.target_date}T12:00:00Z`);
    if (Number.isFinite(todayMs) && Number.isFinite(targetMs)) {
      const daysUntil = Math.round((targetMs - todayMs) / 86_400_000);
      nextCountdown = { title: firstCountdown.title, daysUntil };
    }
  }

  const dueItemsCount =
    !dueItemsRes.error && Array.isArray(dueItemsRes.data)
      ? dueItemsRes.data.length
      : 0;

  const mabelFedToday = (
    !careRes.error && Array.isArray(careRes.data) ? careRes.data : []
  ).some((log: { logged_at?: string }) => {
    if (!log.logged_at) return false;
    return getLocalClockParts(new Date(log.logged_at), timeZone).dateKey === todayKey;
  });

  const digest = composeMorningDigestMessage({
    userName: profileRow?.display_name ?? null,
    weatherSummary,
    eventTitlesToday,
    nextCountdown,
    dueItemsCount,
    mabelFedToday,
  });

  let sent = 0;
  let pruned = 0;

  if (shouldSendPush) {
    const publicKey =
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ||
      process.env.VAPID_PUBLIC_KEY?.trim() ||
      '';
    const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() ?? '';
    const subject = process.env.VAPID_SUBJECT?.trim() ?? '';

    if (
      publicKey &&
      privateKey &&
      (subject.startsWith('mailto:') || subject.startsWith('https://'))
    ) {
      const subsRes = await supabase
        .from('push_subscriptions')
        .select('id, endpoint, p256dh, auth')
        .eq('user_id', user.id);

      const subs = (
        !subsRes.error && Array.isArray(subsRes.data) ? subsRes.data : []
      ) as Array<{ id: string; endpoint: string; p256dh: string; auth: string }>;

      const payload = JSON.stringify({
        title: digest.title,
        body: digest.body,
        url: digest.url,
        tag: `morning-digest-${todayKey}`,
      });

      const expiredIds: string[] = [];
      const outcomes = await Promise.allSettled(
        subs.map((sub) =>
          webPushSendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            payload,
            {
              vapidDetails: { subject, publicKey, privateKey },
              TTL: 60 * 60,
            }
          )
        )
      );
      outcomes.forEach((outcome, index) => {
        if (outcome.status === 'fulfilled') {
          sent += 1;
          return;
        }
        const statusCode = (outcome.reason as { statusCode?: number })?.statusCode;
        if (statusCode === 410 || statusCode === 404) {
          const sub = subs[index];
          if (sub) expiredIds.push(sub.id);
        }
      });

      if (expiredIds.length > 0) {
        const delRes = await supabase
          .from('push_subscriptions')
          .delete()
          .in('id', expiredIds);
        if (!delRes.error) pruned = expiredIds.length;
      }
    }
  }

  return NextResponse.json({ ...digest, sent, pruned }, { status: 200 });
}
