import type { WeatherLocationRow } from '@/lib/types/domain';

export type WeatherArtKind =
  | 'sunny'
  | 'partly-cloudy'
  | 'cloudy'
  | 'rain'
  | 'storm'
  | 'snow'
  | 'fog'
  | 'clear-night'
  | 'cloudy-night';

export interface GeocodedCity {
  name: string;
  admin1: string | null;
  country: string | null;
  latitude: number;
  longitude: number;
  timezone: string;
}

export interface HourlyForecastPoint {
  time: string;
  tempF: number;
  precipChance: number;
  weatherCode: number;
  isDay: boolean;
}

export interface DailyForecastPoint {
  date: string;
  weatherCode: number;
  tempMaxF: number;
  tempMinF: number;
  precipChance: number;
}

export interface WeatherForecast {
  current: {
    tempF: number;
    feelsLikeF: number;
    weatherCode: number;
    isDay: boolean;
    windMph: number;
    humidity: number;
    uvIndex: number;
  };
  hourly: HourlyForecastPoint[];
  daily: DailyForecastPoint[];
}

export interface WeatherConditionMeta {
  kind: WeatherArtKind;
  label: string;
  cardTintClass: string;
}

export function mapWmoToWeatherCondition(
  code: number,
  isDay: boolean
): WeatherConditionMeta {
  if (code === 0) {
    return isDay
      ? {
          kind: 'sunny',
          label: 'Sunny & clear',
          cardTintClass:
            'from-[#FFF5DC]/90 via-surface to-[#FCE5EA]/45 dark:from-[#3B3328]/75 dark:via-surface dark:to-[#322938]/75',
        }
      : {
          kind: 'clear-night',
          label: 'Clear night',
          cardTintClass:
            'from-[#E5E2F5]/90 via-surface to-sage-soft/55 dark:from-[#26233A]/80 dark:via-surface dark:to-[#1F2430]/80',
        };
  }
  if (code === 1 || code === 2) {
    return isDay
      ? {
          kind: 'partly-cloudy',
          label: 'Partly cloudy',
          cardTintClass:
            'from-[#EBF4FA]/90 via-surface to-[#FFF4D8]/50 dark:from-[#2A313D]/80 dark:via-surface dark:to-[#322C38]/80',
        }
      : {
          kind: 'cloudy-night',
          label: 'Partly cloudy',
          cardTintClass:
            'from-[#E3E6F0]/90 via-surface to-sage-soft/55 dark:from-[#282838]/80 dark:via-surface dark:to-[#222831]/80',
        };
  }
  if (code === 3) {
    return {
      kind: 'cloudy',
      label: 'Overcast',
      cardTintClass:
        'from-[#E9ECEF]/90 via-surface to-surface-muted/70 dark:from-[#2E3038]/80 dark:via-surface dark:to-surface-muted/70',
    };
  }
  if (code === 45 || code === 48) {
    return {
      kind: 'fog',
      label: 'Misty fog',
      cardTintClass:
        'from-[#E8ECEB]/90 via-surface to-surface-muted/75 dark:from-[#2C3132]/80 dark:via-surface dark:to-surface-muted/75',
    };
  }
  if (code >= 95) {
    return {
      kind: 'storm',
      label: 'Thunderstorm',
      cardTintClass:
        'from-[#DCD8EC]/90 via-surface to-sage-soft/55 dark:from-[#2D263C]/80 dark:via-surface dark:to-[#252B33]/80',
    };
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return {
      kind: 'snow',
      label: 'Snowy',
      cardTintClass:
        'from-[#EBF4F8]/95 via-surface to-[#E6EDF5]/80 dark:from-[#29323C]/80 dark:via-surface dark:to-[#2D3140]/80',
    };
  }
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    return {
      kind: 'rain',
      label: code >= 51 && code <= 57 ? 'Light drizzle' : 'Rainy',
      cardTintClass:
        'from-[#DCEAF2]/90 via-surface to-sage-soft/55 dark:from-[#25313C]/80 dark:via-surface dark:to-[#263132]/80',
    };
  }

  return isDay
    ? {
        kind: 'partly-cloudy',
        label: 'Mild skies',
        cardTintClass:
          'from-[#EBF4FA]/90 via-surface to-[#FFF4D8]/45 dark:from-[#2A313D]/80 dark:via-surface dark:to-[#322C38]/80',
      }
    : {
        kind: 'cloudy-night',
        label: 'Calm night',
        cardTintClass:
          'from-[#E3E6F0]/90 via-surface to-sage-soft/55 dark:from-[#282838]/80 dark:via-surface dark:to-[#222831]/80',
      };
}

export function formatTemp(tempF: number, unit: 'F' | 'C'): string {
  const value = unit === 'C' ? ((tempF - 32) * 5) / 9 : tempF;
  return `${Math.round(value)}°`;
}

export function toCelsius(tempF: number): number {
  return ((tempF - 32) * 5) / 9;
}

