import type { GroceryPriceEntryRow, GroceryPricePlatform, ListItemRow } from '@/lib/types/domain';

export interface SupermarketPreset {
  id: string;
  name: string;
  instacartSlug: string | null;
  shortLabel: string;
}

export const LOCAL_SUPERMARKETS: readonly SupermarketPreset[] = [
  { id: 'trader-joes', name: "Trader Joe's", instacartSlug: null, shortLabel: "Trader Joe's" },
  { id: 'market-basket', name: 'Market Basket', instacartSlug: 'market-basket', shortLabel: 'Market Basket' },
  { id: 'stop-and-shop', name: 'Stop & Shop', instacartSlug: 'stop-and-shop', shortLabel: 'Stop & Shop' },
  { id: 'wegmans', name: 'Wegmans', instacartSlug: 'wegmans', shortLabel: 'Wegmans' },
  { id: 'whole-foods', name: 'Whole Foods', instacartSlug: null, shortLabel: 'Whole Foods' },
  { id: 'star-market', name: 'Star Market', instacartSlug: 'shaws', shortLabel: 'Star Market' },
  { id: 'costco', name: 'Costco', instacartSlug: 'costco', shortLabel: 'Costco' },
  { id: 'target', name: 'Target', instacartSlug: 'target', shortLabel: 'Target' },
  { id: 'aldi', name: 'Aldi', instacartSlug: 'aldi', shortLabel: 'Aldi' },
  { id: 'walmart', name: 'Walmart', instacartSlug: null, shortLabel: 'Walmart' },
] as const;

export const GROCERY_TAG_PRESETS = [
  'Organic',
  'Gluten-Free',
  'Dairy-Free',
  'Vegan',
  'Store Brand',
  'Bulk',
  'Low Sodium',
  'Frozen',
] as const;

export const GROCERY_PRICE_PLATFORMS: ReadonlyArray<{
  value: GroceryPricePlatform;
  label: string;
}> = [
  { value: 'instacart', label: 'Instacart' },
  { value: 'ubereats', label: 'Uber Eats' },
  { value: 'in_store', label: 'In-store' },
  { value: 'other', label: 'Other' },
];

export function normalizeGroceryItemKey(label: string): string {
  return label
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildInstacartSearchUrl(
  query: string,
  storeSlug?: string | null
): string {
  const cleanQuery = query.trim();
  const encoded = encodeURIComponent(cleanQuery);
  const slug = storeSlug?.trim().replace(/[^a-z0-9-]/gi, '').toLowerCase();
  if (slug) {
    return `https://www.instacart.com/store/${slug}/s?k=${encoded}`;
  }
  return `https://www.instacart.com/store/s?k=${encoded}`;
}

export function buildUberEatsSearchUrl(query: string): string {
  const cleanQuery = query.trim();
  return `https://www.ubereats.com/search?q=${encodeURIComponent(cleanQuery)}`;
}

export function buildTraderJoesSearchUrl(query: string): string {
  const cleanQuery = query.trim();
  return `https://www.traderjoes.com/home/search?q=${encodeURIComponent(cleanQuery)}&section=products`;
}

export function buildStoreSearchUrl(
  store: SupermarketPreset,
  query: string
): string {
  const cleanQuery = query.trim();
  const encoded = encodeURIComponent(cleanQuery);
  if (store.id === 'trader-joes') {
    return buildTraderJoesSearchUrl(cleanQuery);
  }
  if (store.id === 'whole-foods') {
    return `https://www.amazon.com/s?k=${encoded}&i=wholefoods`;
  }
  if (store.id === 'walmart') {
    return `https://www.walmart.com/search?q=${encoded}`;
  }
  if (store.instacartSlug) {
    return buildInstacartSearchUrl(cleanQuery, store.instacartSlug);
  }
  return buildInstacartSearchUrl(cleanQuery);
}

export function parsePriceToCents(raw: string): number | null {
  const cleaned = raw.replace(/[$,\s]/g, '').trim();
  if (!cleaned) return null;
  if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) return null;
  const numeric = Number(cleaned);
  if (!Number.isFinite(numeric) || numeric < 0) return null;
  return Math.round(numeric * 100);
}

