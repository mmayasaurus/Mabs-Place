import { redirect } from 'next/navigation';
import { GroceryCompareTool } from '@/components/tools/grocery-compare-tool';
import { requireHouseholdUser } from '@/lib/supabase/server';
import type {
  GroceryPriceEntryRow,
  ListItemRow,
  ListRow,
} from '@/lib/types/domain';

export const dynamic = 'force-dynamic';

export default async function GroceryComparePage({
  searchParams,
}: {
  searchParams: Promise<{ scan?: string | string[] }>;
}) {
  const auth = await requireHouseholdUser();
  if (!auth) {
    redirect('/login');
  }
  const resolvedSearchParams = await searchParams;
  const rawScan =
    typeof resolvedSearchParams.scan === 'string'
      ? resolvedSearchParams.scan
      : '';
  const initialScannerOpen = rawScan === '1' || rawScan === 'true';

  const [listsRes, pricesRes] = await Promise.all([
    auth.supabase
      .from('lists')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    auth.supabase
      .from('grocery_price_entries')
      .select('*')
      .order('checked_at', { ascending: false })
      .limit(250),
  ]);

  const allLists = (
    !listsRes.error && Array.isArray(listsRes.data) ? listsRes.data : []
  ) as ListRow[];
  const groceryList =
    allLists.find((l) => l.slug === 'groceries') ??
    allLists.find((l) => l.type === 'grocery') ??
    null;

  let initialItems: ListItemRow[] = [];
  if (groceryList) {
    const itemsRes = await auth.supabase
      .from('list_items')
      .select('*')
      .eq('list_id', groceryList.id)
      .order('is_checked', { ascending: true })
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true });
    if (!itemsRes.error && Array.isArray(itemsRes.data)) {
      initialItems = itemsRes.data as ListItemRow[];
    }
  }

  const initialPrices = (
    !pricesRes.error && Array.isArray(pricesRes.data) ? pricesRes.data : []
  ) as GroceryPriceEntryRow[];

  return (
    <GroceryCompareTool
      currentUserId={auth.user.id}
      groceryList={groceryList}
      initialItems={initialItems}
      initialPrices={initialPrices}
      initialScannerOpen={initialScannerOpen}
    />
  );
}
