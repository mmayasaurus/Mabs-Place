import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const mockRequireHouseholdUser = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  requireHouseholdUser: () => mockRequireHouseholdUser(),
}));

import { GET as tmdbSearchGET } from '@/app/api/tmdb/search/route';
import { GET as placesSearchGET } from '@/app/api/places/search/route';

describe('/api/tmdb/search', () => {
  const originalApiKey = process.env.TMDB_API_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.TMDB_API_KEY = 'test-tmdb-key';
    mockRequireHouseholdUser.mockResolvedValue({
      user: { id: 'user-maya', email: 'maya@example.com' },
    });
  });

  afterEach(() => {
    if (originalApiKey === undefined) {
      delete process.env.TMDB_API_KEY;
    } else {
      process.env.TMDB_API_KEY = originalApiKey;
    }
    vi.restoreAllMocks();
  });

  test('returns 401 when unauthenticated', async () => {
    mockRequireHouseholdUser.mockResolvedValueOnce(null);

    const req = new NextRequest('http://localhost/api/tmdb/search?q=Past%20Lives');
    const res = await tmdbSearchGET(req);
    expect(res.status).toBe(401);
  });

  test('returns 503 with typed message when TMDB_API_KEY is missing', async () => {
    delete process.env.TMDB_API_KEY;

    const req = new NextRequest('http://localhost/api/tmdb/search?q=Past%20Lives');
    const res = await tmdbSearchGET(req);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      error: 'TMDB not configured',
      code: 'NOT_CONFIGURED',
    });
  });

  test('maps TMDB search + details response into Watch metadata with IMDb & YouTube trailer links', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/search/multi')) {
        return new Response(
          JSON.stringify({
            results: [
              {
                id: 666277,
                media_type: 'movie',
                title: 'Past Lives',
                release_date: '2023-06-02',
                overview: 'Nora and Hae Sung reunite in New York.',
                poster_path: '/k3waqVXSnvCZWfJYNtdamTgTtTA.jpg',
                vote_average: 7.9,
              },
              {
                id: 99,
                media_type: 'person',
                name: 'Ignored Person',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('/movie/666277')) {
        expect(url).toContain('append_to_response=videos%2Cexternal_ids%2Cwatch%2Fproviders');
        return new Response(
          JSON.stringify({
            id: 666277,
            title: 'Past Lives',
            release_date: '2023-06-02',
            runtime: 106,
            overview: 'Nora and Hae Sung reunite in New York.',
            poster_path: '/k3waqVXSnvCZWfJYNtdamTgTtTA.jpg',
            vote_average: 7.86,
            genres: [{ id: 18, name: 'Drama' }],
            external_ids: { imdb_id: 'tt13238346' },
            videos: {
              results: [
                {
                  site: 'YouTube',
                  type: 'Teaser',
                  official: true,
                  key: 'teaser1234',
                },
                {
                  site: 'YouTube',
                  type: 'Trailer',
                  official: true,
                  key: 'kA244xewjcI',
                },
              ],
            },
            'watch/providers': {
              results: {
                US: {
                  flatrate: [
                    { provider_name: 'Paramount+' },
                    { provider_name: 'Showtime' },
                  ],
                },
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response('Not found', { status: 404 });
    });

    const req = new NextRequest('http://localhost/api/tmdb/search?q=Past%20Lives');
    const res = await tmdbSearchGET(req);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(body.results).toEqual([
      {
        tmdbId: 666277,
        mediaType: 'movie',
        title: 'Past Lives',
        year: '2023',
        overview: 'Nora and Hae Sung reunite in New York.',
        runtimeMinutes: 106,
        posterUrl: 'https://image.tmdb.org/t/p/w500/k3waqVXSnvCZWfJYNtdamTgTtTA.jpg',
        imdbId: 'tt13238346',
        imdbUrl: 'https://www.imdb.com/title/tt13238346',
        trailerUrl: 'https://www.youtube.com/watch?v=kA244xewjcI',
        streamingProviders: ['Paramount+', 'Showtime'],
        rating: 7.9,
        genre: 'Drama',
      },
    ]);
  });

  test('handles network failure gracefully with typed offline/error response', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(
      new TypeError('fetch failed')
    );

    const req = new NextRequest('http://localhost/api/tmdb/search?q=Past%20Lives');
    const res = await tmdbSearchGET(req);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      error: 'Unable to reach TMDB right now. Try again when connected.',
      code: 'NETWORK_ERROR',
      offline: true,
    });
  });

  test('auto-detects v4 Bearer JWT tokens and sends Authorization header', async () => {
    process.env.TMDB_API_KEY = 'header.payload.signature';
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response(JSON.stringify({ results: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const req = new NextRequest('http://localhost/api/tmdb/search?q=Dune');
    const res = await tmdbSearchGET(req);
    expect(res.status).toBe(200);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(String(url)).not.toContain('api_key=');
    expect((init?.headers as Record<string, string>).Authorization).toBe(
      'Bearer header.payload.signature'
    );
  });

  test('retries with Bearer auth when v3 api_key returns 401', async () => {
    process.env.TMDB_API_KEY = 'short-token';
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ results: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    const req = new NextRequest('http://localhost/api/tmdb/search?q=Arrival');
    const res = await tmdbSearchGET(req);
    expect(res.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(
      (fetchSpy.mock.calls[1][1]?.headers as Record<string, string>).Authorization
    ).toBe('Bearer short-token');
  });
});

describe('/api/places/search', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireHouseholdUser.mockResolvedValue({
      user: { id: 'user-maya', email: 'maya@example.com' },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('returns 401 when unauthenticated', async () => {
    mockRequireHouseholdUser.mockResolvedValueOnce(null);
    const req = new NextRequest('http://localhost/api/places/search?q=Cafe');
    const res = await placesSearchGET(req);
    expect(res.status).toBe(401);
  });

  test('sends polite User-Agent to Nominatim and maps Apple/Google Maps links', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (input) => {
        if (String(input).includes('photon.komoot.io')) {
          return new Response(JSON.stringify({ features: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify([
            {
              place_id: 123,
              name: 'Levain Bakery',
              display_name:
                'Levain Bakery, 167 W 74th St, Upper West Side, New York, NY',
              lat: '40.7799',
              lon: '-73.9803',
              category: 'amenity',
              type: 'bakery',
              address: {
                house_number: '167',
                road: 'W 74th St',
                neighbourhood: 'Upper West Side',
                city: 'New York',
                state: 'NY',
              },
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      });

    const req = new NextRequest('http://localhost/api/places/search?q=Levain');
    const res = await placesSearchGET(req);
    expect(res.status).toBe(200);

    const nominatimCall = fetchSpy.mock.calls.find(([url]) =>
      String(url).includes('nominatim.openstreetmap.org')
    );
    expect(
      (nominatimCall?.[1]?.headers as Record<string, string>)['User-Agent']
    ).toBe('MabsPlace/1.0 (personal-household-app)');

    const body = await res.json();
    expect(body.results[0]).toMatchObject({
      name: 'Levain Bakery',
      neighborhood: 'Upper West Side',
      lat: 40.7799,
      lon: -73.9803,
      appleMapsUrl:
        'https://maps.apple.com/?ll=40.7799,-73.9803&q=Levain%20Bakery',
      googleMapsUrl:
        'https://www.google.com/maps/search/?api=1&query=40.7799,-73.9803',
    });
  });
});