export function formatPriceCents(cents: number): string {
  const safe = Number.isFinite(cents) && cents >= 0 ? cents : 0;
  return `$${(safe / 100).toFixed(2)}`;
}

export function formatPlatformLabel(platform: GroceryPricePlatform): string {
  switch (platform) {
    case 'instacart':
      return 'Instacart';
    case 'ubereats':
      return 'Uber Eats';
    case 'in_store':
      return 'In-store';
    default:
      return 'Other';
  }
}

export function getLatestEntriesByStore(
  entries: GroceryPriceEntryRow[]
): GroceryPriceEntryRow[] {
  const byStorePlatform = new Map<string, GroceryPriceEntryRow>();
  const sorted = [...entries].sort((a, b) =>
    b.checked_at.localeCompare(a.checked_at)
  );
  for (const entry of sorted) {
    const key = `${entry.store_name.trim().toLowerCase()}::${entry.platform}`;
    if (!byStorePlatform.has(key)) {
      byStorePlatform.set(key, entry);
    }
  }
  return Array.from(byStorePlatform.values()).sort(
    (a, b) => a.price_cents - b.price_cents
  );
}

export function findCheapestEntry(
  entries: GroceryPriceEntryRow[]
): GroceryPriceEntryRow | null {
  if (entries.length === 0) return null;
  return entries.reduce((best, curr) =>
    curr.price_cents < best.price_cents ? curr : best
  );
}

export interface StoreBasketRow {
  storeName: string;
  matchedCount: number;
  totalCents: number;
}

export interface BasketSummary {
  totalUncheckedItems: number;
  itemsWithPrices: number;
  stores: StoreBasketRow[];
  bestMixedCents: number;
  worstMixedCents: number;
  potentialSavingsCents: number;
}

export function computeStoreBasketSummary(
  items: ListItemRow[],
  entriesByItemKey: Map<string, GroceryPriceEntryRow[]>
): BasketSummary {
  const unchecked = items.filter((item) => !item.is_checked);
  const storeTotals = new Map<string, { storeName: string; matchedCount: number; totalCents: number }>();
  let itemsWithPrices = 0;
  let bestMixedCents = 0;
  let worstMixedCents = 0;

  for (const item of unchecked) {
    const key = normalizeGroceryItemKey(item.title);
    const rawEntries = entriesByItemKey.get(key) ?? [];
    if (rawEntries.length === 0) continue;

    itemsWithPrices += 1;
    const latestPerStore = new Map<string, GroceryPriceEntryRow>();
    const sorted = [...rawEntries].sort((a, b) =>
      b.checked_at.localeCompare(a.checked_at)
    );
    let minCents = Infinity;
    let maxCents = -Infinity;

    for (const entry of sorted) {
      const storeKey = entry.store_name.trim().toLowerCase();
      if (!latestPerStore.has(storeKey)) {
        latestPerStore.set(storeKey, entry);
      }
    }

    for (const [storeKey, entry] of latestPerStore.entries()) {
      minCents = Math.min(minCents, entry.price_cents);
      maxCents = Math.max(maxCents, entry.price_cents);
      const acc = storeTotals.get(storeKey) ?? {
        storeName: entry.store_name,
        matchedCount: 0,
        totalCents: 0,
      };
      acc.matchedCount += 1;
      acc.totalCents += entry.price_cents;
      storeTotals.set(storeKey, acc);
    }

    if (Number.isFinite(minCents) && Number.isFinite(maxCents)) {
      bestMixedCents += minCents;
      worstMixedCents += maxCents;
    }
  }

  const stores = Array.from(storeTotals.values()).sort((a, b) => {
    if (b.matchedCount !== a.matchedCount) return b.matchedCount - a.matchedCount;
    return a.totalCents - b.totalCents;
  });

  return {
    totalUncheckedItems: unchecked.length,
    itemsWithPrices,
    stores,
    bestMixedCents,
    worstMixedCents,
    potentialSavingsCents: Math.max(0, worstMixedCents - bestMixedCents),
  };
}
