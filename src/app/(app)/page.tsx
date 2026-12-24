import { redirect } from 'next/navigation';
import { HomeDashboard } from '@/components/home/home-dashboard';
import { parseWidgetSizes, resolveHomeWidgetOrder } from '@/lib/home/widgets';
import { normalizeMemoryPhotos } from '@/lib/lists/schemas';
import { getLocalClockParts } from '@/lib/push/morning-digest';
import { normalizeNotificationPrefs } from '@/lib/push/send-push';
import { presignKeysSafe } from '@/lib/storage/server-presign';
import {
  getCachedHouseholdProfiles,
  requireHouseholdUser,
} from '@/lib/supabase/server';
import type {
  AlbumPhotoRow,
  BulletinNoteRow,
  CalendarEventRow,
  ChatMessageRow,
  CountdownRow,
  EchoMessageRow,
  GroceryPriceEntryRow,
  HomeWidgetSizeMap,
  JournalEntryRow,
  JournalReplyRow,
  ListItemRow,
  ListRow,
  MabelCareLogRow,
  MabelCareScheduleRow,
  MealPlanRow,
  PhotoAlbumRow,
  RecipeIngredientRow,
  RecipeRow,
  SharedTimerRow,
  VaultItemRow,
  WeatherLocationRow,
} from '@/lib/types/domain';

function parseWidgetOrder(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const ids = value.filter(
    (entry): entry is string => typeof entry === 'string' && entry.length > 0
  );
  return ids.length > 0 ? ids : null;
}

