import { NextResponse, type NextRequest } from 'next/server';
import {
  sanitizeExternalUrl,
  type GroceryProductResult,
} from '@/lib/lists/schemas';
import { requireHouseholdUser } from '@/lib/supabase/server';

const OPEN_FOOD_FACTS_SEARCH_URL = 'https://world.openfoodfacts.org/api/v2/search';
const OFF_USER_AGENT = 'MabsPlace/1.0 (personal-household-app)';

interface OffProductEntry {
  code?: string;
  product_name?: string;
  brands?: string;
  quantity?: string;
  categories_tags?: string[];
  labels_tags?: string[];
  image_small_url?: string;
  image_front_small_url?: string;
}

function inferAisle(categoriesTags: string[] | undefined): string | null {
  if (!Array.isArray(categoriesTags) || categoriesTags.length === 0) return null;
  const joined = categoriesTags.join(' ').toLowerCase();
  if (/(milk|cheese|yogurt|butter|cream|egg|dairy)/.test(joined)) return 'Dairy & Eggs';
  if (/(fresh-fruit|fresh-vegetable|produce|salad|apple|banana|tomato|berry)/.test(joined)) return 'Produce';
  if (/(meat|beef|chicken|poultry|pork|turkey|fish|seafood|salmon|shrimp)/.test(joined)) return 'Meat & Seafood';
  if (/(bread|bakery|bagel|muffin|pastry|tortilla|croissant)/.test(joined)) return 'Bakery';
  if (/(frozen|ice-cream|gelato)/.test(joined)) return 'Frozen';
  if (/(beverage|drink|juice|soda|coffee|tea|water|sparkling)/.test(joined)) return 'Beverages';
  if (/(snack|chip|cracker|cookie|chocolate|candy|popcorn|nut)/.test(joined)) return 'Snacks';
  if (/(flour|sugar|baking|vanilla|yeast)/.test(joined)) return 'Baking';
  if (/(pasta|rice|grain|cereal|oat|sauce|canned|soup|oil|spice|condiment|pantry)/.test(joined)) return 'Pantry';
  if (/(soap|detergent|paper|clean|household)/.test(joined)) return 'Household';
  return null;
}

const LABEL_MAP: ReadonlyArray<[RegExp, string]> = [
  [/organic/, 'Organic'],
  [/gluten-free|no-gluten/, 'Gluten-Free'],
  [/dairy-free|lactose-free/, 'Dairy-Free'],
  [/vegan/, 'Vegan'],
  [/vegetarian/, 'Vegetarian'],
  [/low-sodium|reduced-sodium|no-salt/, 'Low Sodium'],
  [/non-gmo/, 'Non-GMO'],
  [/kosher/, 'Kosher'],
];

function extractTags(labelsTags: string[] | undefined): string[] {
  if (!Array.isArray(labelsTags)) return [];
  const tags: string[] = [];
  const seen = new Set<string>();
  const joined = labelsTags.map((t) => t.toLowerCase());
  for (const [pattern, label] of LABEL_MAP) {
    if (seen.has(label)) continue;
    if (joined.some((entry) => pattern.test(entry))) {
      seen.add(label);
      tags.push(label);
    }
    if (tags.length >= 4) break;
  }
  return tags;
}

export async function GET(request: NextRequest) {
  let householdUser: Awaited<ReturnType<typeof requireHouseholdUser>>;
  try {
    householdUser = await requireHouseholdUser();
  } catch {
    return NextResponse.json(
      { error: 'Authentication is not configured.' },
      { status: 503 }
    );
  }

  if (!householdUser) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const query = new URL(request.url).searchParams.get('q')?.trim() ?? '';
  if (query.length < 2) {
    return NextResponse.json(
      { error: 'Please enter at least 2 characters to search foods.' },
      { status: 400 }
    );
  }

  try {
    const params = new URLSearchParams({
      search_terms: query,
      countries_tags_en: 'united-states',
      page_size: '8',
      fields:
        'code,product_name,brands,quantity,categories_tags,labels_tags,image_small_url,image_front_small_url',
    });

    const response = await fetch(`${OPEN_FOOD_FACTS_SEARCH_URL}?${params.toString()}`, {
      headers: {
        'User-Agent': OFF_USER_AGENT,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(8000),
      next: { revalidate: 300 },
    });

    if (!response.ok) {
      return NextResponse.json(
        {
          error: 'Food product lookup failed.',
          code: 'UPSTREAM_ERROR',
          status: response.status,
        },
        { status: 502 }
      );
    }

    const data = (await response.json()) as { products?: OffProductEntry[] };
    const rawProducts = Array.isArray(data?.products) ? data.products : [];
    const results: GroceryProductResult[] = [];
    const seen = new Set<string>();

    for (const entry of rawProducts) {
      const name = entry.product_name?.trim();
      if (!name) continue;
      const brand = entry.brands?.split(',')[0]?.trim() || null;
      const packageSize = entry.quantity?.trim() || null;
      const dedupeKey = `${name.toLowerCase()}::${(brand ?? '').toLowerCase()}::${(packageSize ?? '').toLowerCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const rawImg = entry.image_front_small_url || entry.image_small_url || null;
      results.push({
        code: entry.code?.trim() || dedupeKey,
        name,
        brand,
        packageSize,
        aisle: inferAisle(entry.categories_tags),
        imageUrl: rawImg ? sanitizeExternalUrl(rawImg) : null,
        tags: extractTags(entry.labels_tags),
      });
    }

    return NextResponse.json({ results }, { status: 200 });
  } catch {
    return NextResponse.json(
      {
        error: 'Unable to reach food lookup right now. Try again when connected.',
        code: 'NETWORK_ERROR',
        offline: true,
      },
      { status: 503 }
    );
  }
}
