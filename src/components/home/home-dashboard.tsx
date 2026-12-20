'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  SlidersHorizontal,
  X,
} from '@/components/icons';
import { BulletinBoard } from '@/components/home/bulletin-board';
import { CountdownsWidget } from '@/components/home/countdowns-widget';
import { MabelCareWidget } from '@/components/home/mabel-care-widget';
import {
  ListWidgetCard,
  useHomeListsState,
} from '@/components/home/pinned-list-widgets';
import { useOfflineSyncContext } from '@/components/layout/authenticated-shell';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import {
  BUILTIN_HOME_WIDGETS,
  resolveHomeWidgetOrder,
  type ResolvedHomeWidget,
} from '@/lib/home/widgets';
import type {
  BulletinNoteRow,
  CountdownRow,
  ListItemRow,
  ListRow,
  MabelCareLogRow,
  MabelMood,
} from '@/lib/types/domain';

export interface HomeDashboardProps {
  currentUserId: string;
  currentUserName: string;
  profilesById: Record<string, string>;
  savedWidgetOrder: string[] | null;
  initialNotes: BulletinNoteRow[];
  initialCountdowns: CountdownRow[];
  initialCareLogs: MabelCareLogRow[];
  initialLists: ListRow[];
  initialListItems: ListItemRow[];
  serverLoaded?: {
    notes: boolean;
    countdowns: boolean;
    careLogs: boolean;
    lists: boolean;
    listItems: boolean;
  };
}

interface GreetingState {
  heading: string;
  subtitle: string;
  mood: MabelMood;
}

function getFirstName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return 'friend';
  return trimmed.split(/\s+/)[0] ?? trimmed;
}

function getTimeOfDayGreeting(firstName: string, hour: number): GreetingState {
  if (hour >= 5 && hour < 12) {
    return {
      heading: `Good morning, ${firstName}`,
      subtitle: "Mabel's ready for a cozy start to the day.",
      mood: 'happy',
    };
  }
  if (hour >= 12 && hour < 17) {
    return {
      heading: `Good afternoon, ${firstName}`,
      subtitle: "Hope your day's going smoothly — check in anytime.",
      mood: 'loaf',
    };
  }
  if (hour >= 17 && hour < 21) {
    return {
      heading: `Good evening, ${firstName}`,
      subtitle: 'Time to wind down and see what needs doing tonight.',
      mood: 'loaf',
    };
  }
  return {
    heading: `Cozy night, ${firstName}`,
    subtitle: "Mabel's already curled up for the evening.",
    mood: 'sleepy',
  };
}

function getWidgetLabel(widget: ResolvedHomeWidget): string {
  return widget.kind === 'builtin' ? widget.label : widget.list.name;
}

