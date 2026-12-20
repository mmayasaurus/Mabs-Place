import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const mockRequireHouseholdUser = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  requireHouseholdUser: () => mockRequireHouseholdUser(),
}));

import { GET as grocerySearchGET } from '@/app/api/grocery/search/route';

describe('/api/grocery/search', () => {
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
    const req = new NextRequest('http://localhost/api/grocery/search?q=oat%20milk');
    const res = await grocerySearchGET(req);
    expect(res.status).toBe(401);
  });

  test('returns 400 when query is shorter than 2 characters', async () => {
    const req = new NextRequest('http://localhost/api/grocery/search?q=a');
    const res = await grocerySearchGET(req);
    expect(res.status).toBe(400);
  });

  test('maps Open Food Facts products with brand, inferred aisle, image, and tags', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          products: [
            {
              code: '001234567890',
              product_name: 'Oat Milk',
              brands: 'Oatly, Extra',
              quantity: '64 fl oz',
              categories_tags: ['en:plant-based-beverages', 'en:dairy-substitutes', 'en:oat-milk'],
              labels_tags: ['en:organic', 'en:gluten-free', 'en:vegan'],
              image_front_small_url: 'https://images.openfoodfacts.org/oatly.jpg',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const req = new NextRequest('http://localhost/api/grocery/search?q=oatly');
    const res = await grocerySearchGET(req);
    expect(res.status).toBe(200);
    expect(
      (fetchSpy.mock.calls[0][1]?.headers as Record<string, string>)['User-Agent']
    ).toBe('MabsPlace/1.0 (personal-household-app)');
    const body = await res.json();
    expect(body.results).toEqual([
      {
        code: '001234567890',
        name: 'Oat Milk',
        brand: 'Oatly',
        packageSize: '64 fl oz',
        aisle: 'Dairy & Eggs',
        imageUrl: 'https://images.openfoodfacts.org/oatly.jpg',
        tags: ['Organic', 'Gluten-Free', 'Vegan'],
      },
    ]);
  });
});
