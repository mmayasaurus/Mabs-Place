'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Cake,
  CalendarDays,
  Gift,
  Heart,
  Home,
  Music,
  Pencil,
  Plane,
  Plus,
  Sparkles,
  Trash2,
  X,
} from '@/components/icons';
import { useLayoutStyle } from '@/components/layout/authenticated-shell';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';
import {
  useHomeRealtimeTable,
  type HomeRealtimePayload,
} from '@/components/home/home-realtime-context';
import { useDialogA11y } from '@/hooks/use-dialog-a11y';
import {
  createClientUuid,
  tryCreateBrowserSupabaseClient,
} from '@/lib/home/client-utils';
import {
  mergeByUpdatedAt,
  readCache,
  writeCache,
} from '@/lib/offline/sync-engine';
import type { CountdownRow, HomeWidgetSize } from '@/lib/types/domain';

export interface CountdownsWidgetProps {
  initialCountdowns: CountdownRow[];
  currentUserId: string;
  serverLoaded?: boolean;
  size?: HomeWidgetSize;
}

const MS_PER_DAY = 86_400_000;

export function computeDaysRemaining(
  targetDateIso: string,
  now: Date = new Date()
): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(targetDateIso.trim());
  let targetUtcDay: number;

  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    targetUtcDay = Date.UTC(year, month - 1, day);
  } else {
    const parsed = new Date(targetDateIso);
    if (Number.isNaN(parsed.getTime())) return 0;
    targetUtcDay = Date.UTC(
      parsed.getFullYear(),
      parsed.getMonth(),
      parsed.getDate()
    );
  }

  const todayUtcDay = Date.UTC(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );

  return Math.round((targetUtcDay - todayUtcDay) / MS_PER_DAY);
}

function formatDaysPill(days: number): string {
  if (days === 0) return 'Today!';
  if (days === 1) return '1 day left';
  if (days > 1) return `${days} days left`;
  if (days === -1) return '1 day ago';
  return `${Math.abs(days)} days ago`;
}

