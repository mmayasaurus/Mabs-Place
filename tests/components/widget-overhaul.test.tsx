import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { CalendarHomeWidget } from '@/components/home/calendar-home-widget';
import { ChatHomeWidget } from '@/components/home/chat-home-widget';
import { ListWidgetCard } from '@/components/home/pinned-list-widgets';
import { CalculatorHomeWidget } from '@/components/home/tool-widgets/calculator-home-widget';
import { CookbookHomeWidget } from '@/components/home/tool-widgets/cookbook-home-widget';
import { GroceryHomeWidget } from '@/components/home/tool-widgets/grocery-home-widget';
import { VaultHomeWidget } from '@/components/home/tool-widgets/vault-home-widget';
import { WeatherHomeWidget } from '@/components/home/tool-widgets/weather-home-widget';
import { PartnerContactContext } from '@/components/layout/authenticated-shell';
import type {
  CalendarEventRow,
  ChatMessageRow,
  GroceryPriceEntryRow,
  ListItemRow,
  ListRow,
  MealPlanRow,
  RecipeIngredientRow,
  RecipeRow,
  VaultItemRow,
  WeatherLocationRow,
} from '@/lib/types/domain';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function localIsoPlusHours(hours: number): string {
  return new Date(Date.now() + hours * 3_600_000).toISOString();
}

function getLocalDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

test('CalendarHomeWidget renders all 5 sizes and loads/dismisses Daily Brief', async () => {
  const events: CalendarEventRow[] = [
    {
      id: 'ev-1',
      source_id: null,
      created_by: 'user-1',
      title: 'Dentist Visit',
      description: null,
      location: 'Downtown Clinic',
      color: null,
      category: null,
      start_at: localIsoPlusHours(1),
      end_at: localIsoPlusHours(2),
      all_day: false,
      timezone: 'UTC',
      rrule: null,
      recurrence_id: null,
      sync_to_google: false,
      google_event_id: null,
      google_etag: null,
      attachments: [],
      reminder_offsets: [],
      source_list_item_id: null,
      cancelled: false,
      created_at: localIsoPlusHours(-5),
      updated_at: localIsoPlusHours(-5),
    },
  ];

  const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
    new Response(
      JSON.stringify({
        headline: 'One appointment today',
        bullets: ['Dentist Visit at Downtown Clinic'],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    )
  );

  for (const size of ['xs', 'sm', 'tall'] as const) {
    const { unmount } = render(
      <CalendarHomeWidget initialEvents={events} dueItemsCount={2} size={size} />
    );
    expect(screen.getByText(/dentist visit/i)).toBeInTheDocument();
    expect(screen.getByText(/2 due/i)).toBeInTheDocument();
    unmount();
  }

  render(
    <CalendarHomeWidget initialEvents={events} dueItemsCount={2} size="lg" />
  );
  expect(screen.getByText('Downtown Clinic')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /daily brief/i }));
  await waitFor(() => {
    expect(screen.getByText('One appointment today')).toBeInTheDocument();
    expect(screen.getByText('Dentist Visit at Downtown Clinic')).toBeInTheDocument();
  });
  expect(fetchMock).toHaveBeenCalledWith('/api/ai/daily-brief');

  fireEvent.click(screen.getByRole('button', { name: /dismiss daily brief/i }));
  expect(screen.queryByText('One appointment today')).not.toBeInTheDocument();
});

test('ChatHomeWidget uses partner contact name across sizes and renders message previews', () => {
  const messages: ChatMessageRow[] = [
    {
      id: 'm-1',
      sender_id: 'user-partner',
      kind: 'image',
      body: null,
      media_key: 'chat/photo.jpg',
      media_mime: 'image/jpeg',
      media_size: 100,
      gif_url: null,
      gif_preview_url: null,
      nudge_key: null,
      read_at: null,
      created_at: localIsoPlusHours(-2),
      updated_at: localIsoPlusHours(-2),
    },
    {
      id: 'm-2',
      sender_id: 'user-me',
      kind: 'text',
      body: 'Picking up coffee',
      media_key: null,
      media_mime: null,
      media_size: null,
      gif_url: null,
      gif_preview_url: null,
      nudge_key: null,
      read_at: null,
      created_at: localIsoPlusHours(-1),
      updated_at: localIsoPlusHours(-1),
    },
  ];

  for (const size of ['xs', 'sm', 'tall', 'md', 'lg'] as const) {
    const { unmount } = render(
      <PartnerContactContext.Provider
        value={{
          partnerContact: {
            partnerName: 'Alex',
            phone: null,
            facetimeHandle: null,
          },
          setPartnerContact: () => {},
          hasProvider: true,
        }}
      >
        <ChatHomeWidget
          initialMessages={messages}
          currentUserId="user-me"
          profilesById={{ 'user-me': 'Sam', 'user-partner': 'Alex' }}
          size={size}
        />
      </PartnerContactContext.Provider>
    );
    expect(screen.getByText('Alex')).toBeInTheDocument();
    expect(screen.getByText('Picking up coffee')).toBeInTheDocument();
    if (size !== 'xs') {
      expect(screen.getByText('[Photo]')).toBeInTheDocument();
    }
    unmount();
  }
});

