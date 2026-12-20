import { redirect } from 'next/navigation';
import { ToolsHub } from '@/components/tools/tools-hub';
import { parseWidgetSizes } from '@/lib/home/widgets';
import { requireHouseholdUser } from '@/lib/supabase/server';
import type { HomeWidgetSizeMap, ListRow } from '@/lib/types/domain';

export const dynamic = 'force-dynamic';

function parseWidgetOrder(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const ids = value.filter(
    (entry): entry is string => typeof entry === 'string' && entry.length > 0
  );
  return ids.length > 0 ? ids : null;
}

export default async function ToolsPage() {
  const auth = await requireHouseholdUser();
  if (!auth) {
    redirect('/login');
  }

  const [profileRes, listsRes] = await Promise.all([
    auth.supabase
      .from('profiles')
      .select('dashboard_widget_order, dashboard_widget_sizes')
      .eq('id', auth.user.id)
      .maybeSingle(),
    auth.supabase
      .from('lists')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
  ]);

  const rawProfile = profileRes.data as {
    dashboard_widget_order?: unknown;
    dashboard_widget_sizes?: unknown;
  } | null;

  const savedWidgetOrder = parseWidgetOrder(rawProfile?.dashboard_widget_order);
  const savedWidgetSizes: HomeWidgetSizeMap = parseWidgetSizes(
    rawProfile?.dashboard_widget_sizes
  );
  const allLists = (
    !listsRes.error && Array.isArray(listsRes.data) ? listsRes.data : []
  ) as ListRow[];

  return (
    <ToolsHub
      currentUserId={auth.user.id}
      savedWidgetOrder={savedWidgetOrder}
      savedWidgetSizes={savedWidgetSizes}
      allLists={allLists}
    />
  );
}