export function HomeDashboard({
  currentUserId,
  currentUserName,
  profilesById,
  savedWidgetOrder,
  initialNotes,
  initialCountdowns,
  initialCareLogs,
  initialLists,
  initialListItems,
  serverLoaded = {
    notes: true,
    countdowns: true,
    careLogs: true,
    lists: true,
    listItems: true,
  },
}: HomeDashboardProps) {
  const { triggerSync } = useOfflineSyncContext();
  const firstName = getFirstName(currentUserName);

  const [greeting, setGreeting] = useState<GreetingState>(() => ({
    heading: `Welcome home, ${firstName}`,
    subtitle: "Maya & Sheridan's cozy home base, starring Mabel.",
    mood: 'happy',
  }));

  useEffect(() => {
    setGreeting(getTimeOfDayGreeting(firstName, new Date().getHours()));
  }, [firstName]);

  const {
    lists,
    itemsByListId,
    draftInputs,
    setDraftInputs,
    statusError: listStatusError,
    handleQuickAdd,
    handleToggleCheck,
  } = useHomeListsState({
    allLists: initialLists,
    initialItems: initialListItems,
    currentUserId,
    listsServerLoaded: serverLoaded.lists,
    itemsServerLoaded: serverLoaded.listItems,
    onMutationQueued: triggerSync,
  });

  const [widgetOrder, setWidgetOrder] = useState<string[] | null>(
    savedWidgetOrder
  );
  const [isReordering, setIsReordering] = useState(false);
  const [isCustomizing, setIsCustomizing] = useState(false);
  const [draftOrder, setDraftOrder] = useState<string[]>([]);
  const [isSavingLayout, setIsSavingLayout] = useState(false);
  const [layoutError, setLayoutError] = useState<string | null>(null);

  const activeWidgets = useMemo(
    () => resolveHomeWidgetOrder(widgetOrder, lists),
    [widgetOrder, lists]
  );

  useEffect(() => {
    if (!isCustomizing) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsCustomizing(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCustomizing]);

  function openCustomizeDrawer() {
    setDraftOrder(activeWidgets.map((widget) => widget.id));
    setLayoutError(null);
    setIsCustomizing(true);
  }

  function toggleInDraft(widgetId: string) {
    setLayoutError(null);
    setDraftOrder((prev) =>
      prev.includes(widgetId)
        ? prev.filter((id) => id !== widgetId)
        : [...prev, widgetId]
    );
  }

  function moveInOrderList(
    order: string[],
    widgetId: string,
    direction: -1 | 1
  ): string[] {
    const index = order.indexOf(widgetId);
    if (index === -1) return order;
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= order.length) return order;
    const next = [...order];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    return next;
  }

  async function persistWidgetOrder(
    nextOrder: string[] | null,
    closeDrawer: boolean
  ) {
    if (nextOrder !== null && nextOrder.length === 0) {
      setLayoutError('Keep at least one widget on Home, or reset to defaults.');
      return;
    }

    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setLayoutError(
        "Couldn't save layout while offline — try again when connected."
      );
      return;
    }

    setIsSavingLayout(true);
    setLayoutError(null);

    try {
      const { error } = await supabase
        .from('profiles')
        .update({ dashboard_widget_order: nextOrder })
        .eq('id', currentUserId);
      if (error) throw error;
      setWidgetOrder(nextOrder);
      if (closeDrawer) {
        setIsCustomizing(false);
      }
    } catch {
      setLayoutError(
        "Couldn't save your widget layout right now. Try again shortly."
      );
    } finally {
      setIsSavingLayout(false);
    }
  }

  async function moveWidgetInline(widgetId: string, direction: -1 | 1) {
    const currentIds = activeWidgets.map((widget) => widget.id);
    const nextOrder = moveInOrderList(currentIds, widgetId, direction);
    if (nextOrder === currentIds) return;
    setWidgetOrder(nextOrder);
    await persistWidgetOrder(nextOrder, false);
  }

  const orderedDraftWidgets = useMemo(
    () =>
      draftOrder.length === 0
        ? []
        : resolveHomeWidgetOrder(draftOrder, lists).filter((widget) =>
            draftOrder.includes(widget.id)
          ),
    [draftOrder, lists]
  );

  const availableBuiltinWidgets = useMemo(
    () => BUILTIN_HOME_WIDGETS.filter((w) => !draftOrder.includes(w.id)),
    [draftOrder]
  );

  const availableListWidgets = useMemo(
    () => lists.filter((list) => !draftOrder.includes(list.id)),
    [draftOrder, lists]
  );

  return (
    <div className="flex flex-col gap-5">
      {/* Cozy Greeting Header */}
      <section className="vine-box flex flex-col-reverse items-center justify-between gap-4 rounded-3xl bg-surface px-5 py-4 shadow-xs sm:flex-row sm:px-6 sm:py-5">
        <div className="text-center sm:text-left">
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            {greeting.heading}
          </h1>
          <p className="mt-1 text-sm text-ink-muted">{greeting.subtitle}</p>
        </div>

        <div className="shrink-0">
          <MabelIllustration
            mood={greeting.mood}
            size={96}
            label="Mabel greeting you home"
          />
        </div>
      </section>

      {/* Home Layout Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs font-medium text-ink-muted">
          {isReordering
            ? 'Move any widget up or down — saves automatically to your Home'
            : 'Your personal Home widgets'}
        </p>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setLayoutError(null);
              setIsReordering((prev) => !prev);
            }}
            aria-pressed={isReordering}
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
              isReordering
                ? 'border-sage bg-sage-soft text-sage-ink'
                : 'border-border-subtle bg-surface text-ink shadow-2xs hover:bg-sage-soft hover:text-sage-ink'
            }`}
          >
            {isReordering ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Done
              </>
            ) : (
              <>
                <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
                Reorder
              </>
            )}
          </button>

          <button
            type="button"
            onClick={openCustomizeDrawer}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border-subtle bg-surface px-4 py-2 text-xs font-semibold text-ink shadow-2xs transition hover:bg-sage-soft hover:text-sage-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            Customize
          </button>
        </div>
      </div>

      {layoutError && !isCustomizing && (
        <div
          role="alert"
          className="rounded-2xl border border-blush/50 bg-blush-soft px-4 py-2.5 text-xs font-medium text-ink"
        >
          {layoutError}
        </div>
      )}

      {listStatusError && (
        <div
          role="alert"
          className="rounded-2xl border border-blush/50 bg-blush-soft px-4 py-2.5 text-xs font-medium text-ink"
        >
          {listStatusError}
        </div>
      )}

      {/* Unified Movable Home Widget Grid */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        {activeWidgets.map((widget, index) => {
          const label = getWidgetLabel(widget);
          const spanClass =
            widget.id === 'widget:bulletin' ? 'md:col-span-2 xl:col-span-2' : '';

          return (
            <div
              key={widget.id}
              data-widget-id={widget.id}
              className={`flex min-w-0 flex-col gap-2 ${spanClass}`}
            >
              {isReordering && (
                <div className="flex items-center justify-between gap-2 rounded-2xl border border-sage/35 bg-sage-soft/60 px-3 py-1.5">
                  <span className="truncate text-xs font-semibold text-sage-ink">
                    {label}
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void moveWidgetInline(widget.id, -1)}
                      disabled={index === 0}
                      aria-label={`Move ${label} up`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-surface text-ink transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                    >
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void moveWidgetInline(widget.id, 1)}
                      disabled={index === activeWidgets.length - 1}
                      aria-label={`Move ${label} down`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-surface text-ink transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                    >
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}

              {widget.kind === 'list' ? (
                <ListWidgetCard
                  list={widget.list}
                  listItems={itemsByListId.get(widget.list.id) ?? []}
                  inputValue={draftInputs[widget.list.id] ?? ''}
                  onInputChange={(value) =>
                    setDraftInputs((prev) => ({
                      ...prev,
                      [widget.list.id]: value,
                    }))
                  }
                  onQuickAdd={(event) => void handleQuickAdd(event, widget.list)}
                  onToggleCheck={(item) => void handleToggleCheck(item)}
                />
              ) : widget.id === 'widget:bulletin' ? (
                <BulletinBoard
                  initialNotes={initialNotes}
                  currentUserId={currentUserId}
                  profilesById={profilesById}
                  serverLoaded={serverLoaded.notes}
                />
              ) : widget.id === 'widget:mabel-care' ? (
                <MabelCareWidget
                  initialLogs={initialCareLogs}
                  currentUserId={currentUserId}
                  currentUserName={currentUserName}
                  profilesById={profilesById}
                  serverLoaded={serverLoaded.careLogs}
                  onMutationQueued={triggerSync}
                />
              ) : (
                <CountdownsWidget
                  initialCountdowns={initialCountdowns}
                  currentUserId={currentUserId}
                  serverLoaded={serverLoaded.countdowns}
                />
              )}
            </div>
          );
        })}
      </div>

      {/* Customize Home Drawer */}
      {isCustomizing && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 backdrop-blur-[2px] sm:items-center sm:justify-end"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setIsCustomizing(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="customize-home-title"
            className="flex max-h-[88dvh] w-full flex-col rounded-t-3xl border border-border-subtle bg-surface shadow-xl sm:h-full sm:max-h-dvh sm:max-w-md sm:rounded-t-none sm:rounded-l-3xl"
          >
            <div className="flex items-center justify-between border-b border-border-subtle px-5 py-4">
              <div>
                <h2
                  id="customize-home-title"
                  className="text-base font-bold text-ink"
                >
                  Customize Home
                </h2>
                <p className="text-xs text-ink-muted">
                  Show, hide, and reorder every widget on your Home screen
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCustomizing(false)}
                aria-label="Close customize drawer"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-surface-muted text-ink transition hover:bg-sage-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4">
              {layoutError && (
                <div
                  role="alert"
                  className="mb-3 rounded-2xl border border-blush/50 bg-blush-soft px-3.5 py-2 text-xs font-medium text-ink"
                >
                  {layoutError}
                </div>
              )}

              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                On your Home
              </p>

              {orderedDraftWidgets.length === 0 ? (
                <p className="mb-4 rounded-2xl border border-dashed border-border-subtle bg-canvas px-3 py-4 text-center text-xs text-ink-muted">
                  No widgets selected — toggle widgets below or reset to defaults.
                </p>
              ) : (
                <ul className="mb-5 flex flex-col gap-2">
                  {orderedDraftWidgets.map((widget, index) => {
                    const label = getWidgetLabel(widget);
                    return (
                      <li
                        key={widget.id}
                        className="flex items-center justify-between gap-2 rounded-2xl border border-sage/35 bg-sage-soft/50 px-3 py-2.5"
                      >
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked
                            onChange={() => toggleInDraft(widget.id)}
                            className="h-4 w-4 rounded accent-sage"
                          />
                          <span className="truncate text-sm font-semibold text-ink">
                            {label}
                          </span>
                        </label>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setDraftOrder((prev) =>
                                moveInOrderList(prev, widget.id, -1)
                              )
                            }
                            disabled={index === 0}
                            aria-label={`Move ${label} up in drawer`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-surface text-ink transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                          >
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDraftOrder((prev) =>
                                moveInOrderList(prev, widget.id, 1)
                              )
                            }
                            disabled={index === orderedDraftWidgets.length - 1}
                            aria-label={`Move ${label} down in drawer`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-surface text-ink transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                          >
                            <ArrowDown
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              {(availableBuiltinWidgets.length > 0 ||
                availableListWidgets.length > 0) && (
                <>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Available widgets &amp; lists
                  </p>
                  <ul className="flex flex-col gap-2">
                    {availableBuiltinWidgets.map((widget) => (
                      <li
                        key={widget.id}
                        className="flex items-center gap-2.5 rounded-2xl border border-border-subtle bg-canvas px-3 py-2.5"
                      >
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={false}
                            onChange={() => toggleInDraft(widget.id)}
                            className="h-4 w-4 rounded accent-sage"
                          />
                          <span className="truncate text-sm font-medium text-ink">
                            {widget.label}
                          </span>
                        </label>
                      </li>
                    ))}
                    {availableListWidgets.map((list) => (
                      <li
                        key={list.id}
                        className="flex items-center gap-2.5 rounded-2xl border border-border-subtle bg-canvas px-3 py-2.5"
                      >
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={false}
                            onChange={() => toggleInDraft(list.id)}
                            className="h-4 w-4 rounded accent-sage"
                          />
                          <span className="truncate text-sm font-medium text-ink">
                            {list.name}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle px-5 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              <button
                type="button"
                disabled={isSavingLayout}
                onClick={() => void persistWidgetOrder(null, true)}
                className="inline-flex min-h-10 items-center rounded-full border border-border-subtle bg-surface px-4 py-2 text-xs font-semibold text-ink-muted transition hover:bg-surface-muted hover:text-ink disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
              >
                Reset to defaults
              </button>
              <button
                type="button"
                disabled={isSavingLayout}
                onClick={() => void persistWidgetOrder(draftOrder, true)}
                className="inline-flex min-h-10 items-center rounded-full bg-sage-ink px-5 py-2 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas dark:hover:bg-sage-ink"
              >
                {isSavingLayout ? 'Saving…' : 'Save layout'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
