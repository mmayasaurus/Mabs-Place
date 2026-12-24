'use client';

import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import Link from 'next/link';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Dices,
  Film,
  ListChecks,
  MapPin,
  Plus,
  ShoppingBasket,
  SlidersHorizontal,
  Sparkles,
  X,
} from '@/components/icons';
import { WidgetTitle } from '@/components/home/widget-title';
import { useLayoutStyle } from '@/components/layout/authenticated-shell';
import {
  markLinkedRemindersCancelled,
  restoreLinkedReminders,
} from '@/lib/lists/calendar-link';
import {
  useHomeRealtimeTable,
  type HomeRealtimePayload,
} from '@/components/home/home-realtime-context';
import {
  createClientUuid,
  reconcileQueuedEntity,
  tryCreateBrowserSupabaseClient,
} from '@/lib/home/client-utils';
import { normalizeWatchMetadata } from '@/lib/lists/schemas';
import {
  isBuiltinHomeWidgetId,
  isToolHomeWidgetId,
  resolveDefaultPinnedLists,
} from '@/lib/home/widgets';
import {
  computeSafeClientUpdatedAt,
  enqueueMutation,
  getPendingMutations,
  mergeByUpdatedAt,
  readCache,
  writeCache,
  writeCacheForListIds,
} from '@/lib/offline/sync-engine';
import type { HomeWidgetSize, ListItemRow, ListRow, PersonTag } from '@/lib/types/domain';

export const WIDGET_ITEMS_PER_PAGE = 10;

export interface PinnedListWidgetsProps {
  allLists: ListRow[];
  initialItems: ListItemRow[];
  savedWidgetOrder: string[] | null;
  currentUserId: string;
  listsServerLoaded?: boolean;
  itemsServerLoaded?: boolean;
  onMutationQueued?: () => void | Promise<void>;
}

export function resolveUserWidgetOrder(
  savedListIds: string[] | null,
  allLists: ListRow[]
): ListRow[] {
  const byId = new Map(allLists.map((list) => [list.id, list]));

  if (savedListIds && savedListIds.length > 0) {
    const seen = new Set<string>();
    const resolved: ListRow[] = [];
    for (const id of savedListIds) {
      if (seen.has(id) || isBuiltinHomeWidgetId(id) || isToolHomeWidgetId(id)) {
        continue;
      }
      const found = byId.get(id);
      if (found) {
        seen.add(id);
        resolved.push(found);
      }
    }
    if (resolved.length > 0) {
      return resolved;
    }
  }

  return resolveDefaultPinnedLists(allLists);
}

function getListIcon(list: ListRow) {
  switch (list.icon) {
    case 'shopping-basket':
      return ShoppingBasket;
    case 'film':
      return Film;
    case 'check-square':
      return CheckSquare;
    case 'map-pin':
      return MapPin;
    case 'sparkles':
      return Sparkles;
    default:
      break;
  }

  switch (list.type) {
    case 'grocery':
      return ShoppingBasket;
    case 'watch':
      return Film;
    case 'todo':
      return CheckSquare;
    case 'place':
      return MapPin;
    case 'bucket':
      return Sparkles;
    default:
      return ListChecks;
  }
}

function getListAccent(color: string): string {
  switch (color) {
    case 'blush':
      return 'bg-blush-soft text-ink';
    case 'olive':
      return 'bg-olive/20 text-ink dark:bg-olive/25';
    default:
      return 'bg-sage-soft text-sage-ink';
  }
}

function sortLists(lists: ListRow[]): ListRow[] {
  return [...lists].sort((a, b) => {
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
    return a.created_at.localeCompare(b.created_at);
  });
}

function sortItems(items: ListItemRow[]): ListItemRow[] {
  return [...items].sort((a, b) => {
    if (a.is_checked !== b.is_checked) return a.is_checked ? 1 : -1;
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
    return a.created_at.localeCompare(b.created_at);
  });
}

function formatPersonTag(tag: ListItemRow['person_tag']): string | null {
  if (tag === 'maya') return 'Maya';
  if (tag === 'sheridan') return 'Sheridan';
  if (tag === 'both') return 'Both';
  return null;
}

export interface UseHomeListsStateOptions {
  allLists: ListRow[];
  initialItems: ListItemRow[];
  currentUserId: string;
  listsServerLoaded?: boolean;
  itemsServerLoaded?: boolean;
  loadedListIds?: readonly string[];
  onMutationQueued?: () => void | Promise<void>;
}

