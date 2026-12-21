import 'fake-indexeddb/auto';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatThread } from '@/components/chat/chat-thread';
import { HomeDashboard } from '@/components/home/home-dashboard';
import { PlacesMapView } from '@/components/lists/places-map-view';
import { ShareIntakeClient } from '@/components/share/share-intake-client';
import { MealPlannerPanel } from '@/components/tools/meal-planner-panel';
import { ScrapbookTool } from '@/components/tools/scrapbook-tool';
import * as clientUtils from '@/lib/home/client-utils';
import { toLocalDateKey } from '@/lib/tools/meal-plan';
import type {
  ListItemRow,
  ListRow,
  MealPlanRow,
  RecipeIngredientRow,
  RecipeRow,
} from '@/lib/types/domain';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const PLACES_LIST: ListRow = {
  id: 'list-places',
  slug: 'places-to-go',
  name: 'Places to Go',
  type: 'place',
  icon: 'map-pin',
  color: 'blush',
  is_default: true,
  sort_order: 1,
  created_by: 'u-1',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

const BUCKET_LIST: ListRow = {
  ...PLACES_LIST,
  id: 'list-bucket',
  slug: 'bucket-list',
  name: 'Bucket List',
  type: 'bucket',
};

const GROCERY_LIST: ListRow = {
  ...PLACES_LIST,
  id: 'list-groceries',
  slug: 'groceries',
  name: 'Groceries',
  type: 'grocery',
  color: 'olive',
};

const WATCH_LIST: ListRow = {
  ...PLACES_LIST,
  id: 'list-watch',
  slug: 'things-to-watch',
  name: 'Things to Watch',
  type: 'watch',
  color: 'sage',
};

function makeItem(overrides: Partial<ListItemRow> & Pick<ListItemRow, 'id' | 'list_id' | 'title'>): ListItemRow {
  return {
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
    created_by: 'u-1',
    updated_by: 'u-1',
    created_at: '2026-06-01T00:00:00Z',
    updated_at: '2026-06-01T00:00:00Z',
    ...overrides,
  };
}

describe('Super upgrade UI components', () => {
  it('PlacesMapView renders pins and opens floating preview card with map links', () => {
    const onSelectItem = vi.fn();
    render(
      <PlacesMapView
        items={[
          makeItem({
            id: 'p1',
            list_id: 'list-places',
            title: 'Green Leaf Cafe',
            metadata: {
              lat: 42.3601,
              lon: -71.0589,
              category: 'Cafe',
              neighborhood: 'Back Bay',
              address: '120 Main St, Boston, MA',
              appleMapsUrl: 'https://maps.apple.com/?ll=42.3601,-71.0589',
              googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=42.3601,-71.0589',
            },
          }),
        ]}
        onSelectItem={onSelectItem}
      />
    );

    expect(screen.getByText('1 mapped spot')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /map pin for green leaf cafe/i }));
    expect(screen.getByRole('dialog', { name: /green leaf cafe preview/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /apple maps/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^details$/i }));
    expect(onSelectItem).toHaveBeenCalledWith('p1');
  });

  it('ScrapbookTool displays stats and filters between Bucket List and Places', () => {
    render(
      <ScrapbookTool
        initialLists={[BUCKET_LIST, PLACES_LIST]}
        initialItems={[
          makeItem({
            id: 'b1',
            list_id: 'list-bucket',
            title: 'Hot Air Balloon Ride',
            is_checked: true,
            checked_at: '2026-05-10T12:00:00Z',
            memory_note: 'Best sunrise ever!',
          }),
          makeItem({
            id: 'p1',
            list_id: 'list-places',
            title: 'Central Park',
            is_checked: true,
            checked_at: '2025-10-05T12:00:00Z',
          }),
        ]}
      />
    );

    expect(screen.getByText('Hot Air Balloon Ride')).toBeInTheDocument();
    expect(screen.getByText('Central Park')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^bucket list$/i }));
    expect(screen.getByText('Hot Air Balloon Ride')).toBeInTheDocument();
    expect(screen.queryByText('Central Park')).toBeNull();
  });

  it('MealPlannerPanel batch-adds weekly missing ingredients to Groceries', async () => {
    const todayKey = toLocalDateKey(new Date());
    const insertMock = vi.fn((rows: Array<Record<string, unknown>>) => ({
      select: async () => ({
        data: rows.map((r, i) => ({
          id: `new-g-${i}`,
          ...r,
          created_at: '',
          updated_at: '',
        })),
        error: null,
      }),
    }));
    vi.spyOn(clientUtils, 'tryCreateBrowserSupabaseClient').mockReturnValue({
      from: () => ({ insert: insertMock }),
    } as unknown as ReturnType<typeof clientUtils.tryCreateBrowserSupabaseClient>);

    const recipe: RecipeRow = {
      id: 'rec-1',
      title: 'Cozy Soup',
      template_type: 'soup_stew',
      description: null,
      servings: '4',
      prep_minutes: 10,
      cook_minutes: 30,
      tags: [],
      source_url: null,
      photo_key: null,
      steps: [],
      notes: null,
      is_favorite: false,
      created_by: 'u-1',
      updated_by: 'u-1',
      created_at: '',
      updated_at: '',
    };
    const ingredient: RecipeIngredientRow = {
      id: 'ing-1',
      recipe_id: 'rec-1',
      name: 'Carrots',
      quantity: '4',
      aisle: 'Produce',
      brand: null,
      product_tags: [],
      have_status: 'need',
      grocery_item_id: null,
      sort_order: 1,
      created_at: '',
      updated_at: '',
    };
    const plan: MealPlanRow = {
      id: 'mp-1',
      meal_date: todayKey,
      meal_slot: 'dinner',
      recipe_id: 'rec-1',
      custom_title: null,
      notes: null,
      calendar_event_id: null,
      created_by: 'u-1',
      created_at: '',
      updated_at: '',
    };

    const onGroceryItemsChange = vi.fn();
    render(
      <MealPlannerPanel
        currentUserId="u-1"
        recipes={[recipe]}
        ingredients={[ingredient]}
        mealPlans={[plan]}
        onMealPlansChange={vi.fn()}
        groceryList={GROCERY_LIST}
        groceryItems={[]}
        onGroceryItemsChange={onGroceryItemsChange}
      />
    );

    const batchBtn = screen.getByRole('button', {
      name: /add 1 missing ingredient to groceries/i,
    });
    fireEvent.click(batchBtn);

    await waitFor(() => {
      expect(insertMock).toHaveBeenCalledTimes(1);
      expect(onGroceryItemsChange).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('status')).toHaveTextContent(/added 1 ingredient to groceries/i);
    });
  });

  it('ChatThread sends and renders a Heading Home ETA location check-in card', async () => {
    const insertSingleMock = vi.fn(async (payload: Record<string, unknown>) => ({
      data: {
        ...payload,
        created_at: '2026-12-20T19:00:00Z',
        updated_at: '2026-12-20T19:00:00Z',
        read_at: null,
      },
      error: null,
    }));

    vi.spyOn(clientUtils, 'tryCreateBrowserSupabaseClient').mockReturnValue({
      from: () => ({
        insert: (payload: Record<string, unknown>) => ({
          select: () => ({
            single: () => insertSingleMock(payload),
          }),
        }),
        update: () => ({
          is: () => ({ neq: async () => ({ error: null }) }),
        }),
      }),
      channel: () => ({
        on: function () {
          return this;
        },
        subscribe: () => ({}),
      }),
      removeChannel: vi.fn(async () => ({})),
    } as unknown as ReturnType<typeof clientUtils.tryCreateBrowserSupabaseClient>);

    vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ sent: 0, pruned: 0 }),
    } as Response);

    render(
      <ChatThread
        initialMessages={[]}
        currentUserId="u-maya"
        currentUserName="Maya"
        partnerId="u-sheridan"
        partnerName="Sheridan"
        profilesById={{ 'u-maya': 'Maya', 'u-sheridan': 'Sheridan' }}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /location check-in/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /send check-in/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^20m$/i }));
    fireEvent.click(screen.getByRole('button', { name: /send check-in/i }));

    await waitFor(() => {
      expect(screen.getByText(/on the way/i)).toBeInTheDocument();
      expect(screen.getByText(/eta ~20 min/i)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /find my/i })).toBeInTheDocument();
    });
  });

  it('HomeDashboard supports drag-and-drop widget reordering in Reorder mode', async () => {
    const updateMock = vi.fn(() => ({
      eq: vi.fn(async () => ({ error: null })),
    }));
    vi.spyOn(clientUtils, 'tryCreateBrowserSupabaseClient').mockReturnValue({
      from: () => ({ update: updateMock }),
      channel: () => ({
        on: function () {
          return this;
        },
        subscribe: () => ({}),
      }),
      removeChannel: vi.fn(async () => ({})),
    } as unknown as ReturnType<typeof clientUtils.tryCreateBrowserSupabaseClient>);

    const { container } = render(
      <HomeDashboard
        currentUserId="u-maya"
        currentUserName="Maya"
        profilesById={{ 'u-maya': 'Maya' }}
        savedWidgetOrder={['widget:mabel-care', 'widget:countdowns', 'list-groceries']}
        initialNotes={[]}
        initialCountdowns={[]}
        initialCareLogs={[]}
        initialLists={[GROCERY_LIST]}
        initialListItems={[]}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /^reorder$/i }));

    const source = container.querySelector('[data-widget-id="list-groceries"]')!;
    const target = container.querySelector('[data-widget-id="widget:mabel-care"]')!;
    const dataTransfer = {
      setData: vi.fn(),
      getData: () => 'list-groceries',
      effectAllowed: 'move',
      dropEffect: 'move',
    };

    fireEvent.dragStart(source, { dataTransfer });
    fireEvent.dragOver(target, { dataTransfer });
    fireEvent.drop(target, { dataTransfer });

    await waitFor(() => {
      const order = Array.from(container.querySelectorAll('[data-widget-id]')).map(
        (el) => el.getAttribute('data-widget-id')
      );
      expect(order).toEqual(['list-groceries', 'widget:mabel-care', 'widget:countdowns']);
    });
  });

  it('ShareIntakeClient auto-selects Things to Watch for IMDb links and saves', async () => {
    const insertMock = vi.fn(async () => ({ error: null }));
    vi.spyOn(clientUtils, 'tryCreateBrowserSupabaseClient').mockReturnValue({
      from: () => ({ insert: insertMock }),
    } as unknown as ReturnType<typeof clientUtils.tryCreateBrowserSupabaseClient>);

    render(
      <ShareIntakeClient
        currentUserId="u-maya"
        lists={[GROCERY_LIST, WATCH_LIST, PLACES_LIST]}
        initialTitle="Great Movie"
        initialUrl="https://www.imdb.com/title/tt0111161/"
      />
    );

    expect(screen.getByRole('button', { name: /things to watch/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    fireEvent.click(screen.getByRole('button', { name: /save to mab's place/i }));

    await waitFor(() => {
      expect(insertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          list_id: 'list-watch',
          title: 'Great Movie',
          url: 'https://www.imdb.com/title/tt0111161/',
        })
      );
      expect(screen.getByRole('status')).toHaveTextContent(/saved to mab's place/i);
    });
  });
});
