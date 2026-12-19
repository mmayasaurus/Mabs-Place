import { NextResponse, type NextRequest } from 'next/server';
import { normalizeGiphyResults } from '@/lib/chat/giphy';
import { requireHouseholdUser } from '@/lib/supabase/server';

const GIPHY_BASE_URL = 'https://api.giphy.com/v1/gifs';
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 25;
const MAX_QUERY_LENGTH = 100;

function parseLimit(raw: string | null): number {
  if (!raw) return DEFAULT_LIMIT;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_LIMIT;
  return Math.min(parsed, MAX_LIMIT);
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

  const apiKey = process.env.GIPHY_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: 'GIPHY not configured', code: 'NOT_CONFIGURED' },
      { status: 503 }
    );
  }

  const { searchParams } = new URL(request.url);
  const query = (searchParams.get('q') ?? '').trim().slice(0, MAX_QUERY_LENGTH);
  const limit = parseLimit(searchParams.get('limit'));

  const giphyParams = new URLSearchParams({
    api_key: apiKey,
    limit: String(limit),
    rating: 'pg-13',
  });
  const endpoint = query ? 'search' : 'trending';
  if (query) {
    giphyParams.set('q', query);
  }

  try {
    const res = await fetch(`${GIPHY_BASE_URL}/${endpoint}?${giphyParams.toString()}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    });

    if (!res.ok) {
      return NextResponse.json(
        {
          error: 'GIPHY search failed.',
          code: 'UPSTREAM_ERROR',
          status: res.status,
        },
        { status: 502 }
      );
    }

    let payload: unknown;
    try {
      payload = await res.json();
    } catch {
      return NextResponse.json(
        {
          error: 'GIPHY returned an invalid response.',
          code: 'UPSTREAM_ERROR',
        },
        { status: 502 }
      );
    }
    const results = normalizeGiphyResults(payload);
    return NextResponse.json({ results }, { status: 200 });
  } catch {
    return NextResponse.json(
      {
        error: 'Unable to reach GIPHY right now. Try again when connected.',
        code: 'NETWORK_ERROR',
        offline: true,
      },
      { status: 503 }
    );
  }
}
