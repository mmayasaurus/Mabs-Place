import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  AlbumsHomeWidget,
  CalculatorHomeWidget,
  CookbookHomeWidget,
  GroceryHomeWidget,
  JournalHomeWidget,
  TimersHomeWidget,
  VaultHomeWidget,
  WeatherHomeWidget,
} from '@/components/home/tool-widgets';
import type {
  AlbumPhotoRow,
  GroceryPriceEntryRow,
  JournalEntryRow,
  JournalReplyRow,
  ListItemRow,
  PhotoAlbumRow,
  RecipeIngredientRow,
  RecipeRow,
  SharedTimerRow,
  VaultItemRow,
  WeatherLocationRow,
} from '@/lib/types/domain';

vi.mock('@/components/tools/private-photo', () => ({
  PrivatePhoto: ({ alt }: { alt: string }) => <img alt={alt} src="mock://photo" />,
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const SAMPLE_LOCATION: WeatherLocationRow = {
  id: 'loc-1',
  name: 'Portland',
  admin1: 'Oregon',
  country: 'US',
  latitude: 45.515,
  longitude: -122.678,
  timezone: 'America/Los_Angeles',
  sort_order: 0,
  created_by: 'u1',
  created_at: '2026-12-19T00:00:00Z',
  updated_at: '2026-12-19T00:00:00Z',
};

const SAMPLE_FORECAST = {
  forecast: {
    current: {
      tempF: 68,
      feelsLikeF: 66,
      weatherCode: 0,
      isDay: true,
      windMph: 7,
      humidity: 52,
      uvIndex: 4,
    },
    hourly: Array.from({ length: 8 }, (_, idx) => ({
      time: `2026-12-19T${String(10 + idx).padStart(2, '0')}:00`,
      tempF: 68 + idx,
      precipChance: idx === 2 ? 20 : 0,
      weatherCode: 0,
      isDay: true,
    })),
    daily: Array.from({ length: 5 }, (_, idx) => ({
      date: `2026-12-${String(19 + idx).padStart(2, '0')}`,
      weatherCode: idx % 2 === 0 ? 0 : 61,
      tempMaxF: 70 + idx,
      tempMinF: 50 + idx,
      precipChance: idx % 2 === 0 ? 0 : 40,
    })),
  },
};

describe('Tool Home Widgets S / M / L layouts', () => {
  test('WeatherHomeWidget scales info density from S to M to L', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => SAMPLE_FORECAST,
    } as Response);

    const { rerender } = render(
      <WeatherHomeWidget size="sm" initialLocations={[SAMPLE_LOCATION]} />
    );

    await waitFor(() => {
      expect(screen.getByText('Portland')).toBeInTheDocument();
      expect(screen.getByText('68°')).toBeInTheDocument();
    });
    expect(screen.queryByText('Wind')).not.toBeInTheDocument();
    expect(screen.queryByText('Today')).not.toBeInTheDocument();

    rerender(<WeatherHomeWidget size="md" initialLocations={[SAMPLE_LOCATION]} />);
    expect(screen.getByText('Now')).toBeInTheDocument();
    expect(screen.queryByText('Wind')).not.toBeInTheDocument();
    // Hero + 5 hourly WeatherArt SVGs
    expect(document.querySelectorAll('svg.weather-art').length).toBeGreaterThanOrEqual(6);

    rerender(<WeatherHomeWidget size="lg" initialLocations={[SAMPLE_LOCATION]} />);
    expect(screen.getByText('Wind')).toBeInTheDocument();
    expect(screen.getByText('Humidity')).toBeInTheDocument();
    expect(screen.getByText('Today')).toBeInTheDocument();
    // Hero + 6 hourly + 5 daily WeatherArt SVGs
    expect(document.querySelectorAll('svg.weather-art').length).toBeGreaterThanOrEqual(12);
  });

  test('CalculatorHomeWidget shows launcher (S), math/tip (M), and cook/craft tabs (L)', () => {
    const { rerender } = render(<CalculatorHomeWidget size="sm" />);
    expect(screen.getByText('Calculator')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();

    rerender(<CalculatorHomeWidget size="md" />);
    expect(screen.getByRole('tab', { name: /^math$/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /^tip$/i })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /^cook$/i })).not.toBeInTheDocument();

    rerender(<CalculatorHomeWidget size="lg" />);
    expect(screen.getByRole('tab', { name: /^cook$/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /^craft$/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /^cook$/i }));
    expect(screen.getByLabelText(/cooking ingredient/i)).toBeInTheDocument();
  });

  test('JournalHomeWidget scales from preview (S) to quick note (M) to 3 entries (L) with zero moods or prompts', () => {
    const entries: JournalEntryRow[] = [1, 2, 3].map((n) => ({
      id: `je-${n}`,
      title: `Entry ${n}`,
      body: `**Bold** note body ${n}`,
      entry_date: `2026-12-1${n}`,
      mood: 'Cozy',
      prompt: 'Old prompt should stay hidden',
      photos: [],
      author_id: 'u-maya',
      created_at: `2026-12-1${n}T12:00:00Z`,
      updated_at: `2026-12-1${n}T12:00:00Z`,
    }));
    const replies: JournalReplyRow[] = [
      {
        id: 'jr-1',
        entry_id: 'je-3',
        body: 'Added my thoughts',
        author_id: 'u-sheridan',
        created_at: '2026-12-13T13:00:00Z',
      },
    ];

    const { rerender } = render(
      <JournalHomeWidget
        size="sm"
        currentUserId="u-maya"
        profilesById={{ 'u-maya': 'Maya', 'u-sheridan': 'Sheridan' }}
        initialEntries={entries}
        initialReplies={replies}
      />
    );
    expect(screen.getByText(/Entry 3/)).toBeInTheDocument();
    expect(screen.getByText(/Bold note body 3/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/quick journal note/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Cozy')).not.toBeInTheDocument();

    rerender(
      <JournalHomeWidget
        size="md"
        currentUserId="u-maya"
        profilesById={{ 'u-maya': 'Maya', 'u-sheridan': 'Sheridan' }}
        initialEntries={entries}
        initialReplies={replies}
      />
    );
    expect(screen.getByLabelText(/quick journal note/i)).toBeInTheDocument();
    expect(screen.getByText('Entry 3')).toBeInTheDocument();
    expect(screen.queryByText('Entry 1')).not.toBeInTheDocument();

    rerender(
      <JournalHomeWidget
        size="lg"
        currentUserId="u-maya"
        profilesById={{ 'u-maya': 'Maya', 'u-sheridan': 'Sheridan' }}
        initialEntries={entries}
        initialReplies={replies}
      />
    );
    expect(screen.queryByText(/today's prompt/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Grateful')).not.toBeInTheDocument();
    expect(screen.queryByText('Adventurous')).not.toBeInTheDocument();
    expect(screen.queryByText('Cozy')).not.toBeInTheDocument();
    expect(screen.getByText('Entry 1')).toBeInTheDocument();
    expect(screen.getByText(/Added my thoughts/)).toBeInTheDocument();
  });

  test('AlbumsHomeWidget scales from framed photo (S) to strip (M) to hero + switcher (L)', () => {
    const albums: PhotoAlbumRow[] = [
      {
        id: 'alb-1',
        slug: 'mabel',
        title: 'Mabel',
        description: null,
        cover_key: null,
        is_default: true,
        sort_order: 0,
        created_by: 'u-maya',
        created_at: '2026-12-19T00:00:00Z',
        updated_at: '2026-12-19T00:00:00Z',
      },
    ];
    const photos: AlbumPhotoRow[] = [1, 2, 3].map((n) => ({
      id: `ph-${n}`,
      album_id: 'alb-1',
      storage_key: `key-${n}`,
      file_name: `mabel-${n}.jpg`,
      caption: `Mabel photo ${n}`,
      people_tags: ['Mabel'],
      location_tag: n === 1 ? 'Sunbeam' : null,
      taken_on: null,
      uploaded_by: 'u-maya',
      created_at: `2026-12-1${n}T00:00:00Z`,
      updated_at: `2026-12-1${n}T00:00:00Z`,
    }));

    const { rerender } = render(
      <AlbumsHomeWidget size="sm" initialAlbums={albums} initialPhotos={photos} />
    );
    expect(screen.getByText('Mabel photo 1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /next photo/i })).toBeInTheDocument();

    rerender(
      <AlbumsHomeWidget size="md" initialAlbums={albums} initialPhotos={photos} />
    );
    expect(screen.getByText('Mabel photo 1')).toBeInTheDocument();
    expect(screen.getByText('Mabel photo 3')).toBeInTheDocument();

    rerender(
      <AlbumsHomeWidget size="lg" initialAlbums={albums} initialPhotos={photos} />
    );
    expect(screen.getByRole('button', { name: /^Mabel$/ })).toBeInTheDocument();
    expect(screen.getByText('Sunbeam')).toBeInTheDocument();
  });

  test('VaultHomeWidget limits items by size and shows category filters on Large', () => {
    const items: VaultItemRow[] = [1, 2, 3, 4].map((n) => ({
      id: `v-${n}`,
      category: n === 1 ? 'home' : 'mabel',
      label: `Vault Label ${n}`,
      value: `Value ${n}`,
      notes: `Note ${n}`,
      is_pinned: n === 1,
      created_by: 'u-maya',
      updated_by: 'u-maya',
      created_at: `2026-12-1${n}T00:00:00Z`,
      updated_at: `2026-12-1${n}T00:00:00Z`,
    }));

    const { rerender } = render(<VaultHomeWidget size="sm" initialItems={items} />);
    expect(screen.getByText('Vault Label 1')).toBeInTheDocument();
    expect(screen.queryByText('Vault Label 2')).not.toBeInTheDocument();

    rerender(<VaultHomeWidget size="md" initialItems={items} />);
    expect(screen.getByText('Vault Label 1')).toBeInTheDocument();
    expect(screen.getByText('Vault Label 4')).toBeInTheDocument();
    expect(screen.getByText('Vault Label 3')).toBeInTheDocument();
    expect(screen.queryByText('Vault Label 2')).not.toBeInTheDocument();

    rerender(<VaultHomeWidget size="lg" initialItems={items} />);
    expect(screen.getByText('Vault Label 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^mabel$/i })).toBeInTheDocument();
  });

  test('TimersHomeWidget renders quick buttons (S), presets (M), and custom form (L)', () => {
    const timers: SharedTimerRow[] = [
      {
        id: 't-1',
        label: 'Sourdough',
        preset: 'oven',
        duration_seconds: 1200,
        remaining_seconds: 600,
        status: 'paused',
        ends_at: null,
        created_by: 'u-maya',
        created_at: '2026-12-19T12:00:00Z',
        updated_at: '2026-12-19T12:00:00Z',
      },
    ];

    const { rerender } = render(
      <TimersHomeWidget size="sm" currentUserId="u-maya" initialTimers={timers} />
    );
    expect(screen.getByText('Sourdough')).toBeInTheDocument();
    expect(screen.getByText('10:00')).toBeInTheDocument();
    expect(screen.queryByLabelText(/custom timer label/i)).not.toBeInTheDocument();

    rerender(
      <TimersHomeWidget size="md" currentUserId="u-maya" initialTimers={timers} />
    );
    expect(screen.getByRole('button', { name: /oven 20m/i })).toBeInTheDocument();
    expect(screen.queryByLabelText(/custom timer label/i)).not.toBeInTheDocument();

    rerender(
      <TimersHomeWidget size="lg" currentUserId="u-maya" initialTimers={timers} />
    );
    expect(screen.getByLabelText(/custom timer label/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /dryer 55m/i })).toBeInTheDocument();
  });

  test('CookbookHomeWidget and GroceryHomeWidget render S and M summaries', () => {
    const recipes: RecipeRow[] = [
      {
        id: 'r-1',
        title: 'Lemon Pasta',
        template_type: 'weeknight',
        description: null,
        servings: '4',
        prep_minutes: 10,
        cook_minutes: 15,
        tags: ['Dinner'],
        source_url: null,
        photo_key: null,
        steps: ['Boil pasta'],
        notes: null,
        is_favorite: true,
        created_by: 'u-maya',
        updated_by: 'u-maya',
        created_at: '2026-12-19T12:00:00Z',
        updated_at: '2026-12-19T12:00:00Z',
      },
    ];
    const ingredients: RecipeIngredientRow[] = [
      {
        id: 'ri-1',
        recipe_id: 'r-1',
        name: 'Lemons',
        quantity: '2',
        aisle: 'Produce',
        brand: null,
        product_tags: [],
        have_status: 'need',
        grocery_item_id: null,
        sort_order: 1,
        created_at: '2026-12-19T12:00:00Z',
        updated_at: '2026-12-19T12:00:00Z',
      },
    ];
    const groceryItems: ListItemRow[] = [
      {
        id: 'g-1',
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
        sort_order: 1,
        created_by: 'u-maya',
        updated_by: 'u-maya',
        created_at: '2026-12-19T12:00:00Z',
        updated_at: '2026-12-19T12:00:00Z',
      },
    ];
    const prices: GroceryPriceEntryRow[] = [
      {
        id: 'gp-1',
        item_key: 'oat milk',
        item_label: 'Oat Milk',
        brand: null,
        package_size: null,
        store_name: 'Market Basket',
        platform: 'instacart',
        price_cents: 349,
        unit_note: null,
        product_url: null,
        checked_by: 'u-maya',
        checked_at: '2026-12-19T12:00:00Z',
        created_at: '2026-12-19T12:00:00Z',
        updated_at: '2026-12-19T12:00:00Z',
      },
    ];

    render(
      <>
        <CookbookHomeWidget size="md" recipes={recipes} ingredients={ingredients} />
        <GroceryHomeWidget
          size="md"
          groceryItems={groceryItems}
          priceEntries={prices}
        />
      </>
    );

    expect(screen.getByText('Lemon Pasta')).toBeInTheDocument();
    expect(screen.getByText('Need 1')).toBeInTheDocument();
    expect(screen.getByText('Oat Milk')).toBeInTheDocument();
    expect(screen.getAllByText('$3.49').length).toBeGreaterThanOrEqual(2);
  });
});
