import type { WeatherForecast } from '@/lib/tools/weather';

const WEATHER_CACHE_TTL_MS = 5 * 60 * 1000;

interface CachedWeatherEntry {
  forecast: WeatherForecast;
  expiresAt: number;
}

const weatherCache = new Map<string, CachedWeatherEntry>();

export function buildWeatherCacheKey(lat: number, lon: number): string {
  return `${lat.toFixed(3)},${lon.toFixed(3)}`;
}

export function getCachedWeatherForecast(
  lat: number,
  lon: number
): WeatherForecast | null {
  const key = buildWeatherCacheKey(lat, lon);
  const entry = weatherCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    weatherCache.delete(key);
    return null;
  }
  return entry.forecast;
}

export function setCachedWeatherForecast(
  lat: number,
  lon: number,
  forecast: WeatherForecast
): void {
  weatherCache.set(buildWeatherCacheKey(lat, lon), {
    forecast,
    expiresAt: Date.now() + WEATHER_CACHE_TTL_MS,
  });
}

export function clearWeatherClientCache(): void {
  weatherCache.clear();
}
