'use client';

import { memo, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { NotebookPen, Pill, Sparkles, Utensils } from '@/components/icons';
import { WidgetTitle } from '@/components/home/widget-title';
import { useLayoutStyle } from '@/components/layout/authenticated-shell';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';
import {
  useHomeRealtimeTable,
  type HomeRealtimePayload,
} from '@/components/home/home-realtime-context';
import { useToast } from '@/components/ui/toast-provider';
import {
  createClientUuid,
  formatShortTimestamp,
  reconcileQueuedEntity,
  tryCreateBrowserSupabaseClient,
} from '@/lib/home/client-utils';
import {
  computeSafeClientUpdatedAt,
  enqueueMutation,
  getPendingMutations,
  mergeByUpdatedAt,
  readCache,
  writeCache,
} from '@/lib/offline/sync-engine';
import { getMabelDueSummary } from '@/components/home/today-rollup-widget';
import type {
  HomeWidgetSize,
  MabelCareLogRow,
  MabelCareScheduleRow,
  MabelCareType,
} from '@/lib/types/domain';

export interface MabelCareWidgetProps {
  initialLogs: MabelCareLogRow[];
  initialSchedules?: MabelCareScheduleRow[];
  currentUserId: string;
  currentUserName: string;
  profilesById: Record<string, string>;
  serverLoaded?: boolean;
  onMutationQueued?: () => void | Promise<void>;
  size?: HomeWidgetSize;
}

const DEFAULT_SCHEDULES: MabelCareScheduleRow[] = [
  {
    care_type: 'fed',
    interval_hours: 12,
    label: 'Feeding',
    updated_by: null,
    updated_at: '',
  },
  {
    care_type: 'litter',
    interval_hours: 24,
    label: 'Litter box',
    updated_by: null,
    updated_at: '',
  },
];

const CARE_ACTIONS = [
  {
    type: 'fed' as const,
    label: 'Fed',
    Icon: Utensils,
    buttonClass:
      'border-sage/35 bg-sage-soft text-sage-ink hover:bg-sage-soft/80',
  },
  {
    type: 'litter' as const,
    label: 'Litter',
    Icon: Sparkles,
    buttonClass:
      'border-olive/40 bg-olive/15 text-ink hover:bg-olive/25 dark:bg-olive/20',
  },
] as const;

const CARE_META: Record<MabelCareType, { label: string; Icon: typeof Utensils }> =
  {
    fed: { label: 'Fed', Icon: Utensils },
    litter: { label: 'Litter', Icon: Sparkles },
    meds: { label: 'Meds', Icon: Pill },
    note: { label: 'Care note', Icon: NotebookPen },
  };

function sortLogs(logs: MabelCareLogRow[]): MabelCareLogRow[] {
  return [...logs].sort(
    (a, b) => Date.parse(b.logged_at) - Date.parse(a.logged_at)
  );
}

export const MabelCareWidget = memo(function MabelCareWidget({
  initialLogs,
  initialSchedules,
  currentUserId,
  currentUserName,
  profilesById,
  serverLoaded = true,
  onMutationQueued,
  size = 'md',
}: MabelCareWidgetProps) {
  const { showToast } = useToast();
  const [logs, setLogs] = useState<MabelCareLogRow[]>(() =>
    sortLogs(initialLogs)
  );
  const [schedules, setSchedules] = useState<MabelCareScheduleRow[]>(
    () =>
      initialSchedules && initialSchedules.length > 0
        ? initialSchedules
        : DEFAULT_SCHEDULES
  );
  const [savingSchedule, setSavingSchedule] = useState<string | null>(null);
  const logsRef = useRef<MabelCareLogRow[]>(logs);
  logsRef.current = logs;
  const mutatedRef = useRef(false);
  const [noteInput, setNoteInput] = useState('');
  const [justLogged, setJustLogged] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  const scheduleMap = useMemo(() => {
    const map: Record<'fed' | 'litter', number> = { fed: 12, litter: 24 };
    for (const row of schedules) {
      if (row.care_type === 'fed' || row.care_type === 'litter') {
        map[row.care_type] = Math.max(1, row.interval_hours);
      }
    }
    return map;
  }, [schedules]);

  const sortedLogs = useMemo(() => sortLogs(logs), [logs]);

  const latestByType = useMemo(() => {
    const map: Partial<Record<MabelCareType, MabelCareLogRow>> = {};
    for (const log of sortedLogs) {
      if (!map[log.care_type]) {
        map[log.care_type] = log;
      }
    }
    return map;
  }, [sortedLogs]);

  useEffect(() => {
    let active = true;

    Promise.all([
      readCache<MabelCareLogRow>('mabel_care_logs'),
      getPendingMutations(),
    ])
      .then(([cached, pending]) => {
        if (!active || mutatedRef.current) return;
        const base = serverLoaded ? logsRef.current : cached;
        const reconciled = sortLogs(
          reconcileQueuedEntity(base, cached, pending, 'mabel_care_logs')
        );
        logsRef.current = reconciled;
        setLogs(reconciled);
        void writeCache('mabel_care_logs', reconciled).catch(() => {});
      })
      .catch(() => {});

    if (!serverLoaded) {
      const supabase = tryCreateBrowserSupabaseClient();
      if (supabase) {
        void (async () => {
          try {
            const { data, error } = await supabase
              .from('mabel_care_logs')
              .select('*')
              .order('logged_at', { ascending: false })
              .limit(20);
            if (!active || mutatedRef.current || error || !Array.isArray(data)) {
              return;
            }
            const fetched = sortLogs(data as MabelCareLogRow[]);
            logsRef.current = fetched;
            setLogs(fetched);
            void writeCache('mabel_care_logs', fetched).catch(() => {});
          } catch {
            // Ignore transient offline error.
          }
        })();
      }
    }

    return () => {
      active = false;
    };
  }, [serverLoaded]);

  const hasInitialSchedules = Boolean(
    initialSchedules && initialSchedules.length > 0
  );

  useEffect(() => {
    if (hasInitialSchedules) return;
    let active = true;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;

    void (async () => {
      try {
        const { data, error } = await supabase
          .from('mabel_care_schedules')
          .select('*');
        if (!active || error || !Array.isArray(data) || data.length === 0) {
          return;
        }
        setSchedules(data as MabelCareScheduleRow[]);
      } catch {
        // Keep defaults offline.
      }
    })();

    return () => {
      active = false;
    };
  }, [hasInitialSchedules]);

  const handleRealtimeSchedule = (payload: HomeRealtimePayload) => {
    const incoming = payload.new as MabelCareScheduleRow | undefined;
    if (!incoming?.care_type) return;
    if (incoming.care_type !== 'fed' && incoming.care_type !== 'litter') {
      return;
    }
    setSchedules((prev) => {
      const exists = prev.some((r) => r.care_type === incoming.care_type);
      if (!exists) return [...prev, incoming];
      return prev.map((r) =>
        r.care_type === incoming.care_type ? incoming : r
      );
    });
  };

  const isScheduleMultiplexed = useHomeRealtimeTable(
    'mabel_care_schedules',
    handleRealtimeSchedule
  );

  useEffect(() => {
    if (isScheduleMultiplexed) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel('home:mabel_care_schedules')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'mabel_care_schedules' },
        (payload) => handleRealtimeSchedule(payload as HomeRealtimePayload)
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [isScheduleMultiplexed]);

  async function updateScheduleInterval(
    careType: 'fed' | 'litter',
    intervalHours: number
  ) {
    const safeHours = Math.max(1, Math.min(168, Math.round(intervalHours)));
    setSavingSchedule(careType);
    const prevSchedules = schedules;
    const nowIso = new Date().toISOString();
    setSchedules((prev) =>
      prev.map((row) =>
        row.care_type === careType
          ? {
              ...row,
              interval_hours: safeHours,
              updated_by: currentUserId || null,
              updated_at: nowIso,
            }
          : row
      )
    );
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setSavingSchedule(null);
      return;
    }
    try {
      const { error } = await supabase
        .from('mabel_care_schedules')
        .update({
          interval_hours: safeHours,
          updated_by: currentUserId || null,
          updated_at: nowIso,
        })
        .eq('care_type', careType);
      if (error) {
        setSchedules(prevSchedules);
      }
    } catch {
      setSchedules(prevSchedules);
    } finally {
      setSavingSchedule(null);
    }
  }

  const handleRealtimeCareLog = (payload: HomeRealtimePayload) => {
    mutatedRef.current = true;
    const prev = logsRef.current;
    let next: MabelCareLogRow[];
    if (payload.eventType === 'DELETE') {
      const deletedId = (payload.old as { id?: string } | null)?.id;
      if (!deletedId) return;
      next = prev.filter((entry) => entry.id !== deletedId);
    } else {
      const incoming = payload.new as MabelCareLogRow;
      if (!incoming?.id) return;
      next = sortLogs(mergeByUpdatedAt(prev, [incoming]));
    }
    logsRef.current = next;
    setLogs(next);
    void writeCache('mabel_care_logs', next).catch(() => {});
  };

  const isMultiplexed = useHomeRealtimeTable(
    'mabel_care_logs',
    handleRealtimeCareLog
  );

  useEffect(() => {
    if (isMultiplexed) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel('home:mabel_care_logs')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'mabel_care_logs' },
        (payload) => handleRealtimeCareLog(payload as HomeRealtimePayload)
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [isMultiplexed]);

  function resolveLoggerName(loggedBy: string | null): string {
    if (!loggedBy) return 'Household';
    if (profilesById[loggedBy]) return profilesById[loggedBy];
    if (loggedBy === currentUserId) return currentUserName || 'Household';
    return 'Household';
  }

  async function undoCareEvent(recordId: string) {
    mutatedRef.current = true;
    const previous = logsRef.current;
    const removed = previous.find((entry) => entry.id === recordId);
    if (!removed) return;

    const nextLogs = previous.filter((entry) => entry.id !== recordId);
    logsRef.current = nextLogs;
    setLogs(nextLogs);
    void writeCache('mabel_care_logs', nextLogs).catch(() => {});

    try {
      await enqueueMutation({
        id: createClientUuid(),
        entity: 'mabel_care_logs',
        op: 'delete',
        recordId,
        payload: { id: recordId },
        clientUpdatedAt: computeSafeClientUpdatedAt(removed.updated_at),
      });
    } catch {
      const restored = sortLogs([removed, ...logsRef.current]);
      logsRef.current = restored;
      setLogs(restored);
      void writeCache('mabel_care_logs', restored).catch(() => {});
      setStatusError("Couldn't undo that check-in right now.");
      return;
    }

    try {
      await onMutationQueued?.();
    } catch {
      // Delete mutation stays safely queued for the next sync retry.
    }
  }

  async function logCareEvent(careType: MabelCareType, note: string | null) {
    mutatedRef.current = true;
    setStatusError(null);
    const nowIso = computeSafeClientUpdatedAt(logsRef.current[0]?.updated_at);
    const recordId = createClientUuid();
    const newLog: MabelCareLogRow = {
      id: recordId,
      care_type: careType,
      note,
      logged_by: currentUserId || null,
      logged_at: nowIso,
      created_at: nowIso,
      updated_at: nowIso,
    };

    const nextLogs = sortLogs([newLog, ...logsRef.current]);
    logsRef.current = nextLogs;
    setLogs(nextLogs);
    setJustLogged(careType);

    try {
      await enqueueMutation({
        id: createClientUuid(),
        entity: 'mabel_care_logs',
        op: 'upsert',
        recordId,
        payload: { ...newLog },
        clientUpdatedAt: nowIso,
      });
    } catch {
      const rolledBack = logsRef.current.filter((entry) => entry.id !== recordId);
      logsRef.current = rolledBack;
      setLogs(rolledBack);
      setJustLogged((prev) => (prev === careType ? null : prev));
      void writeCache('mabel_care_logs', rolledBack).catch(() => {});
      setStatusError(
        "Couldn't save that check-in on this device. Please try again."
      );
      return;
    }

    void writeCache('mabel_care_logs', logsRef.current).catch(() => {});
    const label = (CARE_META[careType] ?? CARE_META.note).label;
    showToast({
      message: `Logged ${label} for Mabel`,
      tone: 'success',
      action: {
        label: 'Undo',
        onClick: () => void undoCareEvent(recordId),
      },
    });
    try {
      await onMutationQueued?.();
    } catch {
      // Mutation stays safely queued for the next sync retry.
    }
  }

  async function handleNoteSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = noteInput.trim();
    if (!trimmed) return;
    setNoteInput('');
    await logCareEvent('note', trimmed);
  }

  const { layoutStyle } = useLayoutStyle();
  const isBento = layoutStyle === 'bento';
  const recentLogs = sortedLogs.slice(0, size === 'lg' ? 8 : 3);

  if (size === 'xs') {
    return (
      <section
        aria-labelledby="mabel-care-heading"
        className="vine-box-sm flex h-full min-h-[92px] min-w-0 flex-col justify-between rounded-3xl bg-surface p-2 shadow-xs"
      >
        <div className="flex min-w-0 items-center justify-between gap-1">
          <WidgetTitle
            as="h2"
            id="mabel-care-heading"
            className="text-xs font-bold tracking-tight text-ink"
          >
            Mabel
          </WidgetTitle>
          <MabelIllustration
            mood={justLogged === 'fed' ? 'celebrating' : 'loaf'}
            size={22}
            className="shrink-0"
            label="Mabel care companion"
          />
        </div>

        <div className="mt-1 grid grid-cols-2 gap-1">
          {CARE_ACTIONS.map(({ type, label, Icon, buttonClass }) => (
            <button
              key={type}
              type="button"
              onClick={() => void logCareEvent(type, null)}
              className={`flex min-h-9 items-center justify-center gap-1 rounded-xl border px-1.5 text-[11px] font-bold transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${buttonClass}`}
            >
              <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </div>
      </section>
    );
  }

  if (size === 'sm') {
    return (
      <section
        aria-labelledby="mabel-care-heading"
        className={`vine-box-sm flex h-full min-w-0 flex-col justify-between rounded-3xl bg-surface shadow-xs ${
          isBento ? 'min-h-[138px] p-2.5' : 'min-h-[172px] p-3.5'
        }`}
      >
        <div className="flex min-w-0 items-center justify-between gap-1.5">
          <WidgetTitle
            as="h2"
            id="mabel-care-heading"
            className="text-sm font-bold tracking-tight text-ink"
          >
            Mabel Care
          </WidgetTitle>
          <MabelIllustration
            mood={justLogged === 'fed' ? 'celebrating' : 'loaf'}
            size={isBento ? 28 : 36}
            className="shrink-0"
            label="Mabel care companion"
          />
        </div>

        <div className={isBento ? 'mt-1.5 grid grid-cols-2 gap-1.5' : 'mt-2 grid grid-cols-2 gap-1.5'}>
          {CARE_ACTIONS.map(({ type, label, Icon, buttonClass }) => {
            const latest = latestByType[type];
            return (
              <div key={type} className="flex min-w-0 flex-col items-stretch">
                <button
                  type="button"
                  onClick={() => void logCareEvent(type, null)}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-2xl border px-1.5 text-xs font-bold transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                    isBento ? 'min-h-11 py-1.5' : 'min-h-12 py-2'
                  } ${buttonClass}`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </button>
                <p
                  suppressHydrationWarning
                  className="mt-0.5 truncate text-center text-[9px] text-ink-muted"
                >
                  {latest ? formatShortTimestamp(latest.logged_at) : '—'}
                </p>
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  if (size === 'tall') {
    const tallLogs = sortedLogs.slice(0, 4);
    return (
      <section
        aria-labelledby="mabel-care-heading"
        className="vine-box-sm flex h-full min-h-[260px] min-w-0 flex-col rounded-3xl bg-surface p-2.5 shadow-xs"
      >
        <div className="flex min-w-0 items-center justify-between gap-1.5">
          <WidgetTitle
            as="h2"
            id="mabel-care-heading"
            className="text-sm font-bold tracking-tight text-ink"
          >
            Mabel Care
          </WidgetTitle>
          <MabelIllustration
            mood={justLogged === 'fed' ? 'celebrating' : 'loaf'}
            size={30}
            className="shrink-0"
            label="Mabel care companion"
          />
        </div>

        <div className="mt-2 flex flex-col gap-1.5">
          {CARE_ACTIONS.map(({ type, label, Icon, buttonClass }) => {
            const latest = latestByType[type];
            return (
              <button
                key={type}
                type="button"
                onClick={() => void logCareEvent(type, null)}
                className={`flex min-h-10 w-full items-center justify-between gap-1.5 rounded-2xl border px-2.5 py-1.5 text-xs font-bold transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${buttonClass}`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </span>
                <span
                  suppressHydrationWarning
                  className="truncate text-[10px] font-medium opacity-80"
                >
                  {latest ? formatShortTimestamp(latest.logged_at) : '—'}
                </span>
              </button>
            );
          })}
        </div>

        {tallLogs.length > 0 ? (
          <ul
            aria-label="Recent Mabel care logs"
            className="mt-2 flex flex-1 flex-col divide-y divide-border-subtle/60 border-t border-border-subtle/60 pt-1"
          >
            {tallLogs.map((log) => {
              const meta = CARE_META[log.care_type] ?? CARE_META.note;
              const Icon = meta.Icon;
              return (
                <li
                  key={log.id}
                  className="flex items-start justify-between gap-1.5 py-1.5 text-[11px]"
                >
                  <div className="flex min-w-0 items-start gap-1.5">
                    <Icon
                      className="mt-0.5 h-3 w-3 shrink-0 text-sage-ink"
                      aria-hidden="true"
                    />
                    <span className="truncate font-semibold text-ink">
                      {log.note || meta.label}
                    </span>
                  </div>
                  <span
                    suppressHydrationWarning
                    className="shrink-0 whitespace-nowrap text-[10px] text-ink-muted"
                  >
                    {formatShortTimestamp(log.logged_at)}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="mt-2 flex flex-1 items-center justify-center rounded-2xl border border-dashed border-border-subtle bg-canvas/70 px-2 py-3 text-center text-[11px] text-ink-muted">
            No logs yet
          </div>
        )}
      </section>
    );
  }

  return (
    <section
      aria-labelledby="mabel-care-heading"
      className={`vine-box flex h-full min-w-0 flex-col rounded-3xl bg-surface shadow-xs ${
        isBento ? 'p-3' : 'p-4 sm:p-5'
      }`}
    >
      <div className="flex items-center justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          <WidgetTitle
            as="h2"
            id="mabel-care-heading"
            className={`font-bold tracking-tight text-ink ${
              isBento ? 'text-sm' : 'text-lg'
            }`}
          >
            Mabel Care
          </WidgetTitle>
          {!isBento && (
            <p className="text-xs text-ink-muted">
              One-tap check-ins — works offline too
            </p>
          )}
        </div>
        <MabelIllustration
          mood={justLogged === 'fed' ? 'celebrating' : 'loaf'}
          size={isBento ? 32 : 52}
          className="shrink-0"
          label="Mabel care companion"
        />
      </div>

      {statusError && (
        <div
          role="alert"
          className="mt-2.5 rounded-2xl border border-blush/50 bg-blush-soft px-3 py-2 text-xs font-medium text-ink"
        >
          {statusError}
        </div>
      )}

      <div className={`grid grid-cols-2 ${isBento ? 'mt-2.5 gap-2' : 'mt-4 gap-2.5'}`}>
        {CARE_ACTIONS.map(({ type, label, Icon, buttonClass }) => {
          const latest = latestByType[type];
          const descId = `mabel-care-last-${type}`;
          const dueSummary = getMabelDueSummary(
            type,
            latest,
            scheduleMap[type],
            profilesById
          );
          const latestText = latest
            ? `${dueSummary.label}`
            : 'Not logged yet';

          return (
            <div key={type} className="flex flex-col items-stretch">
              <button
                type="button"
                aria-describedby={descId}
                onClick={() => void logCareEvent(type, null)}
                className={`flex flex-col items-center justify-center rounded-2xl border px-2 font-bold transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                  isBento
                    ? 'min-h-11 gap-0.5 py-1.5 text-xs'
                    : 'min-h-14 gap-1 py-2.5 text-sm'
                } ${buttonClass}`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </button>
              <p
                id={descId}
                suppressHydrationWarning
                className={`mt-1.5 min-h-[2rem] text-center text-[11px] leading-tight ${
                  dueSummary.isDue ? 'font-semibold text-ink' : 'text-ink-muted'
                }`}
              >
                {latestText}
              </p>
              <label className="mt-1 flex items-center justify-center gap-1 text-[10px] text-ink-muted">
                <span>Every</span>
                <input
                  type="number"
                  min={1}
                  max={168}
                  value={scheduleMap[type]}
                  disabled={savingSchedule === type}
                  aria-label={`${label} interval hours`}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value);
                    if (Number.isFinite(nextVal) && nextVal >= 1) {
                      void updateScheduleInterval(type, nextVal);
                    }
                  }}
                  className="w-11 rounded-lg border border-border-control bg-canvas px-1.5 py-0.5 text-center text-[10px] font-semibold text-ink tabular-nums"
                />
                <span>h</span>
              </label>
            </div>
          );
        })}
      </div>

      <form onSubmit={handleNoteSubmit} className="mt-3 flex gap-2">
        <label htmlFor="mabel-care-note" className="sr-only">
          Quick care or vet note for Mabel
        </label>
        <input
          id="mabel-care-note"
          type="text"
          value={noteInput}
          onChange={(event) => setNoteInput(event.target.value)}
          placeholder="Quick vet or care note…"
          className="min-w-0 flex-1 rounded-full border border-border-control bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
        />
        <button
          type="submit"
          className="inline-flex min-h-10 shrink-0 items-center rounded-full bg-sage-ink px-4 py-2 text-xs font-semibold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas dark:hover:bg-sage-ink"
        >
          Log note
        </button>
      </form>

      {recentLogs.length > 0 && (
        <ul
          aria-label="Recent Mabel care logs"
          className="mt-4 flex flex-col divide-y divide-border-subtle/70 border-t border-border-subtle/70 pt-1"
        >
          {recentLogs.map((log) => {
            const meta = CARE_META[log.care_type] ?? CARE_META.note;
            const Icon = meta.Icon;
            return (
              <li
                key={log.id}
                className="flex items-start justify-between gap-2 py-2 text-xs"
              >
                <div className="flex min-w-0 items-start gap-2">
                  <Icon
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sage-ink"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <span className="font-semibold text-ink">{meta.label}</span>
                    {log.note ? (
                      <p className="mt-0.5 break-words text-ink-muted">
                        {log.note}
                      </p>
                    ) : null}
                  </div>
                </div>
                <span
                  suppressHydrationWarning
                  className="shrink-0 whitespace-nowrap text-[11px] text-ink-muted"
                >
                  {resolveLoggerName(log.logged_by)} ·{' '}
                  {formatShortTimestamp(log.logged_at)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
});
