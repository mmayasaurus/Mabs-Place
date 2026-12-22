'use client';

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CalendarDays,
  Loader2,
  MapPin,
  Plus,
  Sparkles,
  X,
} from '@/components/icons';
import {
  useHomeRealtimeTable,
  type HomeRealtimePayload,
} from '@/components/home/home-realtime-context';
import { WidgetTitle } from '@/components/home/widget-title';
import { useLayoutStyle } from '@/components/layout/authenticated-shell';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import type { CalendarEventRow, HomeWidgetSize } from '@/lib/types/domain';

export interface CalendarHomeWidgetProps {
  initialEvents: CalendarEventRow[];
  dueItemsCount?: number;
  size?: HomeWidgetSize;
  serverLoaded?: boolean;
}

interface DailyBriefResponse {
  headline: string;
  bullets: string[];
}

const CAL_TIME_FMT = new Intl.DateTimeFormat(undefined, {
  hour: 'numeric',
  minute: '2-digit',
});
const CAL_WEEKDAY_SHORT_FMT = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
});
const CAL_WEEKDAY_LONG_FMT = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
});

function parseEventLocalDay(iso: string, allDay: boolean): Date | null {
  if (allDay) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
    if (m) {
      return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    }
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function getLocalDayStart(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function getLocalDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatEventTime(event: CalendarEventRow): string {
  if (event.all_day) return 'All day';
  const start = new Date(event.start_at);
  if (Number.isNaN(start.getTime())) return '';
  return CAL_TIME_FMT.format(start);
}

function formatDayTag(event: CalendarEventRow, now: Date): string {
  const eventStart = parseEventLocalDay(event.start_at, event.all_day);
  if (!eventStart) return '';
  const todayStart = getLocalDayStart(now);
  const diffDays = Math.round(
    (eventStart.getTime() - todayStart.getTime()) / 86_400_000
  );
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Tmrw';
  return CAL_WEEKDAY_SHORT_FMT.format(eventStart);
}

function sortAndFilterEvents(
  events: CalendarEventRow[],
  now: Date
): CalendarEventRow[] {
  const startOfToday = getLocalDayStart(now).getTime();
  const endWindow = startOfToday + 5 * 86_400_000;

  return events
    .filter((event) => {
      if (event.cancelled) return false;
      if (event.all_day) {
        const sDay = parseEventLocalDay(event.start_at, true);
        if (!sDay) return false;
        const eDay = parseEventLocalDay(event.end_at, true) ?? sDay;
        const effectiveEndMs = Math.max(sDay.getTime(), eDay.getTime());
        return effectiveEndMs >= startOfToday && sDay.getTime() < endWindow;
      }
      const startMs = Date.parse(event.start_at);
      const endMs = Date.parse(event.end_at);
      if (Number.isNaN(startMs)) return false;
      const effectiveEnd = Number.isNaN(endMs) ? startMs : endMs;
      return effectiveEnd >= startOfToday && startMs < endWindow;
    })
    .sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at));
}

function isHappeningToday(event: CalendarEventRow, now: Date): boolean {
  const todayStart = getLocalDayStart(now).getTime();
  const todayEnd = todayStart + 86_400_000;
  if (event.all_day) {
    const sDay = parseEventLocalDay(event.start_at, true);
    if (!sDay) return false;
    const eDay = parseEventLocalDay(event.end_at, true) ?? sDay;
    const effectiveEndMs =
      eDay.getTime() > sDay.getTime() ? eDay.getTime() : sDay.getTime() + 86_400_000;
    return sDay.getTime() < todayEnd && effectiveEndMs > todayStart;
  }
  const startMs = Date.parse(event.start_at);
  const endMs = Date.parse(event.end_at);
  if (Number.isNaN(startMs)) return false;
  const effectiveEnd = Number.isNaN(endMs) ? startMs : endMs;
  return startMs < todayEnd && effectiveEnd >= todayStart;
}

