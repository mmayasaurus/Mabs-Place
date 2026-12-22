'use client';

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Calculator,
  CalendarDays,
  Camera,
  Check,
  ChefHat,
  CloudSun,
  Image,
  KeyRound,
  ListChecks,
  MessageCircleHeart,
  NotebookPen,
  SlidersHorizontal,
  Sparkles,
  Store,
  Timer,
  X,
} from '@/components/icons';
import { BulletinBoard } from '@/components/home/bulletin-board';
import { CountdownsWidget } from '@/components/home/countdowns-widget';
import { HomeRealtimeProvider } from '@/components/home/home-realtime-context';
import { MabelCareWidget } from '@/components/home/mabel-care-widget';
import { WidgetSizeSlider } from '@/components/home/widget-size-slider';
import { WidgetTitle } from '@/components/home/widget-title';
import {
  ListWidgetCard,
  useHomeListsState,
} from '@/components/home/pinned-list-widgets';

const HomeWidgetFallback = () => (
  <div className="min-h-[92px] h-full w-full animate-pulse rounded-3xl bg-surface-muted/60" />
);

const WeatherHomeWidget = dynamic(
  () =>
    import('@/components/home/tool-widgets/weather-home-widget').then(
      (m) => m.WeatherHomeWidget
    ),
  { loading: HomeWidgetFallback }
);
const CalculatorHomeWidget = dynamic(
  () =>
    import('@/components/home/tool-widgets/calculator-home-widget').then(
      (m) => m.CalculatorHomeWidget
    ),
  { loading: HomeWidgetFallback }
);
const JournalHomeWidget = dynamic(
  () =>
    import('@/components/home/tool-widgets/journal-home-widget').then(
      (m) => m.JournalHomeWidget
    ),
  { loading: HomeWidgetFallback }
);
const AlbumsHomeWidget = dynamic(
  () =>
    import('@/components/home/tool-widgets/albums-home-widget').then(
      (m) => m.AlbumsHomeWidget
    ),
  { loading: HomeWidgetFallback }
);
const VaultHomeWidget = dynamic(
  () =>
    import('@/components/home/tool-widgets/vault-home-widget').then(
      (m) => m.VaultHomeWidget
    ),
  { loading: HomeWidgetFallback }
);
const TimersHomeWidget = dynamic(
  () =>
    import('@/components/home/tool-widgets/timers-home-widget').then(
      (m) => m.TimersHomeWidget
    ),
  { loading: HomeWidgetFallback }
);
const CookbookHomeWidget = dynamic(
  () =>
    import('@/components/home/tool-widgets/cookbook-home-widget').then(
      (m) => m.CookbookHomeWidget
    ),
  { loading: HomeWidgetFallback }
);
const GroceryHomeWidget = dynamic(
  () =>
    import('@/components/home/tool-widgets/grocery-home-widget').then(
      (m) => m.GroceryHomeWidget
    ),
  { loading: HomeWidgetFallback }
);
const ScrapbookHomeWidget = dynamic(
  () =>
    import('@/components/home/tool-widgets/scrapbook-home-widget').then(
      (m) => m.ScrapbookHomeWidget
    ),
  { loading: HomeWidgetFallback }
);
const EchoHomeWidget = dynamic(
  () =>
    import('@/components/home/tool-widgets/echo-home-widget').then(
      (m) => m.EchoHomeWidget
    ),
  { loading: HomeWidgetFallback }
);
const CalendarHomeWidget = dynamic(
  () =>
    import('@/components/home/calendar-home-widget').then(
      (m) => m.CalendarHomeWidget
    ),
  { loading: HomeWidgetFallback }
);
const ChatHomeWidget = dynamic(
  () =>
    import('@/components/home/chat-home-widget').then(
      (m) => m.ChatHomeWidget
    ),
  { loading: HomeWidgetFallback }
);
import {
  useLayoutStyle,
  useOfflineSyncContext,
} from '@/components/layout/authenticated-shell';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';
import { useDialogA11y } from '@/hooks/use-dialog-a11y';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import { seedPresignedUrlCache } from '@/lib/storage/client-upload';
import {
  BUILTIN_HOME_WIDGETS,
  TOOL_HOME_WIDGETS,
  getHomeWidgetLabel,
  getWidgetGridSpanClass,
  reorderWidgetIds,
  resolveHomeWidgetOrder,
  resolveWidgetSize,
  type ResolvedHomeWidget,
  type ToolWidgetKey,
} from '@/lib/home/widgets';
import type {
  AlbumPhotoRow,
  BulletinNoteRow,
  CalendarEventRow,
  ChatMessageRow,
  CountdownRow,
  EchoMessageRow,
  GroceryPriceEntryRow,
  HomeWidgetSize,
  HomeWidgetSizeMap,
  JournalEntryRow,
  JournalReplyRow,
  ListItemRow,
  ListRow,
  MabelCareLogRow,
  MabelMood,
  MealPlanRow,
  PhotoAlbumRow,
  RecipeIngredientRow,
  RecipeRow,
  SharedTimerRow,
  VaultItemRow,
  WeatherLocationRow,
} from '@/lib/types/domain';

