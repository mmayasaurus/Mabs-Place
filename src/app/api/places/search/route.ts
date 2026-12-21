import { NextResponse, type NextRequest } from 'next/server';
import {
  buildMapLinks,
  buildMapSearchLinks,
  sanitizeExternalUrl,
  type PlaceSearchResult,
} from '@/lib/lists/schemas';
import { requireHouseholdUser } from '@/lib/supabase/server';

const PHOTON_SEARCH_URL = 'https://photon.komoot.io/api/';
const NOMINATIM_SEARCH_URL = 'https://nominatim.openstreetmap.org/search';
const MAP_USER_AGENT = 'MabsPlace/1.0 (personal-household-app)';
const MAX_RESULTS = 8;

const GENERIC_CATEGORIES = new Set([
  'yes',
  'house',
  'building',
  'residential',
  'unclassified',
]);

interface PhotonProperties {
  osm_id?: number;
  osm_type?: string;
  osm_value?: string;
  osm_key?: string;
  name?: string;
  housenumber?: string;
  street?: string;
  district?: string;
  locality?: string;
  city?: string;
  town?: string;
  village?: string;
  county?: string;
  state?: string;
  postcode?: string;
  country?: string;
}

interface PhotonFeature {
  geometry?: {
    coordinates?: unknown;
  };
  properties?: PhotonProperties;
}

interface PhotonResponse {
  features?: PhotonFeature[];
}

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
  postcode?: string;
}

interface NominatimExtratags {
  website?: string;
  'contact:website'?: string;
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
  extratags?: NominatimExtratags;
}

interface UpstreamOutcome {
  ok: boolean;
  status?: number;
  networkError?: boolean;
  results: PlaceSearchResult[];
}

function parseBiasCoords(searchParams: URLSearchParams): {
  lat: number;
  lon: number;
} | null {
  const rawLat = searchParams.get('lat');
  const rawLon = searchParams.get('lon');
  if (rawLat === null || rawLon === null) return null;
  if (!rawLat.trim() || !rawLon.trim()) return null;

  const lat = Number(rawLat);
  const lon = Number(rawLon);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    return null;
  }
  return { lat, lon };
}

function formatCategory(raw: string | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || GENERIC_CATEGORIES.has(trimmed)) return null;
  const cleaned = trimmed.replaceAll('_', ' ');
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function formatNominatimAddress(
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
  const stateZip = [address.state, address.postcode]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(' ');
  const parts = [street, locality, stateZip].filter(
    (part): part is string => Boolean(part && part.trim())
  );
  return parts.length > 0 ? parts.join(', ') : displayName || null;
}

