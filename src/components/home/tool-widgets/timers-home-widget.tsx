'use client';

import { memo, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Pause,
  Play,
  RotateCcw,
  Timer,
  Trash2,
} from '@/components/icons';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import {
  useHomeRealtimeTable,
  type HomeRealtimePayload,
} from '@/components/home/home-realtime-context';
import { WidgetTitle } from '@/components/home/widget-title';
import { useLayoutStyle } from '@/components/layout/authenticated-shell';
import type { HomeWidgetSize, SharedTimerRow } from '@/lib/types/domain';

const PRESETS = [
  { label: 'Oven 20m', short: 'Oven', preset: 'oven', seconds: 20 * 60 },
  { label: 'Washer 45m', short: 'Washer', preset: 'washer', seconds: 45 * 60 },
  { label: 'Dryer 55m', short: 'Dryer', preset: 'dryer', seconds: 55 * 60 },
  { label: 'Tea 4m', short: 'Tea', preset: 'tea', seconds: 4 * 60 },
  { label: 'Dye 30m', short: 'Dye', preset: 'dye', seconds: 30 * 60 },
] as const;

function formatClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}

function getLiveRemaining(timer: SharedTimerRow, nowMs: number): number {
  if (timer.status === 'running' && timer.ends_at) {
    return Math.max(0, Math.ceil((Date.parse(timer.ends_at) - nowMs) / 1000));
  }
  return Math.max(0, timer.remaining_seconds);
}

export interface TimersHomeWidgetProps {
  size: HomeWidgetSize;
  currentUserId: string;
  initialTimers: SharedTimerRow[];
  serverLoaded?: boolean;
}