export default async function HomePage() {
  const auth = await requireHouseholdUser();
  if (!auth) {
    redirect('/login');
  }

  const [profiles, listsResult] = await Promise.all([
    getCachedHouseholdProfiles(),
    auth.supabase
      .from('lists')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
  ]);

  const profilesById: Record<string, string> = {};
  let currentUserName = 'Household';
  let savedWidgetOrder: string[] | null = null;
  let savedWidgetSizes: HomeWidgetSizeMap = {};
  let userTimeZone = 'America/New_York';

  for (const profile of profiles) {
    const cleanName = profile.display_name?.trim() || 'Household';
    profilesById[profile.id] = cleanName;
    if (profile.id === auth.user.id) {
      currentUserName = cleanName;
      savedWidgetOrder = parseWidgetOrder(profile.dashboard_widget_order);
      savedWidgetSizes = parseWidgetSizes(profile.dashboard_widget_sizes);
      const prefs = normalizeNotificationPrefs(profile.notification_prefs);
      if (prefs.morning_digest_timezone?.trim()) {
        userTimeZone = prefs.morning_digest_timezone.trim();
      }
    }
  }

  if (currentUserName === 'Household') {
    const metaName =
      typeof auth.user.user_metadata?.full_name === 'string'
        ? auth.user.user_metadata.full_name.trim()
        : typeof auth.user.user_metadata?.name === 'string'
          ? auth.user.user_metadata.name.trim()
          : '';
    if (metaName) {
      currentUserName = metaName;
      profilesById[auth.user.id] = metaName;
    }
  }

  const listsServerLoaded =
    !listsResult.error && Array.isArray(listsResult.data);
  const initialLists = (
    listsServerLoaded ? listsResult.data : []
  ) as ListRow[];

  const activeWidgets = resolveHomeWidgetOrder(savedWidgetOrder, initialLists);
  const activeIds = new Set(activeWidgets.map((w) => w.id));
  const pinnedListIds = activeWidgets
    .filter((w): w is Extract<typeof w, { kind: 'list' }> => w.kind === 'list')
    .map((w) => w.id);

  const primaryGroceryList =
    initialLists.find((l) => l.slug === 'groceries') ??
    initialLists.find((l) => l.type === 'grocery') ??
    null;

  const listIdsToLoad = new Set(pinnedListIds);
  if (activeIds.has('tool:grocery') && primaryGroceryList) {
    listIdsToLoad.add(primaryGroceryList.id);
  }
  if (activeIds.has('tool:scrapbook')) {
    for (const list of initialLists) {
      if (list.type === 'bucket' || list.type === 'place') {
        listIdsToLoad.add(list.id);
      }
    }
  }
  const uniqueListIds = Array.from(listIdsToLoad);

  const nowMs = Date.now();
  const calStartIso = new Date(nowMs - 24 * 3_600_000).toISOString();
  const calEndIso = new Date(nowMs + 6 * 86_400_000).toISOString();
  const dueTodayKey = getLocalClockParts(new Date(nowMs), userTimeZone).dateKey;
  const mealWindowStartKey = getLocalClockParts(
    new Date(nowMs - 12 * 3_600_000),
    userTimeZone
  ).dateKey;

  const needsToday = activeIds.has('widget:today');
  const [
    notesResult,
    countdownsResult,
    careLogsResult,
    careSchedulesResult,
    listItemsResult,
    weatherLocationsResult,
    journalEntriesResult,
    photoAlbumsResult,
    albumPhotosResult,
    vaultItemsResult,
    sharedTimersResult,
    recipesResult,
    groceryPricesResult,
    echoMessagesResult,
    calendarEventsResult,
    dueItemsCountResult,
    dueListItemsResult,
    chatMessagesResult,
    mealPlansResult,
  ] = await Promise.all([
    activeIds.has('widget:bulletin')
      ? auth.supabase
          .from('bulletin_notes')
          .select('*')
          .order('is_pinned', { ascending: false })
          .order('updated_at', { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    activeIds.has('widget:countdowns')
      ? auth.supabase
          .from('countdowns')
          .select('*')
          .order('target_date', { ascending: true })
      : Promise.resolve({ data: [], error: null }),
    activeIds.has('widget:mabel-care') || needsToday
      ? auth.supabase
          .from('mabel_care_logs')
          .select('*')
          .order('logged_at', { ascending: false })
          .limit(30)
      : Promise.resolve({ data: [], error: null }),
    activeIds.has('widget:mabel-care') || needsToday
      ? auth.supabase.from('mabel_care_schedules').select('*')
      : Promise.resolve({ data: [], error: null }),
    uniqueListIds.length > 0
      ? auth.supabase
          .from('list_items')
          .select('*')
          .in('list_id', uniqueListIds)
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true })
      : Promise.resolve({ data: [], error: null }),
    activeIds.has('tool:weather')
      ? auth.supabase
          .from('weather_locations')
          .select('*')
          .order('is_starred', { ascending: false })
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true })
          .limit(10)
      : Promise.resolve({ data: [], error: null }),
    activeIds.has('tool:journal')
      ? auth.supabase
          .from('journal_entries')
          .select('*, journal_replies(*)')
          .order('entry_date', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(5)
      : Promise.resolve({ data: [], error: null }),
    activeIds.has('tool:albums')
      ? auth.supabase
          .from('photo_albums')
          .select('*')
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true })
          .limit(15)
      : Promise.resolve({ data: [], error: null }),
    activeIds.has('tool:albums')
      ? auth.supabase
          .from('album_photos')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(12)
      : Promise.resolve({ data: [], error: null }),
    activeIds.has('tool:vault')
      ? auth.supabase
          .from('vault_items')
          .select('*')
          .order('is_pinned', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(12)
      : Promise.resolve({ data: [], error: null }),
    activeIds.has('tool:timers')
      ? auth.supabase
          .from('shared_timers')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(10)
      : Promise.resolve({ data: [], error: null }),
    activeIds.has('tool:cookbook')
      ? auth.supabase
          .from('recipes')
          .select('*, recipe_ingredients(*)')
          .order('is_favorite', { ascending: false })
          .order('updated_at', { ascending: false })
          .limit(12)
      : Promise.resolve({ data: [], error: null }),
    activeIds.has('tool:grocery')
      ? auth.supabase
          .from('grocery_price_entries')
          .select('*')
          .order('checked_at', { ascending: false })
          .limit(100)
      : Promise.resolve({ data: [], error: null }),
    activeIds.has('tool:echo')
      ? auth.supabase
          .from('echo_messages')
          .select('*')
          .eq('owner_id', auth.user.id)
          .order('created_at', { ascending: false })
          .limit(10)
      : Promise.resolve({ data: [], error: null }),
    activeIds.has('widget:calendar') || needsToday
      ? auth.supabase
          .from('calendar_events')
          .select('*')
          .eq('cancelled', false)
          .or(
            `rrule.not.is.null,and(start_at.lte.${calEndIso},end_at.gte.${calStartIso})`
          )
          .order('start_at', { ascending: true })
          .limit(36)
      : Promise.resolve({ data: [], error: null }),
    activeIds.has('widget:calendar') || needsToday
      ? auth.supabase
          .from('list_items')
          .select('id', { count: 'exact', head: true })
          .eq('is_checked', false)
          .not('due_date', 'is', null)
          .lte('due_date', dueTodayKey)
      : Promise.resolve({ count: 0, error: null }),
    needsToday
      ? auth.supabase
          .from('list_items')
          .select('*')
          .eq('is_checked', false)
          .not('due_date', 'is', null)
          .lte('due_date', dueTodayKey)
          .order('due_date', { ascending: true })
          .limit(20)
      : Promise.resolve({ data: [], error: null }),
    activeIds.has('widget:chat')
      ? auth.supabase
          .from('chat_messages')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(12)
      : Promise.resolve({ data: [], error: null }),
    activeIds.has('tool:cookbook')
      ? auth.supabase
          .from('meal_plans')
          .select('*')
          .gte('meal_date', mealWindowStartKey)
          .order('meal_date', { ascending: true })
          .limit(10)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const rawJournalEntries = (
    !journalEntriesResult.error && Array.isArray(journalEntriesResult.data)
      ? journalEntriesResult.data
      : []
  ) as Array<JournalEntryRow & { journal_replies?: JournalReplyRow[] }>;

  const initialJournalEntries: JournalEntryRow[] = [];
  const initialJournalReplies: JournalReplyRow[] = [];
  for (const raw of rawJournalEntries) {
    const { journal_replies: embeddedReplies, ...entry } = raw;
    initialJournalEntries.push(entry);
    if (Array.isArray(embeddedReplies)) {
      initialJournalReplies.push(...embeddedReplies);
    }
  }
  initialJournalReplies.sort(
    (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)
  );

  const notesServerLoaded =
    activeIds.has('widget:bulletin') &&
    !notesResult.error &&
    Array.isArray(notesResult.data);
  const initialNotes = (
    notesServerLoaded ? notesResult.data : []
  ) as BulletinNoteRow[];

  const countdownsServerLoaded =
    activeIds.has('widget:countdowns') &&
    !countdownsResult.error &&
    Array.isArray(countdownsResult.data);
  const initialCountdowns = (
    countdownsServerLoaded ? countdownsResult.data : []
  ) as CountdownRow[];

  const careLogsServerLoaded =
    (activeIds.has('widget:mabel-care') || needsToday) &&
    !careLogsResult.error &&
    Array.isArray(careLogsResult.data);
  const initialCareLogs = (
    careLogsServerLoaded ? careLogsResult.data : []
  ) as MabelCareLogRow[];
  const initialCareSchedules = (
    !careSchedulesResult.error && Array.isArray(careSchedulesResult.data)
      ? careSchedulesResult.data
      : []
  ) as MabelCareScheduleRow[];

  const listItemsServerLoaded =
    !listItemsResult.error && Array.isArray(listItemsResult.data);
  const initialListItems = (
    listItemsServerLoaded ? listItemsResult.data : []
  ) as ListItemRow[];

  const initialWeatherLocations = (
    !weatherLocationsResult.error && Array.isArray(weatherLocationsResult.data)
      ? weatherLocationsResult.data
      : []
  ) as WeatherLocationRow[];
  const initialPhotoAlbums = (
    !photoAlbumsResult.error && Array.isArray(photoAlbumsResult.data)
      ? photoAlbumsResult.data
      : []
  ) as PhotoAlbumRow[];
  const initialAlbumPhotos = (
    !albumPhotosResult.error && Array.isArray(albumPhotosResult.data)
      ? albumPhotosResult.data
      : []
  ) as AlbumPhotoRow[];
  const initialVaultItems = (
    !vaultItemsResult.error && Array.isArray(vaultItemsResult.data)
      ? vaultItemsResult.data
      : []
  ) as VaultItemRow[];
  const initialSharedTimers = (
    !sharedTimersResult.error && Array.isArray(sharedTimersResult.data)
      ? sharedTimersResult.data
      : []
  ) as SharedTimerRow[];
  const rawRecipes = (
    !recipesResult.error && Array.isArray(recipesResult.data)
      ? recipesResult.data
      : []
  ) as Array<RecipeRow & { recipe_ingredients?: RecipeIngredientRow[] }>;
  const initialRecipes: RecipeRow[] = [];
  const initialRecipeIngredients: RecipeIngredientRow[] = [];
  for (const raw of rawRecipes) {
    const { recipe_ingredients: embeddedIngs, ...recipe } = raw;
    initialRecipes.push(recipe);
    if (Array.isArray(embeddedIngs)) {
      initialRecipeIngredients.push(...embeddedIngs);
    }
  }
  initialRecipeIngredients.sort((a, b) => a.sort_order - b.sort_order);

  const initialMediaKeys: string[] = [];
  for (const photo of initialAlbumPhotos) {
    if (photo.storage_key) initialMediaKeys.push(photo.storage_key);
  }
  if (activeIds.has('tool:scrapbook')) {
    for (const item of initialListItems) {
      for (const photo of normalizeMemoryPhotos(item.memory_photos)) {
        initialMediaKeys.push(photo.key);
        if (initialMediaKeys.length >= 24) break;
      }
      if (initialMediaKeys.length >= 24) break;
    }
  }
  const initialMediaUrls =
    initialMediaKeys.length > 0 ? await presignKeysSafe(initialMediaKeys, 24) : {};
  const initialGroceryPrices = (
    !groceryPricesResult.error && Array.isArray(groceryPricesResult.data)
      ? groceryPricesResult.data
      : []
  ) as GroceryPriceEntryRow[];
  const initialEchoMessages = (
    !echoMessagesResult.error && Array.isArray(echoMessagesResult.data)
      ? (echoMessagesResult.data as EchoMessageRow[]).reverse()
      : []
  );
  const calendarEventsServerLoaded =
    activeIds.has('widget:calendar') &&
    !calendarEventsResult.error &&
    Array.isArray(calendarEventsResult.data);
  const initialCalendarEvents = (
    calendarEventsServerLoaded ? calendarEventsResult.data : []
  ) as CalendarEventRow[];
  const initialDueItemsCount =
    !dueItemsCountResult.error && typeof dueItemsCountResult.count === 'number'
      ? dueItemsCountResult.count
      : 0;
  const initialDueListItems = (
    !dueListItemsResult.error && Array.isArray(dueListItemsResult.data)
      ? dueListItemsResult.data
      : []
  ) as ListItemRow[];
  const chatMessagesServerLoaded =
    activeIds.has('widget:chat') &&
    !chatMessagesResult.error &&
    Array.isArray(chatMessagesResult.data);
  const initialChatMessages = (
    chatMessagesServerLoaded
      ? (chatMessagesResult.data as ChatMessageRow[]).reverse()
      : []
  );
  const initialMealPlans = (
    !mealPlansResult.error && Array.isArray(mealPlansResult.data)
      ? mealPlansResult.data
      : []
  ) as MealPlanRow[];

  return (
    <HomeDashboard
      currentUserId={auth.user.id}
      currentUserName={currentUserName}
      profilesById={profilesById}
      savedWidgetOrder={savedWidgetOrder}
      savedWidgetSizes={savedWidgetSizes}
      initialNotes={initialNotes}
      initialCountdowns={initialCountdowns}
      initialCareLogs={initialCareLogs}
      initialCareSchedules={initialCareSchedules}
      initialLists={initialLists}
      initialListItems={initialListItems}
      initialWeatherLocations={initialWeatherLocations}
      initialJournalEntries={initialJournalEntries}
      initialJournalReplies={initialJournalReplies}
      initialPhotoAlbums={initialPhotoAlbums}
      initialAlbumPhotos={initialAlbumPhotos}
      initialVaultItems={initialVaultItems}
      initialSharedTimers={initialSharedTimers}
      initialRecipes={initialRecipes}
      initialRecipeIngredients={initialRecipeIngredients}
      initialGroceryPrices={initialGroceryPrices}
      initialEchoMessages={initialEchoMessages}
      initialCalendarEvents={initialCalendarEvents}
      initialDueItemsCount={initialDueItemsCount}
      initialDueListItems={initialDueListItems}
      initialChatMessages={initialChatMessages}
      initialMealPlans={initialMealPlans}
      initialMediaUrls={initialMediaUrls}
      loadedListIds={uniqueListIds}
      serverLoaded={{
        notes: notesServerLoaded,
        countdowns: countdownsServerLoaded,
        careLogs: careLogsServerLoaded,
        lists: listsServerLoaded,
        listItems: listItemsServerLoaded,
        calendarEvents: calendarEventsServerLoaded,
        chatMessages: chatMessagesServerLoaded,
        weather: activeIds.has('tool:weather') && !weatherLocationsResult.error,
        journal: activeIds.has('tool:journal') && !journalEntriesResult.error,
        albums:
          activeIds.has('tool:albums') &&
          !photoAlbumsResult.error &&
          !albumPhotosResult.error,
        vault: activeIds.has('tool:vault') && !vaultItemsResult.error,
        timers: activeIds.has('tool:timers') && !sharedTimersResult.error,
        cookbook: activeIds.has('tool:cookbook') && !recipesResult.error,
        grocery: activeIds.has('tool:grocery') && !groceryPricesResult.error,
        echo: activeIds.has('tool:echo') && !echoMessagesResult.error,
      }}
    />
  );
}
