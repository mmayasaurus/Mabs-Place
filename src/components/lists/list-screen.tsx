'use client';

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  Camera,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Dices,
  Film,
  ListChecks,
  Loader2,
  MapPin,
  Navigation,
  Plus,
  Search,
  ShoppingBasket,
  Sparkles,
  Store,
  X,
} from '@/components/icons';
import { ItemDetailPanel } from '@/components/lists/item-detail-panel';
import { ItemDetailSheet } from '@/components/lists/item-detail-sheet';
import type { ItemEditFormValues } from '@/components/lists/item-edit-form';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';

const BucketCelebrationModal = dynamic(
  () =>
    import('@/components/lists/bucket-celebration-modal').then(
      (mod) => mod.BucketCelebrationModal
    ),
  { ssr: false }
);
const ItemEditForm = dynamic(
  () =>
    import('@/components/lists/item-edit-form').then((mod) => mod.ItemEditForm),
  { ssr: false }
);
const TiebreakerModal = dynamic(
  () =>
    import('@/components/lists/tiebreaker-modal').then(
      (mod) => mod.TiebreakerModal
    ),
  { ssr: false }
);
const PlacesMapView = dynamic(
  () =>
    import('@/components/lists/places-map-view').then(
      (mod) => mod.PlacesMapView
    ),
  { ssr: false }
);
import {
  createClientUuid,
  reconcileQueuedEntity,
  tryCreateBrowserSupabaseClient,
} from '@/lib/home/client-utils';
import { appendListToHomeWidgetOrder } from '@/lib/home/widgets';
import {
  markLinkedRemindersCancelled,
  restoreLinkedReminders,
  syncListItemToCalendar,
  unlinkCalendarEvent,
} from '@/lib/lists/calendar-link';
import {
  LIST_TYPES,
  LIST_TYPE_TEMPLATES,
  formatDueDateChip,
  formatPersonTag,
  getListTypeTemplate,
  isCelebrationListType,
  normalizeGroceryMetadata,
  normalizePlaceMetadata,
  normalizeWatchMetadata,
  type GroceryProductResult,
  type MemoryPhoto,
  type PlaceSearchResult,
  type TmdbSearchResult,
} from '@/lib/lists/schemas';
import {
  findNearbyPlaces,
  formatDistanceMiles,
  haversineDistanceMiles,
  type Coords,
} from '@/lib/lists/places-map';
import {
  isTiebreakerListType,
  type TiebreakerEnrichedSession,
} from '@/lib/lists/tiebreaker';
import {
  computeSafeClientUpdatedAt,
  enqueueMutation,
  getPendingMutations,
  mergeByUpdatedAt,
  readCache,
  writeCache,
} from '@/lib/offline/sync-engine';
import { scheduleIdlePreload } from '@/lib/perf/idle-preload';
import {
  useLayoutStyle,
  useOfflineSyncContext,
} from '@/components/layout/authenticated-shell';
import { useDialogA11y } from '@/hooks/use-dialog-a11y';
import type {
  ListItemRow,
  ListRow,
  ListType,
  TiebreakerSessionRow,
} from '@/lib/types/domain';

export const LIST_ITEMS_PER_PAGE = 10;

export interface ListScreenProps {
  currentUserId: string;
  profilesById?: Record<string, string>;
  savedWidgetOrder?: string[] | null;
  initialLists: ListRow[];
  initialItems: ListItemRow[];
  initialListId?: string | null;
  initialSelectedItemId?: string | null;
  initialOpenTiebreaker?: boolean;
  defaultNearCoords?: { lat: number; lon: number } | null;
  serverLoaded?: {
    lists: boolean;
    listItems: boolean;
  };
  /** Optional slot in the list header reserved for Task 6 Tiebreaker actions. */
  headerSlot?: ReactNode;
}

const COLOR_OPTIONS: Array<{
  value: 'sage' | 'blush' | 'olive';
  label: string;
  swatchClass: string;
}> = [
  { value: 'sage', label: 'Sage', swatchClass: 'bg-sage' },
  { value: 'blush', label: 'Blush', swatchClass: 'bg-blush' },
  { value: 'olive', label: 'Olive', swatchClass: 'bg-olive' },
];

function getListIcon(list: Pick<ListRow, 'icon' | 'type'>) {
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

function toFullListItemPayload(item: ListItemRow): Record<string, unknown> {
  return {
    id: item.id,
    list_id: item.list_id,
    title: item.title,
    notes: item.notes,
    url: item.url,
    is_checked: item.is_checked,
    checked_at: item.checked_at,
    checked_by: item.checked_by,
    due_date: item.due_date,
    person_tag: item.person_tag,
    metadata: item.metadata ?? {},
    add_to_calendar: Boolean(item.add_to_calendar),
    linked_event_id: item.linked_event_id,
    memory_note: item.memory_note,
    memory_photos: Array.isArray(item.memory_photos) ? item.memory_photos : [],
    sort_order: item.sort_order,
    created_by: item.created_by,
    updated_by: item.updated_by,
    created_at: item.created_at,
    updated_at: item.updated_at,
  };
}

let persistedSwitcherScrollLeft: number | null = null;

export function resetPersistedSwitcherScrollForTests(): void {
  persistedSwitcherScrollLeft = null;
}

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const media = window.matchMedia('(min-width: 768px)');
    setIsDesktop(media.matches);
    const handler = (event: MediaQueryListEvent) => {
      setIsDesktop(event.matches);
    };
    media.addEventListener('change', handler);
    return () => media.removeEventListener('change', handler);
  }, []);

  return isDesktop;
}

function buildPlaceSearchUrl(
  query: string,
  nearCoords?: { lat: number; lon: number } | null
): string {
  const params = new URLSearchParams({ q: query });
  if (
    nearCoords &&
    Number.isFinite(nearCoords.lat) &&
    Number.isFinite(nearCoords.lon)
  ) {
    params.set('lat', String(nearCoords.lat));
    params.set('lon', String(nearCoords.lon));
  }
  return `/api/places/search?${params.toString()}`;
}