export interface HomeDashboardProps {
  currentUserId: string;
  currentUserName: string;
  profilesById: Record<string, string>;
  savedWidgetOrder: string[] | null;
  savedWidgetSizes?: HomeWidgetSizeMap;
  initialNotes: BulletinNoteRow[];
  initialCountdowns: CountdownRow[];
  initialCareLogs: MabelCareLogRow[];
  initialLists: ListRow[];
  initialListItems: ListItemRow[];
  initialWeatherLocations?: WeatherLocationRow[];
  initialJournalEntries?: JournalEntryRow[];
  initialJournalReplies?: JournalReplyRow[];
  initialPhotoAlbums?: PhotoAlbumRow[];
  initialAlbumPhotos?: AlbumPhotoRow[];
  initialVaultItems?: VaultItemRow[];
  initialSharedTimers?: SharedTimerRow[];
  initialRecipes?: RecipeRow[];
  initialRecipeIngredients?: RecipeIngredientRow[];
  initialGroceryPrices?: GroceryPriceEntryRow[];
  initialEchoMessages?: EchoMessageRow[];
  initialCalendarEvents?: CalendarEventRow[];
  initialDueItemsCount?: number;
  initialChatMessages?: ChatMessageRow[];
  initialMealPlans?: MealPlanRow[];
  initialMediaUrls?: Record<string, string>;
  loadedListIds?: string[];
  serverLoaded?: {
    notes: boolean;
    countdowns: boolean;
    careLogs: boolean;
    lists: boolean;
    listItems: boolean;
    calendarEvents?: boolean;
    chatMessages?: boolean;
    weather?: boolean;
    journal?: boolean;
    albums?: boolean;
    vault?: boolean;
    timers?: boolean;
    cookbook?: boolean;
    grocery?: boolean;
    echo?: boolean;
  };
}

interface GreetingState {
  heading: string;
  subtitle: string;
  mood: MabelMood;
}

const TOOL_ICON_MAP: Record<ToolWidgetKey, typeof Calculator> = {
  echo: Sparkles,
  weather: CloudSun,
  calculator: Calculator,
  journal: NotebookPen,
  albums: Image,
  vault: KeyRound,
  timers: Timer,
  cookbook: ChefHat,
  grocery: Store,
  scrapbook: Camera,
};

function getFirstName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return 'friend';
  return trimmed.split(/\s+/)[0] ?? trimmed;
}

function getTimeOfDayGreeting(firstName: string, hour: number): GreetingState {
  const dateSubtitle = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(new Date());

  if (hour >= 5 && hour < 12) {
    return {
      heading: `Good morning, ${firstName}`,
      subtitle: dateSubtitle,
      mood: 'happy',
    };
  }
  if (hour >= 12 && hour < 17) {
    return {
      heading: `Good afternoon, ${firstName}`,
      subtitle: dateSubtitle,
      mood: 'loaf',
    };
  }
  if (hour >= 17 && hour < 21) {
    return {
      heading: `Good evening, ${firstName}`,
      subtitle: dateSubtitle,
      mood: 'loaf',
    };
  }
  return {
    heading: `Good night, ${firstName}`,
    subtitle: dateSubtitle,
    mood: 'sleepy',
  };
}

function getWidgetCategoryLabel(widget: ResolvedHomeWidget): string {
  if (widget.kind === 'tool') return 'Tool';
  if (widget.kind === 'list') return 'List';
  return 'Home';
}