export const US_STATE_ABBREV_MAP: Record<string, string> = {
  al: 'Alabama',
  ak: 'Alaska',
  az: 'Arizona',
  ar: 'Arkansas',
  ca: 'California',
  co: 'Colorado',
  ct: 'Connecticut',
  de: 'Delaware',
  dc: 'District of Columbia',
  fl: 'Florida',
  ga: 'Georgia',
  hi: 'Hawaii',
  id: 'Idaho',
  il: 'Illinois',
  in: 'Indiana',
  ia: 'Iowa',
  ks: 'Kansas',
  ky: 'Kentucky',
  la: 'Louisiana',
  me: 'Maine',
  md: 'Maryland',
  ma: 'Massachusetts',
  mi: 'Michigan',
  mn: 'Minnesota',
  ms: 'Mississippi',
  mo: 'Missouri',
  mt: 'Montana',
  ne: 'Nebraska',
  nv: 'Nevada',
  nh: 'New Hampshire',
  nj: 'New Jersey',
  nm: 'New Mexico',
  ny: 'New York',
  nc: 'North Carolina',
  nd: 'North Dakota',
  oh: 'Ohio',
  ok: 'Oklahoma',
  or: 'Oregon',
  pa: 'Pennsylvania',
  ri: 'Rhode Island',
  sc: 'South Carolina',
  sd: 'South Dakota',
  tn: 'Tennessee',
  tx: 'Texas',
  ut: 'Utah',
  vt: 'Vermont',
  va: 'Virginia',
  wa: 'Washington',
  wv: 'West Virginia',
  wi: 'Wisconsin',
  wy: 'Wyoming',
};

export interface ParsedWeatherCityQuery {
  raw: string;
  cityPart: string;
  regionHint: string | null;
  regionHintFull: string | null;
  isUsZip: boolean;
}

export function parseWeatherCityQuery(rawInput: string): ParsedWeatherCityQuery {
  const raw = rawInput.trim().replace(/\s+/g, ' ');
  if (/^\d{5}$/.test(raw)) {
    return {
      raw,
      cityPart: raw,
      regionHint: 'US',
      regionHintFull: 'United States',
      isUsZip: true,
    };
  }

  const commaIdx = raw.indexOf(',');
  if (commaIdx !== -1) {
    const cityPart = raw.slice(0, commaIdx).trim();
    const rest = raw.slice(commaIdx + 1).trim();
    const firstToken = rest.split(/[\s,]+/)[0] ?? '';
    const regionHint = firstToken || null;
    const expanded =
      firstToken.length === 2
        ? US_STATE_ABBREV_MAP[firstToken.toLowerCase()] ?? null
        : null;
    return {
      raw,
      cityPart: cityPart || raw,
      regionHint,
      regionHintFull: expanded ?? (rest || null),
      isUsZip: false,
    };
  }

  const spaceMatch = /^(.+)\s+([A-Za-z]{2})$/.exec(raw);
  if (spaceMatch) {
    const maybeState = spaceMatch[2].toLowerCase();
    const expanded = US_STATE_ABBREV_MAP[maybeState];
    if (expanded) {
      return {
        raw,
        cityPart: spaceMatch[1].trim(),
        regionHint: spaceMatch[2].toUpperCase(),
        regionHintFull: expanded,
        isUsZip: false,
      };
    }
  }

  return {
    raw,
    cityPart: raw,
    regionHint: null,
    regionHintFull: null,
    isUsZip: false,
  };
}

export interface NominatimCityEntry {
  name?: string;
  display_name?: string;
  lat?: string | number;
  lon?: string | number;
  address?: {
    city?: string;
    town?: string;
    village?: string;
    hamlet?: string;
    municipality?: string;
    suburb?: string;
    state?: string;
    county?: string;
    country?: string;
  };
}

export function normalizeNominatimCity(
  entry: NominatimCityEntry | null | undefined
): GeocodedCity | null {
  if (!entry) return null;
  const lat = Number(entry.lat);
  const lon = Number(entry.lon);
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

  const addr = entry.address;
  const fallbackName =
    typeof entry.display_name === 'string'
      ? entry.display_name.split(',')[0]?.trim()
      : '';
  const name = (
    addr?.city ||
    addr?.town ||
    addr?.village ||
    addr?.hamlet ||
    addr?.municipality ||
    addr?.suburb ||
    entry.name ||
    fallbackName ||
    ''
  ).trim();

  if (!name) return null;

  const admin1 = (addr?.state || addr?.county || '').trim() || null;
  const country = (addr?.country || '').trim() || null;

  return {
    name,
    admin1,
    country,
    latitude: lat,
    longitude: lon,
    timezone: 'auto',
  };
}

export function isNearbyLocation(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
  tolerance = 0.12
): boolean {
  return (
    Math.abs(a.latitude - b.latitude) <= tolerance &&
    Math.abs(a.longitude - b.longitude) <= tolerance
  );
}

export function mergeAndDedupeCities(
  primary: GeocodedCity[],
  secondary: GeocodedCity[],
  limit = 8
): GeocodedCity[] {
  const result: GeocodedCity[] = [];
  for (const candidate of [...primary, ...secondary]) {
    if (result.length >= limit) break;
    if (result.some((existing) => isNearbyLocation(existing, candidate, 0.15))) {
      continue;
    }
    result.push(candidate);
  }
  return result;
}

export function sortWeatherLocations(
  locations: WeatherLocationRow[]
): WeatherLocationRow[] {
  return [...locations].sort((a, b) => {
    const aStar = Boolean(a.is_starred);
    const bStar = Boolean(b.is_starred);
    if (aStar !== bStar) return aStar ? -1 : 1;
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
    return a.created_at.localeCompare(b.created_at);
  });
}
