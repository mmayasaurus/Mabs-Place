import { redirect } from 'next/navigation';
import { ListScreen } from '@/components/lists/list-screen';
import { requireHouseholdUser } from '@/lib/supabase/server';
import type { ListItemRow, ListRow } from '@/lib/types/domain';

interface ProfileRow {
  id: string;
  display_name: string | null;
  dashboard_widget_order: unknown;
}

function parseWidgetOrder(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const ids = value.filter(
    (entry): entry is string => typeof entry === 'string' && entry.length > 0
  );
  return ids.length > 0 ? ids : null;
}

export default async function ListDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ item?: string | string[] }>;
}) {
  const auth = await requireHouseholdUser();
  if (!auth) {
    redirect('/login');
  }

  const [{ id }, resolvedSearchParams] = await Promise.all([
    params,
    searchParams,
  ]);
  const initialSelectedItemId =
    typeof resolvedSearchParams.item === 'string'
      ? resolvedSearchParams.item
      : null;

  const [profilesResult, listsResult, listItemsResult] = await Promise.all([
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
  ]);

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

  return (
    <ListScreen
      currentUserId={auth.user.id}
      profilesById={profilesById}
      savedWidgetOrder={savedWidgetOrder}
      initialLists={initialLists}
      initialItems={initialItems}
      initialListId={id}
      initialSelectedItemId={initialSelectedItemId}
      serverLoaded={{
        lists: listsServerLoaded,
        listItems: listItemsServerLoaded,
      }}
    />
  );
}