function normalizeMatchText(value: string | null | undefined): string {
  if (!value) return '';
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function buildFinalMapLinks(
  lat: number | null,
  lon: number | null,
  name: string,
  address: string | null
): { appleMapsUrl: string | null; googleMapsUrl: string | null } {
  const coordLinks = buildMapLinks(lat, lon, name);
  if (coordLinks.appleMapsUrl && coordLinks.googleMapsUrl) {
    return coordLinks;
  }
  return buildMapSearchLinks(address ?? name);
}

function parsePhotonFeatures(features: PhotonFeature[]): PlaceSearchResult[] {
  const results: PlaceSearchResult[] = [];

  for (const feature of features) {
    const props = feature.properties;
    if (!props) continue;

    const coords = Array.isArray(feature.geometry?.coordinates)
      ? feature.geometry.coordinates
      : null;
    const rawLon =
      coords && typeof coords[0] === 'number' ? coords[0] : Number.NaN;
    const rawLat =
      coords && typeof coords[1] === 'number' ? coords[1] : Number.NaN;

    const lat =
      Number.isFinite(rawLat) && rawLat >= -90 && rawLat <= 90 ? rawLat : null;
    const lon =
      Number.isFinite(rawLon) && rawLon >= -180 && rawLon <= 180 ? rawLon : null;

    const street = [props.housenumber, props.street]
      .filter((part): part is string => Boolean(part && part.trim()))
      .join(' ')
      .trim();
    const city =
      props.city?.trim() ||
      props.town?.trim() ||
      props.village?.trim() ||
      props.county?.trim() ||
      '';
    const state = props.state?.trim() || '';
    const postcode = props.postcode?.trim() || '';
    const country = props.country?.trim() || '';
    const stateZip = [state, postcode].filter(Boolean).join(' ');

    const name = props.name?.trim() || street || city || country;
    if (!name) continue;

    const addressParts = [street, city, stateZip].filter(Boolean);
    const address =
      addressParts.length > 0 ? addressParts.join(', ') : country || null;
    const displayName = [name, address]
      .filter((part): part is string => Boolean(part && part.trim()))
      .filter((part, idx, arr) => idx === 0 || part !== arr[0])
      .join(', ');

    const rawNeighborhood =
      props.district?.trim() || props.locality?.trim() || '';
    const neighborhood =
      rawNeighborhood &&
      normalizeMatchText(rawNeighborhood) !== normalizeMatchText(city)
        ? rawNeighborhood
        : null;

    const maps = buildFinalMapLinks(lat, lon, name, address);

    results.push({
      id: `photon-${props.osm_type ?? 'n'}-${props.osm_id ?? `${name}-${lat ?? 'x'}-${lon ?? 'y'}`}`,
      name,
      displayName: displayName || name,
      address,
      neighborhood,
      lat,
      lon,
      category: formatCategory(props.osm_value),
      appleMapsUrl: maps.appleMapsUrl,
      googleMapsUrl: maps.googleMapsUrl,
    });
  }

  return results;
}

function parseNominatimEntries(entries: NominatimEntry[]): PlaceSearchResult[] {
  const results: PlaceSearchResult[] = [];

  for (const entry of entries) {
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

    const address = formatNominatimAddress(entry.address, displayName);
    const maps = buildFinalMapLinks(lat, lon, name, address);
    const neighborhood =
      entry.address?.neighbourhood?.trim() ||
      entry.address?.suburb?.trim() ||
      entry.address?.quarter?.trim() ||
      entry.address?.city_district?.trim() ||
      null;
    const website = sanitizeExternalUrl(
      entry.extratags?.website ?? entry.extratags?.['contact:website']
    );

    results.push({
      id: String(entry.place_id ?? `${name}-${lat ?? 'x'}-${lon ?? 'y'}`),
      name,
      displayName,
      address,
      neighborhood,
      lat,
      lon,
      category: formatCategory(entry.type ?? entry.category),
      appleMapsUrl: maps.appleMapsUrl,
      googleMapsUrl: maps.googleMapsUrl,
      ...(website ? { website } : {}),
    });
  }

  return results;
}

function isDuplicateResult(a: PlaceSearchResult, b: PlaceSearchResult): boolean {
  const nameA = normalizeMatchText(a.name);
  const nameB = normalizeMatchText(b.name);
  if (!nameA || nameA !== nameB) return false;

  if (
    a.lat !== null &&
    a.lon !== null &&
    b.lat !== null &&
    b.lon !== null &&
    Math.abs(a.lat - b.lat) <= 0.015 &&
    Math.abs(a.lon - b.lon) <= 0.015
  ) {
    return true;
  }

  const addrA = normalizeMatchText(a.address);
  const addrB = normalizeMatchText(b.address);
  return Boolean(addrA && addrB && addrA === addrB);
}

function mergeResults(
  photonResults: PlaceSearchResult[],
  nominatimResults: PlaceSearchResult[]
): PlaceSearchResult[] {
  const merged: PlaceSearchResult[] = [];

  for (const candidate of [...photonResults, ...nominatimResults]) {
    const existing = merged.find((item) => isDuplicateResult(item, candidate));
    if (existing) {
      if (!existing.address && candidate.address) {
        existing.address = candidate.address;
      }
      if (!existing.neighborhood && candidate.neighborhood) {
        existing.neighborhood = candidate.neighborhood;
      }
      if (!existing.category && candidate.category) {
        existing.category = candidate.category;
      }
      if (!existing.website && candidate.website) {
        existing.website = candidate.website;
      }
      continue;
    }

    merged.push({ ...candidate });
    if (merged.length >= MAX_RESULTS) {
      break;
    }
  }

  return merged;
}

async function fetchPhoton(
  query: string,
  bias: { lat: number; lon: number } | null
): Promise<UpstreamOutcome> {
  const params = new URLSearchParams({
    q: query,
    limit: '8',
    lang: 'en',
  });
  if (bias) {
    params.set('lat', String(bias.lat));
    params.set('lon', String(bias.lon));
  }

  try {
    const response = await fetch(`${PHOTON_SEARCH_URL}?${params.toString()}`, {
      headers: {
        'User-Agent': MAP_USER_AGENT,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(7000),
      cache: 'no-store',
    });

    if (!response.ok) {
      return { ok: false, status: response.status, results: [] };
    }

    const body = (await response.json()) as PhotonResponse;
    const features = Array.isArray(body?.features) ? body.features : [];
    return { ok: true, results: parsePhotonFeatures(features) };
  } catch {
    return { ok: false, networkError: true, results: [] };
  }
}

async function fetchNominatim(
  query: string,
  bias: { lat: number; lon: number } | null
): Promise<UpstreamOutcome> {
  const params = new URLSearchParams({
    q: query,
    format: 'jsonv2',
    addressdetails: '1',
    extratags: '1',
    limit: '6',
  });
  if (bias) {
    const viewbox = [
      bias.lon - 0.6,
      bias.lat + 0.45,
      bias.lon + 0.6,
      bias.lat - 0.45,
    ].join(',');
    params.set('viewbox', viewbox);
  }

  try {
    const response = await fetch(`${NOMINATIM_SEARCH_URL}?${params.toString()}`, {
      headers: {
        'User-Agent': MAP_USER_AGENT,
        'Accept-Language': 'en-US,en',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(7000),
      cache: 'no-store',
    });

    if (!response.ok) {
      return { ok: false, status: response.status, results: [] };
    }

    const rawResults = (await response.json()) as NominatimEntry[];
    const entries = Array.isArray(rawResults) ? rawResults : [];
    return { ok: true, results: parseNominatimEntries(entries) };
  } catch {
    return { ok: false, networkError: true, results: [] };
  }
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

  const searchParams = new URL(request.url).searchParams;
  const query = searchParams.get('q')?.trim() ?? '';
  if (query.length < 2) {
    return NextResponse.json(
      { error: 'Please enter at least 2 characters to search.' },
      { status: 400 }
    );
  }

  const bias = parseBiasCoords(searchParams);

  const [photonSettled, nominatimSettled] = await Promise.allSettled([
    fetchPhoton(query, bias),
    fetchNominatim(query, bias),
  ]);

  const photon: UpstreamOutcome =
    photonSettled.status === 'fulfilled'
      ? photonSettled.value
      : { ok: false, networkError: true, results: [] };
  const nominatim: UpstreamOutcome =
    nominatimSettled.status === 'fulfilled'
      ? nominatimSettled.value
      : { ok: false, networkError: true, results: [] };

  if (!photon.ok && !nominatim.ok) {
    const sawHttpStatus =
      photon.status !== undefined || nominatim.status !== undefined;
    if (!sawHttpStatus && (photon.networkError || nominatim.networkError)) {
      return NextResponse.json(
        {
          error:
            'Unable to reach map search right now. Try again when connected.',
          code: 'NETWORK_ERROR',
          offline: true,
        },
        { status: 503 }
      );
    }
    return NextResponse.json(
      {
        error: 'Place lookup failed.',
        code: 'UPSTREAM_ERROR',
      },
      { status: 502 }
    );
  }

  const results = mergeResults(
    photon.ok ? photon.results : [],
    nominatim.ok ? nominatim.results : []
  );

  return NextResponse.json({ results }, { status: 200 });
}
