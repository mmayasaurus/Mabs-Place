import { redirect } from 'next/navigation';
import { HomeDashboard } from '@/components/home/home-dashboard';
import { parseWidgetSizes } from '@/lib/home/widgets';
import { requireHouseholdUser } from '@/lib/supabase/server';
import type {
  AlbumPhotoRow,
  BulletinNoteRow,
  CountdownRow,
  HomeWidgetSizeMap,
  JournalEntryRow,
  JournalReplyRow,
  ListItemRow,
  ListRow,
  MabelCareLogRow,
  PhotoAlbumRow,
  SharedTimerRow,
  VaultItemRow,
  WeatherLocationRow,
} from '@/lib/types/domain';

interface ProfileRow {
  id: string;
  display_name: string | null;
  dashboard_widget_order: unknown;
  dashboard_widget_sizes: unknown;
}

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

  const [
    profilesResult,
    notesResult,
    countdownsResult,
    careLogsResult,
    listsResult,
    listItemsResult,
    weatherLocationsResult,
    journalEntriesResult,
    journalRepliesResult,
    photoAlbumsResult,
    albumPhotosResult,
    vaultItemsResult,
    sharedTimersResult,
  ] = await Promise.all([
    auth.supabase
      .from('profiles')
      .select('id, display_name, dashboard_widget_order, dashboard_widget_sizes'),
    auth.supabase
      .from('bulletin_notes')
      .select('*')
      .order('is_pinned', { ascending: false })
      .order('updated_at', { ascending: false }),
    auth.supabase
      .from('countdowns')
      .select('*')
      .order('target_date', { ascending: true }),
    auth.supabase
      .from('mabel_care_logs')
      .select('*')
      .order('logged_at', { ascending: false })
      .limit(30),
    auth.supabase
      .from('lists')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    auth.supabase
      .from('list_items')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    auth.supabase
      .from('weather_locations')
      .select('*')
      .order('is_starred', { ascending: false })
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true })
      .limit(10),
    auth.supabase
      .from('journal_entries')
      .select('*')
      .order('entry_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(5),
    auth.supabase
      .from('journal_replies')
      .select('*')
      .order('created_at', { ascending: true })
      .limit(25),
    auth.supabase
      .from('photo_albums')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true })
      .limit(15),
    auth.supabase
      .from('album_photos')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(12),
    auth.supabase
      .from('vault_items')
      .select('*')
      .order('is_pinned', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(12),
    auth.supabase
      .from('shared_timers')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(10),
  ]);

  const profiles = (
    !profilesResult.error && Array.isArray(profilesResult.data)
      ? profilesResult.data
      : []
  ) as ProfileRow[];

  const profilesById: Record<string, string> = {};
  let currentUserName = 'Household';
  let savedWidgetOrder: string[] | null = null;
  let savedWidgetSizes: HomeWidgetSizeMap = {};

  for (const profile of profiles) {
    const cleanName = profile.display_name?.trim() || 'Household';
    profilesById[profile.id] = cleanName;
    if (profile.id === auth.user.id) {
      currentUserName = cleanName;
      savedWidgetOrder = parseWidgetOrder(profile.dashboard_widget_order);
      savedWidgetSizes = parseWidgetSizes(profile.dashboard_widget_sizes);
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

  const notesServerLoaded =
    !notesResult.error && Array.isArray(notesResult.data);
  const initialNotes = (
    notesServerLoaded ? notesResult.data : []
  ) as BulletinNoteRow[];

  const countdownsServerLoaded =
    !countdownsResult.error && Array.isArray(countdownsResult.data);
  const initialCountdowns = (
    countdownsServerLoaded ? countdownsResult.data : []
  ) as CountdownRow[];

  const careLogsServerLoaded =
    !careLogsResult.error && Array.isArray(careLogsResult.data);
  const initialCareLogs = (
    careLogsServerLoaded ? careLogsResult.data : []
  ) as MabelCareLogRow[];

  const listsServerLoaded =
    !listsResult.error && Array.isArray(listsResult.data);
  const initialLists = (
    listsServerLoaded ? listsResult.data : []
  ) as ListRow[];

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
  const initialJournalEntries = (
    !journalEntriesResult.error && Array.isArray(journalEntriesResult.data)
      ? journalEntriesResult.data
      : []
  ) as JournalEntryRow[];
  const initialJournalReplies = (
    !journalRepliesResult.error && Array.isArray(journalRepliesResult.data)
      ? journalRepliesResult.data
      : []
  ) as JournalReplyRow[];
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
      initialLists={initialLists}
      initialListItems={initialListItems}
      initialWeatherLocations={initialWeatherLocations}
      initialJournalEntries={initialJournalEntries}
      initialJournalReplies={initialJournalReplies}
      initialPhotoAlbums={initialPhotoAlbums}
      initialAlbumPhotos={initialAlbumPhotos}
      initialVaultItems={initialVaultItems}
      initialSharedTimers={initialSharedTimers}
      serverLoaded={{
        notes: notesServerLoaded,
        countdowns: countdownsServerLoaded,
        careLogs: careLogsServerLoaded,
        lists: listsServerLoaded,
        listItems: listItemsServerLoaded,
      }}
    />
  );
}