export function ListScreen({
  currentUserId,
  profilesById = {},
  savedWidgetOrder = null,
  initialLists,
  initialItems,
  initialListId = null,
  initialSelectedItemId = null,
  initialOpenTiebreaker = false,
  defaultNearCoords = null,
  serverLoaded = { lists: true, listItems: true },
  headerSlot,
}: ListScreenProps) {
  const { triggerSync } = useOfflineSyncContext();
  const { layoutStyle } = useLayoutStyle();
  const isBento = layoutStyle === 'bento';
  const isDesktop = useIsDesktop();

  const [lists, setLists] = useState<ListRow[]>(() => sortLists(initialLists));
  const [items, setItems] = useState<ListItemRow[]>(() =>
    sortItems(initialItems)
  );
  const [activeListId, setActiveListId] = useState<string | null>(
    () => initialListId ?? sortLists(initialLists)[0]?.id ?? null
  );
  const [selectedItemId, setSelectedItemId] = useState<string | null>(
    initialSelectedItemId
  );
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [celebratingItemId, setCelebratingItemId] = useState<string | null>(
    null
  );
  const [isTiebreakerOpen, setIsTiebreakerOpen] = useState(false);
  const [activeTiebreakerSession, setActiveTiebreakerSession] =
    useState<TiebreakerEnrichedSession | null>(null);
  const isTiebreakerOpenRef = useRef(isTiebreakerOpen);
  isTiebreakerOpenRef.current = isTiebreakerOpen;
  const [showCompleted, setShowCompleted] = useState(true);
  const [pageByListId, setPageByListId] = useState<Record<string, number>>({});
  const [donePageByListId, setDonePageByListId] = useState<Record<string, number>>({});
  const handledInitialSelectionRef = useRef<string | null>(null);
  const handledInitialTiebreakerRef = useRef(false);

  const [draftTitle, setDraftTitle] = useState('');
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Instant Quick-Add Lookup (TMDB for Watch, Open Food Facts for Grocery, Maps for Places)
  const [quickTmdbResults, setQuickTmdbResults] = useState<TmdbSearchResult[]>([]);
  const [quickGroceryResults, setQuickGroceryResults] = useState<GroceryProductResult[]>([]);
  const [quickPlaceResults, setQuickPlaceResults] = useState<PlaceSearchResult[]>([]);
  const [quickLookupLoading, setQuickLookupLoading] = useState(false);
  const [quickLookupError, setQuickLookupError] = useState<string | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pasteParsing, setPasteParsing] = useState(false);
  const [pasteItems, setPasteItems] = useState<
    Array<{
      title: string;
      dueDate: string | null;
      personTag: 'maya' | 'sheridan' | 'both' | null;
      notes: string | null;
      selected: boolean;
    }>
  >([]);
  const [placeViewMode, setPlaceViewMode] = useState<'list' | 'map'>('list');
  const [userCoords, setUserCoords] = useState<Coords | null>(null);
  const [locatingUser, setLocatingUser] = useState(false);

  // New List Creator state
  const [isCreatingList, setIsCreatingList] = useState(false);
  const [newListType, setNewListType] = useState<ListType>('basic');
  const [newListName, setNewListName] = useState('');
  const [newListColor, setNewListColor] = useState<'sage' | 'blush' | 'olive'>(
    'sage'
  );
  const [pinToHome, setPinToHome] = useState(false);
  const [createListError, setCreateListError] = useState<string | null>(null);
  const [isSavingList, setIsSavingList] = useState(false);

  const listsRef = useRef<ListRow[]>(lists);
  listsRef.current = lists;
  const widgetOrderRef = useRef<string[] | null>(savedWidgetOrder);
  const itemsRef = useRef<ListItemRow[]>(items);
  itemsRef.current = items;
  const listsMutatedRef = useRef(false);
  const itemsMutatedRef = useRef(false);
  const switcherNavRef = useRef<HTMLElement | null>(null);
  const switcherTabRefs = useRef<Map<string, HTMLAnchorElement>>(new Map());
  const newListModalRef = useRef<HTMLDivElement>(null);

  // Idle-preload heavy list modals & map chunk so taps feel instantaneous
  useEffect(() => {
    return scheduleIdlePreload(() => {
      void import('@/components/lists/item-edit-form');
      void import('@/components/lists/tiebreaker-modal');
      void import('@/components/lists/bucket-celebration-modal');
      void import('@/components/lists/places-map-view');
    }, 2200);
  }, []);

  const activeList = useMemo(
    () =>
      lists.find((list) => list.id === activeListId) ??
      lists[0] ??
      null,
    [lists, activeListId]
  );

  const activeListIdRef = useRef<string | null>(activeList?.id ?? null);
  activeListIdRef.current = activeList?.id ?? null;

  useIsomorphicLayoutEffect(() => {
    const nav = switcherNavRef.current;
    if (!nav) return;

    if (persistedSwitcherScrollLeft !== null) {
      nav.scrollLeft = persistedSwitcherScrollLeft;
    }

    const activeEl = activeList
      ? switcherTabRefs.current.get(activeList.id)
      : null;
    if (!activeEl) return;

    const navRect = nav.getBoundingClientRect();
    const elRect = activeEl.getBoundingClientRect();
    if (
      navRect.width > 0 &&
      elRect.width > 0 &&
      (elRect.left < navRect.left || elRect.right > navRect.right)
    ) {
      const delta =
        elRect.left - navRect.left - (navRect.width - elRect.width) / 2;
      nav.scrollLeft = Math.max(0, nav.scrollLeft + delta);
      persistedSwitcherScrollLeft = nav.scrollLeft;
    }
  }, [activeList?.id]);

  const partnerName = useMemo(() => {
    for (const [id, name] of Object.entries(profilesById)) {
      if (id !== currentUserId && name.trim()) {
        return name.trim();
      }
    }
    return 'Partner';
  }, [profilesById, currentUserId]);

  const activeListItems = useMemo(() => {
    if (!activeList) return [];
    return sortItems(items.filter((item) => item.list_id === activeList.id));
  }, [items, activeList]);

  const uncheckedItems = useMemo(() => {
    const base = activeListItems.filter((item) => !item.is_checked);
    if (activeList?.type !== 'place' || !userCoords) return base;
    return [...base].sort((a, b) => {
      const ma = normalizePlaceMetadata(a.metadata);
      const mb = normalizePlaceMetadata(b.metadata);
      const da =
        ma.lat !== null && ma.lon !== null
          ? haversineDistanceMiles(userCoords, { lat: ma.lat, lon: ma.lon })
          : Number.POSITIVE_INFINITY;
      const db =
        mb.lat !== null && mb.lon !== null
          ? haversineDistanceMiles(userCoords, { lat: mb.lat, lon: mb.lon })
          : Number.POSITIVE_INFINITY;
      return da - db;
    });
  }, [activeListItems, activeList?.type, userCoords]);

  const nearbyPlaces = useMemo(() => {
    if (activeList?.type !== 'place' || !userCoords) return [];
    return findNearbyPlaces(uncheckedItems, userCoords, 1.5);
  }, [activeList?.type, uncheckedItems, userCoords]);

  const checkedItems = useMemo(
    () => activeListItems.filter((item) => item.is_checked),
    [activeListItems]
  );

  const totalUncheckedPages = Math.max(
    1,
    Math.ceil(uncheckedItems.length / LIST_ITEMS_PER_PAGE)
  );
  const currentUncheckedPage = Math.min(
    Math.max(1, (activeList ? pageByListId[activeList.id] : 1) ?? 1),
    totalUncheckedPages
  );
  const uncheckedStartIndex = (currentUncheckedPage - 1) * LIST_ITEMS_PER_PAGE;
  const paginatedUncheckedItems = useMemo(
    () =>
      uncheckedItems.slice(
        uncheckedStartIndex,
        uncheckedStartIndex + LIST_ITEMS_PER_PAGE
      ),
    [uncheckedItems, uncheckedStartIndex]
  );

  const totalDonePages = Math.max(
    1,
    Math.ceil(checkedItems.length / LIST_ITEMS_PER_PAGE)
  );
  const currentDonePage = Math.min(
    Math.max(1, (activeList ? donePageByListId[activeList.id] : 1) ?? 1),
    totalDonePages
  );
  const doneStartIndex = (currentDonePage - 1) * LIST_ITEMS_PER_PAGE;
  const paginatedCheckedItems = useMemo(
    () =>
      checkedItems.slice(
        doneStartIndex,
        doneStartIndex + LIST_ITEMS_PER_PAGE
      ),
    [checkedItems, doneStartIndex]
  );

  const remainingByListId = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      if (item.is_checked) continue;
      counts.set(item.list_id, (counts.get(item.list_id) ?? 0) + 1);
    }
    return counts;
  }, [items]);

  const selectedItem = useMemo(
    () =>
      selectedItemId
        ? activeListItems.find((item) => item.id === selectedItemId) ?? null
        : null,
    [activeListItems, selectedItemId]
  );

  const editingItem = useMemo(
    () =>
      editingItemId
        ? items.find((item) => item.id === editingItemId) ?? null
        : null,
    [items, editingItemId]
  );

  const celebratingItem = useMemo(
    () =>
      celebratingItemId
        ? items.find((item) => item.id === celebratingItemId) ?? null
        : null,
    [items, celebratingItemId]
  );

  // Sync URL-supplied initialListId / initialSelectedItemId
  useEffect(() => {
    if (initialListId) {
      setActiveListId(initialListId);
    }
  }, [initialListId]);

  useEffect(() => {
    if (initialSelectedItemId) {
      setSelectedItemId(initialSelectedItemId);
    }
  }, [initialSelectedItemId]);

  useEffect(() => {
    if (!initialSelectedItemId || !activeList) return;
    const key = `${activeList.id}:${initialSelectedItemId}`;
    if (handledInitialSelectionRef.current === key) return;

    const uncheckedIdx = uncheckedItems.findIndex(
      (item) => item.id === initialSelectedItemId
    );
    if (uncheckedIdx !== -1) {
      handledInitialSelectionRef.current = key;
      const targetPage = Math.floor(uncheckedIdx / LIST_ITEMS_PER_PAGE) + 1;
      setPageByListId((prev) =>
        prev[activeList.id] === targetPage
          ? prev
          : { ...prev, [activeList.id]: targetPage }
      );
      return;
    }

    const checkedIdx = checkedItems.findIndex(
      (item) => item.id === initialSelectedItemId
    );
    if (checkedIdx !== -1) {
      handledInitialSelectionRef.current = key;
      const targetPage = Math.floor(checkedIdx / LIST_ITEMS_PER_PAGE) + 1;
      setShowCompleted(true);
      setDonePageByListId((prev) =>
        prev[activeList.id] === targetPage
          ? prev
          : { ...prev, [activeList.id]: targetPage }
      );
    }
  }, [initialSelectedItemId, activeList, uncheckedItems, checkedItems]);

  useEffect(() => {
    if (!initialOpenTiebreaker || handledInitialTiebreakerRef.current) return;
    if (!activeList || !isTiebreakerListType(activeList.type)) return;
    handledInitialTiebreakerRef.current = true;
    setIsTiebreakerOpen(true);
  }, [initialOpenTiebreaker, activeList]);

  // Cache hydration & offline queue reconciliation
  useEffect(() => {
    let active = true;

    if (serverLoaded.lists) {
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

    Promise.all([readCache<ListItemRow>('list_items'), getPendingMutations()])
      .then(([cached, pending]) => {
        if (!active || itemsMutatedRef.current) return;
        const base = serverLoaded.listItems ? itemsRef.current : cached;
        const hasPendingForItems = pending.some(
          (m) => m.entity === 'list_items'
        );
        if (serverLoaded.listItems && !hasPendingForItems) {
          void writeCache('list_items', base).catch(() => {});
          return;
        }
        const reconciled = sortItems(
          reconcileQueuedEntity(base, cached, pending, 'list_items')
        );
        itemsRef.current = reconciled;
        setItems(reconciled);
        void writeCache('list_items', reconciled).catch(() => {});
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [serverLoaded.lists, serverLoaded.listItems]);

  // Sync active cross-device tiebreaker session for eligible lists when Supabase is configured
  useEffect(() => {
    const supabase = tryCreateBrowserSupabaseClient();
    if (
      !supabase ||
      !activeList ||
      !isTiebreakerListType(activeList.type)
    ) {
      setActiveTiebreakerSession(null);
      return;
    }

    setActiveTiebreakerSession((prev) =>
      prev?.list_id === activeList.id ? prev : null
    );

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return;
    }

    let active = true;
    const listId = activeList.id;

    fetch(
      `/api/tiebreaker?list_id=${encodeURIComponent(listId)}&status=awaiting_partner`,
      { cache: 'no-store' }
    )
      .then(async (response) => {
        if (!response.ok) return null;
        return (await response.json().catch(() => null)) as {
          sessions?: TiebreakerEnrichedSession[];
        } | null;
      })
      .then((body) => {
        if (!active || !body) return;
        setActiveTiebreakerSession(body.sessions?.[0] ?? null);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [activeList?.id, activeList?.type]);

  // Realtime sync with clean channel teardown
  useEffect(() => {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel('lists:screen')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'lists' },
        (payload) => {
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
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'list_items' },
        (payload) => {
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
          void writeCache('list_items', next).catch(() => {});
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tiebreaker_sessions' },
        (payload) => {
          const targetListId = activeListIdRef.current;
          if (!targetListId) return;

          if (payload.eventType === 'DELETE') {
            const deletedId = (payload.old as { id?: string } | null)?.id;
            if (!deletedId) return;
            setActiveTiebreakerSession((prev) => {
              if (!prev || prev.id !== deletedId) return prev;
              if (
                isTiebreakerOpenRef.current &&
                prev.status === 'awaiting_partner'
              ) {
                return {
                  ...prev,
                  status: 'cancelled',
                  resolved_at: new Date().toISOString(),
                };
              }
              return null;
            });
            return;
          }

          const row = payload.new as Partial<TiebreakerSessionRow> | null;
          if (!row?.id || row.list_id !== targetListId) return;

          if (row.status !== 'awaiting_partner') {
            setActiveTiebreakerSession((prev) => {
              if (!prev || prev.id !== row.id) return prev;
              if (!isTiebreakerOpenRef.current) return null;
              if (prev.status !== 'awaiting_partner') return prev;
              if (row.status === 'completed') {
                const winnerFromCandidates = prev.candidates.find(
                  (c) => c.id === row.winner_item_id
                );
                const winnerFromItems = itemsRef.current.find(
                  (item) => item.id === row.winner_item_id
                );
                const winner =
                  winnerFromCandidates ??
                  (winnerFromItems
                    ? {
                        id: winnerFromItems.id,
                        title: winnerFromItems.title,
                        notes: winnerFromItems.notes,
                        person_tag: winnerFromItems.person_tag,
                        due_date: winnerFromItems.due_date,
                        metadata: winnerFromItems.metadata ?? {},
                      }
                    : prev.winner ?? null);
                return {
                  ...prev,
                  status: 'completed',
                  winner_item_id: row.winner_item_id ?? null,
                  winner,
                  resolved_at: row.resolved_at ?? new Date().toISOString(),
                };
              }
              return {
                ...prev,
                status: 'cancelled',
                resolved_at: row.resolved_at ?? new Date().toISOString(),
              };
            });
            return;
          }

          if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            return;
          }

          fetch(
            `/api/tiebreaker?list_id=${encodeURIComponent(targetListId)}&status=awaiting_partner`,
            { cache: 'no-store' }
          )
            .then(async (response) => {
              if (!response.ok) return null;
              return (await response.json().catch(() => null)) as {
                sessions?: TiebreakerEnrichedSession[];
              } | null;
            })
            .then((body) => {
              if (!body || activeListIdRef.current !== targetListId) return;
              setActiveTiebreakerSession(body.sessions?.[0] ?? null);
            })
            .catch(() => {});
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  useDialogA11y({
    open: isCreatingList,
    onClose: () => setIsCreatingList(false),
    containerRef: newListModalRef,
  });

  async function persistItemUpsert(
    updatedItem: ListItemRow,
    rollbackItems: ListItemRow[],
    errorMessage: string
  ): Promise<boolean> {
    try {
      await enqueueMutation({
        id: createClientUuid(),
        entity: 'list_items',
        op: 'upsert',
        recordId: updatedItem.id,
        payload: toFullListItemPayload(updatedItem),
        clientUpdatedAt: updatedItem.updated_at,
      });
    } catch {
      itemsRef.current = rollbackItems;
      setItems(rollbackItems);
      void writeCache('list_items', rollbackItems).catch(() => {});
      setStatusError(errorMessage);
      return false;
    }

    void writeCache('list_items', itemsRef.current).catch(() => {});
    try {
      await triggerSync();
    } catch {
      // Queued mutation retries cleanly on reconnect.
    }
    return true;
  }

  async function handleQuickAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeList) return;
    const title = draftTitle.trim();
    if (!title) return;

    itemsMutatedRef.current = true;
    setStatusError(null);
    setStatusNotice(null);
    setDraftTitle('');

    const prevItems = itemsRef.current;
    const latestRemoteUpdatedAt = prevItems.reduce<string | null>(
      (latest, entry) =>
        !latest || Date.parse(entry.updated_at) > Date.parse(latest)
          ? entry.updated_at
          : latest,
      null
    );
    const nowIso = computeSafeClientUpdatedAt(latestRemoteUpdatedAt);
    const maxSort = prevItems
      .filter((entry) => entry.list_id === activeList.id)
      .reduce((max, entry) => (entry.sort_order > max ? entry.sort_order : max), 0);

    const newItem: ListItemRow = {
      id: createClientUuid(),
      list_id: activeList.id,
      title,
      notes: null,
      url: null,
      is_checked: false,
      checked_at: null,
      checked_by: null,
      due_date: null,
      person_tag: null,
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

    const nextItems = sortItems([...prevItems, newItem]);
    itemsRef.current = nextItems;
    setItems(nextItems);
    const nextUncheckedCount = nextItems.filter(
      (entry) => entry.list_id === activeList.id && !entry.is_checked
    ).length;
    setPageByListId((prev) => ({
      ...prev,
      [activeList.id]: Math.max(
        1,
        Math.ceil(nextUncheckedCount / LIST_ITEMS_PER_PAGE)
      ),
    }));

    const ok = await persistItemUpsert(
      newItem,
      prevItems,
      `Couldn't save "${title}" on this device. Please try again.`
    );
    if (!ok) {
      setDraftTitle(title);
    }
  }

  // Clear quick-add lookup suggestions on list switch
  useEffect(() => {
    setQuickTmdbResults([]);
    setQuickGroceryResults([]);
    setQuickPlaceResults([]);
    setQuickLookupError(null);
    setPlaceViewMode('list');
  }, [activeList?.id]);

  function handleToggleNearMe() {
    if (userCoords) {
      setUserCoords(null);
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatusNotice('Location services are unavailable on this device.');
      return;
    }
    setLocatingUser(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setUserCoords({
          lat: position.coords.latitude,
          lon: position.coords.longitude,
        });
        setLocatingUser(false);
      },
      () => {
        setLocatingUser(false);
        setStatusNotice(
          "Couldn't read your location — allow Location permission to sort nearby spots."
        );
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  }

  // Debounced instant lookup inside Quick Add for Watch (TMDB), Grocery (Open Food Facts), & Places (Maps)
  useEffect(() => {
    const type = activeList?.type;
    const q = draftTitle.trim();
    if (type !== 'watch' && type !== 'grocery' && type !== 'place') return;
    if (q.length < 2) {
      setQuickTmdbResults([]);
      setQuickGroceryResults([]);
      setQuickPlaceResults([]);
      setQuickLookupError(null);
      setQuickLookupLoading(false);
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setQuickLookupLoading(true);
      setQuickLookupError(null);
      try {
        const endpoint =
          type === 'watch'
            ? `/api/tmdb/search?q=${encodeURIComponent(q)}`
            : type === 'grocery'
              ? `/api/grocery/search?q=${encodeURIComponent(q)}`
              : buildPlaceSearchUrl(q, defaultNearCoords);
        const res = await fetch(endpoint, { signal: controller.signal });
        const body = (await res.json().catch(() => null)) as {
          results?: unknown[];
          error?: string;
        } | null;
        if (!res.ok) {
          setQuickLookupError(body?.error ?? 'Lookup failed.');
          setQuickTmdbResults([]);
          setQuickGroceryResults([]);
          setQuickPlaceResults([]);
          return;
        }
        if (type === 'watch') {
          setQuickTmdbResults((body?.results ?? []) as TmdbSearchResult[]);
          setQuickGroceryResults([]);
          setQuickPlaceResults([]);
        } else if (type === 'grocery') {
          setQuickGroceryResults((body?.results ?? []) as GroceryProductResult[]);
          setQuickTmdbResults([]);
          setQuickPlaceResults([]);
        } else {
          setQuickPlaceResults((body?.results ?? []) as PlaceSearchResult[]);
          setQuickTmdbResults([]);
          setQuickGroceryResults([]);
        }
      } catch (err) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          setQuickLookupError('Lookup unavailable right now.');
        }
      } finally {
        setQuickLookupLoading(false);
      }
    }, 380);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [draftTitle, activeList?.type, defaultNearCoords?.lat, defaultNearCoords?.lon]);

  async function triggerManualQuickLookup() {
    const type = activeList?.type;
    const q = draftTitle.trim();
    if (
      (type !== 'watch' && type !== 'grocery' && type !== 'place') ||
      q.length < 2
    ) {
      setQuickLookupError('Type at least 2 characters to look up.');
      return;
    }
    setQuickLookupLoading(true);
    setQuickLookupError(null);
    try {
      const endpoint =
        type === 'watch'
          ? `/api/tmdb/search?q=${encodeURIComponent(q)}`
          : type === 'grocery'
            ? `/api/grocery/search?q=${encodeURIComponent(q)}`
            : buildPlaceSearchUrl(q, defaultNearCoords);
      const res = await fetch(endpoint);
      const body = (await res.json().catch(() => null)) as {
        results?: unknown[];
        error?: string;
      } | null;
      if (!res.ok) {
        setQuickLookupError(body?.error ?? 'Lookup failed.');
        setQuickTmdbResults([]);
        setQuickGroceryResults([]);
        setQuickPlaceResults([]);
        return;
      }
      if (type === 'watch') {
        const list = (body?.results ?? []) as TmdbSearchResult[];
        setQuickTmdbResults(list);
        setQuickGroceryResults([]);
        setQuickPlaceResults([]);
        if (list.length === 0) setQuickLookupError('No TMDB matches found.');
      } else if (type === 'grocery') {
        const list = (body?.results ?? []) as GroceryProductResult[];
        setQuickGroceryResults(list);
        setQuickTmdbResults([]);
        setQuickPlaceResults([]);
        if (list.length === 0) setQuickLookupError('No matching food items found.');
      } else {
        const list = (body?.results ?? []) as PlaceSearchResult[];
        setQuickPlaceResults(list);
        setQuickTmdbResults([]);
        setQuickGroceryResults([]);
        if (list.length === 0) {
          setQuickLookupError(
            'No matching places found — try adding a city or street.'
          );
        }
      }
    } catch {
      setQuickLookupError('Unable to reach lookup service right now.');
    } finally {
      setQuickLookupLoading(false);
    }
  }

  async function handleQuickAddWithMetadata(
    title: string,
    metadata: Record<string, unknown>,
    url: string | null = null
  ) {
    if (!activeList) return;
    itemsMutatedRef.current = true;
    setStatusError(null);
    setDraftTitle('');
    setQuickTmdbResults([]);
    setQuickGroceryResults([]);
    setQuickPlaceResults([]);
    setQuickLookupError(null);

    const prevItems = itemsRef.current;
    const latestRemoteUpdatedAt = prevItems.reduce<string | null>(
      (latest, entry) =>
        !latest || Date.parse(entry.updated_at) > Date.parse(latest)
          ? entry.updated_at
          : latest,
      null
    );
    const nowIso = computeSafeClientUpdatedAt(latestRemoteUpdatedAt);
    const maxSort = prevItems
      .filter((entry) => entry.list_id === activeList.id)
      .reduce((max, entry) => (entry.sort_order > max ? entry.sort_order : max), 0);

    const newItem: ListItemRow = {
      id: createClientUuid(),
      list_id: activeList.id,
      title: title.trim(),
      notes: null,
      url,
      is_checked: false,
      checked_at: null,
      checked_by: null,
      due_date: null,
      person_tag: null,
      metadata,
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

    const nextItems = sortItems([...prevItems, newItem]);
    itemsRef.current = nextItems;
    setItems(nextItems);
    setSelectedItemId(newItem.id);
    const nextUncheckedCount = nextItems.filter(
      (entry) => entry.list_id === activeList.id && !entry.is_checked
    ).length;
    setPageByListId((prev) => ({
      ...prev,
      [activeList.id]: Math.max(
        1,
        Math.ceil(nextUncheckedCount / LIST_ITEMS_PER_PAGE)
      ),
    }));

    const ok = await persistItemUpsert(
      newItem,
      prevItems,
      `Couldn't save "${title}" on this device. Please try again.`
    );
    if (ok) {
      setStatusNotice(`Added "${title}" with details!`);
    }
  }

  async function handleParseBraindump() {
    if (!activeList || !pasteText.trim()) return;
    setPasteParsing(true);
    setStatusError(null);
    try {
      const res = await fetch('/api/ai/lists/assist', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          mode: 'braindump',
          listName: activeList.name,
          listType: activeList.type,
          prompt: pasteText.trim(),
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        items?: Array<{
          title: string;
          dueDate: string | null;
          personTag: 'maya' | 'sheridan' | 'both' | null;
          notes: string | null;
        }>;
        error?: string;
      } | null;
      if (!res.ok || !Array.isArray(data?.items)) {
        setStatusError(data?.error || 'Could not split pasted list.');
        return;
      }
      setPasteItems(data.items.map((item) => ({ ...item, selected: true })));
    } catch {
      setStatusError('Network error splitting list.');
    } finally {
      setPasteParsing(false);
    }
  }

  async function handleAddParsedItems() {
    if (!activeList) return;
    const chosen = pasteItems.filter((item) => item.selected);
    if (chosen.length === 0) return;

    itemsMutatedRef.current = true;
    const prevItems = itemsRef.current;
    const latestRemoteUpdatedAt = prevItems.reduce<string | null>(
      (latest, entry) =>
        !latest || Date.parse(entry.updated_at) > Date.parse(latest)
          ? entry.updated_at
          : latest,
      null
    );
    const nowIso = computeSafeClientUpdatedAt(latestRemoteUpdatedAt);
    let maxSort = prevItems
      .filter((entry) => entry.list_id === activeList.id)
      .reduce((max, entry) => (entry.sort_order > max ? entry.sort_order : max), 0);

    const created: ListItemRow[] = chosen.map((entry) => {
      maxSort += 1;
      return {
        id: createClientUuid(),
        list_id: activeList.id,
        title: entry.title,
        notes: entry.notes,
        url: null,
        is_checked: false,
        checked_at: null,
        checked_by: null,
        due_date: entry.dueDate,
        person_tag: entry.personTag,
        metadata: {},
        add_to_calendar: false,
        linked_event_id: null,
        memory_note: null,
        memory_photos: [],
        sort_order: maxSort,
        created_by: currentUserId || null,
        updated_by: currentUserId || null,
        created_at: nowIso,
        updated_at: nowIso,
      };
    });

    const nextItems = sortItems([...prevItems, ...created]);
    itemsRef.current = nextItems;
    setItems(nextItems);
    for (const item of created) {
      try {
        await enqueueMutation({
          id: createClientUuid(),
          entity: 'list_items',
          op: 'upsert',
          recordId: item.id,
          payload: toFullListItemPayload(item),
          clientUpdatedAt: item.updated_at,
        });
      } catch {
        setStatusError(`Couldn't save "${item.title}" right now.`);
      }
    }
    void writeCache('list_items', itemsRef.current).catch(() => {});
    try {
      await triggerSync();
    } catch {
      // Queued mutations retry cleanly on reconnect.
    }
    setPasteOpen(false);
    setPasteText('');
    setPasteItems([]);
    setStatusNotice(
      `Added ${created.length} item${created.length === 1 ? '' : 's'} to ${activeList.name}.`
    );
  }

  async function handleAddEchoIdea(ideaTitle: string, ideaNotes: string) {
    if (!activeList) return;
    itemsMutatedRef.current = true;
    const prevItems = itemsRef.current;
    const nowIso = new Date().toISOString();
    const maxSort = prevItems
      .filter((entry) => entry.list_id === activeList.id)
      .reduce((max, entry) => (entry.sort_order > max ? entry.sort_order : max), 0);

    const newItem: ListItemRow = {
      id: createClientUuid(),
      list_id: activeList.id,
      title: ideaTitle.trim(),
      notes: ideaNotes.trim() || null,
      url: null,
      is_checked: false,
      checked_at: null,
      checked_by: null,
      due_date: null,
      person_tag: null,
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

    const nextItems = sortItems([...prevItems, newItem]);
    itemsRef.current = nextItems;
    setItems(nextItems);
    await persistItemUpsert(
      newItem,
      prevItems,
      `Couldn't save "${ideaTitle}" right now.`
    );
  }

  async function handleQuickEnrichWatch(
    item: ListItemRow,
    result: TmdbSearchResult
  ) {
    itemsMutatedRef.current = true;
    const prevItems = itemsRef.current;
    const nowIso = new Date().toISOString();
    const updatedItem: ListItemRow = {
      ...item,
      title: result.title,
      url: item.url || result.imdbUrl,
      metadata: {
        ...normalizeWatchMetadata({
          mediaType: result.mediaType,
          tmdbId: result.tmdbId,
          year: result.year,
          overview: result.overview,
          runtimeMinutes: result.runtimeMinutes,
          posterUrl: result.posterUrl,
          trailerUrl: result.trailerUrl,
          imdbId: result.imdbId,
          imdbUrl: result.imdbUrl,
          streamingProviders: result.streamingProviders,
          rating: result.rating,
          genre: result.genre,
        }),
      },
      updated_by: currentUserId || null,
      updated_at: nowIso,
    };
    const nextItems = sortItems(
      prevItems.map((entry) => (entry.id === item.id ? updatedItem : entry))
    );
    itemsRef.current = nextItems;
    setItems(nextItems);
    const ok = await persistItemUpsert(
      updatedItem,
      prevItems,
      `Couldn't save TMDB details for "${result.title}".`
    );
    if (ok) {
      setStatusNotice(`Filled details from TMDB for "${result.title}"!`);
    }
  }

  async function handleQuickEnrichPlace(
    item: ListItemRow,
    result: PlaceSearchResult
  ) {
    itemsMutatedRef.current = true;
    const prevItems = itemsRef.current;
    const nowIso = new Date().toISOString();
    const existingPlace = normalizePlaceMetadata(item.metadata);
    const updatedItem: ListItemRow = {
      ...item,
      title: result.name,
      url: item.url || result.website || result.googleMapsUrl,
      metadata: {
        ...normalizePlaceMetadata({
          name: result.name,
          address: result.address ?? result.displayName,
          neighborhood: result.neighborhood,
          lat: result.lat,
          lon: result.lon,
          category: result.category,
          appleMapsUrl: result.appleMapsUrl,
          googleMapsUrl: result.googleMapsUrl,
          priceTier: existingPlace.priceTier,
          visitStatus: existingPlace.visitStatus,
        }),
      },
      updated_by: currentUserId || null,
      updated_at: nowIso,
    };
    const nextItems = sortItems(
      prevItems.map((entry) => (entry.id === item.id ? updatedItem : entry))
    );
    itemsRef.current = nextItems;
    setItems(nextItems);
    const ok = await persistItemUpsert(
      updatedItem,
      prevItems,
      `Couldn't save map details for "${result.name}".`
    );
    if (ok) {
      setStatusNotice(`Filled map details for "${result.name}"!`);
    }
  }

  async function handleUpdatePlaceVisitStatus(
    item: ListItemRow,
    status: 'idea' | 'planned' | 'visited'
  ) {
    itemsMutatedRef.current = true;
    const prevItems = itemsRef.current;
    const nowIso = computeSafeClientUpdatedAt(item.updated_at);
    const existingPlace = normalizePlaceMetadata(item.metadata);
    const nextChecked = status === 'visited';
    const updatedItem: ListItemRow = {
      ...item,
      is_checked: nextChecked,
      checked_at: nextChecked ? item.checked_at ?? nowIso : null,
      checked_by: nextChecked ? item.checked_by ?? (currentUserId || null) : null,
      metadata: {
        ...existingPlace,
        visitStatus: status,
      },
      updated_by: currentUserId || null,
      updated_at: nowIso,
    };
    const nextItems = sortItems(
      prevItems.map((entry) => (entry.id === item.id ? updatedItem : entry))
    );
    itemsRef.current = nextItems;
    setItems(nextItems);
    const ok = await persistItemUpsert(
      updatedItem,
      prevItems,
      `Couldn't update status for "${item.title}".`
    );
    if (!ok) return;
    if (status === 'visited') {
      setCelebratingItemId(updatedItem.id);
    } else if (status === 'planned' && !item.due_date) {
      setEditingItemId(updatedItem.id);
    }
  }

  async function handleToggleCheck(item: ListItemRow) {
    itemsMutatedRef.current = true;
    setStatusError(null);
    setStatusNotice(null);

    const prevItems = itemsRef.current;
    const nowIso = new Date().toISOString();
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
      prevItems.map((entry) => (entry.id === item.id ? updatedItem : entry))
    );
    itemsRef.current = nextItems;
    setItems(nextItems);

    const ok = await persistItemUpsert(
      updatedItem,
      prevItems,
      `Couldn't update "${item.title}" on this device. Please try again.`
    );
    if (!ok) return;

    const itemList = listsRef.current.find((list) => list.id === item.list_id);
    if (nextChecked && itemList && isCelebrationListType(itemList.type)) {
      setCelebratingItemId(updatedItem.id);
    }

    if (updatedItem.linked_event_id) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setStatusNotice(
          `${nextChecked ? 'Checked off' : 'Unchecked'} "${updatedItem.title}" — open and re-save when connected to update Calendar reminders.`
        );
      } else if (nextChecked) {
        const cancelResult = await markLinkedRemindersCancelled(updatedItem);
        if (cancelResult.cancelled) {
          setStatusNotice(
            `Checked off "${updatedItem.title}" and paused future Calendar reminders.`
          );
        } else {
          setStatusNotice(
            `Checked off "${updatedItem.title}", but couldn't update Calendar reminders right now — open and re-save when connected.`
          );
        }
      } else {
        const restoreResult = await restoreLinkedReminders(updatedItem);
        if (restoreResult.restored) {
          setStatusNotice(
            `Unchecked "${updatedItem.title}" and restored Calendar reminder.`
          );
        }
      }
    }
  }

  async function handleSaveEdit(
    item: ListItemRow,
    values: ItemEditFormValues
  ) {
    itemsMutatedRef.current = true;
    setStatusError(null);
    setStatusNotice(null);

    const prevItems = itemsRef.current;
    const nowIso = new Date().toISOString();
    let updatedItem: ListItemRow = {
      ...item,
      title: values.title,
      notes: values.notes,
      url: values.url,
      person_tag: values.person_tag,
      due_date: values.due_date,
      add_to_calendar: values.add_to_calendar,
      metadata: values.metadata,
      updated_by: currentUserId || null,
      updated_at: nowIso,
    };

    const nextItems = sortItems(
      prevItems.map((entry) => (entry.id === item.id ? updatedItem : entry))
    );
    itemsRef.current = nextItems;
    setItems(nextItems);

    const ok = await persistItemUpsert(
      updatedItem,
      prevItems,
      `Couldn't save changes to "${values.title}" on this device.`
    );
    if (!ok) {
      throw new Error(`Couldn't save changes to "${values.title}" on this device.`);
    }

    const itemList = listsRef.current.find((list) => list.id === item.list_id);
    const prevPersonTag = item.person_tag;
    const nextPersonTag = values.person_tag;
    const isOnlineNow =
      typeof navigator === 'undefined' || navigator.onLine !== false;
    let pushedViaCalendarLink = false;

    const sendListTagPushIfNeeded = () => {
      if (
        !nextPersonTag ||
        nextPersonTag === prevPersonTag ||
        pushedViaCalendarLink ||
        !isOnlineNow ||
        typeof fetch !== 'function'
      ) {
        return;
      }
      const cleanTitle = values.title.trim() || 'Untitled item';
      const cleanListName = itemList?.name ?? 'Shared List';
      void fetch('/api/push/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: 'list_tag',
          personTag: nextPersonTag,
          title: `Tagged on "${cleanTitle}"`,
          body: `Updated in ${cleanListName}`,
          url: `/lists/${encodeURIComponent(item.list_id)}?item=${encodeURIComponent(item.id)}`,
          tag: `list-tag:${item.id}`,
        }),
      }).catch(() => {});
    };

    if (updatedItem.add_to_calendar && updatedItem.due_date) {
      if (!isOnlineNow) {
        setStatusNotice(
          'Saved offline — open and re-save when connected to sync to Calendar.'
        );
        return;
      }

      const eventId = await syncListItemToCalendar(
        updatedItem,
        currentUserId,
        { listName: itemList?.name ?? 'Shared List' }
      );
      if (!eventId) {
        sendListTagPushIfNeeded();
        const message =
          'Saved to list, but Calendar sync failed — open and re-save to try again.';
        setStatusError(message);
        throw new Error(message);
      }

      if (!item.linked_event_id && updatedItem.person_tag) {
        pushedViaCalendarLink = true;
      }
      sendListTagPushIfNeeded();

      let linkPersisted = true;
      if (eventId !== updatedItem.linked_event_id) {
        const syncedAt = new Date().toISOString();
        const linkedItem: ListItemRow = {
          ...updatedItem,
          linked_event_id: eventId,
          updated_at: syncedAt,
        };
        const prevBeforeLink = itemsRef.current;
        const withLink = sortItems(
          prevBeforeLink.map((entry) =>
            entry.id === linkedItem.id ? linkedItem : entry
          )
        );
        itemsRef.current = withLink;
        setItems(withLink);
        updatedItem = linkedItem;
        linkPersisted = await persistItemUpsert(
          linkedItem,
          prevBeforeLink,
          "Saved item, but couldn't link Calendar event ID locally."
        );
      }

      if (linkPersisted) {
        setStatusNotice('Saved and synced to your shared Calendar.');
      } else {
        throw new Error(
          "Synced to Calendar, but couldn't save the event link locally."
        );
      }
    } else {
      if (item.linked_event_id && (!updatedItem.add_to_calendar || !updatedItem.due_date)) {
        if (isOnlineNow) {
          await unlinkCalendarEvent(item.linked_event_id);
        }
        const clearedAt = new Date().toISOString();
        const unlinkedItem: ListItemRow = {
          ...updatedItem,
          linked_event_id: null,
          updated_at: clearedAt,
        };
        const prevBeforeUnlink = itemsRef.current;
        const withoutLink = sortItems(
          prevBeforeUnlink.map((entry) =>
            entry.id === unlinkedItem.id ? unlinkedItem : entry
          )
        );
        itemsRef.current = withoutLink;
        setItems(withoutLink);
        void persistItemUpsert(
          unlinkedItem,
          prevBeforeUnlink,
          "Saved item, but couldn't clear the old Calendar link."
        );
      }
      sendListTagPushIfNeeded();
    }
  }

  async function handleSaveMemory(
    item: ListItemRow,
    payload: { memoryNote: string | null; memoryPhotos: MemoryPhoto[] }
  ) {
    itemsMutatedRef.current = true;
    setStatusError(null);

    const prevItems = itemsRef.current;
    const nowIso = new Date().toISOString();
    const updatedItem: ListItemRow = {
      ...item,
      memory_note: payload.memoryNote,
      memory_photos: payload.memoryPhotos,
      updated_by: currentUserId || null,
      updated_at: nowIso,
    };

    const nextItems = sortItems(
      prevItems.map((entry) => (entry.id === item.id ? updatedItem : entry))
    );
    itemsRef.current = nextItems;
    setItems(nextItems);

    const ok = await persistItemUpsert(
      updatedItem,
      prevItems,
      `Couldn't save your memory for "${item.title}" on this device.`
    );
    if (!ok) {
      throw new Error('Failed to save memory.');
    }
  }

  async function handleDeleteItem(item: ListItemRow) {
    itemsMutatedRef.current = true;
    setStatusError(null);

    const prevItems = itemsRef.current;
    const nextItems = sortItems(prevItems.filter((entry) => entry.id !== item.id));
    itemsRef.current = nextItems;
    setItems(nextItems);
    if (selectedItemId === item.id) {
      setSelectedItemId(null);
    }

    try {
      await enqueueMutation({
        id: createClientUuid(),
        entity: 'list_items',
        op: 'delete',
        recordId: item.id,
        payload: { id: item.id },
        clientUpdatedAt: computeSafeClientUpdatedAt(item.updated_at),
      });
    } catch {
      itemsRef.current = prevItems;
      setItems(prevItems);
      void writeCache('list_items', prevItems).catch(() => {});
      setStatusError(`Couldn't delete "${item.title}" on this device.`);
      return;
    }

    void writeCache('list_items', itemsRef.current).catch(() => {});
    if (
      item.linked_event_id &&
      (typeof navigator === 'undefined' || navigator.onLine !== false)
    ) {
      void unlinkCalendarEvent(item.linked_event_id);
    }
    try {
      await triggerSync();
    } catch {
      // Deletion stays queued.
    }
  }

  function openNewListCreator() {
    setNewListType('basic');
    setNewListName('');
    setNewListColor('sage');
    setPinToHome(false);
    setCreateListError(null);
    setIsCreatingList(true);
  }

  async function handleCreateList(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = newListName.trim();
    if (!name) {
      setCreateListError('Give your list a name.');
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setCreateListError(
        'Waiting for connection — creating a new list needs internet.'
      );
      return;
    }

    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setCreateListError('Supabase is unavailable right now.');
      return;
    }

    setIsSavingList(true);
    setCreateListError(null);
    const template = getListTypeTemplate(newListType);
    const maxSort = listsRef.current.reduce(
      (max, list) => (list.sort_order > max ? list.sort_order : max),
      0
    );

    try {
      const { data, error } = await supabase
        .from('lists')
        .insert({
          name,
          type: newListType,
          icon: template.defaultIcon,
          color: newListColor,
          is_default: false,
          sort_order: maxSort + 1,
          created_by: currentUserId || null,
        })
        .select('*')
        .single();

      if (error || !data) {
        throw error ?? new Error('No list returned.');
      }

      const createdList = data as ListRow;
      listsMutatedRef.current = true;
      const nextLists = sortLists([...listsRef.current, createdList]);
      listsRef.current = nextLists;
      setLists(nextLists);
      setActiveListId(createdList.id);
      setSelectedItemId(null);
      void writeCache('lists', nextLists).catch(() => {});

      if (pinToHome && currentUserId) {
        try {
          const updatedOrder = appendListToHomeWidgetOrder(
            widgetOrderRef.current,
            listsRef.current,
            createdList.id
          );
          const { error: pinError } = await supabase
            .from('profiles')
            .update({ dashboard_widget_order: updatedOrder })
            .eq('id', currentUserId);
          if (pinError) {
            setStatusNotice(
              `Created "${createdList.name}", but couldn't pin it to Home right now.`
            );
          } else {
            widgetOrderRef.current = updatedOrder;
          }
        } catch {
          setStatusNotice(
            `Created "${createdList.name}", but couldn't pin it to Home right now.`
          );
        }
      }

      setIsCreatingList(false);
    } catch {
      setCreateListError("Couldn't create that list right now. Try again shortly.");
    } finally {
      setIsSavingList(false);
    }
  }

  function renderItemRow(item: ListItemRow) {
    const isSelected = selectedItemId === item.id;
    const personLabel = formatPersonTag(item.person_tag);
    const dateChip = formatDueDateChip(item.due_date);
    const watchMeta =
      activeList?.type === 'watch'
        ? normalizeWatchMetadata(item.metadata)
        : null;
    const groceryMeta =
      activeList?.type === 'grocery'
        ? normalizeGroceryMetadata(item.metadata)
        : null;
    const placeMeta =
      activeList?.type === 'place'
        ? normalizePlaceMetadata(item.metadata)
        : null;
    const distanceChip =
      placeMeta && userCoords && placeMeta.lat !== null && placeMeta.lon !== null
        ? formatDistanceMiles(
            haversineDistanceMiles(userCoords, {
              lat: placeMeta.lat,
              lon: placeMeta.lon,
            })
          )
        : null;

    return (
      <li
        key={item.id}
        className={
          isBento
            ? `flex items-center gap-3 px-3 py-2.5 transition ${
                isSelected ? 'bg-sage-soft/45' : 'hover:bg-surface-muted/50'
              }`
            : `flex items-center gap-3 rounded-2xl border px-3.5 py-2.5 transition ${
                isSelected
                  ? 'border-sage bg-sage-soft/45'
                  : 'border-border-subtle bg-surface hover:bg-surface-muted/50'
              }`
        }
      >
        <input
          type="checkbox"
          checked={item.is_checked}
          onChange={() => void handleToggleCheck(item)}
          aria-label={
            item.is_checked
              ? `Mark ${item.title} as not done`
              : `Mark ${item.title} as done`
          }
          className="h-5 w-5 shrink-0 cursor-pointer rounded-md accent-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
        />

        <button
          type="button"
          onClick={() => setSelectedItemId(item.id)}
          onDoubleClick={() => setEditingItemId(item.id)}
          onContextMenu={(event) => {
            event.preventDefault();
            setEditingItemId(item.id);
          }}
          className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
        >
          <span className="flex min-w-0 items-center gap-2">
            {watchMeta?.posterUrl && (
              <img
                src={watchMeta.posterUrl}
                alt=""
                loading="lazy"
                decoding="async"
                className="h-10 w-7 shrink-0 rounded object-cover"
              />
            )}
            {groceryMeta?.imageUrl && (
              <img
                src={groceryMeta.imageUrl}
                alt=""
                loading="lazy"
                decoding="async"
                className="h-8 w-8 shrink-0 rounded-lg bg-white object-contain"
              />
            )}
            <span className="min-w-0">
              <span
                className={`block min-w-0 truncate text-sm ${
                  item.is_checked
                    ? 'text-ink-muted line-through'
                    : 'font-semibold text-ink'
                }`}
              >
                {item.title}
              </span>
              {watchMeta && (watchMeta.year || watchMeta.rating) && (
                <span className="block truncate text-[10px] text-ink-muted">
                  {[
                    watchMeta.mediaType === 'tv' ? 'TV' : watchMeta.mediaType === 'movie' ? 'Movie' : null,
                    watchMeta.year,
                    watchMeta.rating ? `★ ${watchMeta.rating.toFixed(1)}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              )}
              {groceryMeta && (groceryMeta.brand || groceryMeta.packageSize || groceryMeta.aisle) && (
                <span className="block truncate text-[10px] text-ink-muted">
                  {[groceryMeta.brand, groceryMeta.packageSize, groceryMeta.aisle]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              )}
            </span>
          </span>

          {(personLabel || dateChip || distanceChip || (groceryMeta?.productTags?.length ?? 0) > 0) && (
            <span className="flex shrink-0 flex-wrap items-center gap-1.5 text-[11px]">
              {distanceChip && (
                <span className="rounded-full bg-sage-soft px-2 py-0.5 text-[10px] font-bold text-sage-ink">
                  {distanceChip}
                </span>
              )}
              {groceryMeta?.productTags?.slice(0, 1).map((tag) => (
                <span
                  key={tag}
                  className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-semibold text-ink"
                >
                  {tag}
                </span>
              ))}
              {personLabel && (
                <span className="rounded-full bg-surface-muted px-2 py-0.5 font-semibold text-ink">
                  {personLabel}
                </span>
              )}
              {dateChip && (
                <span className="rounded-full bg-sage-soft px-2 py-0.5 font-semibold text-sage-ink">
                  {dateChip}
                </span>
              )}
            </span>
          )}
        </button>
      </li>
    );
  }

  const ActiveIcon = activeList ? getListIcon(activeList) : ListChecks;
  const activeAccent = activeList
    ? getListAccent(activeList.color)
    : 'bg-sage-soft text-sage-ink';

  return (
    <div className="flex min-w-0 flex-col gap-5">
      {/* List Switcher Bar */}
      <div className="flex min-w-0 items-center justify-between gap-2 sm:gap-3">
        <nav
          ref={switcherNavRef}
          aria-label="Lists switcher"
          onScroll={(event) => {
            persistedSwitcherScrollLeft = event.currentTarget.scrollLeft;
          }}
          className="flex min-w-0 max-w-full flex-1 items-center gap-2 overflow-x-auto pb-1"
        >
          {lists.map((list) => {
            const Icon = getListIcon(list);
            const active = activeList?.id === list.id;
            const remaining = remainingByListId.get(list.id) ?? 0;
            return (
              <Link
                key={list.id}
                ref={(el) => {
                  if (el) {
                    switcherTabRefs.current.set(list.id, el);
                  } else {
                    switcherTabRefs.current.delete(list.id);
                  }
                }}
                href={`/lists/${list.id}`}
                prefetch={false}
                scroll={false}
                onClick={(event) => {
                  if (
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.altKey ||
                    event.button !== 0
                  ) {
                    return;
                  }
                  event.preventDefault();
                  if (switcherNavRef.current) {
                    persistedSwitcherScrollLeft =
                      switcherNavRef.current.scrollLeft;
                  }
                  setActiveListId(list.id);
                  setSelectedItemId(null);
                  setEditingItemId(null);
                  if (typeof window !== 'undefined') {
                    window.history.replaceState(null, '', `/lists/${list.id}`);
                  }
                }}
                aria-current={active ? 'page' : undefined}
                className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-3.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                  active
                    ? 'border-sage bg-sage-soft text-sage-ink'
                    : 'border-border-subtle bg-surface text-ink-muted hover:bg-surface-muted hover:text-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{list.name}</span>
                {remaining > 0 && (
                  <span className="rounded-full bg-canvas px-1.5 py-0.5 text-[10px] font-bold text-ink">
                    {remaining}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={openNewListCreator}
          className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full bg-sage-ink px-4 text-xs font-semibold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New List
        </button>
      </div>

      {/* Main Content */}
      {!activeList ? (
        <section className="vine-box flex flex-col items-center rounded-3xl bg-surface p-8 text-center">
          <MabelIllustration
            mood="peeking"
            size={110}
            label="Mabel peeking for a new list"
          />
          <h1 className="mt-3 text-xl font-bold text-ink">No lists found</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Create a fresh list to get started.
          </p>
          <button
            type="button"
            onClick={openNewListCreator}
            className="mt-4 inline-flex min-h-10 items-center gap-1.5 rounded-full bg-sage-ink px-5 text-sm font-semibold text-white transition hover:opacity-90 dark:bg-sage dark:text-canvas"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New List
          </button>
        </section>
      ) : (
        <div
          className={`grid grid-cols-1 gap-5 ${
            isDesktop && selectedItem ? 'md:grid-cols-12' : ''
          }`}
        >
          <section
            className={`flex min-w-0 flex-col gap-4 ${
              isDesktop && selectedItem ? 'md:col-span-7 lg:col-span-7' : ''
            }`}
          >
            {/* List Header */}
            <header
              className={`vine-box flex flex-wrap items-center justify-between gap-2.5 rounded-3xl bg-surface shadow-xs ${
                isBento ? 'px-3 py-2.5' : 'gap-3 px-4 py-3.5 sm:px-5 sm:py-4'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className={`flex shrink-0 items-center justify-center rounded-2xl ${
                    isBento ? 'h-9 w-9' : 'h-11 w-11'
                  } ${activeAccent}`}
                >
                  <ActiveIcon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h1
                    className={`truncate font-bold tracking-tight text-ink ${
                      isBento ? 'text-lg sm:text-xl' : 'text-xl sm:text-2xl'
                    }`}
                  >
                    {activeList.name}
                  </h1>
                  <p className="text-xs font-medium text-ink-muted">
                    {uncheckedItems.length === 0
                      ? activeListItems.length === 0
                        ? 'Empty list'
                        : 'All caught up'
                      : `${uncheckedItems.length} remaining`}
                    {!isBento &&
                      activeListItems.length > 0 &&
                      ' · Tap an item for details, or tap Edit to update'}
                  </p>
                </div>
              </div>

              <div
                data-testid="list-header-actions"
                className="flex shrink-0 flex-wrap items-center gap-2"
              >
                {activeList.type === 'place' && (
                  <>
                    <div
                      role="group"
                      aria-label="Places view mode"
                      className="inline-flex h-10 items-center rounded-full border border-border-subtle bg-canvas p-0.5"
                    >
                      <button
                        type="button"
                        aria-pressed={placeViewMode === 'list'}
                        onClick={() => setPlaceViewMode('list')}
                        className={`h-8 rounded-full px-3 text-xs font-semibold transition ${
                          placeViewMode === 'list'
                            ? 'bg-sage-ink text-white dark:bg-sage dark:text-canvas'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        List
                      </button>
                      <button
                        type="button"
                        aria-pressed={placeViewMode === 'map'}
                        onClick={() => setPlaceViewMode('map')}
                        className={`h-8 rounded-full px-3 text-xs font-semibold transition ${
                          placeViewMode === 'map'
                            ? 'bg-sage-ink text-white dark:bg-sage dark:text-canvas'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        Map
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={locatingUser}
                      aria-pressed={Boolean(userCoords)}
                      onClick={handleToggleNearMe}
                      className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition ${
                        userCoords
                          ? 'border-sky-400 bg-sky-100 text-sky-900 dark:bg-sky-900/50 dark:text-sky-100'
                          : 'border-border-subtle bg-surface text-ink hover:bg-surface-muted'
                      }`}
                    >
                      <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{locatingUser ? 'Locating…' : 'Near me'}</span>
                    </button>
                  </>
                )}
                {isCelebrationListType(activeList.type) && (
                  <Link
                    href="/tools/scrapbook"
                    className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-blush/50 bg-blush-soft px-3.5 text-xs font-semibold text-ink transition hover:opacity-90"
                  >
                    <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Scrapbook</span>
                  </Link>
                )}
                {activeList.type === 'grocery' && (
                  <Link
                    href="/tools/grocery-compare"
                    className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-sage/40 bg-sage-soft px-3.5 text-xs font-semibold text-sage-ink transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                  >
                    <Store className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Compare Prices</span>
                  </Link>
                )}
                {isTiebreakerListType(activeList.type) && (
                  <button
                    type="button"
                    disabled={
                      uncheckedItems.length === 0 && !activeTiebreakerSession
                    }
                    onClick={() => setIsTiebreakerOpen(true)}
                    title={
                      uncheckedItems.length === 0 && !activeTiebreakerSession
                        ? 'Add unchecked items to use Tiebreaker'
                        : 'Open Tiebreaker picker'
                    }
                    className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-sage/40 bg-sage-soft px-3.5 text-xs font-semibold text-sage-ink transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                  >
                    <Dices className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Tiebreaker</span>
                    {activeTiebreakerSession?.status === 'awaiting_partner' && (
                      <span
                        aria-label="Tiebreaker waiting"
                        className="h-2 w-2 rounded-full bg-blush ring-1 ring-ink/30 dark:ring-white/30"
                      />
                    )}
                  </button>
                )}
                {headerSlot}
              </div>
            </header>

            {statusError && (
              <div
                role="alert"
                className="rounded-2xl border border-blush/50 bg-blush-soft px-4 py-2.5 text-xs font-medium text-ink"
              >
                {statusError}
              </div>
            )}

            {statusNotice && (
              <div
                role="status"
                className="rounded-2xl border border-sage/35 bg-sage-soft/60 px-4 py-2.5 text-xs font-medium text-ink"
              >
                {statusNotice}
              </div>
            )}

            {/* Quick Add Form */}
            <div className="flex flex-col gap-2">
              <form
                onSubmit={(event) => void handleQuickAdd(event)}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={draftTitle}
                  onChange={(event) => setDraftTitle(event.target.value)}
                  aria-label={`Add item to ${activeList.name}`}
                  placeholder={
                    activeList.type === 'watch'
                      ? 'Search movie or TV show to auto-fill…'
                      : activeList.type === 'grocery'
                        ? 'Add or search food item…'
                        : activeList.type === 'place'
                          ? 'Search business, address, or place…'
                          : `Add to ${activeList.name}…`
                  }
                  className="min-w-0 flex-1 rounded-full border border-border-control bg-surface px-4 py-2.5 text-sm text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
                />
                {(activeList.type === 'watch' ||
                  activeList.type === 'grocery' ||
                  activeList.type === 'place') && (
                  <button
                    type="button"
                    disabled={quickLookupLoading}
                    onClick={() => void triggerManualQuickLookup()}
                    aria-label={
                      activeList.type === 'watch'
                        ? 'Quick TMDB lookup'
                        : activeList.type === 'grocery'
                          ? 'Quick food lookup'
                          : 'Quick maps lookup'
                    }
                    className="inline-flex h-11 shrink-0 items-center gap-1 rounded-full border border-border-subtle bg-surface px-3.5 text-xs font-semibold text-ink transition hover:bg-surface-muted disabled:opacity-50"
                  >
                    <Search className="h-4 w-4" aria-hidden="true" />
                    <span className="hidden sm:inline">
                      {quickLookupLoading ? '…' : 'Lookup'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPasteOpen((prev) => !prev)}
                  aria-label="Paste list with Echo"
                  title="Paste list"
                  className={`inline-flex h-11 shrink-0 items-center gap-1 rounded-full border px-3 text-xs font-semibold transition ${
                    pasteOpen
                      ? 'border-sage bg-sage-soft text-sage-ink'
                      : 'border-border-subtle bg-surface text-ink hover:bg-surface-muted'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Paste list</span>
                </button>
                <button
                  type="submit"
                  aria-label={`Add to ${activeList.name}`}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sage-ink text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas"
                >
                  <Plus className="h-5 w-5" aria-hidden="true" />
                </button>
              </form>

              {pasteOpen && (
                <div className="flex flex-col gap-2 rounded-2xl border border-sage/35 bg-surface p-3 shadow-xs">
                  <textarea
                    rows={2}
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    aria-label="Paste messy list notes"
                    placeholder="Paste items, tasks, or notes to split into separate entries…"
                    className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPasteOpen(false);
                        setPasteItems([]);
                      }}
                      className="text-[11px] font-semibold text-ink-muted hover:text-ink"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={pasteParsing || !pasteText.trim()}
                      onClick={() => void handleParseBraindump()}
                      className="inline-flex h-8 items-center gap-1 rounded-full bg-sage-ink px-3.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-45 dark:bg-sage dark:text-canvas"
                    >
                      {pasteParsing ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {pasteParsing ? 'Splitting…' : 'Split items'}
                    </button>
                  </div>

                  {pasteItems.length > 0 && (
                    <div className="flex flex-col gap-2 border-t border-border-subtle/70 pt-2">
                      <ul className="max-h-48 divide-y divide-border-subtle/60 overflow-y-auto text-xs">
                        {pasteItems.map((entry, idx) => (
                          <li key={`${entry.title}-${idx}`} className="py-1.5">
                            <label className="flex cursor-pointer items-start gap-2">
                              <input
                                type="checkbox"
                                checked={entry.selected}
                                onChange={() =>
                                  setPasteItems((prev) =>
                                    prev.map((row, i) =>
                                      i === idx
                                        ? { ...row, selected: !row.selected }
                                        : row
                                    )
                                  )
                                }
                                className="mt-0.5 h-4 w-4 shrink-0 rounded accent-sage"
                              />
                              <div className="min-w-0">
                                <p className="font-semibold text-ink">
                                  {entry.title}
                                </p>
                                {(entry.dueDate || entry.personTag) && (
                                  <p className="text-[10px] text-ink-muted">
                                    {[entry.dueDate, entry.personTag]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </p>
                                )}
                              </div>
                            </label>
                          </li>
                        ))}
                      </ul>
                      <button
                        type="button"
                        onClick={() => void handleAddParsedItems()}
                        className="inline-flex h-8 w-fit items-center rounded-full bg-sage-ink px-3.5 text-xs font-semibold text-white hover:opacity-90 dark:bg-sage dark:text-canvas"
                      >
                        Add selected ({pasteItems.filter((i) => i.selected).length})
                      </button>
                    </div>
                  )}
                </div>
              )}

              {quickLookupError && (
                <p role="status" className="px-2 text-xs text-ink-muted">
                  {quickLookupError}
                </p>
              )}

              {activeList.type === 'watch' && quickTmdbResults.length > 0 && (
                <ul className="flex max-h-64 flex-col gap-1.5 overflow-y-auto rounded-2xl border border-border-subtle bg-surface p-2 shadow-sm">
                  {quickTmdbResults.map((result) => (
                    <li key={`${result.mediaType}-${result.tmdbId}`}>
                      <button
                        type="button"
                        onClick={() =>
                          void handleQuickAddWithMetadata(
                            result.title,
                            {
                              ...normalizeWatchMetadata({
                                mediaType: result.mediaType,
                                tmdbId: result.tmdbId,
                                year: result.year,
                                overview: result.overview,
                                runtimeMinutes: result.runtimeMinutes,
                                posterUrl: result.posterUrl,
                                trailerUrl: result.trailerUrl,
                                imdbId: result.imdbId,
                                imdbUrl: result.imdbUrl,
                                streamingProviders: result.streamingProviders,
                                rating: result.rating,
                                genre: result.genre,
                              }),
                            },
                            result.imdbUrl
                          )
                        }
                        className="flex w-full items-center gap-2.5 rounded-xl p-2 text-left transition hover:bg-sage-soft/50"
                      >
                        {result.posterUrl ? (
                          <img
                            src={result.posterUrl}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            className="h-12 w-8 shrink-0 rounded-md object-cover"
                          />
                        ) : (
                          <span className="flex h-12 w-8 shrink-0 items-center justify-center rounded-md bg-surface-muted text-ink-muted">
                            <Film className="h-4 w-4" aria-hidden="true" />
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold text-ink">
                            {result.title}
                            {result.year ? ` (${result.year})` : ''}
                          </p>
                          <p className="truncate text-[11px] text-ink-muted">
                            {result.mediaType === 'tv' ? 'TV' : 'Movie'}
                            {result.rating ? ` · ★ ${result.rating.toFixed(1)}` : ''}
                            {result.runtimeMinutes ? ` · ${result.runtimeMinutes}m` : ''}
                            {result.streamingProviders.length > 0
                              ? ` · ${result.streamingProviders.slice(0, 2).join(', ')}`
                              : ''}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-sage-soft px-2.5 py-1 text-[10px] font-bold text-sage-ink">
                          + Add
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {activeList.type === 'grocery' && quickGroceryResults.length > 0 && (
                <ul className="flex max-h-64 flex-col gap-1.5 overflow-y-auto rounded-2xl border border-border-subtle bg-surface p-2 shadow-sm">
                  {quickGroceryResults.map((product) => (
                    <li key={product.code}>
                      <button
                        type="button"
                        onClick={() =>
                          void handleQuickAddWithMetadata(
                            product.brand
                              ? `${product.brand} ${product.name}`
                              : product.name,
                            {
                              ...normalizeGroceryMetadata({
                                brand: product.brand,
                                barcode: product.code,
                                packageSize: product.packageSize,
                                aisle: product.aisle,
                                imageUrl: product.imageUrl,
                                productTags: product.tags,
                              }),
                            }
                          )
                        }
                        className="flex w-full items-center gap-2.5 rounded-xl p-2 text-left transition hover:bg-sage-soft/50"
                      >
                        {product.imageUrl ? (
                          <img
                            src={product.imageUrl}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            className="h-10 w-10 shrink-0 rounded-lg bg-white object-contain"
                          />
                        ) : (
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-ink-muted">
                            <ShoppingBasket className="h-4 w-4" aria-hidden="true" />
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold text-ink">
                            {product.brand ? `${product.brand} · ` : ''}
                            {product.name}
                          </p>
                          <p className="truncate text-[11px] text-ink-muted">
                            {[product.packageSize, product.aisle]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-sage-soft px-2.5 py-1 text-[10px] font-bold text-sage-ink">
                          + Tag
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {activeList.type === 'place' && quickPlaceResults.length > 0 && (
                <ul className="flex max-h-64 flex-col gap-1.5 overflow-y-auto rounded-2xl border border-border-subtle bg-surface p-2 shadow-sm">
                  {quickPlaceResults.map((result) => (
                    <li key={result.id}>
                      <button
                        type="button"
                        onClick={() =>
                          void handleQuickAddWithMetadata(
                            result.name,
                            {
                              ...normalizePlaceMetadata({
                                name: result.name,
                                address: result.address ?? result.displayName,
                                neighborhood: result.neighborhood,
                                lat: result.lat,
                                lon: result.lon,
                                category: result.category,
                                appleMapsUrl: result.appleMapsUrl,
                                googleMapsUrl: result.googleMapsUrl,
                              }),
                            },
                            result.website ?? result.googleMapsUrl
                          )
                        }
                        className="flex w-full items-center gap-2.5 rounded-xl p-2 text-left transition hover:bg-sage-soft/50"
                      >
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-sage-ink">
                          <MapPin className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-xs font-bold text-ink">
                              {result.name}
                            </p>
                            {result.category && (
                              <span className="shrink-0 rounded-full bg-surface-muted px-1.5 py-0.5 text-[10px] font-semibold text-ink-muted">
                                {result.category}
                              </span>
                            )}
                          </div>
                          <p className="truncate text-[11px] text-ink-muted">
                            {[
                              result.address ?? result.displayName,
                              result.neighborhood,
                            ]
                              .filter(
                                (part, idx, arr): part is string =>
                                  Boolean(part) &&
                                  (idx === 0 ||
                                    !String(arr[0])
                                      .toLowerCase()
                                      .includes(String(part).toLowerCase()))
                              )
                              .join(' · ')}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-sage-soft px-2.5 py-1 text-[10px] font-bold text-sage-ink">
                          + Add
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Proximity Reminder Banner for Places to Go */}
            {activeList.type === 'place' && nearbyPlaces.length > 0 && (
              <div
                role="status"
                className="vine-box-sm flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-sage-soft/75 px-4 py-2.5 text-xs text-ink"
              >
                <p className="font-semibold">
                  {nearbyPlaces.length} saved place
                  {nearbyPlaces.length === 1 ? '' : 's'} nearby! Closest:{' '}
                  <span className="font-bold">
                    {nearbyPlaces[0].item.title}
                  </span>{' '}
                  ({formatDistanceMiles(nearbyPlaces[0].distanceMiles)})
                </p>
                {nearbyPlaces[0].meta.appleMapsUrl && (
                  <a
                    href={nearbyPlaces[0].meta.appleMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-sage-ink px-3 py-1 text-[11px] font-semibold text-white dark:bg-sage dark:text-canvas"
                  >
                    <MapPin className="h-3 w-3" aria-hidden="true" />
                    Directions
                  </a>
                )}
              </div>
            )}

            {/* Unchecked Items or Interactive Map View */}
            {activeList.type === 'place' && placeViewMode === 'map' ? (
              <PlacesMapView
                items={activeListItems}
                userCoords={userCoords}
                onSelectItem={(itemId) => setSelectedItemId(itemId)}
                onRequestLocation={handleToggleNearMe}
              />
            ) : activeListItems.length === 0 ? (
              <div className="vine-box flex flex-col items-center rounded-3xl bg-surface px-5 py-9 text-center">
                <MabelIllustration
                  mood={
                    activeList.type === 'watch'
                      ? 'popcorn'
                      : activeList.type === 'grocery'
                        ? 'groceries'
                        : 'happy'
                  }
                  size={104}
                  label="Mabel waiting for list items"
                />
                <p className="mt-2 text-sm font-semibold text-ink">
                  Nothing on {activeList.name} yet
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  Add your first item above — tap it anytime to add details.
                </p>
              </div>
            ) : (
              <>
                {uncheckedItems.length > 0 && (
                  <>
                    {isBento &&
                      activeList.type === 'watch' &&
                      (() => {
                        const posterItems = uncheckedItems
                          .map((item) => ({
                            item,
                            meta: normalizeWatchMetadata(item.metadata),
                          }))
                          .filter((entry) => Boolean(entry.meta.posterUrl))
                          .slice(0, 12);
                        if (posterItems.length === 0) return null;
                        return (
                          <section
                            aria-label="Up next posters"
                            className="flex flex-col gap-1.5"
                          >
                            <h2 className="px-0.5 text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                              Up Next
                            </h2>
                            <div className="mabs-rail -mx-2.5 gap-2.5 px-2.5 pb-1 md:mx-0 md:px-0">
                              {posterItems.map(({ item, meta }) => {
                                const selected = selectedItemId === item.id;
                                return (
                                  <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => setSelectedItemId(item.id)}
                                    className={`flex w-[104px] shrink-0 snap-start flex-col gap-1 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                                      selected ? 'opacity-100' : 'hover:opacity-90'
                                    }`}
                                  >
                                    <div
                                      className={`relative aspect-[2/3] w-full overflow-hidden rounded-xl border bg-surface-muted ${
                                        selected
                                          ? 'border-sage ring-2 ring-sage/40'
                                          : 'border-border-subtle'
                                      }`}
                                    >
                                      <img
                                        src={meta.posterUrl ?? ''}
                                        alt=""
                                        loading="lazy"
                                        decoding="async"
                                        className="h-full w-full object-cover"
                                      />
                                      {meta.rating ? (
                                        <span className="absolute top-1.5 right-1.5 rounded-md bg-black/80 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                          ★ {meta.rating.toFixed(1)}
                                        </span>
                                      ) : null}
                                    </div>
                                    <p className="truncate text-xs font-semibold leading-tight text-ink">
                                      {item.title}
                                    </p>
                                    {meta.year && (
                                      <p className="text-[10px] text-ink-muted">
                                        {meta.year}
                                      </p>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          </section>
                        );
                      })()}

                    <ul
                      className={
                        isBento
                          ? 'mabs-edge-list divide-y divide-border-subtle/70 border-y border-border-subtle bg-surface md:rounded-2xl md:border'
                          : 'flex flex-col gap-2'
                      }
                    >
                      {paginatedUncheckedItems.map(renderItemRow)}
                    </ul>

                    {totalUncheckedPages > 1 && (
                      <nav
                        aria-label="List pagination"
                        className="mt-1 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border-subtle bg-surface px-3 py-2 text-xs text-ink-muted"
                      >
                        <span className="font-medium">
                          Showing {uncheckedStartIndex + 1}–
                          {Math.min(
                            uncheckedStartIndex + LIST_ITEMS_PER_PAGE,
                            uncheckedItems.length
                          )}{' '}
                          of {uncheckedItems.length}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setPageByListId((prev) => ({
                                ...prev,
                                [activeList.id]: Math.max(
                                  1,
                                  currentUncheckedPage - 1
                                ),
                              }))
                            }
                            disabled={currentUncheckedPage <= 1}
                            aria-label="Previous page"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-canvas text-ink transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                          >
                            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <span className="min-w-20 text-center font-semibold text-ink">
                            Page {currentUncheckedPage} of {totalUncheckedPages}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setPageByListId((prev) => ({
                                ...prev,
                                [activeList.id]: Math.min(
                                  totalUncheckedPages,
                                  currentUncheckedPage + 1
                                ),
                              }))
                            }
                            disabled={currentUncheckedPage >= totalUncheckedPages}
                            aria-label="Next page"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-canvas text-ink transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                          >
                            <ChevronRight className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </nav>
                    )}
                  </>
                )}

                {checkedItems.length > 0 && (
                  <div className="mt-2 flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCompleted((prev) => !prev)}
                      aria-expanded={showCompleted}
                      className="inline-flex w-fit items-center gap-1.5 rounded-full px-2 py-1 text-xs font-semibold text-ink-muted transition hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                    >
                      <span>Done ({checkedItems.length})</span>
                      {showCompleted ? (
                        <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>

                    {showCompleted && (
                      <>
                        <ul
                          className={
                            isBento
                              ? 'mabs-edge-list divide-y divide-border-subtle/70 border-y border-border-subtle bg-surface opacity-85 md:rounded-2xl md:border'
                              : 'flex flex-col gap-2 opacity-85'
                          }
                        >
                          {paginatedCheckedItems.map(renderItemRow)}
                        </ul>

                        {totalDonePages > 1 && (
                          <nav
                            aria-label="Completed items pagination"
                            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border-subtle bg-surface px-3 py-2 text-xs text-ink-muted"
                          >
                            <span className="font-medium">
                              Showing {doneStartIndex + 1}–
                              {Math.min(
                                doneStartIndex + LIST_ITEMS_PER_PAGE,
                                checkedItems.length
                              )}{' '}
                              of {checkedItems.length}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setDonePageByListId((prev) => ({
                                    ...prev,
                                    [activeList.id]: Math.max(
                                      1,
                                      currentDonePage - 1
                                    ),
                                  }))
                                }
                                disabled={currentDonePage <= 1}
                                aria-label="Previous completed page"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-canvas text-ink transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                              >
                                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                              </button>
                              <span className="min-w-20 text-center font-semibold text-ink">
                                Page {currentDonePage} of {totalDonePages}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setDonePageByListId((prev) => ({
                                    ...prev,
                                    [activeList.id]: Math.min(
                                      totalDonePages,
                                      currentDonePage + 1
                                    ),
                                  }))
                                }
                                disabled={currentDonePage >= totalDonePages}
                                aria-label="Next completed page"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-canvas text-ink transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                              >
                                <ChevronRight className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </div>
                          </nav>
                        )}
                      </>
                    )}
                  </div>
                )}
              </>
            )}
          </section>

          {/* Desktop / iPad Side-by-Side Detail Panel */}
          {isDesktop && selectedItem && (
            <div className="md:col-span-5 lg:col-span-5">
              <ItemDetailPanel
                list={activeList}
                item={selectedItem}
                onClose={() => setSelectedItemId(null)}
                onEdit={() => setEditingItemId(selectedItem.id)}
                onToggleCheck={(item) => void handleToggleCheck(item)}
                onOpenMemory={() => setCelebratingItemId(selectedItem.id)}
                onQuickEnrichWatch={(item, result) =>
                  void handleQuickEnrichWatch(item, result)
                }
                onQuickEnrichPlace={(item, result) =>
                  void handleQuickEnrichPlace(item, result)
                }
                onUpdatePlaceVisitStatus={(item, status) =>
                  void handleUpdatePlaceVisitStatus(item, status)
                }
                nearCoords={defaultNearCoords}
              />
            </div>
          )}
        </div>
      )}

      {/* iPhone Slide-up Detail Sheet */}
      {!isDesktop && selectedItem && activeList && (
        <ItemDetailSheet
          open={!editingItem && !celebratingItem && !isTiebreakerOpen}
          list={activeList}
          item={selectedItem}
          onClose={() => setSelectedItemId(null)}
          onEdit={() => setEditingItemId(selectedItem.id)}
          onToggleCheck={(item) => void handleToggleCheck(item)}
          onOpenMemory={() => setCelebratingItemId(selectedItem.id)}
          onQuickEnrichWatch={(item, result) =>
            void handleQuickEnrichWatch(item, result)
          }
          onQuickEnrichPlace={(item, result) =>
            void handleQuickEnrichPlace(item, result)
          }
          onUpdatePlaceVisitStatus={(item, status) =>
            void handleUpdatePlaceVisitStatus(item, status)
          }
          nearCoords={defaultNearCoords}
        />
      )}

      {/* Type-Specific Edit Form */}
      {editingItem && (
        <ItemEditForm
          list={
            lists.find((list) => list.id === editingItem.list_id) ??
            activeList!
          }
          item={editingItem}
          onSave={(values) => handleSaveEdit(editingItem, values)}
          onDelete={(item) => handleDeleteItem(item)}
          onToggleCheck={(item) => handleToggleCheck(item)}
          onClose={() => setEditingItemId(null)}
          nearCoords={defaultNearCoords}
        />
      )}

      {/* Bucket List / Place Celebration Modal */}
      {celebratingItem && (
        <BucketCelebrationModal
          item={celebratingItem}
          listType={
            lists.find((list) => list.id === celebratingItem.list_id)?.type ??
            'bucket'
          }
          onSave={(payload) => handleSaveMemory(celebratingItem, payload)}
          onClose={() => setCelebratingItemId(null)}
        />
      )}

      {/* Cross-Device Tiebreaker Modal */}
      {isTiebreakerOpen &&
        activeList &&
        isTiebreakerListType(activeList.type) && (
          <TiebreakerModal
            listId={activeList.id}
            listName={activeList.name}
            listType={activeList.type}
            items={uncheckedItems}
            currentUserId={currentUserId}
            partnerName={partnerName}
            activeSession={activeTiebreakerSession}
            onSessionChange={(updated) => {
              if (!updated || updated.status !== 'awaiting_partner') {
                setActiveTiebreakerSession(null);
              } else {
                setActiveTiebreakerSession(updated);
              }
            }}
            onSelectWinner={(itemId) => {
              setSelectedItemId(itemId);
              setIsTiebreakerOpen(false);
              setActiveTiebreakerSession((prev) =>
                prev?.status === 'awaiting_partner' ? prev : null
              );
            }}
            onAddIdea={(title, notes) => handleAddEchoIdea(title, notes)}
            onClose={() => {
              setIsTiebreakerOpen(false);
              setActiveTiebreakerSession((prev) =>
                prev?.status === 'awaiting_partner' ? prev : null
              );
            }}
          />
        )}

      {/* New List Creator Modal */}
      {isCreatingList && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 md:backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setIsCreatingList(false);
            }
          }}
        >
          <div
            ref={newListModalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-list-dialog-title"
            className="max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl border border-border-subtle bg-surface p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-xl sm:max-w-lg sm:rounded-3xl sm:pb-5"
          >
            <div className="flex items-center justify-between border-b border-border-subtle pb-3">
              <div>
                <h2
                  id="new-list-dialog-title"
                  className="text-base font-bold text-ink"
                >
                  New List
                </h2>
                <p className="text-xs text-ink-muted">
                  Pick a smart template and customize it for your household
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCreatingList(false)}
                aria-label="Close new list creator"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-surface-muted text-ink transition hover:bg-sage-soft"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={(event) => void handleCreateList(event)}
              className="mt-4 flex flex-col gap-4"
            >
              {createListError && (
                <div
                  role="alert"
                  className="rounded-2xl border border-blush/50 bg-blush-soft px-3.5 py-2 text-xs font-medium text-ink"
                >
                  {createListError}
                </div>
              )}

              <div>
                <label
                  htmlFor="new-list-name"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-muted"
                >
                  List name
                </label>
                <input
                  id="new-list-name"
                  type="text"
                  value={newListName}
                  onChange={(event) => setNewListName(event.target.value)}
                  placeholder="Weekend Projects, Coffee Spots…"
                  required
                  className="w-full rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
                />
              </div>

              <fieldset>
                <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Template
                </legend>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {LIST_TYPES.map((type) => {
                    const tpl = LIST_TYPE_TEMPLATES[type];
                    const Icon = getListIcon({
                      icon: tpl.defaultIcon,
                      type,
                    });
                    const selected = newListType === type;
                    return (
                      <button
                        key={type}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          setNewListType(type);
                          setNewListColor(tpl.defaultColor);
                        }}
                        className={`flex flex-col items-start gap-1 rounded-2xl border p-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                          selected
                            ? 'border-sage bg-sage-soft/60 text-sage-ink'
                            : 'border-border-subtle bg-canvas text-ink hover:bg-surface-muted'
                        }`}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                        <span className="text-xs font-bold">{tpl.label}</span>
                        <span className="text-[10px] leading-snug text-ink-muted">
                          {tpl.description}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <fieldset>
                <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Accent color
                </legend>
                <div className="flex gap-2">
                  {COLOR_OPTIONS.map((option) => {
                    const active = newListColor === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setNewListColor(option.value)}
                        className={`inline-flex min-h-9 items-center gap-2 rounded-full border px-3.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                          active
                            ? 'border-sage bg-sage-soft/60 text-ink'
                            : 'border-border-subtle bg-canvas text-ink-muted hover:text-ink'
                        }`}
                      >
                        <span
                          className={`h-3 w-3 rounded-full ${option.swatchClass}`}
                          aria-hidden="true"
                        />
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-xs font-semibold text-ink">
                <input
                  type="checkbox"
                  checked={pinToHome}
                  onChange={(event) => setPinToHome(event.target.checked)}
                  className="h-4 w-4 rounded accent-sage"
                />
                <span>Pin to my Home screen</span>
              </label>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsCreatingList(false)}
                  className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full border border-border-subtle bg-canvas px-4 text-sm font-semibold text-ink hover:bg-surface-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingList}
                  className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full bg-sage-ink px-4 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50 dark:bg-sage dark:text-canvas"
                >
                  {isSavingList ? 'Creating…' : 'Create list'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
