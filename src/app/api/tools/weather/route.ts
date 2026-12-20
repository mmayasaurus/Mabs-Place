import { NextResponse, type NextRequest } from 'next/server';
import { requireHouseholdUser } from '@/lib/supabase/server';
import type { GeocodedCity, WeatherForecast } from '@/lib/tools/weather';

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
  const query = searchParams.get('q')?.trim();

  // City search mode
  if (query !== undefined) {
    if (query.length < 2) {
      return NextResponse.json({ cities: [] }, { status: 200 });
    }
    try {
      const geoUrl = new URL('https://geocoding-api.open-meteo.com/v1/search');
      geoUrl.searchParams.set('name', query);
      geoUrl.searchParams.set('count', '6');
      geoUrl.searchParams.set('language', 'en');
      geoUrl.searchParams.set('format', 'json');

      const res = await fetch(geoUrl.toString(), { next: { revalidate: 3600 } });
      if (!res.ok) {
        return NextResponse.json(
          { error: 'Could not search cities right now.' },
          { status: 502 }
        );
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
      const cities: GeocodedCity[] = (data.results ?? [])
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

      return NextResponse.json({ cities }, { status: 200 });
    } catch {
      return NextResponse.json(
        { error: 'Weather search unavailable.' },
        { status: 502 }
      );
    }
  }

  // Forecast mode
  const latRaw = Number(searchParams.get('lat'));
  const lonRaw = Number(searchParams.get('lon'));
  if (
    !Number.isFinite(latRaw) ||
    !Number.isFinite(lonRaw) ||
    latRaw < -90 ||
    latRaw > 90 ||
    lonRaw < -180 ||
    lonRaw > 180
  ) {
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
    const hourlyTimes = raw.hourly?.time ?? [];
    const startIdx = Math.max(
      0,
      hourlyTimes.findIndex((t) => t >= currentTime)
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
