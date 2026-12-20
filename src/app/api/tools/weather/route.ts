import { NextResponse, type NextRequest } from 'next/server';
import { requireHouseholdUser } from '@/lib/supabase/server';
import {
  mergeAndDedupeCities,
  normalizeNominatimCity,
  parseWeatherCityQuery,
  type GeocodedCity,
  type NominatimCityEntry,
  type WeatherForecast,
} from '@/lib/tools/weather';

const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org';
const NOMINATIM_HEADERS = {
  'User-Agent': 'MabsPlace/1.0 (personal-household-app)',
  'Accept-Language': 'en-US,en',
  Accept: 'application/json',
};

function parseCoordParam(raw: string | null): number | null {
  if (raw === null || raw.trim() === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

function isValidLatLon(lat: number | null, lon: number | null): lat is number {
  return (
    lat !== null &&
    lon !== null &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

async function fetchNominatimCities(
  parsed: ReturnType<typeof parseWeatherCityQuery>
): Promise<GeocodedCity[]> {
  const url = new URL(`${NOMINATIM_BASE}/search`);
  if (parsed.isUsZip) {
    url.searchParams.set('postalcode', parsed.raw);
    url.searchParams.set('countrycodes', 'us');
    url.searchParams.set('limit', '6');
  } else {
    url.searchParams.set('q', parsed.raw);
    url.searchParams.set('limit', '8');
  }
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('addressdetails', '1');

  const res = await fetch(url.toString(), {
    headers: NOMINATIM_HEADERS,
    signal: AbortSignal.timeout(6000),
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Nominatim status ${res.status}`);
  }
  const raw = (await res.json()) as NominatimCityEntry[];
  if (!Array.isArray(raw)) return [];
  const cities: GeocodedCity[] = [];
  for (const entry of raw) {
    const normalized = normalizeNominatimCity(entry);
    if (normalized) cities.push(normalized);
  }
  return cities;
}

async function fetchOpenMeteoCities(
  parsed: ReturnType<typeof parseWeatherCityQuery>
): Promise<GeocodedCity[]> {
  const geoUrl = new URL('https://geocoding-api.open-meteo.com/v1/search');
  geoUrl.searchParams.set('name', parsed.cityPart);
  geoUrl.searchParams.set('count', '12');
  geoUrl.searchParams.set('language', 'en');
  geoUrl.searchParams.set('format', 'json');

  const res = await fetch(geoUrl.toString(), {
    signal: AbortSignal.timeout(6000),
    next: { revalidate: 3600 },
  });
  if (!res.ok) {
    throw new Error(`Open-Meteo status ${res.status}`);
  }
  const data = (await res.json()) as {
    results?: Array<{
      name?: string;
      admin1?: string;
      country?: string;
      latitude?: number;
      longitude?: number;
      timezone?: string;
    }>;
  };
  const allCities: GeocodedCity[] = (data.results ?? [])
    .filter(
      (item) =>
        typeof item.name === 'string' &&
        typeof item.latitude === 'number' &&
        typeof item.longitude === 'number'
    )
    .map((item) => ({
      name: item.name as string,
      admin1: typeof item.admin1 === 'string' ? item.admin1 : null,
      country: typeof item.country === 'string' ? item.country : null,
      latitude: item.latitude as number,
      longitude: item.longitude as number,
      timezone: typeof item.timezone === 'string' ? item.timezone : 'auto',
    }));

  if (!parsed.regionHint && !parsed.regionHintFull) {
    return allCities;
  }

  const hintLower = parsed.regionHint?.toLowerCase() ?? '';
  const hintFullLower = parsed.regionHintFull?.toLowerCase() ?? '';
  const matchesRegion = (city: GeocodedCity) => {
    const admin = (city.admin1 ?? '').toLowerCase();
    const country = (city.country ?? '').toLowerCase();
    return Boolean(
      (hintFullLower &&
        (admin.includes(hintFullLower) || country.includes(hintFullLower))) ||
        (hintLower &&
          hintLower.length >= 2 &&
          (admin === hintLower ||
            country === hintLower ||
            (hintLower.length > 2 &&
              (admin.includes(hintLower) || country.includes(hintLower)))))
    );
  };

  const matching = allCities.filter(matchesRegion);
  const others = allCities.filter((city) => !matchesRegion(city));
  return [...matching, ...others];
}

export async function GET(request: NextRequest) {
  let auth: Awaited<ReturnType<typeof requireHouseholdUser>>;
  try {
    auth = await requireHouseholdUser();
  } catch {
    return NextResponse.json(
      { error: 'Authentication is not configured.' },
      { status: 503 }
    );
  }
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);

  // Reverse geocode mode (resolve GPS lat/lon into city + state name)
  if (searchParams.get('reverse') === '1') {
    const lat = parseCoordParam(searchParams.get('lat'));
    const lon = parseCoordParam(searchParams.get('lon'));
    if (lat === null || lon === null || !isValidLatLon(lat, lon)) {
      return NextResponse.json(
        { error: 'Valid lat and lon parameters are required.' },
        { status: 400 }
      );
    }
    try {
      const url = new URL(`${NOMINATIM_BASE}/reverse`);
      url.searchParams.set('lat', String(lat));
      url.searchParams.set('lon', String(lon));
      url.searchParams.set('format', 'jsonv2');
      url.searchParams.set('addressdetails', '1');

      const res = await fetch(url.toString(), {
        headers: NOMINATIM_HEADERS,
        signal: AbortSignal.timeout(6000),
        cache: 'no-store',
      });
      if (!res.ok) {
        return NextResponse.json({ city: null }, { status: 200 });
      }
      const entry = (await res.json()) as NominatimCityEntry;
      return NextResponse.json(
        { city: normalizeNominatimCity(entry) },
        { status: 200 }
      );
    } catch {
      return NextResponse.json({ city: null }, { status: 200 });
    }
  }

  // City search mode (dual-provider: Nominatim + Open-Meteo)
  const query = searchParams.get('q')?.trim();
  if (query !== undefined) {
    if (query.length < 2) {
      return NextResponse.json({ cities: [] }, { status: 200 });
    }

    const parsed = parseWeatherCityQuery(query);
    const preferNominatim = parsed.isUsZip || Boolean(parsed.regionHint);

    const tasks: Array<Promise<GeocodedCity[]>> = [
      fetchNominatimCities(parsed),
    ];
    if (!parsed.isUsZip) {
      tasks.push(fetchOpenMeteoCities(parsed));
    }

    const settled = await Promise.allSettled(tasks);
    const nominatimResult = settled[0];
    const openMeteoResult = settled[1];

    const anySucceeded =
      nominatimResult.status === 'fulfilled' ||
      (openMeteoResult !== undefined && openMeteoResult.status === 'fulfilled');

    if (!anySucceeded) {
      return NextResponse.json(
        { error: 'Could not search cities right now.' },
        { status: 502 }
      );
    }

    const nominatimCities =
      nominatimResult.status === 'fulfilled' ? nominatimResult.value : [];
    const openMeteoCities =
      openMeteoResult && openMeteoResult.status === 'fulfilled'
        ? openMeteoResult.value
        : [];

    const cities = preferNominatim
      ? mergeAndDedupeCities(nominatimCities, openMeteoCities, 8)
      : mergeAndDedupeCities(openMeteoCities, nominatimCities, 8);

    return NextResponse.json({ cities }, { status: 200 });
  }

  // Forecast mode
  const latRaw = parseCoordParam(searchParams.get('lat'));
  const lonRaw = parseCoordParam(searchParams.get('lon'));
  if (latRaw === null || lonRaw === null || !isValidLatLon(latRaw, lonRaw)) {
    return NextResponse.json(
      { error: 'Valid lat and lon parameters are required.' },
      { status: 400 }
    );
  }

  try {
    const forecastUrl = new URL('https://api.open-meteo.com/v1/forecast');
    forecastUrl.searchParams.set('latitude', String(latRaw));
    forecastUrl.searchParams.set('longitude', String(lonRaw));
    forecastUrl.searchParams.set(
      'current',
      'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m'
    );
    forecastUrl.searchParams.set(
      'hourly',
      'temperature_2m,precipitation_probability,weather_code,is_day,uv_index'
    );
    forecastUrl.searchParams.set(
      'daily',
      'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max'
    );
    forecastUrl.searchParams.set('temperature_unit', 'fahrenheit');
    forecastUrl.searchParams.set('wind_speed_unit', 'mph');
    forecastUrl.searchParams.set('precipitation_unit', 'inch');
    forecastUrl.searchParams.set('timezone', 'auto');
    forecastUrl.searchParams.set('forecast_days', '7');

    const res = await fetch(forecastUrl.toString(), {
      signal: AbortSignal.timeout(8000),
      next: { revalidate: 600 },
    });
    if (!res.ok) {
      return NextResponse.json(
        { error: 'Could not load weather forecast.' },
        { status: 502 }
      );
    }

    const raw = (await res.json()) as {
      current?: {
        time?: string;
        temperature_2m?: number;
        relative_humidity_2m?: number;
        apparent_temperature?: number;
        is_day?: number;
        weather_code?: number;
        wind_speed_10m?: number;
      };
      hourly?: {
        time?: string[];
        temperature_2m?: number[];
        precipitation_probability?: number[];
        weather_code?: number[];
        is_day?: number[];
        uv_index?: number[];
      };
      daily?: {
        time?: string[];
        weather_code?: number[];
        temperature_2m_max?: number[];
        temperature_2m_min?: number[];
        precipitation_probability_max?: number[];
        uv_index_max?: number[];
      };
    };

    const currentTime = raw.current?.time ?? '';
    const currentHourPrefix = currentTime.length >= 13
      ? `${currentTime.slice(0, 13)}:00`
      : currentTime;
    const hourlyTimes = raw.hourly?.time ?? [];
    const startIdx = Math.max(
      0,
      hourlyTimes.findIndex((t) => t >= currentHourPrefix)
    );
    const hourlySlice = hourlyTimes.slice(startIdx, startIdx + 24);

    const forecast: WeatherForecast = {
      current: {
        tempF: raw.current?.temperature_2m ?? 70,
        feelsLikeF: raw.current?.apparent_temperature ?? 70,
        weatherCode: raw.current?.weather_code ?? 0,
        isDay: (raw.current?.is_day ?? 1) === 1,
        windMph: raw.current?.wind_speed_10m ?? 0,
        humidity: raw.current?.relative_humidity_2m ?? 0,
        uvIndex: raw.hourly?.uv_index?.[startIdx] ?? raw.daily?.uv_index_max?.[0] ?? 0,
      },
      hourly: hourlySlice.map((time, offset) => {
        const idx = startIdx + offset;
        return {
          time,
          tempF: raw.hourly?.temperature_2m?.[idx] ?? 70,
          precipChance: raw.hourly?.precipitation_probability?.[idx] ?? 0,
          weatherCode: raw.hourly?.weather_code?.[idx] ?? 0,
          isDay: (raw.hourly?.is_day?.[idx] ?? 1) === 1,
        };
      }),
      daily: (raw.daily?.time ?? []).map((date, idx) => ({
        date,
        weatherCode: raw.daily?.weather_code?.[idx] ?? 0,
        tempMaxF: raw.daily?.temperature_2m_max?.[idx] ?? 70,
        tempMinF: raw.daily?.temperature_2m_min?.[idx] ?? 50,
        precipChance: raw.daily?.precipitation_probability_max?.[idx] ?? 0,
      })),
    };

    return NextResponse.json({ forecast }, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: 'Weather forecast unavailable.' },
      { status: 502 }
    );
  }
}