test('CookbookHomeWidget shows tonight meal, Meal Ideas link, and + Groceries button', () => {
  const recipes: RecipeRow[] = [
    {
      id: 'rec-1',
      title: 'Garlic Noodles',
      template_type: 'weeknight',
      description: null,
      servings: '2',
      prep_minutes: 10,
      cook_minutes: 15,
      tags: [],
      source_url: null,
      photo_key: null,
      steps: [],
      notes: null,
      is_favorite: true,
      created_by: 'user-me',
      updated_by: 'user-me',
      created_at: localIsoPlusHours(-10),
      updated_at: localIsoPlusHours(-5),
    },
  ];
  const ingredients: RecipeIngredientRow[] = [
    {
      id: 'ing-1',
      recipe_id: 'rec-1',
      name: 'Scallions',
      quantity: '1 bunch',
      aisle: 'Produce',
      brand: null,
      product_tags: [],
      have_status: 'need',
      grocery_item_id: null,
      sort_order: 0,
      created_at: localIsoPlusHours(-5),
      updated_at: localIsoPlusHours(-5),
    },
  ];
  const mealPlans: MealPlanRow[] = [
    {
      id: 'mp-1',
      meal_date: getLocalDayKey(new Date()),
      meal_slot: 'dinner',
      recipe_id: 'rec-1',
      custom_title: null,
      notes: null,
      calendar_event_id: null,
      created_by: 'user-me',
      created_at: localIsoPlusHours(-2),
      updated_at: localIsoPlusHours(-2),
    },
  ];

  render(
    <CookbookHomeWidget
      size="md"
      recipes={recipes}
      ingredients={ingredients}
      mealPlans={mealPlans}
      groceryListId="list-groceries"
      currentUserId="user-me"
    />
  );

  expect(screen.getByText('Tonight')).toBeInTheDocument();
  expect(screen.getAllByText('Garlic Noodles').length).toBeGreaterThanOrEqual(1);
  expect(screen.getByRole('link', { name: /meal ideas/i })).toHaveAttribute(
    'href',
    '/tools/cookbook?tab=meal-ideas'
  );
  expect(screen.getByRole('button', { name: /groceries/i })).toBeInTheDocument();
});

test('GroceryHomeWidget displays Store Basket strip and Scan deep-link', () => {
  const groceryItems: ListItemRow[] = [
    {
      id: 'gi-1',
      list_id: 'list-groceries',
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
      sort_order: 0,
      created_by: 'user-me',
      updated_by: 'user-me',
      created_at: localIsoPlusHours(-1),
      updated_at: localIsoPlusHours(-1),
    },
  ];
  const priceEntries: GroceryPriceEntryRow[] = [
    {
      id: 'pe-1',
      item_key: 'oat milk',
      item_label: 'Oat Milk',
      brand: null,
      package_size: null,
      store_name: "Trader Joe's",
      platform: 'in_store',
      price_cents: 399,
      unit_note: null,
      product_url: null,
      checked_by: 'user-me',
      checked_at: localIsoPlusHours(-1),
      created_at: localIsoPlusHours(-1),
      updated_at: localIsoPlusHours(-1),
    },
  ];

  render(
    <GroceryHomeWidget
      size="md"
      groceryItems={groceryItems}
      priceEntries={priceEntries}
    />
  );

  expect(screen.getByRole('link', { name: /^scan$/i })).toHaveAttribute(
    'href',
    '/tools/grocery-compare?scan=1'
  );
  expect(screen.getByText("Trader Joe's")).toBeInTheDocument();
  expect(screen.getAllByText('$3.99').length).toBeGreaterThanOrEqual(2);
});

