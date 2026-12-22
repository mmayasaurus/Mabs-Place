'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Pause,
  Play,
  Plus,
  RotateCcw,
  Timer,
  Trash2,
} from '@/components/icons';
import { ToolBackHeader } from '@/components/tools/tool-back-header';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import type { SharedTimerRow } from '@/lib/types/domain';

const PRESETS = [
  { label: 'Oven', preset: 'oven', seconds: 20 * 60 },
  { label: 'Washer', preset: 'washer', seconds: 45 * 60 },
  { label: 'Dryer', preset: 'dryer', seconds: 55 * 60 },
  { label: 'Tea', preset: 'tea', seconds: 4 * 60 },
  { label: 'Dye Bath', preset: 'dye', seconds: 30 * 60 },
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

let sharedAudioContext: AudioContext | null = null;

function playGentleChime() {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
      sharedAudioContext = new AudioCtx();
    }
    const ctx = sharedAudioContext;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, ctx.currentTime);
    osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.65);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.65);
  } catch {
    // Ignore autoplay/audio restrictions.
  }
}

export interface TimersToolProps {
  currentUserId: string;
  initialTimers: SharedTimerRow[];
}

export function TimersTool({ currentUserId, initialTimers }: TimersToolProps) {
  const [timers, setTimers] = useState<SharedTimerRow[]>(initialTimers);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [customLabel, setCustomLabel] = useState('');
  const [customMins, setCustomMins] = useState('10');
  const [customSecs, setCustomSecs] = useState('0');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingDeleteTimer, setPendingDeleteTimer] = useState<SharedTimerRow | null>(null);
  const chimedIdsRef = useRef<Set<string>>(new Set());

  const hasRunningTimers = timers.some((t) => t.status === 'running');

  useEffect(() => {
    setNowMs(Date.now());
  }, []);

  useEffect(() => {
    if (!hasRunningTimers) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [hasRunningTimers]);

  useEffect(() => {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel('mabs-timers-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'shared_timers' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const row = payload.new as SharedTimerRow;
            setTimers((prev) =>
              prev.some((t) => t.id === row.id) ? prev : [row, ...prev]
            );
          } else if (payload.eventType === 'UPDATE') {
            const row = payload.new as SharedTimerRow;
            if (row.status === 'running' && row.ends_at && Date.parse(row.ends_at) > Date.now()) {
              chimedIdsRef.current.delete(row.id);
            }
            setTimers((prev) => prev.map((t) => (t.id === row.id ? row : t)));
          } else if (payload.eventType === 'DELETE') {
            const id = (payload.old as { id?: string }).id;
            if (id) setTimers((prev) => prev.filter((t) => t.id !== id));
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  // Gentle chime when a running timer hits zero
  useEffect(() => {
    if (nowMs === null) return;
    for (const timer of timers) {
      if (timer.status !== 'running') continue;
      const left = getLiveRemaining(timer, nowMs);
      if (left === 0 && !chimedIdsRef.current.has(timer.id)) {
        chimedIdsRef.current.add(timer.id);
        playGentleChime();
        const supabase = tryCreateBrowserSupabaseClient();
        if (supabase) {
          void supabase
            .from('shared_timers')
            .update({ status: 'completed', remaining_seconds: 0, ends_at: null })
            .eq('id', timer.id)
            .eq('status', 'running')
            .then(({ error }) => {
              if (error) {
                setErrorMessage("Couldn't sync completed timer status.");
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

  async function startTimer(label: string, seconds: number, preset: string | null) {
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

    if (error || !data) {
      setErrorMessage("Couldn't start that timer right now.");
      return;
    }
    setErrorMessage(null);
    const created = data as SharedTimerRow;
    setTimers((prev) =>
      prev.some((t) => t.id === created.id) ? prev : [created, ...prev]
    );
  }

  async function handleCustomSubmit(e: FormEvent) {
    e.preventDefault();
    const mins = Math.min(600, Math.max(0, Number(customMins) || 0));
    const secs = Math.min(59, Math.max(0, Number(customSecs) || 0));
    const total = Math.min(600 * 60, mins * 60 + secs);
    if (total <= 0) {
      setErrorMessage('Enter a duration between 1 second and 600 minutes.');
      return;
    }
    setErrorMessage(null);
    await startTimer(customLabel.trim() || 'Timer', total, null);
    setCustomLabel('');
  }

  async function handleTogglePause(timer: SharedTimerRow) {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    const now = Date.now();
    if (timer.status === 'running') {
      const left = getLiveRemaining(timer, now);
      const { data, error } = await supabase
        .from('shared_timers')
        .update({ status: 'paused', remaining_seconds: left, ends_at: null })
        .eq('id', timer.id)
        .select('*')
        .single();
      if (error || !data) {
        setErrorMessage("Couldn't pause that timer right now.");
        return;
      }
      setErrorMessage(null);
      setTimers((prev) =>
        prev.map((t) => (t.id === timer.id ? (data as SharedTimerRow) : t))
      );
    } else {
      const left =
        timer.status === 'completed' || timer.remaining_seconds <= 0
          ? timer.duration_seconds
          : timer.remaining_seconds;
      chimedIdsRef.current.delete(timer.id);
      const endsAt = new Date(now + left * 1000).toISOString();
      const { data, error } = await supabase
        .from('shared_timers')
        .update({ status: 'running', remaining_seconds: left, ends_at: endsAt })
        .eq('id', timer.id)
        .select('*')
        .single();
      if (error || !data) {
        setErrorMessage("Couldn't resume that timer right now.");
        return;
      }
      setErrorMessage(null);
      setTimers((prev) =>
        prev.map((t) => (t.id === timer.id ? (data as SharedTimerRow) : t))
      );
    }
  }

  async function handleAddSeconds(timer: SharedTimerRow, extra: number) {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    const now = Date.now();
    const currentLeft = getLiveRemaining(timer, now);
    const nextLeft = currentLeft + extra;
    const nextDuration = Math.max(timer.duration_seconds, nextLeft);
    const nextEnds =
      timer.status === 'running'
        ? new Date(now + nextLeft * 1000).toISOString()
        : null;
    const nextStatus = timer.status === 'completed' ? 'paused' : timer.status;
    chimedIdsRef.current.delete(timer.id);

    const { data } = await supabase
      .from('shared_timers')
      .update({
        duration_seconds: nextDuration,
        remaining_seconds: nextLeft,
        ends_at: nextEnds,
        status: nextStatus,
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

  async function handleReset(timer: SharedTimerRow) {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    chimedIdsRef.current.delete(timer.id);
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

  async function handleDelete(id: string) {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    const { error } = await supabase.from('shared_timers').delete().eq('id', id);
    if (error) {
      setErrorMessage("Couldn't delete that timer right now.");
      return;
    }
    setTimers((prev) => prev.filter((t) => t.id !== id));
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ToolBackHeader
        title="Shared Timers"
        subtitle="Live countdowns synced across both phones"
        icon={<Timer className="h-6 w-6" aria-hidden="true" />}
      />

      {errorMessage && (
        <p
          role="alert"
          className="rounded-2xl border border-blush bg-blush-soft px-3.5 py-2 text-xs font-medium text-ink"
        >
          {errorMessage}
        </p>
      )}

      {/* Quick Presets */}
      <section className="vine-box flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-xs sm:p-5">
        <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
          Quick start
        </p>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.preset}
              type="button"
              onClick={() => void startTimer(p.label, p.seconds, p.preset)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border-subtle bg-canvas px-4 text-xs font-bold text-ink transition hover:bg-sage-soft hover:text-sage-ink"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {p.label} ({Math.round(p.seconds / 60)}m)
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => void handleCustomSubmit(e)}
          className="mt-1 grid grid-cols-2 gap-2 border-t border-border-subtle pt-3 sm:grid-cols-4"
        >
          <input
            type="text"
            value={customLabel}
            onChange={(e) => setCustomLabel(e.target.value)}
            placeholder="Custom label"
            aria-label="Custom timer label"
            className="col-span-2 rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink sm:col-span-1"
          />
          <input
            type="number"
            inputMode="numeric"
            min="0"
            max="600"
            value={customMins}
            onChange={(e) => setCustomMins(e.target.value)}
            placeholder="Min"
            aria-label="Timer minutes"
            className="rounded-2xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
          />
          <input
            type="number"
            inputMode="numeric"
            min="0"
            max="59"
            value={customSecs}
            onChange={(e) => setCustomSecs(e.target.value)}
            placeholder="Sec"
            aria-label="Timer seconds"
            className="rounded-2xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
          />
          <button
            type="submit"
            className="col-span-2 rounded-full bg-sage-ink px-4 py-2 text-xs font-semibold text-white hover:opacity-90 dark:bg-sage dark:text-canvas sm:col-span-1"
          >
            Start timer
          </button>
        </form>
      </section>

      {/* Active Timers */}
      {timers.length === 0 ? (
        <div className="vine-box flex flex-col items-center rounded-3xl bg-surface p-8 text-center">
          <MabelIllustration mood="sleepy" size={96} label="Mabel napping between timers" />
          <p className="mt-2 text-sm font-bold text-ink">No active timers</p>
          <p className="mt-1 text-xs text-ink-muted">
            Start a preset above to sync across both phones.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {timers.map((timer) => {
            const left =
              nowMs === null ? timer.remaining_seconds : getLiveRemaining(timer, nowMs);
            const ratio = Math.max(
              0,
              Math.min(1, left / Math.max(1, timer.duration_seconds))
            );
            const done = timer.status === 'completed' || (nowMs !== null && left === 0);

            return (
              <article
                key={timer.id}
                className={`vine-box-sm flex flex-col gap-3 rounded-3xl p-4 shadow-xs ${
                  done ? 'bg-blush-soft/70' : 'bg-surface'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-ink">
                      {timer.label}
                    </h3>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                      {done
                        ? 'Done!'
                        : timer.status === 'running'
                          ? 'Running'
                          : 'Paused'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingDeleteTimer(timer)}
                    aria-label={`Delete timer ${timer.label}`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-surface-muted text-ink"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                <p
                  suppressHydrationWarning
                  className="font-mono text-4xl font-bold tracking-tight text-ink tabular-nums"
                >
                  {formatClock(left)}
                </p>

                <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                  <div
                    className="h-full w-full origin-left rounded-full bg-sage transition-transform duration-300"
                    style={{ transform: `scaleX(${ratio})` }}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleTogglePause(timer)}
                    className="inline-flex h-9 items-center gap-1 rounded-full bg-sage-ink px-3.5 text-xs font-semibold text-white dark:bg-sage dark:text-canvas"
                  >
                    {timer.status === 'running' ? (
                      <>
                        <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                        Pause
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        {done ? 'Restart' : 'Resume'}
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleAddSeconds(timer, 60)}
                    className="h-9 rounded-full border border-border-subtle bg-canvas px-3 text-xs font-semibold text-ink"
                  >
                    +1m
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleAddSeconds(timer, 300)}
                    className="h-9 rounded-full border border-border-subtle bg-canvas px-3 text-xs font-semibold text-ink"
                  >
                    +5m
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleReset(timer)}
                    aria-label={`Reset timer ${timer.label}`}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border-subtle bg-canvas text-ink"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDeleteTimer)}
        title={`Delete timer "${pendingDeleteTimer?.label ?? 'timer'}"?`}
        description="This stops and removes the timer from both phones."
        confirmLabel="Delete"
        tone="danger"
        onConfirm={() => {
          const target = pendingDeleteTimer;
          setPendingDeleteTimer(null);
          if (target) void handleDelete(target.id);
        }}
        onCancel={() => setPendingDeleteTimer(null)}
      />
    </div>
  );
}
