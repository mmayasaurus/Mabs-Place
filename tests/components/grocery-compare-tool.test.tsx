import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { GroceryCompareTool } from '@/components/tools/grocery-compare-tool';
import * as clientUtils from '@/lib/home/client-utils';
import type { GroceryPriceEntryRow, ListItemRow, ListRow } from '@/lib/types/domain';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const GROCERY_LIST: ListRow = {
  id: 'list-groceries',
  slug: 'groceries',
  name: 'Groceries',
  type: 'grocery',
  icon: 'shopping-basket',
  color: 'olive',
  is_default: true,
  sort_order: 1,
  created_by: 'u-1',
  created_at: '2026-12-19T00:00:00Z',
  updated_at: '2026-12-19T00:00:00Z',
};

const MILK_ITEM: ListItemRow = {
  id: 'item-1',
  list_id: 'list-groceries',
  title: 'Oat Milk',
  notes: null,
  url: null,
  is_checked: false,
  checked_at: null,
  checked_by: null,
  due_date: null,
  person_tag: null,
  metadata: { brand: 'Oatly', packageSize: '64 oz', productTags: ['Vegan'] },
  add_to_calendar: false,
  linked_event_id: null,
  memory_note: null,
  memory_photos: [],
  sort_order: 1,
  created_by: 'u-1',
  updated_by: 'u-1',
  created_at: '2026-12-19T00:00:00Z',
  updated_at: '2026-12-19T00:00:00Z',
};

const PRICES: GroceryPriceEntryRow[] = [
  {
    id: 'p-1',
    item_key: 'oat milk',
    item_label: 'Oat Milk',
    brand: 'Oatly',
    package_size: '64 oz',
    store_name: 'Market Basket',
    platform: 'instacart',
    price_cents: 349,
    unit_note: null,
    product_url: null,
    checked_by: 'u-1',
    checked_at: '2026-12-19T12:00:00Z',
    created_at: '2026-12-19T12:00:00Z',
    updated_at: '2026-12-19T12:00:00Z',
  },
  {
    id: 'p-2',
    item_key: 'oat milk',
    item_label: 'Oat Milk',
    brand: 'Oatly',
    package_size: '64 oz',
    store_name: 'Wegmans',
    platform: 'instacart',
    price_cents: 479,
    unit_note: null,
    product_url: null,
    checked_by: 'u-1',
    checked_at: '2026-12-19T12:00:00Z',
    created_at: '2026-12-19T12:00:00Z',
    updated_at: '2026-12-19T12:00:00Z',
  },
];

describe('GroceryCompareTool', () => {
  test('renders Instacart/Uber Eats links, cheapest savings badge, and food search', async () => {
    vi.spyOn(clientUtils, 'tryCreateBrowserSupabaseClient').mockReturnValue(null);
    vi.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        results: [
          {
            code: '001',
            name: 'Greek Yogurt',
            brand: 'Chobani',
            packageSize: '32 oz',
            aisle: 'Dairy & Eggs',
            imageUrl: null,
            tags: ['Gluten-Free'],
          },
        ],
      }),
    } as Response);

    render(
      <GroceryCompareTool
        currentUserId="u-1"
        groceryList={GROCERY_LIST}
        initialItems={[MILK_ITEM]}
        initialPrices={PRICES}
      />
    );

    expect(screen.getByText('Oat Milk')).toBeInTheDocument();
    expect(screen.getByText('Save $1.30')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^instacart$/i })).toHaveAttribute(
      'href',
      expect.stringContaining('instacart.com/store/s?k=')
    );
    expect(screen.getByRole('button', { name: /trader joe's/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('link', { name: /trader joe's/i })).toHaveAttribute(
      'href',
      expect.stringContaining('traderjoes.com/home/search?q=')
    );
    expect(screen.getByRole('link', { name: /uber eats/i })).toHaveAttribute(
      'href',
      expect.stringContaining('ubereats.com/search?q=')
    );

    fireEvent.change(screen.getByLabelText(/search food product/i), {
      target: { value: 'Chobani' },
    });
    fireEvent.click(screen.getByRole('button', { name: /lookup/i }));

    await waitFor(() => {
      expect(screen.getByText(/Chobani · Greek Yogurt/i)).toBeInTheDocument();
    });
  });
});
