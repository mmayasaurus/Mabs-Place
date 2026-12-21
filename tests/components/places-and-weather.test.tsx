import 'fake-indexeddb/auto';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ItemDetailContent } from '@/components/lists/item-detail-panel';
import { ListScreen } from '@/components/lists/list-screen';
import { WeatherTool } from '@/components/tools/weather-tool';
import * as clientUtils from '@/lib/home/client-utils';
import { MABS_DB_NAME, closeMabsDb } from '@/lib/offline/db';
import type {
  ListItemRow,
  ListRow,
  WeatherLocationRow,
} from '@/lib/types/domain';

const PLACES_LIST: ListRow = {
  id: 'list-places',
  slug: 'places-to-go',
  name: 'Places to Go',
  type: 'place',
  icon: 'map-pin',
  color: 'blush',
  is_default: true,
  sort_order: 1,
  created_by: 'u-maya',
  created_at: '2026-12-19T00:00:00.000Z',
  updated_at: '2026-12-19T00:00:00.000Z',
};

function makePlaceItem(overrides: Partial<ListItemRow> = {}): ListItemRow {
  return {
    id: 'item-place-1',
    list_id: 'list-places',
    title: 'Green Leaf Cafe',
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
    created_at: '2026-12-19T00:00:00.000Z',
    updated_at: '2026-12-19T00:00:00.000Z',
    ...overrides,
  };
}

function makeLocation(
  overrides: Partial<WeatherLocationRow> &
    Pick<WeatherLocationRow, 'id' | 'name' | 'sort_order'>
): WeatherLocationRow {
  return {
    admin1: 'Oregon',
    country: 'United States',
    latitude: 45.515,
    longitude: -122.678,
    timezone: 'auto',
    is_starred: false,
    created_by: 'u-maya',
    created_at: '2026-12-19T00:00:00.000Z',
    updated_at: '2026-12-19T00:00:00.000Z',
    ...overrides,
  };
}

const SAMPLE_PLACE_RESULT = {
  id: 'photon-N-101',
  name: 'Green Leaf Cafe',
  displayName: 'Green Leaf Cafe, 120 Main Street, Boston, MA',
  address: '120 Main Street, Boston, MA',
  neighborhood: 'Back Bay',
  lat: 42.3601,
  lon: -71.0589,
  category: 'Cafe',
  appleMapsUrl: 'https://maps.apple.com/?ll=42.3601,-71.0589&q=Green%20Leaf%20Cafe',
  googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=42.3601,-71.0589',
  website: 'https://greenleafcafe.example/',
};

const SAMPLE_FORECAST_BODY = {
  forecast: {
    current: {
      tempF: 72,
      feelsLikeF: 71,
      weatherCode: 0,
      isDay: true,
      windMph: 5,
      humidity: 40,
      uvIndex: 5,
    },
    hourly: [],
    daily: [
      {
        date: '2026-12-19',
        weatherCode: 0,
        tempMaxF: 75,
        tempMinF: 55,
        precipChance: 0,
      },
    ],
  },
};

beforeEach(async () => {
  await closeMabsDb();
  indexedDB.deleteDatabase(MABS_DB_NAME);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Places to Go maps lookup & Weather direct removal', () => {
  it('ListScreen quick-add looks up places with household coordinate bias and saves map details', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ results: [SAMPLE_PLACE_RESULT] }),
    } as Response);

    vi.spyOn(clientUtils, 'tryCreateBrowserSupabaseClient').mockReturnValue(null);

    render(
      <ListScreen
        currentUserId="u-maya"
        initialLists={[PLACES_LIST]}
        initialItems={[]}
        initialListId={PLACES_LIST.id}
        defaultNearCoords={{ lat: 42.36, lon: -71.06 }}
      />
    );

    const input = screen.getByLabelText(/add item to places to go/i);
    fireEvent.change(input, { target: { value: 'Green Leaf' } });

    await waitFor(
      () => {
        expect(fetchSpy).toHaveBeenCalledWith(
          expect.stringContaining('/api/places/search?q=Green+Leaf&lat=42.36&lon=-71.06'),
          expect.anything()
        );
        expect(screen.getByText('Green Leaf Cafe')).toBeInTheDocument();
        expect(screen.getByText('Cafe')).toBeInTheDocument();
      },
      { timeout: 2000 }
    );

    fireEvent.click(screen.getByRole('button', { name: /green leaf cafe/i }));

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(
        /added "green leaf cafe" with details!/i
      );
    });
  });

  it('ItemDetailContent shows fallback map search links and Find on Maps enrichment for plain-text places', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ results: [SAMPLE_PLACE_RESULT] }),
    } as Response);
    const onQuickEnrichPlace = vi.fn(async () => {});

    render(
      <ItemDetailContent
        list={PLACES_LIST}
        item={makePlaceItem()}
        onClose={vi.fn()}
        onEdit={vi.fn()}
        onToggleCheck={vi.fn()}
        onQuickEnrichPlace={onQuickEnrichPlace}
        nearCoords={{ lat: 42.36, lon: -71.06 }}
      />
    );

    const appleLink = screen.getByRole('link', { name: /search apple maps/i });
    const googleLink = screen.getByRole('link', { name: /search google maps/i });
    expect(appleLink.getAttribute('href')).toContain('https://maps.apple.com/?q=');
    expect(googleLink.getAttribute('href')).toContain(
      'https://www.google.com/maps/search/?api=1&query='
    );

    fireEvent.click(screen.getByRole('button', { name: /find on maps/i }));

    await waitFor(() => {
      expect(screen.getByText('120 Main Street, Boston, MA · Back Bay')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /green leaf cafe/i }));

    await waitFor(() => {
      expect(onQuickEnrichPlace).toHaveBeenCalledTimes(1);
      expect(onQuickEnrichPlace).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'item-place-1' }),
        SAMPLE_PLACE_RESULT
      );
    });
  });

  it('WeatherTool allows removing a saved city directly from its card via ConfirmDialog', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => SAMPLE_FORECAST_BODY,
    } as Response);

    const deleteEqMock = vi.fn(async () => ({ error: null }));
    const deleteMock = vi.fn(() => ({ eq: deleteEqMock }));

    vi.spyOn(clientUtils, 'tryCreateBrowserSupabaseClient').mockReturnValue({
      from: () => ({
        delete: deleteMock,
      }),
      channel: () => ({
        on: function () {
          return this;
        },
        subscribe: () => ({}),
      }),
      removeChannel: vi.fn(async () => ({})),
    } as unknown as ReturnType<typeof clientUtils.tryCreateBrowserSupabaseClient>);

    render(
      <WeatherTool
        currentUserId="u-maya"
        initialLocations={[
          makeLocation({ id: 'loc-1', name: 'Portland', sort_order: 1, is_starred: true }),
          makeLocation({
            id: 'loc-2',
            name: 'Asheville',
            admin1: 'North Carolina',
            latitude: 35.595,
            longitude: -82.551,
            sort_order: 2,
          }),
        ]}
      />
    );

    // Direct card button exists without opening the Cities drawer
    fireEvent.click(screen.getByRole('button', { name: /^remove asheville$/i }));

    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^remove$/i }));

    await waitFor(() => {
      expect(deleteEqMock).toHaveBeenCalledWith('id', 'loc-2');
      expect(screen.queryByRole('heading', { level: 2, name: /asheville/i })).toBeNull();
      expect(screen.getByRole('status')).toHaveTextContent(/removed asheville\./i);
    });
  });
});
