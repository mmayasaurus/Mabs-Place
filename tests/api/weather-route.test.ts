import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const mockRequireHouseholdUser = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  requireHouseholdUser: () => mockRequireHouseholdUser(),
}));

import { GET as weatherGET } from '@/app/api/tools/weather/route';

describe('/api/tools/weather', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireHouseholdUser.mockResolvedValue({
      user: { id: 'user-maya', email: 'maya@example.com' },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('city+state query returns Nominatim matches even when Open-Meteo returns empty', async () => {
    vi.spyOn(global, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('nominatim.openstreetmap.org/search')) {
        return {
          ok: true,
          json: async () => [
            {
              display_name: 'Asheville, Buncombe County, North Carolina, United States',
              lat: '35.5951',
              lon: '-82.5515',
              address: {
                city: 'Asheville',
                state: 'North Carolina',
                country: 'United States',
              },
            },
          ],
        } as Response;
      }
      if (url.includes('geocoding-api.open-meteo.com')) {
        return {
          ok: true,
          json: async () => ({ results: [] }),
        } as Response;
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const req = new NextRequest(
      'https://mabs-place.vercel.app/api/tools/weather?q=Asheville%2C%20NC'
    );
    const res = await weatherGET(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      cities: Array<{ name: string; admin1: string | null }>;
    };
    expect(body.cities).toHaveLength(1);
    expect(body.cities[0]).toMatchObject({
      name: 'Asheville',
      admin1: 'North Carolina',
    });
  });

  test('5-digit US ZIP code searches Nominatim postalcode endpoint', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => [
        {
          display_name: '28801, Asheville, Buncombe County, North Carolina, United States',
          lat: '35.5951',
          lon: '-82.5515',
          address: {
            city: 'Asheville',
            state: 'North Carolina',
            country: 'United States',
          },
        },
      ],
    } as Response);

    const req = new NextRequest(
      'https://mabs-place.vercel.app/api/tools/weather?q=28801'
    );
    const res = await weatherGET(req);
    expect(res.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(String(fetchSpy.mock.calls[0][0])).toContain('postalcode=28801');
    const body = (await res.json()) as {
      cities: Array<{ name: string; admin1: string | null }>;
    };
    expect(body.cities[0].name).toBe('Asheville');
  });

  test('reverse=1 resolves GPS coordinates to city and state', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        display_name: 'Asheville, Buncombe County, North Carolina, United States',
        lat: '35.5951',
        lon: '-82.5515',
        address: {
          city: 'Asheville',
          state: 'North Carolina',
          country: 'United States',
        },
      }),
    } as Response);

    const req = new NextRequest(
      'https://mabs-place.vercel.app/api/tools/weather?reverse=1&lat=35.595&lon=-82.551'
    );
    const res = await weatherGET(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      city: { name: string; admin1: string | null } | null;
    };
    expect(body.city).toMatchObject({
      name: 'Asheville',
      admin1: 'North Carolina',
    });
  });

  test('rejects missing or empty lat/lon params with 400 instead of coercing to Null Island', async () => {
    const req1 = new NextRequest(
      'https://mabs-place.vercel.app/api/tools/weather?lat=&lon=-82.5'
    );
    expect((await weatherGET(req1)).status).toBe(400);

    const req2 = new NextRequest(
      'https://mabs-place.vercel.app/api/tools/weather?reverse=1'
    );
    expect((await weatherGET(req2)).status).toBe(400);
  });

  test('aligns hourly forecast startIdx to the current hour when current.time has minutes', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        current: {
          time: '2026-12-19T14:15',
          temperature_2m: 42,
          relative_humidity_2m: 60,
          apparent_temperature: 38,
          is_day: 1,
          weather_code: 2,
          wind_speed_10m: 8,
        },
        hourly: {
          time: ['2026-12-19T13:00', '2026-12-19T14:00', '2026-12-19T15:00'],
          temperature_2m: [40, 42, 43],
          precipitation_probability: [0, 10, 20],
          weather_code: [1, 2, 3],
          is_day: [1, 1, 1],
          uv_index: [2, 3, 2],
        },
        daily: {
          time: ['2026-12-19'],
          weather_code: [2],
          temperature_2m_max: [46],
          temperature_2m_min: [34],
          precipitation_probability_max: [20],
          uv_index_max: [3],
        },
      }),
    } as Response);

    const req = new NextRequest(
      'https://mabs-place.vercel.app/api/tools/weather?lat=42.4&lon=-71.1'
    );
    const res = await weatherGET(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      forecast: {
        current: { uvIndex: number };
        hourly: Array<{ time: string }>;
      };
    };
    expect(body.forecast.hourly[0].time).toBe('2026-12-19T14:00');
    expect(body.forecast.current.uvIndex).toBe(3);
  });
});