const GreetingBanner = memo(function GreetingBanner({
  firstName,
}: {
  firstName: string;
}) {
  const [greeting, setGreeting] = useState<GreetingState>(() => ({
    heading: `Hi, ${firstName}`,
    subtitle: "Mab's Place",
    mood: 'happy',
  }));

  useEffect(() => {
    const update = () => {
      setGreeting(getTimeOfDayGreeting(firstName, new Date().getHours()));
    };
    update();
    const timer = window.setInterval(update, 60_000);
    return () => window.clearInterval(timer);
  }, [firstName]);

  return (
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
  );
});

const CompactGreetingInline = memo(function CompactGreetingInline({
  firstName,
}: {
  firstName: string;
}) {
  const [greeting, setGreeting] = useState<GreetingState>(() => ({
    heading: `Hi, ${firstName}`,
    subtitle: "Mab's Place",
    mood: 'happy',
  }));

  useEffect(() => {
    const update = () => {
      setGreeting(getTimeOfDayGreeting(firstName, new Date().getHours()));
    };
    update();
    const timer = window.setInterval(update, 60_000);
    return () => window.clearInterval(timer);
  }, [firstName]);

  return (
    <div className="flex min-w-0 items-center gap-2">
      <MabelIllustration
        mood={greeting.mood}
        size={30}
        className="shrink-0"
        label="Mabel greeting you home"
      />
      <div className="min-w-0">
        <h1 className="truncate text-base font-bold leading-tight tracking-tight text-ink sm:text-lg">
          {greeting.heading}
        </h1>
        <p className="truncate text-[11px] font-medium text-ink-muted">
          {greeting.subtitle}
        </p>
      </div>
    </div>
  );
});

export function HomeDashboard(props: HomeDashboardProps) {
  return (
    <HomeRealtimeProvider>
      <HomeDashboardContent {...props} />
    </HomeRealtimeProvider>
  );
}

