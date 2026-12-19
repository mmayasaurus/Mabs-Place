import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const mockRequireHouseholdUser = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  requireHouseholdUser: () => mockRequireHouseholdUser(),
}));

import { GET as giphySearchGET } from '@/app/api/giphy/search/route';

describe('/api/giphy/search', () => {
  const originalApiKey = process.env.GIPHY_API_KEY;
  const TEST_SECRET_KEY = 'super-secret-giphy-key-do-not-leak';

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GIPHY_API_KEY = TEST_SECRET_KEY;
    mockRequireHouseholdUser.mockResolvedValue({
      user: { id: 'user-maya', email: 'maya@example.com' },
    });
  });

  afterEach(() => {
    if (originalApiKey === undefined) {
      delete process.env.GIPHY_API_KEY;
    } else {
      process.env.GIPHY_API_KEY = originalApiKey;
    }
    vi.restoreAllMocks();
  });

  test('returns 401 when unauthenticated', async () => {
    mockRequireHouseholdUser.mockResolvedValueOnce(null);

    const req = new NextRequest('http://localhost/api/giphy/search?q=cat');
    const res = await giphySearchGET(req);
    expect(res.status).toBe(401);
  });

  test('returns 503 cleanly when GIPHY_API_KEY is missing', async () => {
    delete process.env.GIPHY_API_KEY;

    const req = new NextRequest('http://localhost/api/giphy/search?q=cat');
    const res = await giphySearchGET(req);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      error: 'GIPHY not configured',
      code: 'NOT_CONFIGURED',
    });
  });

  test('normalizes GIPHY search results into lightweight preview + full GIF URLs without exposing API key', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: [
            {
              id: 'abc123',
              title: 'Happy Tuxedo Cat GIF',
              images: {
                fixed_width_small: {
                  url: `https://media1.giphy.com/media/abc123/100w.gif?api_key=${TEST_SECRET_KEY}&ct=g`,
                  width: '100',
                  height: '75',
                },
                downsized: {
                  url: 'https://media1.giphy.com/media/abc123/giphy-downsized.gif',
                  width: '480',
                  height: '360',
                },
                original: {
                  url: 'https://media1.giphy.com/media/abc123/giphy.gif',
                  width: '600',
                  height: '450',
                },
              },
            },
            {
              id: 'unsafe999',
              title: 'Unsafe GIF',
              images: {
                fixed_width_small: { url: 'javascript:alert(1)' },
                original: { url: 'data:image/gif;base64,R0lGODlh' },
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const req = new NextRequest(
      'http://localhost/api/giphy/search?q=tuxedo%20cat&limit=10'
    );
    const res = await giphySearchGET(req);
    expect(res.status).toBe(200);

    const rawText = await res.text();
    expect(rawText).not.toContain(TEST_SECRET_KEY);

    const body = JSON.parse(rawText) as { results: unknown[] };
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const requestedUrl = String(fetchSpy.mock.calls[0]?.[0] ?? '');
    expect(requestedUrl).toContain('https://api.giphy.com/v1/gifs/search?');
    expect(requestedUrl).toContain('q=tuxedo+cat');
    expect(requestedUrl).toContain('limit=10');

    expect(body.results).toEqual([
      {
        id: 'abc123',
        title: 'Happy Tuxedo Cat GIF',
        previewUrl: 'https://media1.giphy.com/media/abc123/100w.gif?ct=g',
        url: 'https://media1.giphy.com/media/abc123/giphy-downsized.gif',
        width: 480,
        height: 360,
      },
    ]);
  });

  test('uses GIPHY trending endpoint when query is empty', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const req = new NextRequest('http://localhost/api/giphy/search');
    const res = await giphySearchGET(req);
    expect(res.status).toBe(200);

    const requestedUrl = String(fetchSpy.mock.calls[0]?.[0] ?? '');
    expect(requestedUrl).toContain('https://api.giphy.com/v1/gifs/trending?');
    expect(await res.json()).toEqual({ results: [] });
  });

  test('returns clean 502 without leaking API key on upstream failure', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(`error for ${TEST_SECRET_KEY}`, { status: 429 })
    );

    const req = new NextRequest('http://localhost/api/giphy/search?q=cat');
    const res = await giphySearchGET(req);
    expect(res.status).toBe(502);
    const rawText = await res.text();
    expect(rawText).not.toContain(TEST_SECRET_KEY);
    expect(JSON.parse(rawText)).toEqual({
      error: 'GIPHY search failed.',
      code: 'UPSTREAM_ERROR',
      status: 429,
    });
  });

  test('handles network errors gracefully without exposing secrets', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(
      new TypeError(`fetch failed for ${TEST_SECRET_KEY}`)
    );

    const req = new NextRequest('http://localhost/api/giphy/search?q=cat');
    const res = await giphySearchGET(req);
    expect(res.status).toBe(503);
    const rawText = await res.text();
    expect(rawText).not.toContain(TEST_SECRET_KEY);
    expect(JSON.parse(rawText)).toEqual({
      error: 'Unable to reach GIPHY right now. Try again when connected.',
      code: 'NETWORK_ERROR',
      offline: true,
    });
  });

  test('returns 502 on malformed JSON from GIPHY', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('{not-json', {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const req = new NextRequest('http://localhost/api/giphy/search?q=cat');
    const res = await giphySearchGET(req);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      error: 'GIPHY returned an invalid response.',
      code: 'UPSTREAM_ERROR',
    });
  });
});
