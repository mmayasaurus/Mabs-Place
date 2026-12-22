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
      .select('*, list_items(*)')
      .or('slug.eq.groceries,type.eq.grocery')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    auth.supabase
      .from('grocery_price_entries')
      .select('*')
      .order('checked_at', { ascending: false })
      .limit(250),
  ]);

  const rawLists = (
    !listsRes.error && Array.isArray(listsRes.data) ? listsRes.data : []
  ) as Array<ListRow & { list_items?: ListItemRow[] }>;
  const matchedList =
    rawLists.find((l) => l.slug === 'groceries') ??
    rawLists.find((l) => l.type === 'grocery') ??
    null;

  let groceryList: ListRow | null = null;
  let initialItems: ListItemRow[] = [];
  if (matchedList) {
    const { list_items: embeddedItems, ...listOnly } = matchedList;
    groceryList = listOnly;
    initialItems = (Array.isArray(embeddedItems) ? embeddedItems : [])
      .slice()
      .sort((a, b) => {
        if (a.is_checked !== b.is_checked) return a.is_checked ? 1 : -1;
        if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
        return a.created_at.localeCompare(b.created_at);
      });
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