export const TimersHomeWidget = memo(function TimersHomeWidget({
  size,
  currentUserId,
  initialTimers,
  serverLoaded = true,
}: TimersHomeWidgetProps) {
  const { layoutStyle } = useLayoutStyle();
  const isBento = layoutStyle === 'bento';
  const [timers, setTimers] = useState<SharedTimerRow[]>(initialTimers);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [customLabel, setCustomLabel] = useState('');
  const [customMins, setCustomMins] = useState('10');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<SharedTimerRow | null>(null);
  const completedIdsRef = useRef<Set<string>>(new Set());

  const hasRunningTimers = timers.some((t) => t.status === 'running');

  useEffect(() => {
    setNowMs(Date.now());
  }, []);

  useEffect(() => {
    if (serverLoaded) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    let cancelled = false;
    void (async () => {
      try {
        const { data, error } = await supabase
          .from('shared_timers')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(10);
        if (!cancelled && !error && Array.isArray(data)) {
          setTimers(data as SharedTimerRow[]);
        }
      } catch {
        // Ignore transient offline error.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [serverLoaded]);

  useEffect(() => {
    if (!hasRunningTimers) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [hasRunningTimers]);

  // Atomically mark timers reaching 00:00 as completed once.
  useEffect(() => {
    if (nowMs === null) return;
    const supabase = tryCreateBrowserSupabaseClient();
    for (const timer of timers) {
      if (timer.status !== 'running') continue;
      if (getLiveRemaining(timer, nowMs) === 0 && !completedIdsRef.current.has(timer.id)) {
        completedIdsRef.current.add(timer.id);
        if (supabase) {
          void supabase
            .from('shared_timers')
            .update({ status: 'completed', remaining_seconds: 0, ends_at: null })
            .eq('id', timer.id)
            .eq('status', 'running')
            .then(({ error }) => {
              if (error) {
                setErrorMsg("Couldn't sync completed timer.");
              }
            });
        }
        setTimers((prev) =>
          prev.map((t) =>
            t.id === timer.id
              ? { ...t, status: 'completed', remaining_seconds: 0, ends_at: null }
              : t
          )
        );
      }
    }
  }, [timers, nowMs]);

  const handleRealtimeTimer = (payload: HomeRealtimePayload) => {
    if (payload.eventType === 'INSERT') {
      const row = payload.new as SharedTimerRow;
      setTimers((prev) =>
        prev.some((t) => t.id === row.id) ? prev : [row, ...prev]
      );
    } else if (payload.eventType === 'UPDATE') {
      const row = payload.new as SharedTimerRow;
      setTimers((prev) => prev.map((t) => (t.id === row.id ? row : t)));
    } else if (payload.eventType === 'DELETE') {
      const id = (payload.old as { id?: string }).id;
      if (id) setTimers((prev) => prev.filter((t) => t.id !== id));
    }
  };

  const isMultiplexed = useHomeRealtimeTable(
    'shared_timers',
    handleRealtimeTimer
  );

  useEffect(() => {
    if (isMultiplexed) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel('mabs-home-timers-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'shared_timers' },
        (payload) => handleRealtimeTimer(payload as HomeRealtimePayload)
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [isMultiplexed]);

  const orderedTimers = useMemo(() => {
    return [...timers].sort((a, b) => {
      const rank = (s: SharedTimerRow['status']) =>
        s === 'running' ? 0 : s === 'paused' ? 1 : 2;
      const diff = rank(a.status) - rank(b.status);
      if (diff !== 0) return diff;
      return Date.parse(b.created_at) - Date.parse(a.created_at);
    });
  }, [timers]);

  const activeTimers = useMemo(
    () => orderedTimers.filter((timer) => timer.status !== 'completed'),
    [orderedTimers]
  );

  async function startTimer(
    label: string,
    seconds: number,
    preset: string | null
  ) {
    const safeSeconds = Math.max(1, Math.round(seconds));
    const endsAt = new Date(Date.now() + safeSeconds * 1000).toISOString();
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;

    const { data, error } = await supabase
      .from('shared_timers')
      .insert({
        label,
        preset,
        duration_seconds: safeSeconds,
        remaining_seconds: safeSeconds,
        status: 'running',
        ends_at: endsAt,
        created_by: currentUserId || null,
      })
      .select('*')
      .single();

    if (!error && data) {
      setErrorMsg(null);
      const created = data as SharedTimerRow;
      setTimers((prev) =>
        prev.some((t) => t.id === created.id) ? prev : [created, ...prev]
      );
    } else {
      setErrorMsg("Couldn't start timer.");
    }
  }

  async function handleTogglePause(timer: SharedTimerRow) {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    const now = Date.now();
    if (timer.status === 'running') {
      const left = getLiveRemaining(timer, now);
      const { data } = await supabase
        .from('shared_timers')
        .update({ status: 'paused', remaining_seconds: left, ends_at: null })
        .eq('id', timer.id)
        .select('*')
        .single();
      if (data) {
        setTimers((prev) =>
          prev.map((t) => (t.id === timer.id ? (data as SharedTimerRow) : t))
        );
      }
    } else {
      const left =
        timer.status === 'completed' || timer.remaining_seconds <= 0
          ? timer.duration_seconds
          : timer.remaining_seconds;
      const endsAt = new Date(now + left * 1000).toISOString();
      const { data } = await supabase
        .from('shared_timers')
        .update({ status: 'running', remaining_seconds: left, ends_at: endsAt })
        .eq('id', timer.id)
        .select('*')
        .single();
      if (data) {
        setTimers((prev) =>
          prev.map((t) => (t.id === timer.id ? (data as SharedTimerRow) : t))
        );
      }
    }
  }

  async function handleReset(timer: SharedTimerRow) {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    const { data } = await supabase
      .from('shared_timers')
      .update({
        status: 'paused',
        remaining_seconds: timer.duration_seconds,
        ends_at: null,
      })
      .eq('id', timer.id)
      .select('*')
      .single();
    if (data) {
      setTimers((prev) =>
        prev.map((t) => (t.id === timer.id ? (data as SharedTimerRow) : t))
      );
    }
  }

  async function handleDelete(timerId: string) {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    const { error } = await supabase
      .from('shared_timers')
      .delete()
      .eq('id', timerId);
    if (!error) {
      setErrorMsg(null);
      setTimers((prev) => prev.filter((t) => t.id !== timerId));
    } else {
      setErrorMsg("Couldn't delete timer.");
    }
  }

  function safeRemaining(timer: SharedTimerRow): number {
    return nowMs === null ? timer.remaining_seconds : getLiveRemaining(timer, nowMs);
  }

  async function handleCustomSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const mins = Math.min(600, Math.max(1, Number(customMins) || 0));
    await startTimer(customLabel.trim() || 'Timer', mins * 60, null);
    setCustomLabel('');
  }

  if (size === 'xs') {
    const primary = activeTimers[0] ?? null;
    const remaining = primary ? safeRemaining(primary) : 0;

    return (
      <article className="vine-box-sm flex h-full min-h-[92px] min-w-0 flex-col justify-between gap-1.5 rounded-3xl bg-surface p-2.5 shadow-xs">
        <div className="flex items-center justify-between gap-1">
          <Link
            href="/tools/timers"
            className="flex min-w-0 flex-1 items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-ink">
              <Timer className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <WidgetTitle as="h3" className="text-xs font-bold text-ink">
              {primary ? primary.label : 'Timers'}
            </WidgetTitle>
          </Link>
          {primary && (
            <button
              type="button"
              onClick={() => void handleTogglePause(primary)}
              aria-label={
                primary.status === 'running'
                  ? `Pause ${primary.label}`
                  : `Resume ${primary.label}`
              }
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sage-soft text-sage-ink transition hover:opacity-90"
            >
              {primary.status === 'running' ? (
                <Pause className="h-3 w-3" aria-hidden="true" />
              ) : (
                <Play className="h-3 w-3" aria-hidden="true" />
              )}
            </button>
          )}
        </div>

        {primary ? (
          <p className="font-mono text-xl font-extrabold leading-none text-ink tabular-nums">
            {formatClock(remaining)}
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => void startTimer('5m Timer', 5 * 60, null)}
              className="rounded-full bg-sage-soft py-1 text-[11px] font-bold text-sage-ink transition hover:opacity-90"
            >
              5m
            </button>
            <button
              type="button"
              onClick={() => void startTimer('20m Timer', 20 * 60, null)}
              className="rounded-full bg-sage-soft py-1 text-[11px] font-bold text-sage-ink transition hover:opacity-90"
            >
              20m
            </button>
          </div>
        )}
      </article>
    );
  }

  if (size === 'sm') {
    const primary = activeTimers[0] ?? null;
    const remaining = primary ? safeRemaining(primary) : 0;

    return (
      <article
        className={`vine-box-sm flex h-full min-w-0 flex-col justify-between gap-1.5 rounded-3xl bg-surface shadow-xs ${
          isBento ? 'min-h-[138px] p-2.5' : 'min-h-[172px] p-3.5'
        }`}
      >
        <Link
          href="/tools/timers"
          className="flex min-w-0 items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
        >
          <span
            className={`flex shrink-0 items-center justify-center bg-surface-muted text-ink ${
              isBento ? 'h-7 w-7 rounded-xl' : 'h-8 w-8 rounded-xl'
            }`}
          >
            <Timer className="h-4 w-4" aria-hidden="true" />
          </span>
          <WidgetTitle as="h3" className="text-sm font-bold text-ink">
            Timers
          </WidgetTitle>
        </Link>

        {primary ? (
          <div className="flex min-w-0 flex-col gap-1">
            <p className="truncate text-[11px] font-semibold text-ink-muted">
              {primary.label}
            </p>
            <p className="font-mono text-2xl font-extrabold leading-none text-ink tabular-nums">
              {formatClock(remaining)}
            </p>
            <button
              type="button"
              onClick={() => void handleTogglePause(primary)}
              className="mt-0.5 inline-flex h-7 w-full items-center justify-center gap-1 rounded-full bg-sage-soft px-3 text-[11px] font-semibold text-sage-ink transition hover:opacity-90"
            >
              {primary.status === 'running' ? (
                <>
                  <Pause className="h-3 w-3" aria-hidden="true" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="h-3 w-3" aria-hidden="true" />
                  Resume
                </>
              )}
            </button>
          </div>
        ) : (
          <p className="text-[11px] font-medium text-ink-muted">
            No active timers
          </p>
        )}

        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={() => void startTimer('5m Timer', 5 * 60, null)}
            className="rounded-full bg-canvas py-1 text-[11px] font-bold text-ink transition hover:bg-sage-soft hover:text-sage-ink"
          >
            5m
          </button>
          <button
            type="button"
            onClick={() => void startTimer('20m Timer', 20 * 60, null)}
            className="rounded-full bg-canvas py-1 text-[11px] font-bold text-ink transition hover:bg-sage-soft hover:text-sage-ink"
          >
            20m
          </button>
        </div>
      </article>
    );
  }

  if (size === 'tall') {
    const shownTimers = activeTimers.slice(0, 3);
    return (
      <article className="vine-box-sm flex h-full min-h-[260px] min-w-0 flex-col gap-2 rounded-3xl bg-surface p-2.5 shadow-xs">
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-surface-muted text-ink">
              <Timer className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <WidgetTitle as="h3" className="text-sm font-bold text-ink">
              Timers
            </WidgetTitle>
          </div>
          <Link
            href="/tools/timers"
            className="shrink-0 text-[11px] font-semibold text-sage-ink hover:underline"
          >
            Open
          </Link>
        </div>

        <div className="flex flex-wrap gap-1">
          {PRESETS.slice(0, 4).map((preset) => (
            <button
              key={preset.preset}
              type="button"
              onClick={() =>
                void startTimer(preset.short, preset.seconds, preset.preset)
              }
              className="rounded-full bg-sage-soft px-2 py-1 text-[10px] font-semibold text-sage-ink transition hover:opacity-90"
            >
              {preset.short}
            </button>
          ))}
        </div>

        {shownTimers.length === 0 ? (
          <div className="flex flex-1 items-center justify-center rounded-2xl border border-dashed border-border-subtle bg-canvas/70 px-2 py-4 text-center text-[11px] text-ink-muted">
            No active timers
          </div>
        ) : (
          <ul className="flex flex-1 flex-col gap-1.5">
            {shownTimers.map((timer) => {
              const left = safeRemaining(timer);
              return (
                <li
                  key={timer.id}
                  className="flex items-center justify-between gap-1.5 rounded-2xl border border-border-subtle bg-canvas/80 px-2.5 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-semibold text-ink-muted">
                      {timer.label}
                    </p>
                    <p className="font-mono text-base font-extrabold leading-none text-sage-ink tabular-nums">
                      {formatClock(left)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleTogglePause(timer)}
                    aria-label={
                      timer.status === 'running'
                        ? `Pause ${timer.label}`
                        : `Resume ${timer.label}`
                    }
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface text-ink shadow-2xs transition hover:bg-sage-soft hover:text-sage-ink"
                  >
                    {timer.status === 'running' ? (
                      <Pause className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <Play className="h-3 w-3" aria-hidden="true" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </article>
    );
  }

  const maxVisible = size === 'lg' ? 5 : 2;
  const shownTimers = activeTimers.slice(0, maxVisible);
  const shownPresets =
    size === 'lg'
      ? PRESETS
      : PRESETS.filter((p) => p.preset !== 'dryer');

  return (
    <article
      className={`vine-box flex h-full min-w-0 flex-col rounded-3xl bg-surface shadow-xs ${
        isBento ? 'gap-2 p-3' : 'gap-3 p-4 sm:p-5'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-surface-muted text-ink">
            <Timer className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <WidgetTitle as="h3" className="text-base font-bold text-ink">
              Shared Timers
            </WidgetTitle>
            <p className="truncate text-[11px] font-medium text-ink-muted">
              {activeTimers.length} active
            </p>
          </div>
        </div>

        <Link
          href="/tools/timers"
          className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold text-sage-ink transition hover:bg-sage-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
        >
          Open
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {/* Preset Strip */}
      <div className="flex flex-wrap gap-1.5">
        {shownPresets.map((preset) => (
          <button
            key={preset.preset}
            type="button"
            onClick={() =>
              void startTimer(preset.short, preset.seconds, preset.preset)
            }
            className="rounded-full bg-sage-soft px-3 py-1 text-xs font-semibold text-sage-ink transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            {preset.label}
          </button>
        ))}
      </div>

      {/* Large Inline Custom Form */}
      {size === 'lg' && (
        <form
          onSubmit={(event) => void handleCustomSubmit(event)}
          className="flex flex-wrap items-center gap-2"
        >
          <input
            type="text"
            value={customLabel}
            onChange={(event) => setCustomLabel(event.target.value)}
            aria-label="Custom timer label"
            placeholder="Timer name…"
            className="min-w-0 flex-1 rounded-full border border-border-subtle bg-canvas px-3 py-1.5 text-sm text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none"
          />
          <input
            type="number"
            inputMode="numeric"
            min="1"
            max="600"
            value={customMins}
            onChange={(event) => setCustomMins(event.target.value)}
            aria-label="Custom timer minutes"
            className="w-16 rounded-full border border-border-subtle bg-canvas px-2.5 py-1.5 text-center text-sm font-semibold text-ink focus-visible:border-sage focus-visible:outline-none"
          />
          <button
            type="submit"
            className="rounded-full bg-sage-ink px-3.5 py-1.5 text-xs font-semibold text-white transition hover:opacity-90 dark:bg-sage dark:text-canvas"
          >
            Start
          </button>
        </form>
      )}

      {errorMsg && (
        <p role="alert" className="rounded-xl bg-blush-soft px-2.5 py-1.5 text-[11px] font-medium text-ink">
          {errorMsg}
        </p>
      )}

      {shownTimers.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border-subtle bg-canvas/60 px-3 py-4 text-center text-xs text-ink-muted">
          No active timers — tap a preset above to start.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {shownTimers.map((timer) => {
            const left = safeRemaining(timer);
            const ratio =
              timer.duration_seconds > 0
                ? Math.min(1, Math.max(0, left / timer.duration_seconds))
                : 0;

            return (
              <li
                key={timer.id}
                className="flex flex-col gap-1.5 rounded-2xl border border-border-subtle bg-canvas/80 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-ink">
                      {timer.label}
                    </p>
                    <p
                      suppressHydrationWarning
                      className="font-mono text-lg font-extrabold leading-none text-sage-ink tabular-nums"
                    >
                      {formatClock(left)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void handleTogglePause(timer)}
                      aria-label={
                        timer.status === 'running'
                          ? `Pause ${timer.label}`
                          : `Resume ${timer.label}`
                      }
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-surface text-ink shadow-2xs transition hover:bg-sage-soft hover:text-sage-ink"
                    >
                      {timer.status === 'running' ? (
                        <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleReset(timer)}
                      aria-label={`Reset ${timer.label}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-surface text-ink shadow-2xs transition hover:bg-surface-muted"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    {size === 'lg' && (
                      <button
                        type="button"
                        onClick={() => setPendingDelete(timer)}
                        aria-label={`Delete ${timer.label}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-surface text-ink shadow-2xs transition hover:bg-blush-soft"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                  <div
                    className="h-full w-full origin-left rounded-full bg-sage transition-transform duration-300"
                    style={{ transform: `scaleX(${ratio})` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={`Delete timer "${pendingDelete?.label ?? 'timer'}"?`}
        description="This removes the timer from both phones."
        confirmLabel="Delete"
        tone="danger"
        onConfirm={() => {
          const target = pendingDelete;
          setPendingDelete(null);
          if (target) void handleDelete(target.id);
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </article>
  );
});
