import { describe, expect, test } from 'vitest';
import {
  buildInstacartSearchUrl,
  buildUberEatsSearchUrl,
  computeStoreBasketSummary,
  findCheapestEntry,
  formatPriceCents,
  normalizeGroceryItemKey,
  parsePriceToCents,
} from '@/lib/tools/grocery-compare';
import type { GroceryPriceEntryRow, ListItemRow } from '@/lib/types/domain';

function makeEntry(
  overrides: Partial<GroceryPriceEntryRow>
): GroceryPriceEntryRow {
  return {
    id: 'p-1',
    item_key: 'oat milk',
    item_label: 'Oat Milk',
    brand: null,
    package_size: null,
    store_name: 'Market Basket',
    platform: 'instacart',
    price_cents: 349,
    unit_note: null,
    product_url: null,
    checked_by: null,
    checked_at: '2026-12-19T12:00:00Z',
    created_at: '2026-12-19T12:00:00Z',
    updated_at: '2026-12-19T12:00:00Z',
    ...overrides,
  };
}

describe('grocery-compare helpers', () => {
  test('builds Instacart and Uber Eats search URLs cleanly', () => {
    expect(buildInstacartSearchUrl('Organic Eggs')).toBe(
      'https://www.instacart.com/store/s?k=Organic%20Eggs'
    );
    expect(buildInstacartSearchUrl('Organic Eggs', 'market-basket')).toBe(
      'https://www.instacart.com/store/market-basket/s?k=Organic%20Eggs'
    );
    expect(buildUberEatsSearchUrl('Organic Eggs')).toBe(
      'https://www.ubereats.com/search?q=Organic%20Eggs'
    );
  });

  test('normalizes keys and parses/formats prices accurately', () => {
    expect(normalizeGroceryItemKey('Oat Milk (64 oz)!')).toBe('oat milk');
    expect(parsePriceToCents('$4.99')).toBe(499);
    expect(parsePriceToCents('3.5')).toBe(350);
    expect(parsePriceToCents('abc')).toBeNull();
    expect(formatPriceCents(499)).toBe('$4.99');
  });

  test('computes cheapest entry and basket savings summary', () => {
    const items: ListItemRow[] = [
      {
        id: 'i-1',
        list_id: 'l-1',
        title: 'Oat Milk',
        notes: null,
        url: null,
        is_checked: false,
        checked_at: null,
        checked_by: null,
        due_date: null,
        person_tag: null,
        metadata: {},
        add_to_calendar: false,
        linked_event_id: null,
        memory_note: null,
        memory_photos: [],
        sort_order: 1,
        created_by: null,
        updated_by: null,
        created_at: '2026-12-19T00:00:00Z',
        updated_at: '2026-12-19T00:00:00Z',
      },
    ];
    const entries = [
      makeEntry({ id: 'p-1', store_name: 'Market Basket', price_cents: 349 }),
      makeEntry({ id: 'p-2', store_name: 'Wegmans', price_cents: 479 }),
    ];
    expect(findCheapestEntry(entries)?.store_name).toBe('Market Basket');

    const byKey = new Map([['oat milk', entries]]);
    const summary = computeStoreBasketSummary(items, byKey);
    expect(summary.itemsWithPrices).toBe(1);
    expect(summary.bestMixedCents).toBe(349);
    expect(summary.potentialSavingsCents).toBe(130);
    expect(summary.stores[0].storeName).toBe('Market Basket');
  });
});