test('CalculatorHomeWidget sm renders 4 tab deep-links', () => {
  render(<CalculatorHomeWidget size="sm" />);
  expect(screen.getByRole('link', { name: 'Math' })).toHaveAttribute(
    'href',
    '/tools/calculator?tab=math'
  );
  expect(screen.getByRole('link', { name: 'Tip' })).toHaveAttribute(
    'href',
    '/tools/calculator?tab=tip'
  );
  expect(screen.getByRole('link', { name: 'Cook' })).toHaveAttribute(
    'href',
    '/tools/calculator?tab=cooking'
  );
  expect(screen.getByRole('link', { name: 'Wood' })).toHaveAttribute(
    'href',
    '/tools/calculator?tab=wood'
  );
});

test('VaultHomeWidget sm displays up to 3 copyable rows', () => {
  const makeVault = (idx: number): VaultItemRow => ({
    id: `v-${idx}`,
    category: 'home',
    label: `Code ${idx}`,
    value: `123${idx}`,
    notes: null,
    is_pinned: idx === 1,
    created_by: null,
    updated_by: null,
    created_at: `2026-12-0${idx}T12:00:00.000Z`,
    updated_at: `2026-12-0${idx}T12:00:00.000Z`,
  });

  render(
    <VaultHomeWidget
      size="sm"
      initialItems={[makeVault(1), makeVault(2), makeVault(3), makeVault(4)]}
    />
  );

  expect(screen.getByRole('button', { name: 'Copy Code 1' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Copy Code 4' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Copy Code 3' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Copy Code 2' })).not.toBeInTheDocument();
});

test('WeatherHomeWidget sm flips between saved cities', () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(
    async () =>
      new Response(JSON.stringify({ forecast: null }), {
        status: 503,
      })
  );

  const locs: WeatherLocationRow[] = [
    {
      id: 'w-1',
      name: 'Sample City',
      admin1: null,
      country: null,
      latitude: 42.3,
      longitude: -71.0,
      timezone: 'UTC',
      sort_order: 0,
      is_starred: true,
      created_by: null,
      created_at: '2026-12-01T00:00:00.000Z',
      updated_at: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 'w-2',
      name: 'Harbor Town',
      admin1: null,
      country: null,
      latitude: 43.6,
      longitude: -70.2,
      timezone: 'UTC',
      sort_order: 1,
      is_starred: false,
      created_by: null,
      created_at: '2026-12-01T00:00:00.000Z',
      updated_at: '2026-12-01T00:00:00.000Z',
    },
  ];

  render(<WeatherHomeWidget size="sm" initialLocations={locs} />);
  expect(screen.getByText('Sample City')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /next saved city/i }));
  expect(screen.getByText('Harbor Town')).toBeInTheDocument();
});

test('ListWidgetCard supports sm quick-add toggle and watch md Pick link with poster', () => {
  const watchList: ListRow = {
    id: 'list-watch',
    slug: 'things-to-watch',
    name: 'Things to Watch',
    type: 'watch',
    icon: 'film',
    color: 'sage',
    is_default: true,
    sort_order: 1,
    created_by: null,
    created_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-01T00:00:00.000Z',
  };
  const items: ListItemRow[] = [
    {
      id: 'item-1',
      list_id: 'list-watch',
      title: 'Spirited Away',
      notes: null,
      url: null,
      is_checked: false,
      checked_at: null,
      checked_by: null,
      due_date: null,
      person_tag: null,
      metadata: {
        posterUrl: 'https://image.tmdb.org/t/p/w200/example.jpg',
      },
      add_to_calendar: false,
      linked_event_id: null,
      memory_note: null,
      memory_photos: [],
      sort_order: 0,
      created_by: null,
      updated_by: null,
      created_at: '2026-12-01T00:00:00.000Z',
      updated_at: '2026-12-01T00:00:00.000Z',
    },
  ];

  const { unmount } = render(
    <ListWidgetCard
      list={watchList}
      listItems={items}
      inputValue=""
      onInputChange={() => {}}
      onQuickAdd={(e) => e.preventDefault()}
      onToggleCheck={() => {}}
      size="sm"
    />
  );

  fireEvent.click(
    screen.getByRole('button', { name: /quick add to things to watch/i })
  );
  expect(
    screen.getByRole('textbox', { name: /add item to things to watch/i })
  ).toBeInTheDocument();
  unmount();

  const { container } = render(
    <ListWidgetCard
      list={watchList}
      listItems={items}
      inputValue=""
      onInputChange={() => {}}
      onQuickAdd={(e) => e.preventDefault()}
      onToggleCheck={() => {}}
      size="md"
    />
  );

  expect(screen.getByRole('link', { name: /^pick$/i })).toHaveAttribute(
    'href',
    '/lists/list-watch?tiebreaker=1'
  );
  const img = container.querySelector('img');
  expect(img).toHaveAttribute(
    'src',
    'https://image.tmdb.org/t/p/w200/example.jpg'
  );
});
