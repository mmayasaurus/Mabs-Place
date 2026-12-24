'use client';

import { memo, useMemo } from 'react';
import Link from 'next/link';
import {
  CalendarDays,
  ListChecks,
  Sparkles,
  Utensils,
} from '@/components/icons';
import { WidgetTitle } from '@/components/home/widget-title';
import { getLocalDateKey } from '@/lib/date';
import { formatShortTimestamp } from '@/lib/home/client-utils';
import type {
  CalendarEventRow,
  HomeWidgetSize,
  ListItemRow,
  ListRow,
  MabelCareLogRow,
  MabelCareScheduleRow,
} from '@/lib/types/domain';

export interface TodayRollupWidgetProps {
  lists: ListRow[];
  items: ListItemRow[];
  calendarEvents: CalendarEventRow[];
  careLogs: MabelCareLogRow[];
  careSchedules?: MabelCareScheduleRow[];
  profilesById: Record<string, string>;
  size?: HomeWidgetSize;
}

const DEFAULT_INTERVALS: Record<'fed' | 'litter', number> = {
  fed: 12,
  litter: 24,
};

function formatDurationShort(ms: number): string {
  const totalMinutes = Math.max(1, Math.round(Math.abs(ms) / 60_000));
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const hours = Math.round(totalMinutes / 60);
  if (hours < 48) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

export function getMabelDueSummary(
  careType: 'fed' | 'litter',
  latestLog: MabelCareLogRow | undefined,
  intervalHours: number,
  profilesById: Record<string, string>,
  nowMs: number = Date.now()
): { label: string; isDue: boolean } {
  const actionLabel = careType === 'fed' ? 'Fed' : 'Litter';
  if (!latestLog) {
    return { label: `${actionLabel}: not logged yet`, isDue: true };
  }
  const loggedMs = Date.parse(latestLog.logged_at);
  if (!Number.isFinite(loggedMs)) {
    return { label: `${actionLabel}: logged`, isDue: false };
  }
  const actor = latestLog.logged_by
    ? profilesById[latestLog.logged_by] || 'Household'
    : 'Household';
  const elapsedMs = Math.max(0, nowMs - loggedMs);
  const dueAtMs = loggedMs + Math.max(1, intervalHours) * 3_600_000;
  const remainingMs = dueAtMs - nowMs;
  const ago = formatDurationShort(elapsedMs);
  if (remainingMs <= 0) {
    return { label: `${actionLabel} by ${actor} · ${ago} ago · Due now`, isDue: true };
  }
  return {
    label: `${actionLabel} by ${actor} · ${ago} ago · due in ${formatDurationShort(remainingMs)}`,
    isDue: false,
  };
}

export const TodayRollupWidget = memo(function TodayRollupWidget({
  lists,
  items,
  calendarEvents,
  careLogs,
  careSchedules,
  profilesById,
  size = 'md',
}: TodayRollupWidgetProps) {
  const nowMs = Date.now();
  const todayKey = getLocalDateKey(new Date(nowMs));

  const listById = useMemo(
    () => new Map(lists.map((l) => [l.id, l])),
    [lists]
  );

  const dueItems = useMemo(() => {
    return items
      .filter(
        (item) =>
          !item.is_checked &&
          typeof item.due_date === 'string' &&
          item.due_date.length > 0 &&
          item.due_date <= todayKey
      )
      .sort((a, b) => (a.due_date ?? '').localeCompare(b.due_date ?? ''));
  }, [items, todayKey]);

  const nextEvent = useMemo(() => {
    const active = calendarEvents
      .filter((ev) => !ev.cancelled && Date.parse(ev.end_at) >= nowMs)
      .sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at));
    return active[0] ?? null;
  }, [calendarEvents, nowMs]);

  const mabelSummary = useMemo(() => {
    const intervals: Record<'fed' | 'litter', number> = { ...DEFAULT_INTERVALS };
    for (const row of careSchedules ?? []) {
      if (row.care_type === 'fed' || row.care_type === 'litter') {
        intervals[row.care_type] = row.interval_hours;
      }
    }
    const sorted = [...careLogs].sort(
      (a, b) => Date.parse(b.logged_at) - Date.parse(a.logged_at)
    );
    const latestFed = sorted.find((log) => log.care_type === 'fed');
    const latestLitter = sorted.find((log) => log.care_type === 'litter');
    return {
      fed: getMabelDueSummary('fed', latestFed, intervals.fed, profilesById, nowMs),
      litter: getMabelDueSummary(
        'litter',
        latestLitter,
        intervals.litter,
        profilesById,
        nowMs
      ),
    };
  }, [careLogs, careSchedules, profilesById, nowMs]);

  if (size === 'xs') {
    return (
      <section
        aria-labelledby="today-rollup-heading"
        className="vine-box-sm flex h-full min-h-[92px] min-w-0 flex-col justify-between rounded-3xl bg-surface p-2.5 shadow-xs"
      >
        <WidgetTitle
          as="h2"
          id="today-rollup-heading"
          className="text-xs font-bold tracking-tight text-ink"
        >
          Today
        </WidgetTitle>
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-lg font-bold tabular-nums text-ink">
            {dueItems.length}
          </span>
          <span className="truncate text-[10px] font-semibold text-ink-muted">
            {dueItems.length === 1 ? 'due item' : 'due items'}
          </span>
        </div>
      </section>
    );
  }

  const maxItems = size === 'lg' ? 5 : size === 'tall' ? 4 : 2;
  const visibleDue = dueItems.slice(0, maxItems);

  return (
    <section
      aria-labelledby="today-rollup-heading"
      className="vine-box flex h-full min-w-0 flex-col gap-2.5 rounded-3xl bg-surface p-3 shadow-xs sm:p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <WidgetTitle
          as="h2"
          id="today-rollup-heading"
          className="text-sm font-bold tracking-tight text-ink sm:text-base"
        >
          Today &amp; Waiting
        </WidgetTitle>
        <span className="shrink-0 rounded-full bg-sage-soft px-2 py-0.5 text-[10px] font-bold text-sage-ink">
          {dueItems.length} due
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Link
          href="/calendar"
          className="flex min-w-0 items-start gap-2 rounded-2xl border border-border-subtle bg-canvas px-3 py-2 text-left transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
        >
          <CalendarDays
            className="mt-0.5 h-4 w-4 shrink-0 text-sage-ink"
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-wide text-ink-muted">
              Next Event
            </p>
            <p className="truncate text-xs font-semibold text-ink">
              {nextEvent ? nextEvent.title : 'Nothing scheduled'}
            </p>
            {nextEvent && (
              <p
                suppressHydrationWarning
                className="truncate text-[10px] text-ink-muted"
              >
                {formatShortTimestamp(nextEvent.start_at)}
              </p>
            )}
          </div>
        </Link>

        <div className="flex min-w-0 flex-col gap-1 rounded-2xl border border-border-subtle bg-canvas px-3 py-2">
          <p className="text-[10px] font-bold uppercase tracking-wide text-ink-muted">
            Mabel
          </p>
          <p
            suppressHydrationWarning
            className={`flex items-center gap-1.5 truncate text-[11px] font-medium ${
              mabelSummary.fed.isDue
                ? 'rounded-md bg-blush-soft/75 px-1.5 py-0.5 font-semibold text-ink'
                : 'text-ink'
            }`}
          >
            <Utensils className="h-3 w-3 shrink-0 text-sage-ink" aria-hidden="true" />
            <span className="truncate">{mabelSummary.fed.label}</span>
          </p>
          <p
            suppressHydrationWarning
            className={`flex items-center gap-1.5 truncate text-[11px] font-medium ${
              mabelSummary.litter.isDue
                ? 'rounded-md bg-blush-soft/75 px-1.5 py-0.5 font-semibold text-ink'
                : 'text-ink'
            }`}
          >
            <Sparkles className="h-3 w-3 shrink-0 text-olive" aria-hidden="true" />
            <span className="truncate">{mabelSummary.litter.label}</span>
          </p>
        </div>
      </div>

      {visibleDue.length > 0 ? (
        <ul className="flex flex-col divide-y divide-border-subtle/60 border-t border-border-subtle/60 pt-1">
          {visibleDue.map((item) => {
            const listName = listById.get(item.list_id)?.name ?? 'List';
            const isOverdue = Boolean(item.due_date && item.due_date < todayKey);
            return (
              <li key={item.id}>
                <Link
                  href={`/lists/${item.list_id}`}
                  className="flex min-h-9 items-center justify-between gap-2 py-1.5 text-xs transition hover:text-sage-ink"
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <ListChecks
                      className="h-3.5 w-3.5 shrink-0 text-sage-ink"
                      aria-hidden="true"
                    />
                    <span className="truncate font-semibold text-ink">
                      {item.title}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      isOverdue
                        ? 'bg-blush-soft text-ink'
                        : 'bg-surface-muted text-ink-muted'
                    }`}
                  >
                    {listName}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-2xl border border-dashed border-border-subtle bg-canvas/70 px-3 py-2 text-center text-xs text-ink-muted">
          No overdue or due-today list items
        </p>
      )}
    </section>
  );
});