function formatTargetDate(targetDateIso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(targetDateIso.trim());
  if (!match) return targetDateIso;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

const COUNTDOWN_ICONS = [
  { key: 'calendar', label: 'Calendar', Icon: CalendarDays },
  { key: 'heart', label: 'Heart', Icon: Heart },
  { key: 'plane', label: 'Trip', Icon: Plane },
  { key: 'sparkles', label: 'Special', Icon: Sparkles },
  { key: 'gift', label: 'Gift', Icon: Gift },
  { key: 'cake', label: 'Birthday', Icon: Cake },
  { key: 'home', label: 'Home', Icon: Home },
  { key: 'music', label: 'Event', Icon: Music },
] as const;

const COUNTDOWN_COLORS = [
  {
    key: 'sage',
    label: 'Sage',
    pill: 'bg-sage-soft text-sage-ink',
    iconBg: 'bg-sage-soft text-sage-ink',
    swatch: 'bg-[#CBDCD7] border-[#5F8575]',
  },
  {
    key: 'blush',
    label: 'Blush',
    pill: 'bg-blush-soft text-ink',
    iconBg: 'bg-blush-soft text-ink',
    swatch: 'bg-[#FCE5EA] border-[#E08A9D]',
  },
  {
    key: 'olive',
    label: 'Olive',
    pill: 'bg-olive/20 text-ink dark:bg-olive/25',
    iconBg: 'bg-olive/20 text-ink dark:bg-olive/25',
    swatch: 'bg-[#DCE3A6] border-[#8A9632]',
  },
  {
    key: 'butter',
    label: 'Butter',
    pill: 'bg-[#FDF3D1] text-[#3A3540] dark:bg-[#493E22] dark:text-[#F5F1F7]',
    iconBg: 'bg-[#FDF3D1] text-[#3A3540] dark:bg-[#493E22] dark:text-[#F5F1F7]',
    swatch: 'bg-[#FDF3D1] border-[#D6B95E]',
  },
] as const;

type CountdownColorKey = (typeof COUNTDOWN_COLORS)[number]['key'];

function getIconComponent(iconKey: string) {
  return (
    COUNTDOWN_ICONS.find((entry) => entry.key === iconKey)?.Icon ?? CalendarDays
  );
}

function getColorStyle(colorKey: string) {
  return (
    COUNTDOWN_COLORS.find((entry) => entry.key === colorKey) ??
    COUNTDOWN_COLORS[0]
  );
}

function sortCountdowns(items: CountdownRow[]): CountdownRow[] {
  return [...items].sort((a, b) => a.target_date.localeCompare(b.target_date));
}

function persistCountdowns(items: CountdownRow[]) {
  void writeCache('countdowns', items).catch(() => {});
}

export function CountdownsWidget({
  initialCountdowns,
  currentUserId,
  serverLoaded = true,
  size = 'md',
}: CountdownsWidgetProps) {
  const [countdowns, setCountdowns] = useState<CountdownRow[]>(() =>
    sortCountdowns(initialCountdowns)
  );
  const countdownsRef = useRef<CountdownRow[]>(countdowns);
  countdownsRef.current = countdowns;
  const mutatedRef = useRef(false);
  const [isComposing, setIsComposing] = useState(false);
  const [smallModalOpen, setSmallModalOpen] = useState(false);
  const smallModalRef = useRef<HTMLDivElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [color, setColor] = useState<CountdownColorKey>('sage');
  const [icon, setIcon] = useState<string>('calendar');
  const [notes, setNotes] = useState('');
  const [statusError, setStatusError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const sortedCountdowns = useMemo(
    () => sortCountdowns(countdowns),
    [countdowns]
  );

  useDialogA11y({
    open: smallModalOpen,
    onClose: () => setSmallModalOpen(false),
    containerRef: smallModalRef,
  });

  useEffect(() => {
    let active = true;

    if (serverLoaded) {
      if (!mutatedRef.current) {
        persistCountdowns(countdownsRef.current);
      }
      return () => {
        active = false;
      };
    }

    readCache<CountdownRow>('countdowns')
      .then((cached) => {
        if (!active || mutatedRef.current) return;
        if (cached.length > 0) {
          const hydrated = sortCountdowns(cached);
          countdownsRef.current = hydrated;
          setCountdowns(hydrated);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [serverLoaded]);

  const handleRealtimeCountdown = (payload: HomeRealtimePayload) => {
    mutatedRef.current = true;
    const prev = countdownsRef.current;
    let next: CountdownRow[];
    if (payload.eventType === 'DELETE') {
      const deletedId = (payload.old as { id?: string } | null)?.id;
      if (!deletedId) return;
      next = prev.filter((item) => item.id !== deletedId);
    } else {
      const incoming = payload.new as CountdownRow;
      if (!incoming?.id) return;
      next = sortCountdowns(mergeByUpdatedAt(prev, [incoming]));
    }
    countdownsRef.current = next;
    setCountdowns(next);
    persistCountdowns(next);
  };

  const isMultiplexed = useHomeRealtimeTable(
    'countdowns',
    handleRealtimeCountdown
  );

  useEffect(() => {
    if (isMultiplexed) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel('home:countdowns')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'countdowns' },
        (payload) => handleRealtimeCountdown(payload as HomeRealtimePayload)
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [isMultiplexed]);

  function resetForm() {
    setTitle('');
    setTargetDate('');
    setColor('sage');
    setIcon('calendar');
    setNotes('');
    setEditingId(null);
    setIsComposing(false);
    setStatusError(null);
  }

  function openNewCountdown() {
    setTitle('');
    setTargetDate('');
    setColor('sage');
    setIcon('sparkles');
    setNotes('');
    setEditingId(null);
    setConfirmDeleteId(null);
    setStatusError(null);
    setIsComposing(true);
  }

  function openEditCountdown(item: CountdownRow) {
    setTitle(item.title);
    setTargetDate(item.target_date.slice(0, 10));
    setColor(getColorStyle(item.color).key);
    setIcon(item.icon || 'calendar');
    setNotes(item.notes ?? '');
    setEditingId(item.id);
    setConfirmDeleteId(null);
    setStatusError(null);
    setIsComposing(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle || !targetDate) {
      setStatusError('Add a title and target date.');
      return;
    }

    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setStatusError("Couldn't connect right now. Try again when online.");
      return;
    }

    setIsSaving(true);
    setStatusError(null);
    mutatedRef.current = true;
    const previous = countdownsRef.current;
    const nowIso = new Date().toISOString();
    const cleanNotes = notes.trim() || null;

    try {
      if (editingId) {
        const existing = previous.find((item) => item.id === editingId);
        if (!existing) {
          resetForm();
          return;
        }
        const optimistic: CountdownRow = {
          ...existing,
          title: trimmedTitle,
          target_date: targetDate,
          color,
          icon,
          notes: cleanNotes,
          updated_at: nowIso,
        };
        const nextList = sortCountdowns(
          previous.map((item) => (item.id === editingId ? optimistic : item))
        );
        countdownsRef.current = nextList;
        setCountdowns(nextList);
        persistCountdowns(nextList);

        const { data, error } = await supabase
          .from('countdowns')
          .update({
            title: trimmedTitle,
            target_date: targetDate,
            color,
            icon,
            notes: cleanNotes,
          })
          .eq('id', editingId)
          .select()
          .single();

        if (error) throw error;
        if (data) {
          const saved = data as CountdownRow;
          const synced = sortCountdowns(
            countdownsRef.current.map((item) => (item.id === saved.id ? saved : item))
          );
          countdownsRef.current = synced;
          setCountdowns(synced);
          persistCountdowns(synced);
        }
      } else {
        const id = createClientUuid();
        const optimistic: CountdownRow = {
          id,
          title: trimmedTitle,
          target_date: targetDate,
          color,
          icon,
          notes: cleanNotes,
          created_by: currentUserId || null,
          created_at: nowIso,
          updated_at: nowIso,
        };
        const nextList = sortCountdowns([...countdownsRef.current, optimistic]);
        countdownsRef.current = nextList;
        setCountdowns(nextList);
        persistCountdowns(nextList);

        const { data, error } = await supabase
          .from('countdowns')
          .insert({
            id,
            title: trimmedTitle,
            target_date: targetDate,
            color,
            icon,
            notes: cleanNotes,
            created_by: currentUserId || null,
          })
          .select()
          .single();

        if (error) throw error;
        if (data) {
          const saved = data as CountdownRow;
          const synced = sortCountdowns(
            countdownsRef.current.map((item) => (item.id === saved.id ? saved : item))
          );
          countdownsRef.current = synced;
          setCountdowns(synced);
          persistCountdowns(synced);
        }
      }

      resetForm();
    } catch {
      countdownsRef.current = previous;
      setCountdowns(previous);
      persistCountdowns(previous);
      setStatusError("Couldn't save that countdown right now — try again when online.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete(id: string) {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setStatusError("Couldn't delete while offline.");
      return;
    }

    setStatusError(null);
    mutatedRef.current = true;
    const previous = countdownsRef.current;
    const nextList = previous.filter((item) => item.id !== id);
    countdownsRef.current = nextList;
    setCountdowns(nextList);
    setConfirmDeleteId(null);
    persistCountdowns(nextList);

    const removedItem = previous.find((item) => item.id === id) ?? null;
    try {
      const { error } = await supabase.from('countdowns').delete().eq('id', id);
      if (error) throw error;
    } catch {
      if (removedItem) {
        const rolledBack = sortCountdowns(
          countdownsRef.current.some((c) => c.id === removedItem.id)
            ? countdownsRef.current
            : [...countdownsRef.current, removedItem]
        );
        countdownsRef.current = rolledBack;
        setCountdowns(rolledBack);
        persistCountdowns(rolledBack);
      }
      setStatusError("Couldn't delete that countdown right now.");
    }
  }

  const { layoutStyle } = useLayoutStyle();
  const isBento = layoutStyle === 'bento';

  if (size === 'xs') {
    const nextCountdown =
      sortedCountdowns.find((item) => computeDaysRemaining(item.target_date) >= 0) ??
      sortedCountdowns[0] ??
      null;

    return (
      <>
        <section
          aria-labelledby="countdowns-heading"
          className="vine-box-sm flex h-full min-h-[92px] min-w-0 flex-col justify-between rounded-3xl bg-surface p-2.5 shadow-xs"
        >
          <button
            type="button"
            onClick={() => setSmallModalOpen(true)}
            aria-label={`Open Countdowns (${sortedCountdowns.length} saved)`}
            className="flex h-full min-h-[70px] w-full flex-col justify-between rounded-2xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            <div className="flex w-full items-center justify-between gap-1.5">
              <span
                id="countdowns-heading"
                className="truncate text-[10px] font-semibold uppercase tracking-wide text-ink-muted"
              >
                Next up
              </span>
              {nextCountdown ? (
                (() => {
                  const colorStyle = getColorStyle(nextCountdown.color);
                  const Icon = getIconComponent(nextCountdown.icon);
                  return (
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${colorStyle.iconBg}`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  );
                })()
              ) : null}
            </div>

            {nextCountdown ? (
              (() => {
                const days = computeDaysRemaining(nextCountdown.target_date);
                const colorStyle = getColorStyle(nextCountdown.color);
                return (
                  <div className="mt-1 flex w-full min-w-0 items-center justify-between gap-1.5">
                    <p className="min-w-0 flex-1 truncate text-xs font-bold text-ink">
                      {nextCountdown.title}
                    </p>
                    <span
                      suppressHydrationWarning
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${colorStyle.pill}`}
                    >
                      {formatDaysPill(days)}
                    </span>
                  </div>
                );
              })()
            ) : (
              <p className="mt-1 truncate text-[11px] font-medium text-ink-muted">
                No countdowns
              </p>
            )}
          </button>
        </section>

        {smallModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
            onClick={(event) => {
              if (event.target === event.currentTarget) setSmallModalOpen(false);
            }}
          >
            <div
              ref={smallModalRef}
              role="dialog"
              aria-modal="true"
              aria-label="All countdowns"
              className="flex max-h-[82dvh] w-full flex-col rounded-t-3xl border border-border-subtle bg-surface p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-xl sm:max-w-md sm:rounded-3xl sm:pb-5"
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-ink">Countdowns</h2>
                <button
                  type="button"
                  onClick={() => setSmallModalOpen(false)}
                  aria-label="Close countdowns"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-surface-muted text-ink"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              {sortedCountdowns.length === 0 ? (
                <div className="flex flex-col items-center py-6 text-center">
                  <MabelIllustration mood="celebrating" size={76} label="Mabel looking forward to special days" />
                  <p className="mt-2 text-xs text-ink-muted">No countdowns yet.</p>
                </div>
              ) : (
                <ul className="flex flex-col gap-2.5 overflow-y-auto">
                  {sortedCountdowns.map((item) => {
                    const days = computeDaysRemaining(item.target_date);
                    const Icon = getIconComponent(item.icon);
                    const colorStyle = getColorStyle(item.color);
                    return (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2.5"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${colorStyle.iconBg}`}>
                            <Icon className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-ink">{item.title}</p>
                            <p suppressHydrationWarning className="truncate text-[11px] text-ink-muted">
                              {formatTargetDate(item.target_date)}
                            </p>
                          </div>
                        </div>
                        <span suppressHydrationWarning className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap ${colorStyle.pill}`}>
                          {formatDaysPill(days)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        )}
      </>
    );
  }

  if (size === 'sm') {
    const nextCountdown =
      sortedCountdowns.find((item) => computeDaysRemaining(item.target_date) >= 0) ??
      sortedCountdowns[0] ??
      null;

    return (
      <>
        <section
          aria-labelledby="countdowns-heading"
          className={`vine-box-sm flex h-full min-w-0 flex-col justify-between rounded-3xl bg-surface shadow-xs ${
            isBento ? 'min-h-[138px] p-2.5' : 'min-h-[172px] p-3.5'
          }`}
        >
          <button
            type="button"
            onClick={() => setSmallModalOpen(true)}
            aria-label={`Open Countdowns (${sortedCountdowns.length} saved)`}
            className={`flex h-full w-full flex-col justify-between rounded-2xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
              isBento ? 'min-h-[112px]' : 'min-h-[136px]'
            }`}
          >
            <h2
              id="countdowns-heading"
              className="truncate text-sm font-bold tracking-tight text-ink"
            >
              Countdowns
            </h2>

            {nextCountdown ? (
              (() => {
                const days = computeDaysRemaining(nextCountdown.target_date);
                const Icon = getIconComponent(nextCountdown.icon);
                const colorStyle = getColorStyle(nextCountdown.color);
                return (
                  <div className="mt-2 flex w-full min-w-0 flex-1 flex-col justify-between gap-2">
                    <div className="flex items-center justify-between gap-1.5">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${colorStyle.iconBg}`}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span
                        suppressHydrationWarning
                        className={`rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap ${colorStyle.pill}`}
                      >
                        {formatDaysPill(days)}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-ink">
                        {nextCountdown.title}
                      </p>
                      <p
                        suppressHydrationWarning
                        className="truncate text-[11px] text-ink-muted"
                      >
                        {formatTargetDate(nextCountdown.target_date)}
                      </p>
                    </div>
                  </div>
                );
              })()
            ) : (
              <div className="mt-2 flex w-full flex-1 items-center justify-center rounded-2xl border border-dashed border-border-subtle bg-canvas/70 px-2.5 py-3 text-center">
                <p className="text-[11px] font-medium text-ink-muted">
                  No countdowns yet
                </p>
              </div>
            )}
          </button>
        </section>

        {smallModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
            onClick={(event) => {
              if (event.target === event.currentTarget) setSmallModalOpen(false);
            }}
          >
            <div
              ref={smallModalRef}
              role="dialog"
              aria-modal="true"
              aria-label="All countdowns"
              className="flex max-h-[82dvh] w-full flex-col rounded-t-3xl border border-border-subtle bg-surface p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-xl sm:max-w-md sm:rounded-3xl sm:pb-5"
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-ink">Countdowns</h2>
                <button
                  type="button"
                  onClick={() => setSmallModalOpen(false)}
                  aria-label="Close countdowns"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-surface-muted text-ink"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              {sortedCountdowns.length === 0 ? (
                <div className="flex flex-col items-center py-6 text-center">
                  <MabelIllustration mood="celebrating" size={76} label="Mabel looking forward to special days" />
                  <p className="mt-2 text-xs text-ink-muted">No countdowns yet.</p>
                </div>
              ) : (
                <ul className="flex flex-col gap-2.5 overflow-y-auto">
                  {sortedCountdowns.map((item) => {
                    const days = computeDaysRemaining(item.target_date);
                    const Icon = getIconComponent(item.icon);
                    const colorStyle = getColorStyle(item.color);
                    return (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2.5"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${colorStyle.iconBg}`}>
                            <Icon className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-ink">{item.title}</p>
                            <p suppressHydrationWarning className="truncate text-[11px] text-ink-muted">
                              {formatTargetDate(item.target_date)}
                            </p>
                          </div>
                        </div>
                        <span suppressHydrationWarning className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap ${colorStyle.pill}`}>
                          {formatDaysPill(days)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        )}
      </>
    );
  }

  const displayedCountdowns =
    size === 'md' ? sortedCountdowns.slice(0, 3) : sortedCountdowns;

  if (size === 'tall' && !isComposing) {
    const tallCountdowns = sortedCountdowns.slice(0, 4);
    return (
      <section
        aria-labelledby="countdowns-heading"
        className="vine-box-sm flex h-full min-h-[260px] min-w-0 flex-col rounded-3xl bg-surface p-2.5 shadow-xs"
      >
        <div className="flex items-center justify-between gap-1.5">
          <h2
            id="countdowns-heading"
            className="truncate text-sm font-bold tracking-tight text-ink"
          >
            Countdowns
          </h2>
          <button
            type="button"
            onClick={openNewCountdown}
            aria-label="Add countdown"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sage-ink text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {tallCountdowns.length === 0 ? (
          <div className="mt-2 flex flex-1 items-center justify-center rounded-2xl border border-dashed border-border-subtle bg-canvas/70 px-2.5 py-4 text-center">
            <p className="text-[11px] font-medium text-ink-muted">
              No countdowns yet
            </p>
          </div>
        ) : (
          <ul className="mt-2 flex flex-1 flex-col divide-y divide-border-subtle/60">
            {tallCountdowns.map((item) => {
              const days = computeDaysRemaining(item.target_date);
              const Icon = getIconComponent(item.icon);
              const colorStyle = getColorStyle(item.color);
              return (
                <li key={item.id} className="min-w-0 py-1.5 first:pt-0.5 last:pb-0">
                  <button
                    type="button"
                    onClick={() => openEditCountdown(item)}
                    className="flex w-full min-w-0 items-center gap-2 rounded-xl px-1 py-1 text-left transition hover:bg-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${colorStyle.iconBg}`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-ink">
                        {item.title}
                      </p>
                      <p
                        suppressHydrationWarning
                        className="truncate text-[10px] text-ink-muted"
                      >
                        {formatTargetDate(item.target_date)}
                      </p>
                    </div>
                    <span
                      suppressHydrationWarning
                      className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap ${colorStyle.pill}`}
                    >
                      {formatDaysPill(days)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    );
  }

  return (
    <section
      aria-labelledby="countdowns-heading"
      className={`vine-box flex h-full min-w-0 flex-col rounded-3xl bg-surface shadow-xs ${
        isBento ? 'p-3' : 'p-4 sm:p-5'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2
            id="countdowns-heading"
            className={`font-bold tracking-tight text-ink ${
              isBento ? 'text-sm' : 'text-lg'
            }`}
          >
            Countdowns
          </h2>
          {!isBento && (
            <p className="text-xs text-ink-muted">
              Trips, birthdays &amp; favorite days ahead
            </p>
          )}
        </div>

        {!isComposing && (
          <button
            type="button"
            onClick={openNewCountdown}
            className={`inline-flex items-center gap-1 rounded-full border border-border-subtle bg-surface-muted font-semibold text-ink transition hover:bg-sage-soft hover:text-sage-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
              isBento ? 'h-8 px-2.5 text-[11px]' : 'min-h-9 px-3 py-1.5 text-xs'
            }`}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add
          </button>
        )}
      </div>

      {statusError && (
        <div
          role="alert"
          className="mt-3 rounded-2xl border border-blush/50 bg-blush-soft px-3.5 py-2 text-xs font-medium text-ink"
        >
          {statusError}
        </div>
      )}

      {isComposing && (
        <form
          onSubmit={handleSubmit}
          className="mt-4 rounded-2xl border border-border-subtle bg-canvas p-4"
        >
          <div className="flex flex-col gap-3">
            <div>
              <label
                htmlFor="countdown-title"
                className="mb-1 block text-xs font-semibold text-ink-muted"
              >
                Title
              </label>
              <input
                id="countdown-title"
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Weekend getaway…"
                className="w-full rounded-xl border border-border-control bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
              />
            </div>

            <div>
              <label
                htmlFor="countdown-date"
                className="mb-1 block text-xs font-semibold text-ink-muted"
              >
                Target date
              </label>
              <input
                id="countdown-date"
                type="date"
                value={targetDate}
                onChange={(event) => setTargetDate(event.target.value)}
                className="w-full rounded-xl border border-border-control bg-surface px-3 py-2 text-sm text-ink focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
              />
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-semibold text-ink-muted">
                Icon
              </span>
              <div className="flex flex-wrap gap-1.5">
                {COUNTDOWN_ICONS.map(({ key, label, Icon }) => {
                  const selected = icon === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setIcon(key)}
                      aria-label={`${label} icon`}
                      aria-pressed={selected}
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                        selected
                          ? 'border-sage bg-sage-soft text-sage-ink'
                          : 'border-border-subtle bg-surface text-ink-muted hover:text-ink'
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-ink-muted">Color</span>
              {COUNTDOWN_COLORS.map((swatch) => {
                const selected = color === swatch.key;
                return (
                  <button
                    key={swatch.key}
                    type="button"
                    onClick={() => setColor(swatch.key)}
                    aria-label={`${swatch.label} countdown color`}
                    aria-pressed={selected}
                    className={`h-6 w-6 rounded-full border-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${swatch.swatch} ${
                      selected ? 'scale-110 ring-2 ring-sage/60' : 'opacity-80 hover:opacity-100'
                    }`}
                  />
                );
              })}
            </div>

            <div>
              <label
                htmlFor="countdown-notes"
                className="mb-1 block text-xs font-semibold text-ink-muted"
              >
                Notes (optional)
              </label>
              <input
                id="countdown-notes"
                type="text"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Notes (optional)"
                className="w-full rounded-xl border border-border-control bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex min-h-9 items-center rounded-full border border-border-subtle bg-surface px-4 py-1.5 text-xs font-semibold text-ink-muted transition hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex min-h-9 items-center rounded-full bg-sage-ink px-4 py-1.5 text-xs font-semibold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage disabled:cursor-not-allowed disabled:opacity-60 dark:bg-sage dark:text-canvas dark:hover:bg-sage-ink"
              >
                {isSaving ? 'Saving…' : editingId ? 'Save' : 'Add countdown'}
              </button>
            </div>
          </div>
        </form>
      )}

      {sortedCountdowns.length === 0 ? (
        <div className="mt-4 flex flex-col items-center rounded-2xl border border-dashed border-border-subtle bg-canvas/70 px-4 py-6 text-center">
          <MabelIllustration mood="celebrating" size={72} label="Mabel ready for upcoming days" />
          <p className="mt-2 text-xs text-ink-muted">
            No upcoming countdowns yet — add something fun to look forward to.
          </p>
        </div>
      ) : (
        <ul
          className={
            isBento && size === 'md' && displayedCountdowns.length >= 2
              ? 'mabs-rail mt-2.5 gap-2 pb-0.5'
              : `${isBento ? 'mt-2.5 gap-2' : 'mt-4 gap-2.5'} flex flex-col`
          }
        >
          {displayedCountdowns.map((item) => {
            const days = computeDaysRemaining(item.target_date);
            const Icon = getIconComponent(item.icon);
            const colorStyle = getColorStyle(item.color);
            const confirmingDelete = confirmDeleteId === item.id;
            const useRailCard =
              isBento && size === 'md' && displayedCountdowns.length >= 2;

            return (
              <li
                key={item.id}
                className={`rounded-2xl border border-border-subtle bg-canvas/80 ${
                  useRailCard
                    ? 'flex min-w-[164px] shrink-0 snap-start flex-col justify-between gap-2 p-2.5'
                    : `flex items-center justify-between gap-3 ${isBento ? 'px-3 py-2' : 'px-3.5 py-3'}`
                } ${days < 0 ? 'opacity-75' : ''}`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${colorStyle.iconBg}`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-ink">
                      {item.title}
                    </p>
                    <p
                      suppressHydrationWarning
                      className={`${size === 'lg' ? 'break-words' : 'truncate'} text-xs text-ink-muted`}
                    >
                      {formatTargetDate(item.target_date)}
                      {item.notes ? ` · ${item.notes}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <span
                    suppressHydrationWarning
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${colorStyle.pill}`}
                  >
                    {formatDaysPill(days)}
                  </span>

                  <button
                    type="button"
                    onClick={() => openEditCountdown(item)}
                    aria-label={`Edit ${item.title}`}
                    title={`Edit ${item.title}`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full text-ink-muted transition hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>

                  {confirmingDelete ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleDelete(item.id)}
                        className="rounded-full bg-ink px-2 py-1 text-[11px] font-semibold text-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        aria-label="Cancel delete"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full text-ink-muted hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(item.id)}
                      aria-label={`Delete ${item.title}`}
                      title={`Delete ${item.title}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full text-ink-muted transition hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
