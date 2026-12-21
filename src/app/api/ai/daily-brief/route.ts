import { NextResponse } from 'next/server';
import {
  CLAUDE_FAST_MODEL,
  callClaudeJson,
  claudeErrorStatus,
} from '@/lib/ai/claude';
import { requireHouseholdUser } from '@/lib/supabase/server';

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

  const now = new Date();
  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(now);
  endOfDay.setHours(23, 59, 59, 999);
  const todayKey = now.toISOString().slice(0, 10);
  const threeDaysOut = new Date(now.getTime() + 3 * 86_400_000)
    .toISOString()
    .slice(0, 10);

  const [eventsRes, dueItemsRes, countdownsRes, weatherRes] = await Promise.all([
    auth.supabase
      .from('calendar_events')
      .select('title, start_at, end_at, all_day, location')
      .eq('cancelled', false)
      .lte('start_at', endOfDay.toISOString())
      .gte('end_at', startOfDay.toISOString())
      .order('start_at', { ascending: true })
      .limit(12),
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

  const contextPayload = {
    today: todayKey,
    eventsToday: eventsRes.data ?? [],
    dueSoonItems: dueItemsRes.data ?? [],
    upcomingCountdowns: countdownsRes.data ?? [],
    primaryLocation: weatherRes.data?.[0] ?? null,
  };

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
  }
}
