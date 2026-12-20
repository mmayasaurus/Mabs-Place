import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { CookbookTool } from '@/components/tools/cookbook-tool';
import * as clientUtils from '@/lib/home/client-utils';
import type { ListRow, RecipeIngredientRow, RecipeRow } from '@/lib/types/domain';

vi.mock('@/components/tools/private-photo', () => ({
  PrivatePhoto: ({ alt }: { alt: string }) => <img alt={alt} src="mock://photo" />,
}));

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

const RECIPE: RecipeRow = {
  id: 'rec-1',
  title: 'Garlic Pasta',
  template_type: 'weeknight',
  description: 'Quick cozy dinner',
  servings: '2',
  prep_minutes: 10,
  cook_minutes: 15,
  tags: ['Dinner'],
  source_url: null,
  photo_key: null,
  steps: ['Boil salted water'],
  notes: null,
  is_favorite: false,
  created_by: 'u-1',
  updated_by: 'u-1',
  created_at: '2026-12-19T00:00:00Z',
  updated_at: '2026-12-19T00:00:00Z',
};

const INGREDIENT: RecipeIngredientRow = {
  id: 'ing-1',
  recipe_id: 'rec-1',
  name: 'Parmesan',
  quantity: '1 cup',
  aisle: 'Dairy & Eggs',
  brand: null,
  product_tags: [],
  have_status: 'have',
  grocery_item_id: null,
  sort_order: 1,
  created_at: '2026-12-19T00:00:00Z',
  updated_at: '2026-12-19T00:00:00Z',
};

describe('CookbookTool', () => {
  test('opens recipe template form and pre-fills template fields', () => {
    render(
      <CookbookTool
        currentUserId="u-1"
        groceryList={GROCERY_LIST}
        initialGroceryItems={[]}
        initialRecipes={[]}
        initialIngredients={[]}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /new recipe/i }));
    expect(screen.getByText(/pick a recipe template/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /baking & sweets/i }));
    expect(screen.getByLabelText(/tags/i)).toHaveValue('Baking, Sweet');
  });

  test('toggling ingredient from Have to Need auto-adds to Groceries list', async () => {
    const insertedListItems: Array<Record<string, unknown>> = [];
    const mockSupabase = {
      channel: () => ({
        on: function () {
          return this;
        },
        subscribe: () => ({}),
      }),
      removeChannel: vi.fn(),
      from: (table: string) => ({
        insert: (payload: Record<string, unknown>) => {
          if (table === 'list_items') insertedListItems.push(payload);
          return {
            select: () => ({
              single: async () => ({
                data: {
                  id: 'g-new-1',
                  ...payload,
                  created_at: '2026-12-19T00:00:00Z',
                  updated_at: '2026-12-19T00:00:00Z',
                },
                error: null,
              }),
            }),
          };
        },
        update: (payload: Record<string, unknown>) => ({
          eq: () => ({
            select: () => ({
              single: async () => ({
                data: { ...INGREDIENT, ...payload },
                error: null,
              }),
            }),
          }),
        }),
      }),
    };

    vi.spyOn(clientUtils, 'tryCreateBrowserSupabaseClient').mockReturnValue(
      mockSupabase as unknown as ReturnType<
        typeof clientUtils.tryCreateBrowserSupabaseClient
      >
    );

    render(
      <CookbookTool
        currentUserId="u-1"
        groceryList={GROCERY_LIST}
        initialGroceryItems={[]}
        initialRecipes={[RECIPE]}
        initialIngredients={[INGREDIENT]}
      />
    );

    fireEvent.click(screen.getByText('Garlic Pasta'));
    fireEvent.click(screen.getByRole('button', { name: /^have$/i }));

    await waitFor(() => {
      expect(insertedListItems).toHaveLength(1);
      expect(insertedListItems[0]).toMatchObject({
        list_id: 'list-groceries',
        title: 'Parmesan',
        notes: 'For recipe: Garlic Pasta',
      });
      expect(screen.getByText(/added "Parmesan" to groceries/i)).toBeInTheDocument();
    });
  });
});
