import { redirect } from 'next/navigation';
import { HomeDashboard } from '@/components/home/home-dashboard';
import { requireHouseholdUser } from '@/lib/supabase/server';
import type {
  BulletinNoteRow,
  CountdownRow,
  ListItemRow,
  ListRow,
  MabelCareLogRow,
} from '@/lib/types/domain';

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
  ] = await Promise.all([
    auth.supabase
      .from('profiles')
      .select('id, display_name, dashboard_widget_order'),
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
  ]);

  const profiles = (
    !profilesResult.error && Array.isArray(profilesResult.data)
      ? profilesResult.data
      : []
  ) as ProfileRow[];

  const profilesById: Record<string, string> = {};
  let currentUserName = 'Household';
  let savedWidgetOrder: string[] | null = null;

  for (const profile of profiles) {
    const cleanName = profile.display_name?.trim() || 'Household';
    profilesById[profile.id] = cleanName;
    if (profile.id === auth.user.id) {
      currentUserName = cleanName;
      savedWidgetOrder = parseWidgetOrder(profile.dashboard_widget_order);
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

  const initialNotes = (
    !notesResult.error && Array.isArray(notesResult.data) ? notesResult.data : []
  ) as BulletinNoteRow[];

  const initialCountdowns = (
    !countdownsResult.error && Array.isArray(countdownsResult.data)
      ? countdownsResult.data
      : []
  ) as CountdownRow[];

  const initialCareLogs = (
    !careLogsResult.error && Array.isArray(careLogsResult.data)
      ? careLogsResult.data
      : []
  ) as MabelCareLogRow[];

  const initialLists = (
    !listsResult.error && Array.isArray(listsResult.data) ? listsResult.data : []
  ) as ListRow[];

  const initialListItems = (
    !listItemsResult.error && Array.isArray(listItemsResult.data)
      ? listItemsResult.data
      : []
  ) as ListItemRow[];

  return (
    <HomeDashboard
      currentUserId={auth.user.id}
      currentUserName={currentUserName}
      profilesById={profilesById}
      savedWidgetOrder={savedWidgetOrder}
      initialNotes={initialNotes}
      initialCountdowns={initialCountdowns}
      initialCareLogs={initialCareLogs}
      initialLists={initialLists}
      initialListItems={initialListItems}
    />
  );
}