function HomeDashboardContent({
  currentUserId,
  currentUserName,
  profilesById,
  savedWidgetOrder,
  savedWidgetSizes = {},
  initialNotes,
  initialCountdowns,
  initialCareLogs,
  initialLists,
  initialListItems,
  initialWeatherLocations = [],
  initialJournalEntries = [],
  initialJournalReplies = [],
  initialPhotoAlbums = [],
  initialAlbumPhotos = [],
  initialVaultItems = [],
  initialSharedTimers = [],
  initialRecipes = [],
  initialRecipeIngredients = [],
  initialGroceryPrices = [],
  initialEchoMessages = [],
  initialCalendarEvents = [],
  initialDueItemsCount = 0,
  initialChatMessages = [],
  initialMealPlans = [],
  initialMediaUrls,
  loadedListIds,
  serverLoaded = {
    notes: true,
    countdowns: true,
    careLogs: true,
    lists: true,
    listItems: true,
  },
}: HomeDashboardProps) {
  const { triggerSync } = useOfflineSyncContext();
  const { layoutStyle } = useLayoutStyle();
  const isBento = layoutStyle === 'bento';
  const firstName = getFirstName(currentUserName);

  useEffect(() => {
    if (initialMediaUrls && Object.keys(initialMediaUrls).length > 0) {
      seedPresignedUrlCache(initialMediaUrls);
    }
  }, [initialMediaUrls]);

  const {
    lists,
    itemsByListId,
    statusError: listStatusError,
    handleQuickAddTitle,
    handleToggleCheck,
    fetchMissingListItems,
  } = useHomeListsState({
    allLists: initialLists,
    initialItems: initialListItems,
    currentUserId,
    listsServerLoaded: serverLoaded.lists,
    itemsServerLoaded: serverLoaded.listItems,
    loadedListIds,
    onMutationQueued: triggerSync,
  });

  const [widgetOrder, setWidgetOrder] = useState<string[] | null>(
    savedWidgetOrder
  );
  const [widgetSizes, setWidgetSizes] =
    useState<HomeWidgetSizeMap>(savedWidgetSizes);
  const [isReordering, setIsReordering] = useState(false);
  const [draggingWidgetId, setDraggingWidgetId] = useState<string | null>(null);
  const [dragOverWidgetId, setDragOverWidgetId] = useState<string | null>(null);
  const [draggingDraftId, setDraggingDraftId] = useState<string | null>(null);
  const [dragOverDraftId, setDragOverDraftId] = useState<string | null>(null);
  const [isCustomizing, setIsCustomizing] = useState(false);
  const [draftOrder, setDraftOrder] = useState<string[]>([]);
  const [draftSizes, setDraftSizes] = useState<HomeWidgetSizeMap>({});
  const [isSavingLayout, setIsSavingLayout] = useState(false);
  const [layoutError, setLayoutError] = useState<string | null>(null);
  const customizeDrawerRef = useRef<HTMLDivElement>(null);

  const activeWidgets = useMemo(
    () => resolveHomeWidgetOrder(widgetOrder, lists),
    [widgetOrder, lists]
  );

  useEffect(() => {
    if (!loadedListIds || loadedListIds.length === 0) return;
    const pinnedIds = activeWidgets
      .filter((w): w is Extract<ResolvedHomeWidget, { kind: 'list' }> => w.kind === 'list')
      .map((w) => w.list.id);
    if (pinnedIds.length > 0) {
      void fetchMissingListItems(pinnedIds);
    }
  }, [activeWidgets, loadedListIds, fetchMissingListItems]);

  useDialogA11y({
    open: isCustomizing,
    onClose: () => setIsCustomizing(false),
    containerRef: customizeDrawerRef,
  });

  function openCustomizeDrawer() {
    setDraftOrder(activeWidgets.map((widget) => widget.id));
    setDraftSizes({ ...widgetSizes });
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

  async function persistLayout(
    patch: { order?: string[] | null; sizes?: HomeWidgetSizeMap },
    closeDrawer: boolean,
    rollback?: { order?: string[] | null; sizes?: HomeWidgetSizeMap }
  ) {
    if (
      patch.order !== undefined &&
      patch.order !== null &&
      patch.order.length === 0
    ) {
      setLayoutError('Keep at least one widget on Home, or reset to defaults.');
      return;
    }

    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      if (rollback?.order !== undefined) setWidgetOrder(rollback.order);
      if (rollback?.sizes !== undefined) setWidgetSizes(rollback.sizes);
      setLayoutError(
        "Couldn't save layout while offline — try again when connected."
      );
      return;
    }

    setIsSavingLayout(true);
    setLayoutError(null);

    const dbPatch: Record<string, unknown> = {};
    if (patch.order !== undefined) dbPatch.dashboard_widget_order = patch.order;
    if (patch.sizes !== undefined) dbPatch.dashboard_widget_sizes = patch.sizes;

    try {
      const { error } = await supabase
        .from('profiles')
        .update(dbPatch)
        .eq('id', currentUserId);
      if (error) throw error;
      if (patch.order !== undefined) setWidgetOrder(patch.order);
      if (patch.sizes !== undefined) setWidgetSizes(patch.sizes);
      if (closeDrawer) {
        setIsCustomizing(false);
      }
    } catch {
      if (rollback?.order !== undefined) setWidgetOrder(rollback.order);
      if (rollback?.sizes !== undefined) setWidgetSizes(rollback.sizes);
      setLayoutError(
        "Couldn't save your widget layout right now. Try again shortly."
      );
    } finally {
      setIsSavingLayout(false);
    }
  }

  const allListItems = useMemo(
    () => Array.from(itemsByListId.values()).flat(),
    [itemsByListId]
  );

  async function moveWidgetInline(widgetId: string, direction: -1 | 1) {
    const currentIds = activeWidgets.map((widget) => widget.id);
    const nextOrder = moveInOrderList(currentIds, widgetId, direction);
    if (nextOrder === currentIds) return;
    const prevOrder = widgetOrder;
    setWidgetOrder(nextOrder);
    await persistLayout({ order: nextOrder }, false, { order: prevOrder });
  }

  async function reorderWidgetInline(sourceId: string, targetId: string) {
    const currentIds = activeWidgets.map((widget) => widget.id);
    const nextOrder = reorderWidgetIds(currentIds, sourceId, targetId);
    if (nextOrder.join('|') === currentIds.join('|')) return;
    const prevOrder = widgetOrder;
    setWidgetOrder(nextOrder);
    await persistLayout({ order: nextOrder }, false, { order: prevOrder });
  }

  async function resizeWidgetInline(
    widgetId: string,
    nextSize: HomeWidgetSize
  ) {
    const prevSizes = widgetSizes;
    const nextSizes: HomeWidgetSizeMap = {
      ...widgetSizes,
      [widgetId]: nextSize,
    };
    setWidgetSizes(nextSizes);
    await persistLayout({ sizes: nextSizes }, false, { sizes: prevSizes });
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

  const availableToolWidgets = useMemo(
    () => TOOL_HOME_WIDGETS.filter((w) => !draftOrder.includes(w.id)),
    [draftOrder]
  );

  const availableBuiltinWidgets = useMemo(
    () => BUILTIN_HOME_WIDGETS.filter((w) => !draftOrder.includes(w.id)),
    [draftOrder]
  );

  const availableListWidgets = useMemo(
    () => lists.filter((list) => !draftOrder.includes(list.id)),
    [draftOrder, lists]
  );

  function renderToolWidget(widget: Extract<ResolvedHomeWidget, { kind: 'tool' }>, widgetSize: HomeWidgetSize) {
    switch (widget.toolKey) {
      case 'weather':
        return (
          <WeatherHomeWidget
            size={widgetSize}
            initialLocations={initialWeatherLocations}
            serverLoaded={serverLoaded.weather ?? true}
          />
        );
      case 'calculator':
        return <CalculatorHomeWidget size={widgetSize} />;
      case 'journal':
        return (
          <JournalHomeWidget
            size={widgetSize}
            currentUserId={currentUserId}
            profilesById={profilesById}
            initialEntries={initialJournalEntries}
            initialReplies={initialJournalReplies}
            serverLoaded={serverLoaded.journal ?? true}
          />
        );
      case 'albums':
        return (
          <AlbumsHomeWidget
            size={widgetSize}
            initialAlbums={initialPhotoAlbums}
            initialPhotos={initialAlbumPhotos}
            serverLoaded={serverLoaded.albums ?? true}
          />
        );
      case 'vault':
        return (
          <VaultHomeWidget
            size={widgetSize}
            initialItems={initialVaultItems}
            serverLoaded={serverLoaded.vault ?? true}
          />
        );
      case 'timers':
        return (
          <TimersHomeWidget
            size={widgetSize}
            currentUserId={currentUserId}
            initialTimers={initialSharedTimers}
            serverLoaded={serverLoaded.timers ?? true}
          />
        );
      case 'cookbook': {
        const primaryGroceryList =
          lists.find((l) => l.slug === 'groceries') ??
          lists.find((l) => l.type === 'grocery') ??
          null;
        return (
          <CookbookHomeWidget
            size={widgetSize}
            recipes={initialRecipes}
            ingredients={initialRecipeIngredients}
            mealPlans={initialMealPlans}
            groceryListId={primaryGroceryList?.id ?? null}
            currentUserId={currentUserId}
            serverLoaded={serverLoaded.cookbook ?? true}
          />
        );
      }
      case 'grocery': {
        const groceryList =
          lists.find((l) => l.slug === 'groceries') ??
          lists.find((l) => l.type === 'grocery') ??
          null;
        return (
          <GroceryHomeWidget
            size={widgetSize}
            groceryItems={
              groceryList ? itemsByListId.get(groceryList.id) ?? [] : []
            }
            priceEntries={initialGroceryPrices}
            serverLoaded={serverLoaded.grocery ?? true}
          />
        );
      }
      case 'scrapbook':
        return (
          <ScrapbookHomeWidget
            size={widgetSize}
            lists={lists}
            items={allListItems}
            currentUserId={currentUserId}
          />
        );
      case 'echo':
        return (
          <EchoHomeWidget
            size={widgetSize}
            initialMessages={initialEchoMessages}
            serverLoaded={serverLoaded.echo ?? true}
          />
        );
    }
  }

  const quickJumpLinks = useMemo(() => {
    const topLists = lists.slice(0, 3).map((list) => {
      const count = (itemsByListId.get(list.id) ?? []).filter(
        (item) => !item.is_checked
      ).length;
      return {
        key: `list-${list.id}`,
        href: `/lists/${list.id}`,
        label: list.name,
        badge: count > 0 ? String(count) : null,
        Icon: ListChecks,
      };
    });
    return [
      ...topLists,
      { key: 'calendar', href: '/calendar', label: 'Calendar', badge: null, Icon: CalendarDays },
      { key: 'chat', href: '/chat', label: 'Chat', badge: null, Icon: MessageCircleHeart },
      { key: 'echo', href: '/tools/echo', label: 'Echo', badge: null, Icon: Sparkles },
      { key: 'journal', href: '/tools/journal', label: 'Journal', badge: null, Icon: NotebookPen },
      { key: 'scrapbook', href: '/tools/scrapbook', label: 'Scrapbook', badge: null, Icon: Camera },
      { key: 'cookbook', href: '/tools/cookbook', label: 'Cookbook', badge: null, Icon: ChefHat },
      { key: 'weather', href: '/tools/weather', label: 'Weather', badge: null, Icon: CloudSun },
    ];
  }, [lists, itemsByListId]);

  return (
    <div className={`flex flex-col ${isBento ? 'gap-2.5' : 'gap-5'}`}>
      {isBento ? (
        <>
          <div className="flex items-center justify-between gap-2 px-0.5 py-0.5">
            <CompactGreetingInline firstName={firstName} />
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setLayoutError(null);
                  setIsReordering((prev) => !prev);
                }}
                aria-pressed={isReordering}
                className={`inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                  isReordering
                    ? 'border-sage bg-sage-soft text-sage-ink'
                    : 'border-border-subtle bg-surface text-ink hover:bg-sage-soft hover:text-sage-ink'
                }`}
              >
                {isReordering ? (
                  <>
                    <Check className="h-3 w-3" aria-hidden="true" />
                    Done
                  </>
                ) : (
                  <>
                    <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                    Reorder
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={openCustomizeDrawer}
                className="inline-flex h-8 items-center gap-1 rounded-full border border-border-subtle bg-surface px-2.5 text-[11px] font-semibold text-ink transition hover:bg-sage-soft hover:text-sage-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
              >
                <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
                Customize
              </button>
            </div>
          </div>

          <nav
            aria-label="Quick jump"
            className="mabs-rail -mx-2.5 gap-1.5 px-2.5 py-0.5 md:mx-0 md:px-0"
          >
            {quickJumpLinks.map(({ key, href, label, badge, Icon }) => (
              <Link
                key={key}
                href={href}
                className="inline-flex h-8 shrink-0 snap-start items-center gap-1.5 rounded-full border border-border-subtle bg-surface px-2.5 text-xs font-semibold text-ink transition hover:bg-sage-soft hover:text-sage-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{label}</span>
                {badge && (
                  <span className="rounded-full bg-sage-soft px-1.5 py-0.25 text-[10px] font-bold text-sage-ink">
                    {badge}
                  </span>
                )}
              </Link>
            ))}
          </nav>
        </>
      ) : (
        <>
          <GreetingBanner firstName={firstName} />

          {/* Home Layout Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs font-medium text-ink-muted">
              {isReordering
                ? 'Resize (XS · S · Tall · M · L) or move any widget — saves automatically to your Home'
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
        </>
      )}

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

      {/* Unified Resizable & Movable Home Widget Grid */}
      <div
        className={`grid grid-cols-2 grid-flow-dense lg:grid-cols-4 ${
          isBento ? 'gap-2.5 sm:gap-3.5' : 'gap-3.5 sm:gap-5'
        }`}
      >
        {activeWidgets.map((widget, index) => {
          const label = getHomeWidgetLabel(widget);
          const widgetSize = resolveWidgetSize(
            widget.id,
            widgetSizes,
            layoutStyle,
            widget.kind === 'list' ? widget.list.slug : null
          );
          const spanClass = getWidgetGridSpanClass(widget.id, widgetSize);

          return (
            <div
              key={widget.id}
              data-widget-id={widget.id}
              data-widget-size={widgetSize}
              draggable={isReordering}
              onDragStart={(e) => {
                if (!isReordering) return;
                e.dataTransfer.setData('text/plain', widget.id);
                e.dataTransfer.effectAllowed = 'move';
                setDraggingWidgetId(widget.id);
              }}
              onDragOver={(e) => {
                if (!isReordering || !draggingWidgetId) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dragOverWidgetId !== widget.id) setDragOverWidgetId(widget.id);
              }}
              onDrop={(e) => {
                if (!isReordering) return;
                e.preventDefault();
                const sourceId =
                  draggingWidgetId || e.dataTransfer.getData('text/plain');
                setDraggingWidgetId(null);
                setDragOverWidgetId(null);
                if (sourceId && sourceId !== widget.id) {
                  void reorderWidgetInline(sourceId, widget.id);
                }
              }}
              onDragEnd={() => {
                setDraggingWidgetId(null);
                setDragOverWidgetId(null);
              }}
              className={`flex min-w-0 flex-col gap-2 transition ${spanClass} ${
                isReordering ? 'cursor-grab active:cursor-grabbing' : ''
              } ${draggingWidgetId === widget.id ? 'opacity-60' : ''} ${
                dragOverWidgetId === widget.id && draggingWidgetId !== widget.id
                  ? 'rounded-3xl ring-2 ring-sage ring-offset-2'
                  : ''
              }`}
            >
              {isReordering && (
                <div
                  onPointerDown={(e) => {
                    if (
                      (e.target as HTMLElement).closest(
                        'button, input, [data-size-slider]'
                      )
                    ) {
                      return;
                    }
                    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
                    setDraggingWidgetId(widget.id);
                    e.currentTarget.setPointerCapture?.(e.pointerId);
                  }}
                  onPointerMove={(e) => {
                    if (!draggingWidgetId) return;
                    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
                    const el = document
                      .elementFromPoint(e.clientX, e.clientY)
                      ?.closest('[data-widget-id]');
                    const targetId = el?.getAttribute('data-widget-id') ?? null;
                    if (targetId && targetId !== dragOverWidgetId) {
                      setDragOverWidgetId(targetId);
                    }
                  }}
                  onPointerUp={(e) => {
                    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
                    const sourceId = draggingWidgetId;
                    const targetId = dragOverWidgetId;
                    setDraggingWidgetId(null);
                    setDragOverWidgetId(null);
                    if (sourceId && targetId && sourceId !== targetId) {
                      void reorderWidgetInline(sourceId, targetId);
                    }
                  }}
                  onPointerCancel={() => {
                    setDraggingWidgetId(null);
                    setDragOverWidgetId(null);
                  }}
                  className="flex touch-none select-none flex-col gap-1.5 rounded-2xl border border-sage/35 bg-sage-soft/60 px-2 py-1.5"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <WidgetTitle
                      as="span"
                      className="flex-1 text-xs font-semibold text-sage-ink"
                    >
                      {label}
                    </WidgetTitle>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void moveWidgetInline(widget.id, -1)}
                        disabled={index === 0}
                        aria-label={`Move ${label} up`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-surface text-ink transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                      >
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void moveWidgetInline(widget.id, 1)}
                        disabled={index === activeWidgets.length - 1}
                        aria-label={`Move ${label} down`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-surface text-ink transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                      >
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <WidgetSizeSlider
                    label={label}
                    value={widgetSize}
                    compact
                    onChange={(sz) => void resizeWidgetInline(widget.id, sz)}
                  />
                </div>
              )}

              {widget.kind === 'list' ? (
                <ListWidgetCard
                  list={widget.list}
                  listItems={itemsByListId.get(widget.list.id) ?? []}
                  onQuickAddTitle={handleQuickAddTitle}
                  onToggleCheck={handleToggleCheck}
                  size={widgetSize}
                />
              ) : widget.kind === 'tool' ? (
                renderToolWidget(widget, widgetSize)
              ) : widget.id === 'widget:bulletin' ? (
                <BulletinBoard
                  initialNotes={initialNotes}
                  currentUserId={currentUserId}
                  profilesById={profilesById}
                  serverLoaded={serverLoaded.notes}
                  size={widgetSize}
                />
              ) : widget.id === 'widget:calendar' ? (
                <CalendarHomeWidget
                  initialEvents={initialCalendarEvents}
                  dueItemsCount={initialDueItemsCount}
                  size={widgetSize}
                  serverLoaded={serverLoaded.calendarEvents ?? true}
                />
              ) : widget.id === 'widget:chat' ? (
                <ChatHomeWidget
                  initialMessages={initialChatMessages}
                  currentUserId={currentUserId}
                  profilesById={profilesById}
                  size={widgetSize}
                  serverLoaded={serverLoaded.chatMessages ?? true}
                />
              ) : widget.id === 'widget:mabel-care' ? (
                <MabelCareWidget
                  initialLogs={initialCareLogs}
                  currentUserId={currentUserId}
                  currentUserName={currentUserName}
                  profilesById={profilesById}
                  serverLoaded={serverLoaded.careLogs}
                  onMutationQueued={triggerSync}
                  size={widgetSize}
                />
              ) : (
                <CountdownsWidget
                  initialCountdowns={initialCountdowns}
                  currentUserId={currentUserId}
                  serverLoaded={serverLoaded.countdowns}
                  size={widgetSize}
                />
              )}
            </div>
          );
        })}
      </div>

      {/* Customize Home Drawer */}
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
            ref={customizeDrawerRef}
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
                  Add Tools, resize any widget (XS · S · Tall · M · L), and reorder your Home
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
                    const label = getHomeWidgetLabel(widget);
                    const category = getWidgetCategoryLabel(widget);
                    const draftSize = resolveWidgetSize(
                      widget.id,
                      draftSizes,
                      layoutStyle,
                      widget.kind === 'list' ? widget.list.slug : null
                    );

                    return (
                      <li
                        key={widget.id}
                        data-draft-widget-id={widget.id}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('text/plain', widget.id);
                          e.dataTransfer.effectAllowed = 'move';
                          setDraggingDraftId(widget.id);
                        }}
                        onDragOver={(e) => {
                          if (!draggingDraftId) return;
                          e.preventDefault();
                          if (dragOverDraftId !== widget.id) {
                            setDragOverDraftId(widget.id);
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const sourceId =
                            draggingDraftId ||
                            e.dataTransfer.getData('text/plain');
                          setDraggingDraftId(null);
                          setDragOverDraftId(null);
                          if (sourceId && sourceId !== widget.id) {
                            setDraftOrder((prev) =>
                              reorderWidgetIds(prev, sourceId, widget.id)
                            );
                          }
                        }}
                        onDragEnd={() => {
                          setDraggingDraftId(null);
                          setDragOverDraftId(null);
                        }}
                        className={`flex flex-col gap-2 rounded-2xl border border-sage/35 bg-sage-soft/50 px-3 py-2.5 transition ${
                          draggingDraftId === widget.id ? 'opacity-60' : ''
                        } ${
                          dragOverDraftId === widget.id &&
                          draggingDraftId !== widget.id
                            ? 'ring-2 ring-sage'
                            : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                            <input
                              type="checkbox"
                              checked
                              onChange={() => toggleInDraft(widget.id)}
                              className="h-4 w-4 shrink-0 rounded accent-sage"
                            />
                            <span className="truncate text-sm font-semibold text-ink">
                              {label}
                            </span>
                            <span className="shrink-0 rounded-full bg-surface/80 px-1.5 py-0.5 text-[10px] font-semibold text-ink-muted">
                              {category}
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
                              className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-surface text-ink transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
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
                              className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-surface text-ink transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                            >
                              <ArrowDown
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            </button>
                          </div>
                        </div>

                        <WidgetSizeSlider
                          label={label}
                          value={draftSize}
                          ariaSuffix="in drawer"
                          onChange={(sz) =>
                            setDraftSizes((prev) => ({
                              ...prev,
                              [widget.id]: sz,
                            }))
                          }
                        />
                      </li>
                    );
                  })}
                </ul>
              )}

              {(availableToolWidgets.length > 0 ||
                availableBuiltinWidgets.length > 0 ||
                availableListWidgets.length > 0) && (
                <>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Available widgets &amp; lists
                  </p>
                  <ul className="flex flex-col gap-2">
                    {availableToolWidgets.map((widget) => {
                      const ToolIcon = TOOL_ICON_MAP[widget.toolKey];
                      return (
                        <li
                          key={widget.id}
                          className="flex items-center gap-2.5 rounded-2xl border border-border-subtle bg-canvas px-3 py-2.5"
                        >
                          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={false}
                              onChange={() => toggleInDraft(widget.id)}
                              className="h-4 w-4 shrink-0 rounded accent-sage"
                            />
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-sage-soft text-sage-ink">
                              <ToolIcon className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-ink">
                                {widget.label}
                              </p>
                              <p className="truncate text-[11px] text-ink-muted">
                                {widget.description}
                              </p>
                            </div>
                          </label>
                        </li>
                      );
                    })}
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
                onClick={() => void persistLayout({ order: null, sizes: {} }, true)}
                className="inline-flex min-h-10 items-center rounded-full border border-border-subtle bg-surface px-4 py-2 text-xs font-semibold text-ink-muted transition hover:bg-surface-muted hover:text-ink disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
              >
                Reset to defaults
              </button>
              <button
                type="button"
                disabled={isSavingLayout}
                onClick={() =>
                  void persistLayout(
                    { order: draftOrder, sizes: draftSizes },
                    true
                  )
                }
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
