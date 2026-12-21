import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const requireHouseholdUserMock = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  requireHouseholdUser: () => requireHouseholdUserMock(),
}));

import { GET } from '@/app/api/places/search/route';

beforeEach(() => {
  requireHouseholdUserMock.mockReset();
  requireHouseholdUserMock.mockResolvedValue({ user: { id: 'u-maya' } });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GET /api/places/search', () => {
  it('returns 401 when unauthenticated', async () => {
    requireHouseholdUserMock.mockResolvedValueOnce(null);
    const res = await GET(
      new NextRequest('http://localhost/api/places/search?q=Central+Park')
    );
    expect(res.status).toBe(401);
  });

  it('returns 400 for queries shorter than 2 characters', async () => {
    const res = await GET(
      new NextRequest('http://localhost/api/places/search?q=a')
    );
    expect(res.status).toBe(400);
  });

  it('queries Photon and Nominatim in parallel with local bias and merges duplicates', async () => {
    const calledUrls: string[] = [];
    vi.spyOn(global, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      calledUrls.push(url);

      if (url.includes('photon.komoot.io')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            features: [
              {
                geometry: { coordinates: [-71.0589, 42.3601] },
                properties: {
                  osm_id: 101,
                  osm_type: 'N',
                  osm_value: 'cafe',
                  name: 'Green Leaf Cafe',
                  housenumber: '120',
                  street: 'Main Street',
                  district: 'Back Bay',
                  city: 'Boston',
                  state: 'Massachusetts',
                  postcode: '02116',
                },
              },
              {
                geometry: { coordinates: [-71.06, 42.355] },
                properties: {
                  osm_id: 102,
                  osm_type: 'W',
                  osm_value: 'yes',
                  name: 'Corner Bookshop',
                  street: 'Oak Ave',
                  city: 'Boston',
                  state: 'MA',
                },
              },
            ],
          }),
        } as Response;
      }

      return {
        ok: true,
        status: 200,
        json: async () => [
          {
            place_id: 9001,
            name: 'Green Leaf Cafe',
            display_name: 'Green Leaf Cafe, 120 Main Street, Boston, MA',
            lat: '42.3602',
            lon: '-71.0588',
            type: 'cafe',
            address: {
              house_number: '120',
              road: 'Main Street',
              city: 'Boston',
              state: 'MA',
            },
            extratags: {
              website: 'https://greenleafcafe.example',
            },
          },
          {
            place_id: 9002,
            name: 'Central Park',
            display_name: 'Central Park, Manhattan, New York, NY',
            lat: '40.7829',
            lon: '-73.9654',
            type: 'park',
            address: {
              suburb: 'Manhattan',
              city: 'New York',
              state: 'NY',
            },
          },
        ],
      } as Response;
    });

    const res = await GET(
      new NextRequest(
        'http://localhost/api/places/search?q=Green+Leaf&lat=42.36&lon=-71.06'
      )
    );
    expect(res.status).toBe(200);

    const photonUrl = calledUrls.find((u) => u.includes('photon.komoot.io'));
    const nominatimUrl = calledUrls.find((u) => u.includes('nominatim.openstreetmap.org'));
    expect(photonUrl).toContain('lat=42.36');
    expect(photonUrl).toContain('lon=-71.06');
    expect(nominatimUrl).toContain('viewbox=');
    expect(nominatimUrl).not.toContain('bounded=1');

    const body = (await res.json()) as {
      results: Array<{
        name: string;
        category: string | null;
        neighborhood: string | null;
        website?: string | null;
        appleMapsUrl: string | null;
        googleMapsUrl: string | null;
      }>;
    };

    expect(body.results).toHaveLength(3);
    expect(body.results[0]).toMatchObject({
      name: 'Green Leaf Cafe',
      category: 'Cafe',
      neighborhood: 'Back Bay',
      website: 'https://greenleafcafe.example/',
    });
    expect(body.results[0]?.appleMapsUrl).toContain('https://maps.apple.com/?ll=');
    expect(body.results[0]?.googleMapsUrl).toContain(
      'https://www.google.com/maps/search/?api=1&query='
    );
    // Generic category "yes" is filtered out
    expect(body.results[1]?.name).toBe('Corner Bookshop');
    expect(body.results[1]?.category).toBeNull();
    // Non-duplicate Nominatim result preserved
    expect(body.results[2]?.name).toBe('Central Park');
  });

  it('falls back to Nominatim when Photon fails', async () => {
    vi.spyOn(global, 'fetch').mockImplementation(async (input) => {
      if (String(input).includes('photon.komoot.io')) {
        return { ok: false, status: 503 } as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => [
          {
            place_id: 42,
            name: 'Central Park',
            display_name: 'Central Park, New York, NY',
            lat: '40.7829',
            lon: '-73.9654',
            type: 'park',
            address: { city: 'New York', state: 'NY' },
          },
        ],
      } as Response;
    });

    const res = await GET(
      new NextRequest('http://localhost/api/places/search?q=Central+Park')
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { results: Array<{ name: string }> };
    expect(body.results.map((r) => r.name)).toEqual(['Central Park']);
  });

  it('falls back to Photon when Nominatim throws', async () => {
    vi.spyOn(global, 'fetch').mockImplementation(async (input) => {
      if (String(input).includes('nominatim.openstreetmap.org')) {
        throw new Error('timeout');
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          features: [
            {
              geometry: { coordinates: [-122.678, 45.515] },
              properties: {
                osm_id: 77,
                osm_type: 'N',
                osm_value: 'bakery',
                name: 'Pine Street Bakery',
                city: 'Portland',
                state: 'Oregon',
              },
            },
          ],
        }),
      } as Response;
    });

    const res = await GET(
      new NextRequest('http://localhost/api/places/search?q=Pine+Street')
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { results: Array<{ name: string }> };
    expect(body.results.map((r) => r.name)).toEqual(['Pine Street Bakery']);
  });

  it('returns 503 offline when both upstreams hit network errors', async () => {
    vi.spyOn(global, 'fetch').mockRejectedValue(new Error('offline'));

    const res = await GET(
      new NextRequest('http://localhost/api/places/search?q=Central+Park')
    );
    expect(res.status).toBe(503);
    const body = (await res.json()) as { offline?: boolean; code?: string };
    expect(body.offline).toBe(true);
    expect(body.code).toBe('NETWORK_ERROR');
  });
});
