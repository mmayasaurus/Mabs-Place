import 'fake-indexeddb/auto';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { useState } from 'react';
import { ChatThread } from '@/components/chat/chat-thread';
import { PartnerContactContext } from '@/components/layout/authenticated-shell';
import { WeatherTool } from '@/components/tools/weather-tool';
import * as clientUtils from '@/lib/home/client-utils';
import type { WeatherLocationRow } from '@/lib/types/domain';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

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

function makeLocation(
  overrides: Partial<WeatherLocationRow> & Pick<WeatherLocationRow, 'id' | 'name' | 'sort_order'>
): WeatherLocationRow {
  return {
    admin1: 'Oregon',
    country: 'United States',
    latitude: 45.515,
    longitude: -122.678,
    timezone: 'auto',
    is_starred: false,
    created_by: 'u-maya',
    created_at: '2026-12-19T00:00:00Z',
    updated_at: '2026-12-19T00:00:00Z',
    ...overrides,
  };
}

describe('WeatherTool starring and GPS save + ChatThread live partner name', () => {
  test('WeatherTool stars a saved city and moves it to the front', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => SAMPLE_FORECAST_BODY,
    } as Response);

    const updateEqMock = vi.fn(async () => ({ error: null }));
    const updateMock = vi.fn(() => ({ eq: updateEqMock }));

    vi.spyOn(clientUtils, 'tryCreateBrowserSupabaseClient').mockReturnValue({
      from: () => ({
        update: updateMock,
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
          makeLocation({ id: 'loc-1', name: 'Portland', sort_order: 1 }),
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

    const starBtn = screen.getByRole('button', { name: /^star asheville$/i });
    fireEvent.click(starBtn);

    await waitFor(() => {
      expect(updateMock).toHaveBeenCalledWith({ is_starred: true });
      expect(screen.getByRole('button', { name: /^unstar asheville$/i })).toBeInTheDocument();
    });

    // Verify Asheville moved to the first card heading
    const headings = screen.getAllByRole('heading', { level: 2 });
    expect(headings[0]).toHaveTextContent('Asheville');
  });

  test('WeatherTool reverse-geocodes GPS location and saves+stars it to weather_locations', async () => {
    vi.spyOn(global, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('reverse=1')) {
        return {
          ok: true,
          json: async () => ({
            city: {
              name: 'Asheville',
              admin1: 'North Carolina',
              country: 'United States',
              latitude: 35.5951,
              longitude: -82.5515,
              timezone: 'auto',
            },
          }),
        } as Response;
      }
      return {
        ok: true,
        json: async () => SAMPLE_FORECAST_BODY,
      } as Response;
    });

    const insertMock = vi.fn((row: Record<string, unknown>) => ({
      select: () => ({
        single: async () => ({
          data: {
            id: 'loc-saved-gps',
            ...row,
            created_at: '2026-12-19T12:00:00Z',
            updated_at: '2026-12-19T12:00:00Z',
          },
          error: null,
        }),
      }),
    }));

    vi.spyOn(clientUtils, 'tryCreateBrowserSupabaseClient').mockReturnValue({
      from: () => ({
        insert: insertMock,
      }),
      channel: () => ({
        on: function () {
          return this;
        },
        subscribe: () => ({}),
      }),
      removeChannel: vi.fn(async () => ({})),
    } as unknown as ReturnType<typeof clientUtils.tryCreateBrowserSupabaseClient>);

    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (cb: PositionCallback) =>
          cb({
            coords: { latitude: 35.5951, longitude: -82.5515 },
          } as GeolocationPosition),
      },
    });

    render(<WeatherTool currentUserId="u-maya" initialLocations={[]} />);

    fireEvent.click(screen.getByRole('button', { name: /use my location/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /star and save asheville/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /star and save asheville/i }));

    await waitFor(() => {
      expect(insertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Asheville',
          admin1: 'North Carolina',
          is_starred: true,
        })
      );
      expect(screen.getByRole('status')).toHaveTextContent(/saved & starred asheville/i);
    });
  });

  test('ChatThread shows partner name from PartnerContactContext and updates live', () => {
    function Harness() {
      const [partnerContact, setPartnerContact] = useState({
        partnerName: 'Sheridan',
        phone: null as string | null,
        facetimeHandle: null as string | null,
      });

      return (
        <PartnerContactContext.Provider
          value={{ partnerContact, setPartnerContact, hasProvider: true }}
        >
          <button
            type="button"
            onClick={() =>
              setPartnerContact({
                partnerName: 'Sher Bear',
                phone: null,
                facetimeHandle: null,
              })
            }
          >
            Rename partner
          </button>
          <ChatThread
            initialMessages={[
              {
                id: 'm-1',
                sender_id: 'u-partner',
                kind: 'text',
                body: 'Hi love!',
                media_key: null,
                media_mime: null,
                media_size: null,
                gif_url: null,
                gif_preview_url: null,
                nudge_key: null,
                read_at: null,
                created_at: '2026-12-19T12:00:00Z',
                updated_at: '2026-12-19T12:00:00Z',
              },
            ]}
            currentUserId="u-maya"
            currentUserName="Maya"
            partnerId="u-partner"
            partnerName="Partner"
            profilesById={{ 'u-maya': 'Maya', 'u-partner': 'Household' }}
          />
        </PartnerContactContext.Provider>
      );
    }

    render(<Harness />);

    expect(screen.getByRole('heading', { name: 'Sheridan' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Partner' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /rename partner/i }));

    expect(screen.getByRole('heading', { name: 'Sher Bear' })).toBeInTheDocument();
    expect(screen.getAllByText(/Sher Bear/).length).toBeGreaterThanOrEqual(2);
  });
});