export function useHomeListsState({
  allLists,
  initialItems,
  currentUserId,
  listsServerLoaded = true,
  itemsServerLoaded = true,
  loadedListIds,
  onMutationQueued,
}: UseHomeListsStateOptions) {
  const [lists, setLists] = useState<ListRow[]>(() => sortLists(allLists));
  const [items, setItems] = useState<ListItemRow[]>(() =>
    sortItems(initialItems)
  );
  const [draftInputs, setDraftInputs] = useState<Record<string, string>>({});
  const [statusError, setStatusError] = useState<string | null>(null);

  const itemsRef = useRef<ListItemRow[]>(items);
  itemsRef.current = items;
  const listsRef = useRef<ListRow[]>(lists);
  listsRef.current = lists;
  const listsMutatedRef = useRef(false);
  const itemsMutatedRef = useRef(false);
  const loadedListIdsRef = useRef<Set<string>>(new Set(loadedListIds ?? []));
  const onMutationQueuedRef = useRef(onMutationQueued);
  onMutationQueuedRef.current = onMutationQueued;
  const loadedListIdsSig = loadedListIds ? loadedListIds.join('|') : '';

  const persistItemsCache = useCallback(
    (nextItems: ListItemRow[]) => {
      if (loadedListIds && loadedListIds.length > 0) {
        const activeLoadedIds = Array.from(loadedListIdsRef.current);
        void writeCacheForListIds(
          activeLoadedIds,
          nextItems.filter((item) => loadedListIdsRef.current.has(item.list_id))
        ).catch(() => {});
      } else {
        void writeCache('list_items', nextItems).catch(() => {});
      }
    },
    [loadedListIds]
  );

  const fetchMissingListItems = useCallback(
    async (listIds: readonly string[]) => {
      const missing = listIds.filter(
        (id) => id && !loadedListIdsRef.current.has(id)
      );
      if (missing.length === 0) return;
      const supabase = tryCreateBrowserSupabaseClient();
      if (!supabase) return;
      try {
        const { data, error } = await supabase
          .from('list_items')
          .select('*')
          .in('list_id', missing);
        if (error || !Array.isArray(data)) return;
        for (const id of missing) {
          loadedListIdsRef.current.add(id);
        }
        const fetched = data as ListItemRow[];
        const merged = sortItems(mergeByUpdatedAt(itemsRef.current, fetched));
        itemsRef.current = merged;
        setItems(merged);
        void writeCacheForListIds(missing, fetched).catch(() => {});
      } catch {
        // Ignore transient offline error; cached items remain displayed.
      }
    },
    []
  );

  const itemsByListId = useMemo(() => {
    const map = new Map<string, ListItemRow[]>();
    for (const item of items) {
      const existing = map.get(item.list_id);
      if (existing) {
        existing.push(item);
      } else {
        map.set(item.list_id, [item]);
      }
    }
    for (const [listId, group] of map.entries()) {
      map.set(listId, sortItems(group));
    }
    return map;
  }, [items]);

  useEffect(() => {
    let active = true;

    if (listsServerLoaded) {
      if (!listsMutatedRef.current) {
        void writeCache('lists', listsRef.current).catch(() => {});
      }
    } else {
      readCache<ListRow>('lists')
        .then((cached) => {
          if (!active || listsMutatedRef.current) return;
          if (cached.length > 0) {
            const hydrated = sortLists(cached);
            listsRef.current = hydrated;
            setLists(hydrated);
          }
        })
        .catch(() => {});
    }

    Promise.all([
      readCache<ListItemRow>('list_items'),
      getPendingMutations(),
    ])
      .then(([cached, pending]) => {
        if (!active || itemsMutatedRef.current) return;
        const base = itemsServerLoaded ? itemsRef.current : cached;
        const hasPendingForItems = pending.some(
          (m) => m.entity === 'list_items'
        );
        if (itemsServerLoaded && !hasPendingForItems) {
          if (loadedListIdsSig) {
            const ids = loadedListIdsSig.split('|').filter(Boolean);
            for (const id of ids) loadedListIdsRef.current.add(id);
            const idSet = new Set(ids);
            void writeCacheForListIds(
              ids,
              base.filter((item) => idSet.has(item.list_id))
            ).catch(() => {});
            const cachedNotLoaded = cached.filter(
              (item) => !idSet.has(item.list_id)
            );
            if (cachedNotLoaded.length > 0) {
              const merged = sortItems([...base, ...cachedNotLoaded]);
              itemsRef.current = merged;
              setItems(merged);
            }
          } else {
            void writeCache('list_items', base).catch(() => {});
          }
          return;
        }
        const reconciled = sortItems(
          reconcileQueuedEntity(base, cached, pending, 'list_items')
        );
        itemsRef.current = reconciled;
        setItems(reconciled);
        persistItemsCache(reconciled);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [listsServerLoaded, itemsServerLoaded, loadedListIdsSig, persistItemsCache]);

  const handleRealtimeLists = (payload: HomeRealtimePayload) => {
    listsMutatedRef.current = true;
    const prev = listsRef.current;
    let next: ListRow[];
    if (payload.eventType === 'DELETE') {
      const deletedId = (payload.old as { id?: string } | null)?.id;
      if (!deletedId) return;
      next = prev.filter((list) => list.id !== deletedId);
    } else {
      const incoming = payload.new as ListRow;
      if (!incoming?.id) return;
      next = sortLists(mergeByUpdatedAt(prev, [incoming]));
    }
    listsRef.current = next;
    setLists(next);
    void writeCache('lists', next).catch(() => {});
  };

  const handleRealtimeListItems = (payload: HomeRealtimePayload) => {
    itemsMutatedRef.current = true;
    const prev = itemsRef.current;
    let next: ListItemRow[];
    if (payload.eventType === 'DELETE') {
      const deletedId = (payload.old as { id?: string } | null)?.id;
      if (!deletedId) return;
      next = prev.filter((item) => item.id !== deletedId);
    } else {
      const incoming = payload.new as ListItemRow;
      if (!incoming?.id) return;
      next = sortItems(mergeByUpdatedAt(prev, [incoming]));
    }
    itemsRef.current = next;
    setItems(next);
    persistItemsCache(next);
  };

  const listsMultiplexed = useHomeRealtimeTable('lists', handleRealtimeLists);
  const itemsMultiplexed = useHomeRealtimeTable('list_items', handleRealtimeListItems);
  const isMultiplexed = listsMultiplexed && itemsMultiplexed;

  useEffect(() => {
    if (isMultiplexed) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel('home:pinned_lists')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'lists' },
        (payload) => handleRealtimeLists(payload as HomeRealtimePayload)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'list_items' },
        (payload) => handleRealtimeListItems(payload as HomeRealtimePayload)
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [isMultiplexed]);

  const handleQuickAddTitle = useCallback(
    async (
      list: ListRow,
      rawTitle: string,
      extras?: { dueDate?: string | null; personTag?: PersonTag | null }
    ): Promise<boolean> => {
      const title = rawTitle.trim();
      if (!title) return false;

      itemsMutatedRef.current = true;
      setStatusError(null);

      const existingForList = itemsRef.current.filter(
        (item) => item.list_id === list.id
      );
      const latestRemoteUpdatedAt = existingForList.reduce<string | null>(
        (latest, entry) =>
          !latest || Date.parse(entry.updated_at) > Date.parse(latest)
            ? entry.updated_at
            : latest,
        null
      );
      const nowIso = computeSafeClientUpdatedAt(latestRemoteUpdatedAt);
      const itemId = createClientUuid();
      const maxSort = existingForList.reduce(
        (max, item) => (item.sort_order > max ? item.sort_order : max),
        0
      );

      const newItem: ListItemRow = {
        id: itemId,
        list_id: list.id,
        title,
        notes: null,
        url: null,
        is_checked: false,
        checked_at: null,
        checked_by: null,
        due_date: extras?.dueDate || null,
        person_tag: extras?.personTag || null,
        metadata: {},
        add_to_calendar: false,
        linked_event_id: null,
        memory_note: null,
        memory_photos: [],
        sort_order: maxSort + 1,
        created_by: currentUserId || null,
        updated_by: currentUserId || null,
        created_at: nowIso,
        updated_at: nowIso,
      };

      const nextItems = sortItems([...itemsRef.current, newItem]);
      itemsRef.current = nextItems;
      setItems(nextItems);

      try {
        await enqueueMutation({
          id: createClientUuid(),
          entity: 'list_items',
          op: 'upsert',
          recordId: itemId,
          payload: { ...newItem },
          clientUpdatedAt: nowIso,
        });
      } catch {
        const rolledBack = sortItems(
          itemsRef.current.filter((entry) => entry.id !== itemId)
        );
        itemsRef.current = rolledBack;
        setItems(rolledBack);
        persistItemsCache(rolledBack);
        setStatusError(
          `Couldn't save "${title}" on this device. Please try again.`
        );
        return false;
      }

      persistItemsCache(itemsRef.current);
      try {
        await onMutationQueuedRef.current?.();
      } catch {
        // Mutation stays safely queued for the next sync retry.
      }
      return true;
    },
    [currentUserId, persistItemsCache]
  );

  async function handleQuickAdd(
    event: FormEvent<HTMLFormElement>,
    list: ListRow
  ) {
    event.preventDefault();
    const raw = draftInputs[list.id] ?? '';
    const title = raw.trim();
    if (!title) return;
    setDraftInputs((prev) => ({ ...prev, [list.id]: '' }));
    const ok = await handleQuickAddTitle(list, title);
    if (!ok) {
      setDraftInputs((prev) =>
        prev[list.id] ? prev : { ...prev, [list.id]: title }
      );
    }
  }

  const handleToggleCheck = useCallback(
    async (item: ListItemRow) => {
      itemsMutatedRef.current = true;
      setStatusError(null);
      const nowIso = computeSafeClientUpdatedAt(item.updated_at);
      const nextChecked = !item.is_checked;
      const updatedItem: ListItemRow = {
        ...item,
        is_checked: nextChecked,
        checked_at: nextChecked ? nowIso : null,
        checked_by: nextChecked ? currentUserId || null : null,
        updated_by: currentUserId || null,
        updated_at: nowIso,
      };

      const nextItems = sortItems(
        itemsRef.current.map((entry) =>
          entry.id === item.id ? updatedItem : entry
        )
      );
      itemsRef.current = nextItems;
      setItems(nextItems);

      try {
        await enqueueMutation({
          id: createClientUuid(),
          entity: 'list_items',
          op: 'upsert',
          recordId: item.id,
          payload: { ...updatedItem },
          clientUpdatedAt: nowIso,
        });
      } catch {
        const rolledBack = sortItems(
          itemsRef.current.map((entry) =>
            entry.id === item.id && entry.updated_at === nowIso ? item : entry
          )
        );
        itemsRef.current = rolledBack;
        setItems(rolledBack);
        persistItemsCache(rolledBack);
        setStatusError(
          `Couldn't update "${item.title}" on this device. Please try again.`
        );
        return;
      }

      persistItemsCache(itemsRef.current);
      if (
        updatedItem.linked_event_id &&
        (typeof navigator === 'undefined' || navigator.onLine !== false)
      ) {
        void (nextChecked
          ? markLinkedRemindersCancelled(updatedItem)
          : restoreLinkedReminders(updatedItem));
      }
      try {
        await onMutationQueuedRef.current?.();
      } catch {
        // Mutation stays safely queued for the next sync retry.
      }
    },
    [currentUserId, persistItemsCache]
  );

  return {
    lists,
    itemsByListId,
    draftInputs,
    setDraftInputs,
    statusError,
    handleQuickAdd,
    handleQuickAddTitle,
    handleToggleCheck,
    fetchMissingListItems,
  };
}

export interface ListWidgetCardProps {
  list: ListRow;
  listItems: ListItemRow[];
  inputValue?: string;
  onInputChange?: (value: string) => void;
  onQuickAdd?: (event: FormEvent<HTMLFormElement>) => void;
  onQuickAddTitle?: (list: ListRow, title: string) => void | Promise<boolean>;
  onToggleCheck: (item: ListItemRow) => void;
  size?: HomeWidgetSize;
}

export const ListWidgetCard = memo(function ListWidgetCard({
  list,
  listItems,
  inputValue,
  onInputChange,
  onQuickAdd,
  onQuickAddTitle,
  onToggleCheck,
  size = 'md',
}: ListWidgetCardProps) {
  const Icon = getListIcon(list);
  const accent = getListAccent(list.color);
  const uncheckedCount = listItems.filter((item) => !item.is_checked).length;
  const [page, setPage] = useState(1);
  const [showSmQuickAdd, setShowSmQuickAdd] = useState(false);
  const [localDraft, setLocalDraft] = useState('');
  const prevCountRef = useRef(listItems.length);
  const jumpToEndOnAddRef = useRef(false);
  const useLocalDraft = Boolean(onQuickAddTitle);
  const currentDraft = useLocalDraft ? localDraft : inputValue ?? '';
  const handleDraftChange = (val: string) => {
    if (useLocalDraft) {
      setLocalDraft(val);
    } else {
      onInputChange?.(val);
    }
  };
  const submitQuickAdd = (event: FormEvent<HTMLFormElement>, closeSm = false) => {
    if (currentDraft.trim()) {
      jumpToEndOnAddRef.current = true;
      if (closeSm) setShowSmQuickAdd(false);
    }
    if (onQuickAddTitle) {
      event.preventDefault();
      const trimmed = currentDraft.trim();
      if (!trimmed) return;
      setLocalDraft('');
      void onQuickAddTitle(list, trimmed);
      return;
    }
    onQuickAdd?.(event);
  };

  const totalPages = Math.max(
    1,
    Math.ceil(listItems.length / WIDGET_ITEMS_PER_PAGE)
  );
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIndex = (safePage - 1) * WIDGET_ITEMS_PER_PAGE;
  const visibleItems = listItems.slice(
    startIndex,
    startIndex + WIDGET_ITEMS_PER_PAGE
  );

  useEffect(() => {
    if (jumpToEndOnAddRef.current && listItems.length > prevCountRef.current) {
      jumpToEndOnAddRef.current = false;
      setPage(
        Math.max(1, Math.ceil(Math.max(1, uncheckedCount) / WIDGET_ITEMS_PER_PAGE))
      );
    }
    prevCountRef.current = listItems.length;
  }, [listItems.length, uncheckedCount]);

  const { layoutStyle } = useLayoutStyle();
  const isBento = layoutStyle === 'bento';

  if (size === 'xs') {
    const firstUnchecked =
      listItems.find((item) => !item.is_checked) ?? null;

    return (
      <article className="vine-box-sm flex h-full min-h-[92px] min-w-0 flex-col justify-between rounded-3xl bg-surface p-2.5 shadow-xs">
        <div className="flex items-center justify-between gap-1.5">
          <Link
            href={`/lists/${list.id}`}
            className="flex min-w-0 flex-1 items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${accent}`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <WidgetTitle as="h3" className="text-xs font-bold text-ink">
              {list.name}
            </WidgetTitle>
          </Link>
          <div className="flex shrink-0 items-center gap-1">
            <span className="rounded-full bg-sage-soft px-1.5 py-0.5 text-[10px] font-bold text-sage-ink">
              {uncheckedCount}
            </span>
            <button
              type="button"
              onClick={() => setShowSmQuickAdd((prev) => !prev)}
              aria-label={`Quick add to ${list.name}`}
              aria-expanded={showSmQuickAdd}
              className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-sage-soft text-sage-ink transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
            >
              {showSmQuickAdd ? (
                <X className="h-3 w-3" aria-hidden="true" />
              ) : (
                <Plus className="h-3 w-3" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {showSmQuickAdd && (
          <form
            onSubmit={(event) => submitQuickAdd(event, true)}
            className="mt-1.5 flex gap-1"
          >
            <input
              type="text"
              value={currentDraft}
              onChange={(event) => handleDraftChange(event.target.value)}
              aria-label={`Add item to ${list.name}`}
              placeholder="Add item…"
              autoFocus
              className="h-9 min-w-0 flex-1 rounded-full border border-border-subtle bg-canvas px-2.5 text-xs text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none"
            />
            <button
              type="submit"
              aria-label={`Add to ${list.name}`}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sage-ink text-white transition hover:opacity-90 dark:bg-sage dark:text-canvas"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </form>
        )}

        {firstUnchecked ? (
          <div className="mt-1.5 flex min-w-0 items-center gap-1.5">
            <input
              type="checkbox"
              checked={firstUnchecked.is_checked}
              onChange={() => onToggleCheck(firstUnchecked)}
              aria-label={`Mark ${firstUnchecked.title} as done`}
              className="h-4 w-4 shrink-0 cursor-pointer rounded accent-sage"
            />
            <Link
              href={`/lists/${list.id}?item=${firstUnchecked.id}`}
              prefetch={false}
              className="min-w-0 flex-1 truncate text-[11px] font-medium text-ink hover:underline"
            >
              {firstUnchecked.title}
            </Link>
          </div>
        ) : (
          <Link
            href={`/lists/${list.id}`}
            className="mt-1.5 truncate text-[11px] font-medium text-ink-muted"
          >
            {listItems.length === 0 ? 'Empty' : 'All done'}
          </Link>
        )}
      </article>
    );
  }

  if (size === 'sm') {
    const uncheckedPreview = listItems
      .filter((item) => !item.is_checked)
      .slice(0, 3);

    return (
      <article
        className={`vine-box-sm flex h-full min-w-0 flex-col justify-between rounded-3xl bg-surface shadow-xs ${
          isBento ? 'min-h-[138px] p-2.5' : 'min-h-[172px] p-3.5'
        }`}
      >
        <div className="flex items-center justify-between gap-1.5">
          <Link
            href={`/lists/${list.id}`}
            className="flex min-w-0 flex-1 items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            <span
              className={`flex shrink-0 items-center justify-center rounded-xl ${
                isBento ? 'h-7 w-7' : 'h-8 w-8'
              } ${accent}`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <WidgetTitle as="h3" className="text-sm font-bold text-ink">
              {list.name}
            </WidgetTitle>
          </Link>
          <div className="flex shrink-0 items-center gap-1">
            <span className="rounded-full bg-sage-soft px-1.5 py-0.5 text-[10px] font-bold text-sage-ink">
              {uncheckedCount}
            </span>
            <button
              type="button"
              onClick={() => setShowSmQuickAdd((prev) => !prev)}
              aria-label={`Quick add to ${list.name}`}
              aria-expanded={showSmQuickAdd}
              className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-sage-soft text-sage-ink transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
            >
              {showSmQuickAdd ? (
                <X className="h-3 w-3" aria-hidden="true" />
              ) : (
                <Plus className="h-3 w-3" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {showSmQuickAdd && (
          <form
            onSubmit={(event) => submitQuickAdd(event, true)}
            className="mt-1.5 flex gap-1"
          >
            <input
              type="text"
              value={currentDraft}
              onChange={(event) => handleDraftChange(event.target.value)}
              aria-label={`Add item to ${list.name}`}
              placeholder="Add item…"
              autoFocus
              className="h-9 min-w-0 flex-1 rounded-full border border-border-subtle bg-canvas px-2.5 text-xs text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none"
            />
            <button
              type="submit"
              aria-label={`Add to ${list.name}`}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sage-ink text-white transition hover:opacity-90 dark:bg-sage dark:text-canvas"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </form>
        )}

        {uncheckedPreview.length === 0 ? (
          <Link
            href={`/lists/${list.id}`}
            className="mt-2 flex flex-1 items-center justify-center rounded-2xl border border-dashed border-border-subtle bg-canvas/70 px-2 py-2.5 text-center text-[11px] font-medium text-ink-muted"
          >
            {listItems.length === 0 ? 'Empty list' : 'All caught up'}
          </Link>
        ) : (
          <ul
            className={`mt-2 flex flex-1 flex-col ${
              isBento ? 'divide-y divide-border-subtle/60' : 'gap-1.5'
            }`}
          >
            {uncheckedPreview.map((item) => (
              <li
                key={item.id}
                className={`flex min-w-0 items-center gap-2 ${
                  isBento ? 'py-1' : ''
                }`}
              >
                <input
                  type="checkbox"
                  checked={item.is_checked}
                  onChange={() => onToggleCheck(item)}
                  aria-label={`Mark ${item.title} as done`}
                  className="h-4 w-4 shrink-0 cursor-pointer rounded accent-sage"
                />
                <Link
                  href={`/lists/${list.id}?item=${item.id}`}
                  prefetch={false}
                  className="min-w-0 flex-1 truncate text-xs font-medium text-ink hover:underline"
                >
                  {item.title}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </article>
    );
  }

  if (size === 'tall') {
    const tallItems = listItems.slice(0, 6);

    return (
      <article className="vine-box-sm flex h-full min-h-[260px] min-w-0 flex-col rounded-3xl bg-surface p-2.5 shadow-xs">
        <div className="flex items-center justify-between gap-1.5">
          <Link
            href={`/lists/${list.id}`}
            className="flex min-w-0 flex-1 items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${accent}`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <WidgetTitle as="h3" className="text-sm font-bold text-ink">
              {list.name}
            </WidgetTitle>
          </Link>
          <div className="flex shrink-0 items-center gap-1">
            <span className="rounded-full bg-sage-soft px-1.5 py-0.5 text-[10px] font-bold text-sage-ink">
              {uncheckedCount}
            </span>
          </div>
        </div>

        <form
          onSubmit={(event) => submitQuickAdd(event, false)}
          className="mt-2 flex gap-1.5"
        >
          <input
            type="text"
            value={currentDraft}
            onChange={(event) => handleDraftChange(event.target.value)}
            aria-label={`Add item to ${list.name}`}
            placeholder="Add item…"
            className="h-9 min-w-0 flex-1 rounded-full border border-border-subtle bg-canvas px-2.5 text-xs text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
          />
          <button
            type="submit"
            aria-label={`Add to ${list.name}`}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sage-ink text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </form>

        {tallItems.length === 0 ? (
          <div className="mt-2 flex flex-1 items-center justify-center rounded-2xl border border-dashed border-border-subtle bg-canvas/70 px-2 py-4 text-center text-[11px] text-ink-muted">
            Empty list
          </div>
        ) : (
          <ul className="mt-2 flex flex-1 flex-col divide-y divide-border-subtle/60">
            {tallItems.map((item) => (
              <li
                key={item.id}
                className="flex min-w-0 items-center gap-2 py-1.5"
              >
                <input
                  type="checkbox"
                  checked={item.is_checked}
                  onChange={() => onToggleCheck(item)}
                  aria-label={
                    item.is_checked
                      ? `Mark ${item.title} as not done`
                      : `Mark ${item.title} as done`
                  }
                  className="h-4 w-4 shrink-0 cursor-pointer rounded accent-sage"
                />
                <Link
                  href={`/lists/${list.id}?item=${item.id}`}
                  prefetch={false}
                  className={`min-w-0 flex-1 truncate text-xs hover:underline ${
                    item.is_checked
                      ? 'text-ink-muted line-through'
                      : 'font-medium text-ink'
                  }`}
                >
                  {item.title}
                </Link>
              </li>
            ))}
          </ul>
        )}

        <Link
          href={`/lists/${list.id}`}
          className="mt-2 inline-flex items-center justify-center gap-1 rounded-full bg-canvas px-2 py-1 text-[11px] font-semibold text-sage-ink transition hover:bg-sage-soft"
        >
          Open list
          <ArrowRight className="h-3 w-3" aria-hidden="true" />
        </Link>
      </article>
    );
  }

  return (
    <article
      className={`vine-box flex h-full min-w-0 flex-col rounded-3xl bg-surface shadow-xs ${
        isBento ? 'p-3' : 'p-4 sm:p-5'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span
            className={`flex shrink-0 items-center justify-center ${
              isBento ? 'h-7 w-7 rounded-xl' : 'h-9 w-9 rounded-2xl'
            } ${accent}`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <WidgetTitle
              as="h3"
              className={`font-bold text-ink ${
                isBento ? 'text-sm' : 'text-base'
              }`}
            >
              {list.name}
            </WidgetTitle>
            <p className="text-[11px] font-medium text-ink-muted">
              {uncheckedCount === 0
                ? listItems.length === 0
                  ? 'Empty list'
                  : 'All caught up'
                : `${uncheckedCount} remaining`}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {(list.type === 'watch' ||
            list.type === 'place' ||
            list.type === 'bucket') && (
            <Link
              href={`/lists/${list.id}?tiebreaker=1`}
              className="inline-flex h-7 items-center gap-1 rounded-full border border-border-subtle bg-canvas px-2.5 text-[11px] font-semibold text-ink transition hover:bg-sage-soft hover:text-sage-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
            >
              <Dices className="h-3 w-3" aria-hidden="true" />
              Pick
            </Link>
          )}
          <Link
            href={`/lists/${list.id}`}
            className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-sage-ink transition hover:bg-sage-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            Open
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      <form
        onSubmit={(event) => submitQuickAdd(event, false)}
        className={`flex gap-2 ${isBento ? 'mt-2.5' : 'mt-3.5'}`}
      >
        <input
          type="text"
          value={currentDraft}
          onChange={(event) => handleDraftChange(event.target.value)}
          aria-label={`Add item to ${list.name}`}
          placeholder={`Add to ${list.name}…`}
          className={`min-w-0 flex-1 rounded-full border border-border-subtle bg-canvas text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40 ${
            isBento ? 'h-9 px-3 text-xs' : 'px-3.5 py-2 text-sm'
          }`}
        />
        <button
          type="submit"
          aria-label={`Add to ${list.name}`}
          title={`Add to ${list.name}`}
          className={`inline-flex shrink-0 items-center justify-center rounded-full bg-sage-ink text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas dark:hover:bg-sage-ink ${
            isBento ? 'h-9 w-9' : 'h-10 w-10'
          }`}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>

      {listItems.length === 0 ? (
        <p
          className={`rounded-2xl border border-dashed border-border-subtle bg-canvas/60 px-3 text-center text-xs text-ink-muted ${
            isBento ? 'mt-2.5 py-3.5' : 'mt-4 py-5'
          }`}
        >
          Nothing here yet — add the first item above.
        </p>
      ) : (
        <>
          <ul
            className={
              isBento
                ? 'mt-2 flex flex-col divide-y divide-border-subtle/60'
                : 'mt-3.5 flex flex-col gap-1.5'
            }
          >
            {visibleItems.map((item) => {
              const personLabel = formatPersonTag(item.person_tag);
              const posterUrl =
                list.type === 'watch'
                  ? normalizeWatchMetadata(item.metadata).posterUrl
                  : null;
              return (
                <li
                  key={item.id}
                  className={`flex items-start gap-2.5 transition hover:bg-canvas ${
                    isBento ? 'px-1 py-1.5' : 'rounded-xl px-2 py-1.5'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={item.is_checked}
                    onChange={() => onToggleCheck(item)}
                    aria-label={
                      item.is_checked
                        ? `Mark ${item.title} as not done`
                        : `Mark ${item.title} as done`
                    }
                    className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer rounded-md accent-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                  />
                  <Link
                    href={`/lists/${list.id}?item=${item.id}`}
                    prefetch={false}
                    className="flex min-w-0 flex-1 items-start gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                  >
                    {posterUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={posterUrl}
                        alt=""
                        loading="lazy"
                        className="h-9 w-6 shrink-0 rounded object-cover"
                      />
                    )}
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block text-sm leading-snug ${
                          item.is_checked
                            ? 'text-ink-muted line-through'
                            : 'font-medium text-ink'
                        }`}
                      >
                        {item.title}
                      </span>
                      {size === 'lg' && item.notes && (
                        <span className="mt-0.5 line-clamp-1 block text-xs text-ink-muted">
                          {item.notes}
                        </span>
                      )}
                      {(item.due_date || personLabel) && (
                        <span className="mt-0.5 flex flex-wrap gap-1.5 text-[11px] text-ink-muted">
                          {item.due_date ? <span>Due {item.due_date}</span> : null}
                          {personLabel ? (
                            <span className="rounded-full bg-surface-muted px-1.5 py-0.25 font-medium">
                              {personLabel}
                            </span>
                          ) : null}
                        </span>
                      )}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>

          {totalPages > 1 && (
            <nav
              aria-label={`${list.name} pagination`}
              className="mt-auto flex items-center justify-between gap-2 border-t border-border-subtle pt-3 text-[11px] text-ink-muted"
            >
              <button
                type="button"
                onClick={() => setPage(Math.max(1, safePage - 1))}
                disabled={safePage <= 1}
                aria-label={`Previous page for ${list.name}`}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-canvas text-ink transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <span className="font-semibold text-ink">
                Page {safePage} / {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage(Math.min(totalPages, safePage + 1))}
                disabled={safePage >= totalPages}
                aria-label={`Next page for ${list.name}`}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-canvas text-ink transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
              >
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </nav>
          )}
        </>
      )}
    </article>
  );
});

export function PinnedListWidgets({
  allLists,
  initialItems,
  savedWidgetOrder,
  currentUserId,
  listsServerLoaded = true,
  itemsServerLoaded = true,
  onMutationQueued,
}: PinnedListWidgetsProps) {
  const {
    lists,
    itemsByListId,
    draftInputs,
    setDraftInputs,
    statusError,
    handleQuickAdd,
    handleToggleCheck,
  } = useHomeListsState({
    allLists,
    initialItems,
    currentUserId,
    listsServerLoaded,
    itemsServerLoaded,
    onMutationQueued,
  });
  const [widgetOrder, setWidgetOrder] = useState<string[] | null>(
    savedWidgetOrder
  );

  const [isCustomizing, setIsCustomizing] = useState(false);
  const [draftOrder, setDraftOrder] = useState<string[]>([]);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSavingLayout, setIsSavingLayout] = useState(false);

  const pinnedLists = useMemo(
    () => resolveUserWidgetOrder(widgetOrder, lists),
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
    setDraftOrder(pinnedLists.map((list) => list.id));
    setSaveError(null);
    setIsCustomizing(true);
  }

  function toggleListInDraft(listId: string) {
    setSaveError(null);
    setDraftOrder((prev) =>
      prev.includes(listId)
        ? prev.filter((id) => id !== listId)
        : [...prev, listId]
    );
  }

  function moveDraftList(listId: string, direction: -1 | 1) {
    setDraftOrder((prev) => {
      const index = prev.indexOf(listId);
      if (index === -1) return prev;
      const targetIndex = index + direction;
      if (targetIndex < 0 || targetIndex >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(targetIndex, 0, moved);
      return next;
    });
  }

  async function saveWidgetOrder(nextOrder: string[] | null) {
    if (nextOrder !== null && nextOrder.length === 0) {
      setSaveError('Pin at least one list, or reset to defaults.');
      return;
    }

    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setSaveError("Couldn't save layout while offline — try again when connected.");
      return;
    }

    setIsSavingLayout(true);
    setSaveError(null);

    try {
      const { error } = await supabase
        .from('profiles')
        .update({ dashboard_widget_order: nextOrder })
        .eq('id', currentUserId);
      if (error) throw error;
      setWidgetOrder(nextOrder);
      setIsCustomizing(false);
    } catch {
      setSaveError("Couldn't save your widget layout right now. Try again shortly.");
    } finally {
      setIsSavingLayout(false);
    }
  }

  const orderedPinnedDraft = useMemo(() => {
    const byId = new Map(lists.map((list) => [list.id, list]));
    return draftOrder
      .map((id) => byId.get(id))
      .filter((list): list is ListRow => Boolean(list));
  }, [draftOrder, lists]);

  const unpinnedDraft = useMemo(
    () => lists.filter((list) => !draftOrder.includes(list.id)),
    [draftOrder, lists]
  );

  return (
    <section aria-labelledby="pinned-lists-heading" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="pinned-lists-heading"
            className="text-lg font-bold tracking-tight text-ink"
          >
            Pinned Lists
          </h2>
          <p className="text-xs text-ink-muted">
            Your personal Home lineup — quick-add &amp; check off right here
          </p>
        </div>

        <button
          type="button"
          onClick={openCustomizeDrawer}
          className="inline-flex min-h-10 items-center gap-2 rounded-full border border-border-subtle bg-surface px-4 py-2 text-xs font-semibold text-ink shadow-2xs transition hover:bg-sage-soft hover:text-sage-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
          Customize Home Widgets
        </button>
      </div>

      {statusError && (
        <div
          role="alert"
          className="rounded-2xl border border-blush/50 bg-blush-soft px-4 py-2.5 text-xs font-medium text-ink"
        >
          {statusError}
        </div>
      )}

      {pinnedLists.length === 0 ? (
        <div className="vine-box rounded-3xl bg-surface p-6 text-center">
          <p className="text-sm font-medium text-ink">No lists pinned yet</p>
          <p className="mt-1 text-xs text-ink-muted">
            Tap &ldquo;Customize Home Widgets&rdquo; to pick your favorite lists.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {pinnedLists.map((list) => (
            <ListWidgetCard
              key={list.id}
              list={list}
              listItems={itemsByListId.get(list.id) ?? []}
              inputValue={draftInputs[list.id] ?? ''}
              onInputChange={(value) =>
                setDraftInputs((prev) => ({ ...prev, [list.id]: value }))
              }
              onQuickAdd={(event) => void handleQuickAdd(event, list)}
              onToggleCheck={(item) => void handleToggleCheck(item)}
            />
          ))}
        </div>
      )}

      {isCustomizing && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 md:backdrop-blur-[2px] sm:items-center sm:justify-end"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setIsCustomizing(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="customize-widgets-title"
            className="flex max-h-[88dvh] w-full flex-col rounded-t-3xl border border-border-subtle bg-surface shadow-xl sm:h-full sm:max-h-dvh sm:max-w-md sm:rounded-t-none sm:rounded-l-3xl"
          >
            <div className="flex items-center justify-between border-b border-border-subtle px-5 py-4">
              <div>
                <h3
                  id="customize-widgets-title"
                  className="text-base font-bold text-ink"
                >
                  Customize Home Widgets
                </h3>
                <p className="text-xs text-ink-muted">
                  Only changes your personal Home screen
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
              {saveError && (
                <div
                  role="alert"
                  className="mb-3 rounded-2xl border border-blush/50 bg-blush-soft px-3.5 py-2 text-xs font-medium text-ink"
                >
                  {saveError}
                </div>
              )}

              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Pinned on your Home
              </p>

              {orderedPinnedDraft.length === 0 ? (
                <p className="mb-4 rounded-2xl border border-dashed border-border-subtle bg-canvas px-3 py-4 text-center text-xs text-ink-muted">
                  No lists selected — toggle lists below or reset to defaults.
                </p>
              ) : (
                <ul className="mb-5 flex flex-col gap-2">
                  {orderedPinnedDraft.map((list, index) => (
                    <li
                      key={list.id}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-sage/35 bg-sage-soft/50 px-3 py-2.5"
                    >
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked
                          onChange={() => toggleListInDraft(list.id)}
                          className="h-4 w-4 rounded accent-sage"
                        />
                        <span className="truncate text-sm font-semibold text-ink">
                          {list.name}
                        </span>
                      </label>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveDraftList(list.id, -1)}
                          disabled={index === 0}
                          aria-label={`Move ${list.name} up`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-surface text-ink transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                        >
                          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveDraftList(list.id, 1)}
                          disabled={index === orderedPinnedDraft.length - 1}
                          aria-label={`Move ${list.name} down`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-surface text-ink transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                        >
                          <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {unpinnedDraft.length > 0 && (
                <>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Available lists
                  </p>
                  <ul className="flex flex-col gap-2">
                    {unpinnedDraft.map((list) => (
                      <li
                        key={list.id}
                        className="flex items-center gap-2.5 rounded-2xl border border-border-subtle bg-canvas px-3 py-2.5"
                      >
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={false}
                            onChange={() => toggleListInDraft(list.id)}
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
                onClick={() => void saveWidgetOrder(null)}
                className="inline-flex min-h-10 items-center rounded-full border border-border-subtle bg-surface px-4 py-2 text-xs font-semibold text-ink-muted transition hover:bg-surface-muted hover:text-ink disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
              >
                Reset to defaults
              </button>
              <button
                type="button"
                disabled={isSavingLayout}
                onClick={() => void saveWidgetOrder(draftOrder)}
                className="inline-flex min-h-10 items-center rounded-full bg-sage-ink px-5 py-2 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas dark:hover:bg-sage-ink"
              >
                {isSavingLayout ? 'Saving…' : 'Save layout'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
