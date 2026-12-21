import { redirect } from 'next/navigation';
import { ListScreen } from '@/components/lists/list-screen';
import { requireHouseholdUser } from '@/lib/supabase/server';
import type { ListItemRow, ListRow } from '@/lib/types/domain';

interface ProfileRow {
  id: string;
  display_name: string | null;
  dashboard_widget_order: unknown;
}

interface WeatherCoordsRow {
  latitude: number | null;
  longitude: number | null;
}

function parseWidgetOrder(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const ids = value.filter(
    (entry): entry is string => typeof entry === 'string' && entry.length > 0
  );
  return ids.length > 0 ? ids : null;
}

export default async function ListsPage({
  searchParams,
}: {
  searchParams?: Promise<{ list?: string; item?: string }>;
}) {
  const auth = await requireHouseholdUser();
  if (!auth) {
    redirect('/login');
  }

  const resolvedParams = searchParams ? await searchParams : undefined;
  const requestedListId =
    typeof resolvedParams?.list === 'string' && resolvedParams.list.trim()
      ? resolvedParams.list.trim()
      : null;
  const requestedItemId =
    typeof resolvedParams?.item === 'string' && resolvedParams.item.trim()
      ? resolvedParams.item.trim()
      : null;

  const [profilesResult, listsResult, listItemsResult, weatherResult] =
    await Promise.all([
      auth.supabase
        .from('profiles')
        .select('id, display_name, dashboard_widget_order'),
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
        .select('latitude, longitude, is_starred, sort_order')
        .order('is_starred', { ascending: false })
        .order('sort_order', { ascending: true })
        .limit(1),
    ]);

  const firstWeather = (
    !weatherResult.error && Array.isArray(weatherResult.data)
      ? weatherResult.data[0]
      : null
  ) as WeatherCoordsRow | null;
  const defaultNearCoords =
    firstWeather &&
    typeof firstWeather.latitude === 'number' &&
    Number.isFinite(firstWeather.latitude) &&
    typeof firstWeather.longitude === 'number' &&
    Number.isFinite(firstWeather.longitude)
      ? { lat: firstWeather.latitude, lon: firstWeather.longitude }
      : null;

  const profiles = (
    !profilesResult.error && Array.isArray(profilesResult.data)
      ? profilesResult.data
      : []
  ) as ProfileRow[];

  const profilesById: Record<string, string> = {};
  let savedWidgetOrder: string[] | null = null;
  for (const profile of profiles) {
    profilesById[profile.id] = profile.display_name?.trim() || 'Household';
    if (profile.id === auth.user.id) {
      savedWidgetOrder = parseWidgetOrder(profile.dashboard_widget_order);
    }
  }

  const listsServerLoaded =
    !listsResult.error && Array.isArray(listsResult.data);
  const initialLists = (
    listsServerLoaded ? listsResult.data : []
  ) as ListRow[];

  const listItemsServerLoaded =
    !listItemsResult.error && Array.isArray(listItemsResult.data);
  const initialItems = (
    listItemsServerLoaded ? listItemsResult.data : []
  ) as ListItemRow[];

  const matchedRequestedListId =
    requestedListId && initialLists.some((l) => l.id === requestedListId)
      ? requestedListId
      : null;

  return (
    <ListScreen
      currentUserId={auth.user.id}
      profilesById={profilesById}
      savedWidgetOrder={savedWidgetOrder}
      initialLists={initialLists}
      initialItems={initialItems}
      initialListId={matchedRequestedListId ?? initialLists[0]?.id ?? null}
      initialSelectedItemId={requestedItemId}
      defaultNearCoords={defaultNearCoords}
      serverLoaded={{
        lists: listsServerLoaded,
        listItems: listItemsServerLoaded,
      }}
    />
  );
}
