import { NextResponse } from 'next/server';
import {
  CLAUDE_FAST_MODEL,
  callClaudeJson,
  claudeErrorStatus,
} from '@/lib/ai/claude';
import { enforceAiQuota, releaseAiConcurrency } from '@/lib/ai/rate-limit';
import {
  addDaysToDateKey,
  expandRecurrence,
  parseDateKeyToUtcDate,
  zonedWallClockToUtc,
} from '@/lib/calendar/recurrence';
import { buildOverrideSuppressionSet } from '@/lib/calendar/server-helpers';
import { getLocalClockParts } from '@/lib/push/morning-digest';
import { normalizeNotificationPrefs } from '@/lib/push/send-push';
import { requireHouseholdUser } from '@/lib/supabase/server';
import type { CalendarEventRow } from '@/lib/types/domain';

export async function GET() {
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

  const profileRes = await auth.supabase
    .from('profiles')
    .select('notification_prefs')
    .eq('id', auth.user.id)
    .maybeSingle();
  const prefs = normalizeNotificationPrefs(
    (profileRes.data as { notification_prefs?: unknown } | null)
      ?.notification_prefs
  );
  const timeZone = prefs.morning_digest_timezone || 'America/New_York';

  const now = new Date();
  const { dateKey: todayKey } = getLocalClockParts(now, timeZone);
  const threeDaysOut = addDaysToDateKey(todayKey, 3);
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
  const queryStartIso = new Date(
    allDayWindowStart.getTime() - 36 * 3600_000
  ).toISOString();
  const queryEndIso = new Date(
    allDayWindowEnd.getTime() + 36 * 3600_000
  ).toISOString();

  const [eventsRes, dueItemsRes, countdownsRes, weatherRes] = await Promise.all([
    auth.supabase
      .from('calendar_events')
      .select('*')
      .or(
        `rrule.not.is.null,recurrence_id.not.is.null,and(start_at.lte.${queryEndIso},end_at.gte.${queryStartIso})`
      )
      .order('start_at', { ascending: true })
      .limit(80),
    auth.supabase
      .from('list_items')
      .select('title, due_date, person_tag')
      .eq('is_checked', false)
      .not('due_date', 'is', null)
      .lte('due_date', threeDaysOut)
      .order('due_date', { ascending: true })
      .limit(12),
    auth.supabase
      .from('countdowns')
      .select('title, target_date')
      .gte('target_date', todayKey)
      .order('target_date', { ascending: true })
      .limit(3),
    auth.supabase
      .from('weather_locations')
      .select('name, admin1')
      .order('is_starred', { ascending: false })
      .order('sort_order', { ascending: true })
      .limit(1),
  ]);

  const rawEvents = (
    !eventsRes.error && Array.isArray(eventsRes.data) ? eventsRes.data : []
  ) as CalendarEventRow[];

  const eventsToday = rawEvents
    .flatMap((ev) =>
      expandRecurrence(
        ev,
        ev.all_day ? allDayWindowStart : localDayStart,
        ev.all_day ? allDayWindowEnd : localDayEnd,
        buildOverrideSuppressionSet(ev, rawEvents)
      )
    )
    .sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at))
    .slice(0, 12)
    .map((occ) => ({
      title: occ.event.title,
      start_at: occ.start_at,
      end_at: occ.end_at,
      all_day: occ.event.all_day,
      location: occ.event.location,
    }));

  const contextPayload = {
    today: todayKey,
    timeZone,
    eventsToday,
    dueSoonItems: dueItemsRes.data ?? [],
    upcomingCountdowns: countdownsRes.data ?? [],
    primaryLocation: weatherRes.data?.[0] ?? null,
  };

  const quota = await enforceAiQuota(auth.supabase, auth.user.id);
  if (!quota.ok) {
    return NextResponse.json({ error: quota.error }, { status: quota.status });
  }

  try {
    const raw = await callClaudeJson<{
      headline?: unknown;
      bullets?: unknown;
    }>({
      model: CLAUDE_FAST_MODEL,
      system: `Write a crisp, plain household daily brief with 3 or 4 short bullets. No cutesy language, no exclamation marks, no filler. Only summarize the provided data; do not invent events or weather temperatures. Return ONLY valid JSON:
{
  "headline": "short factual line",
  "bullets": ["short scannable bullet"]
}`,
      userText: JSON.stringify(contextPayload),
      maxTokens: 500,
    });

    const headline =
      typeof raw?.headline === 'string' && raw.headline.trim()
        ? raw.headline.trim().slice(0, 120)
        : `Brief for ${todayKey}`;
    const bullets = Array.isArray(raw?.bullets)
      ? raw.bullets
          .filter((b): b is string => typeof b === 'string')
          .map((b) => b.trim())
          .filter(Boolean)
          .slice(0, 5)
      : [];

    return NextResponse.json({ headline, bullets });
  } catch (error) {
    const mapped = claudeErrorStatus(error);
    return NextResponse.json(
      { error: mapped.message, code: mapped.code },
      { status: mapped.status }
    );
  } finally {
    releaseAiConcurrency(auth.user.id);
  }
}
