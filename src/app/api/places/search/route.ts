import { NextResponse, type NextRequest } from 'next/server';
import {
  buildMapLinks,
  type PlaceSearchResult,
} from '@/lib/lists/schemas';
import { requireHouseholdUser } from '@/lib/supabase/server';

const NOMINATIM_SEARCH_URL = 'https://nominatim.openstreetmap.org/search';
const NOMINATIM_USER_AGENT = 'MabsPlace/1.0 (personal-household-app)';

interface NominatimAddress {
  house_number?: string;
  road?: string;
  neighbourhood?: string;
  suburb?: string;
  city_district?: string;
  quarter?: string;
  city?: string;
  town?: string;
  village?: string;
  state?: string;
}

interface NominatimEntry {
  place_id?: number;
  name?: string;
  display_name?: string;
  lat?: string;
  lon?: string;
  category?: string;
  type?: string;
  address?: NominatimAddress;
}

function formatShortAddress(
  address: NominatimAddress | undefined,
  displayName: string
): string | null {
  if (!address) {
    return displayName || null;
  }
  const street = [address.house_number, address.road]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(' ');
  const locality = address.city ?? address.town ?? address.village ?? '';
  const parts = [street, locality, address.state].filter(
    (part): part is string => Boolean(part && part.trim())
  );
  return parts.length > 0 ? parts.join(', ') : displayName || null;
}

function formatCategory(entry: NominatimEntry): string | null {
  const raw = entry.type ?? entry.category;
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.replaceAll('_', ' ').trim();
  if (!cleaned) return null;
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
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
      { error: 'Please enter at least 2 characters to search.' },
      { status: 400 }
    );
  }

  try {
    const params = new URLSearchParams({
      q: query,
      format: 'jsonv2',
      addressdetails: '1',
      limit: '6',
    });

    const response = await fetch(`${NOMINATIM_SEARCH_URL}?${params.toString()}`, {
      headers: {
        'User-Agent': NOMINATIM_USER_AGENT,
        'Accept-Language': 'en-US,en',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    });

    if (!response.ok) {
      return NextResponse.json(
        {
          error: 'Place lookup failed.',
          code: 'UPSTREAM_ERROR',
          status: response.status,
        },
        { status: 502 }
      );
    }

    const rawResults = (await response.json()) as NominatimEntry[];
    const results: PlaceSearchResult[] = [];

    for (const entry of Array.isArray(rawResults) ? rawResults : []) {
      const displayName = entry.display_name?.trim() ?? '';
      if (!displayName) continue;
      const name =
        entry.name?.trim() || displayName.split(',')[0]?.trim() || displayName;

      const parsedLat = entry.lat !== undefined ? Number(entry.lat) : Number.NaN;
      const parsedLon = entry.lon !== undefined ? Number(entry.lon) : Number.NaN;
      const lat =
        Number.isFinite(parsedLat) && parsedLat >= -90 && parsedLat <= 90
          ? parsedLat
          : null;
      const lon =
        Number.isFinite(parsedLon) && parsedLon >= -180 && parsedLon <= 180
          ? parsedLon
          : null;

      const maps = buildMapLinks(lat, lon, name);
      const neighborhood =
        entry.address?.neighbourhood?.trim() ||
        entry.address?.suburb?.trim() ||
        entry.address?.quarter?.trim() ||
        entry.address?.city_district?.trim() ||
        null;

      results.push({
        id: String(entry.place_id ?? `${name}-${lat ?? 'x'}-${lon ?? 'y'}`),
        name,
        displayName,
        address: formatShortAddress(entry.address, displayName),
        neighborhood,
        lat,
        lon,
        category: formatCategory(entry),
        appleMapsUrl: maps.appleMapsUrl,
        googleMapsUrl: maps.googleMapsUrl,
      });
    }

    return NextResponse.json({ results }, { status: 200 });
  } catch {
    return NextResponse.json(
      {
        error: 'Unable to reach map search right now. Try again when connected.',
        code: 'NETWORK_ERROR',
        offline: true,
      },
      { status: 503 }
    );
  }
}