export const CalendarHomeWidget = memo(function CalendarHomeWidget({
  initialEvents,
  dueItemsCount = 0,
  size = 'sm',
  serverLoaded = true,
}: CalendarHomeWidgetProps) {
  const { layoutStyle } = useLayoutStyle();
  const isBento = layoutStyle === 'bento';
  const [events, setEvents] = useState<CalendarEventRow[]>(initialEvents);
  const [dueCount, setDueCount] = useState<number>(dueItemsCount);
  const eventsRef = useRef(events);
  eventsRef.current = events;

  const [now, setNow] = useState<Date | null>(null);
  const [brief, setBrief] = useState<DailyBriefResponse | null>(null);
  const [briefLoading, setBriefLoading] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);

  useEffect(() => {
    setNow(new Date());
    const id = window.setInterval(() => {
      setNow(new Date());
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (serverLoaded) {
      setDueCount(dueItemsCount);
      return;
    }
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    let cancelled = false;
    const nowMs = Date.now();
    const calStartIso = new Date(nowMs - 24 * 3_600_000).toISOString();
    const calEndIso = new Date(nowMs + 6 * 86_400_000).toISOString();
    const todayLocalKey = getLocalDayKey(new Date(nowMs));

    Promise.all([
      supabase
        .from('calendar_events')
        .select('*')
        .eq('cancelled', false)
        .gte('end_at', calStartIso)
        .lte('start_at', calEndIso)
        .order('start_at', { ascending: true })
        .limit(24),
      supabase
        .from('list_items')
        .select('id', { count: 'exact', head: true })
        .eq('is_checked', false)
        .not('due_date', 'is', null)
        .lte('due_date', todayLocalKey),
    ])
      .then(([eventsRes, countRes]) => {
        if (cancelled) return;
        if (!eventsRes.error && Array.isArray(eventsRes.data)) {
          setEvents(eventsRes.data as CalendarEventRow[]);
        }
        if (!countRes.error && typeof countRes.count === 'number') {
          setDueCount(countRes.count);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [serverLoaded, dueItemsCount]);

  const handleRealtimeEvent = (payload: HomeRealtimePayload) => {
    const prev = eventsRef.current;
    if (payload.eventType === 'DELETE') {
      const deletedId = (payload.old as { id?: string } | null)?.id;
      if (!deletedId) return;
      setEvents(prev.filter((item) => item.id !== deletedId));
      return;
    }
    const incoming = payload.new as CalendarEventRow;
    if (!incoming?.id) return;
    if (incoming.cancelled) {
      setEvents(prev.filter((item) => item.id !== incoming.id));
      return;
    }
    const idx = prev.findIndex((item) => item.id === incoming.id);
    if (idx === -1) {
      setEvents([...prev, incoming]);
    } else {
      const next = [...prev];
      next[idx] = incoming;
      setEvents(next);
    }
  };

  const isMultiplexed = useHomeRealtimeTable(
    'calendar_events',
    handleRealtimeEvent
  );

  useEffect(() => {
    if (isMultiplexed) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    const channel = supabase
      .channel('calendar-home-widget-standalone')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'calendar_events' },
        (payload) => handleRealtimeEvent(payload as HomeRealtimePayload)
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [isMultiplexed]);

  const weekdayLabel = useMemo(
    () =>
      now
        ? size === 'xs'
          ? CAL_WEEKDAY_SHORT_FMT.format(now)
          : CAL_WEEKDAY_LONG_FMT.format(now)
        : '—',
    [now, size]
  );
  const weekdayShort =
    weekdayLabel === '—' ? '—' : weekdayLabel.slice(0, 3).toUpperCase();
  const dayNumber = now ? String(now.getDate()) : '—';
  const todayKey = now ? getLocalDayKey(now) : '';

  const upcomingEvents = useMemo(
    () => (now ? sortAndFilterEvents(events, now) : []),
    [events, now]
  );

  const todayCount = useMemo(
    () =>
      now
        ? upcomingEvents.filter((event) => isHappeningToday(event, now)).length
        : 0,
    [upcomingEvents, now]
  );

  async function handleLoadBrief() {
    if (briefLoading) return;
    setBriefLoading(true);
    setBriefError(null);
    try {
      const res = await fetch('/api/ai/daily-brief');
      const data = (await res.json().catch(() => null)) as {
        headline?: string;
        bullets?: string[];
        error?: string;
      } | null;
      if (!res.ok || !data) {
        setBriefError(data?.error || 'Could not load Daily Brief.');
        return;
      }
      setBrief({
        headline:
          data.headline || (todayKey ? `Brief for ${todayKey}` : 'Daily Brief'),
        bullets: Array.isArray(data.bullets) ? data.bullets : [],
      });
    } catch {
      setBriefError('Network error loading Daily Brief.');
    } finally {
      setBriefLoading(false);
    }
  }

  if (size === 'xs') {
    const nextEvent = upcomingEvents[0] ?? null;
    return (
      <Link
        href="/calendar"
        className="vine-box-sm flex h-full min-h-[92px] min-w-0 flex-col justify-between gap-1.5 rounded-3xl bg-surface p-2.5 shadow-xs transition hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
      >
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <span className="flex h-6 min-w-6 shrink-0 flex-col items-center justify-center rounded-lg bg-sage-soft px-1 text-[9px] font-bold leading-none text-sage-ink">
              <span>{weekdayShort}</span>
              <span className="text-[11px] font-extrabold">{dayNumber}</span>
            </span>
            <WidgetTitle as="span" className="text-xs font-bold text-ink">
              Calendar
            </WidgetTitle>
          </div>
          {dueCount > 0 && (
            <span className="shrink-0 rounded-full bg-blush-soft px-1.5 py-0.5 text-[10px] font-bold text-ink">
              {dueCount} due
            </span>
          )}
        </div>
        <p className="truncate text-[11px] font-medium text-ink-muted">
          {nextEvent
            ? `${formatEventTime(nextEvent)} · ${nextEvent.title}`
            : 'Clear today'}
        </p>
      </Link>
    );
  }

  if (size === 'sm') {
    const shown = upcomingEvents.slice(0, 3);
    const remaining = Math.max(0, upcomingEvents.length - shown.length);

    return (
      <Link
        href="/calendar"
        className={`vine-box-sm flex h-full min-w-0 flex-col justify-between gap-1.5 rounded-3xl bg-surface shadow-xs transition hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
          isBento ? 'min-h-[138px] p-2.5' : 'min-h-[172px] p-3.5'
        }`}
      >
        <div className="flex items-start justify-between gap-1.5">
          <div className="min-w-0 flex-1">
            <WidgetTitle
              as="p"
              className="text-[10px] font-bold uppercase tracking-wider text-sage-ink"
            >
              {weekdayLabel}
            </WidgetTitle>
            <p className="text-2xl font-bold leading-none tracking-tight text-ink">
              {dayNumber}
            </p>
          </div>
          {dueCount > 0 ? (
            <span className="shrink-0 rounded-full bg-blush-soft px-2 py-0.5 text-[10px] font-bold text-ink">
              {dueCount} due
            </span>
          ) : (
            <CalendarDays
              className="h-4 w-4 shrink-0 text-ink-muted"
              aria-hidden="true"
            />
          )}
        </div>

        {shown.length === 0 ? (
          <p className="text-[11px] font-medium text-ink-muted">
            {now ? 'Clear today' : '—'}
          </p>
        ) : (
          <ul className="flex flex-col gap-1">
            {shown.map((event) => (
              <li
                key={event.id}
                className="flex items-center gap-1.5 rounded-lg bg-canvas/80 px-1.5 py-1 text-[11px] leading-tight"
              >
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sage" />
                <span className="shrink-0 text-[10px] font-semibold text-ink-muted">
                  {now && isHappeningToday(event, now)
                    ? formatEventTime(event)
                    : now
                      ? formatDayTag(event, now)
                      : ''}
                </span>
                <span className="min-w-0 truncate font-semibold text-ink">
                  {event.title}
                </span>
              </li>
            ))}
            {remaining > 0 && (
              <li className="px-1 text-[10px] font-semibold text-ink-muted">
                +{remaining} more
              </li>
            )}
          </ul>
        )}
      </Link>
    );
  }

  if (size === 'tall') {
    const shown = upcomingEvents.slice(0, 6);
    return (
      <article className="vine-box-sm flex h-full min-h-[260px] min-w-0 flex-col gap-2 rounded-3xl bg-surface p-2.5 shadow-xs">
        <div className="flex items-center justify-between gap-1.5">
          <Link
            href="/calendar"
            className="flex min-w-0 flex-1 items-center gap-1.5 hover:opacity-80"
          >
            <span className="flex h-7 w-7 shrink-0 flex-col items-center justify-center rounded-xl bg-sage-soft text-[9px] font-bold leading-none text-sage-ink">
              <span>{weekdayShort}</span>
              <span className="text-[11px] font-extrabold">{dayNumber}</span>
            </span>
            <div className="min-w-0 flex-1">
              <WidgetTitle
                as="h3"
                className="text-sm font-bold leading-tight text-ink"
              >
                Today
              </WidgetTitle>
              {dueCount > 0 && (
                <p className="truncate text-[10px] font-semibold text-ink-muted">
                  {dueCount} due
                </p>
              )}
            </div>
          </Link>
          <Link
            href="/calendar"
            aria-label="Add or view calendar events"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sage-soft text-sage-ink transition hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        {shown.length === 0 ? (
          <div className="flex flex-1 items-center justify-center rounded-2xl border border-dashed border-border-subtle bg-canvas/70 px-2 py-4 text-center text-[11px] text-ink-muted">
            Clear next 5 days
          </div>
        ) : (
          <ul className="flex flex-1 flex-col divide-y divide-border-subtle/60">
            {shown.map((event) => (
              <li key={event.id} className="min-w-0 py-1.5">
                <Link
                  href="/calendar"
                  className="flex items-center justify-between gap-1.5 text-xs transition hover:opacity-80"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink">
                      {event.title}
                    </p>
                    <p className="truncate text-[10px] text-ink-muted">
                      {now ? formatDayTag(event, now) : ''} · {formatEventTime(event)}
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </article>
    );
  }

  const maxRows = size === 'lg' ? 8 : 4;
  const shown = upcomingEvents.slice(0, maxRows);

  return (
    <article
      className={`vine-box flex h-full min-w-0 flex-col rounded-3xl bg-surface shadow-xs ${
        isBento ? 'gap-2 p-3' : 'gap-3 p-4 sm:p-5'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span
            className={`flex shrink-0 flex-col items-center justify-center bg-sage-soft leading-none text-sage-ink ${
              isBento ? 'h-8 w-8 rounded-xl' : 'h-10 w-10 rounded-2xl'
            }`}
          >
            <span className="text-[9px] font-bold uppercase">
              {weekdayShort}
            </span>
            <span className="text-sm font-extrabold">{dayNumber}</span>
          </span>
          <div className="min-w-0 flex-1">
            <WidgetTitle
              as="h3"
              className={`font-bold text-ink ${
                isBento ? 'text-sm' : 'text-base'
              }`}
            >
              Calendar
            </WidgetTitle>
            <p className="truncate text-[11px] font-medium text-ink-muted">
              {!now
                ? '—'
                : todayCount === 0
                  ? 'Clear today'
                  : `${todayCount} today`}
              {dueCount > 0 ? ` · ${dueCount} due` : ''}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleLoadBrief()}
            disabled={briefLoading}
            className="inline-flex h-7 items-center gap-1 rounded-full border border-border-subtle bg-canvas px-2.5 text-[11px] font-semibold text-ink transition hover:bg-sage-soft hover:text-sage-ink disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            {briefLoading ? (
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-3 w-3" aria-hidden="true" />
            )}
            Daily Brief
          </button>
          <Link
            href="/calendar"
            className="inline-flex items-center gap-1 rounded-full bg-sage-soft px-2.5 py-1 text-xs font-semibold text-sage-ink transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            Open
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {briefError && (
        <div
          role="alert"
          className="rounded-xl border border-blush/50 bg-blush-soft px-2.5 py-1.5 text-[11px] font-medium text-ink"
        >
          {briefError}
        </div>
      )}

      {brief && (
        <div className="rounded-2xl border border-sage/30 bg-sage-soft/55 px-3 py-2 text-xs text-ink">
          <div className="flex items-start justify-between gap-2">
            <p className="font-semibold">{brief.headline}</p>
            <button
              type="button"
              onClick={() => setBrief(null)}
              aria-label="Dismiss Daily Brief"
              className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-surface hover:text-ink"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
          {brief.bullets.length > 0 && (
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-ink-muted">
              {brief.bullets.map((bullet, idx) => (
                <li key={idx}>{bullet}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {shown.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border-subtle bg-canvas/70 px-3 py-3 text-center text-xs text-ink-muted">
          No events scheduled in the next 5 days.
        </p>
      ) : (
        <ul className="flex flex-col gap-1">
          {shown.map((event) => (
            <li key={event.id}>
              <Link
                href="/calendar"
                className={`flex items-center justify-between gap-2 rounded-2xl bg-canvas/75 text-xs transition hover:bg-surface-muted ${
                  isBento ? 'px-2.5 py-1.5' : 'px-3 py-2'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-ink">
                    {event.title}
                  </p>
                  {size === 'lg' && event.location && (
                    <p className="mt-0.5 flex items-center gap-1 truncate text-[10px] text-ink-muted">
                      <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">{event.location}</span>
                    </p>
                  )}
                </div>
                <span className="shrink-0 rounded-full bg-surface px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
                  {now ? formatDayTag(event, now) : ''} · {formatEventTime(event)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
});
