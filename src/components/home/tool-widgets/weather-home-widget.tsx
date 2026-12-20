'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  CloudSun,
  Star,
} from '@/components/icons';
import { WeatherArt } from '@/components/tools/weather-art';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import {
  formatTemp,
  mapWmoToWeatherCondition,
  sortWeatherLocations,
  type WeatherForecast,
} from '@/lib/tools/weather';
import type { HomeWidgetSize, WeatherLocationRow } from '@/lib/types/domain';

const FORECAST_CACHE_TTL_MS = 5 * 60 * 1000;
const forecastCache = new Map<
  string,
  { forecast: WeatherForecast; fetchedAt: number }
>();

const UNIT_STORAGE_KEY = 'mabs-weather-unit';

function getCacheKey(lat: number, lon: number): string {
  return `${lat.toFixed(3)},${lon.toFixed(3)}`;
}

function readCachedForecast(lat: number, lon: number): WeatherForecast | null {
  const entry = forecastCache.get(getCacheKey(lat, lon));
  if (!entry) return null;
  if (Date.now() - entry.fetchedAt > FORECAST_CACHE_TTL_MS) return null;
  return entry.forecast;
}

function formatHourLabel(iso: string, index: number): string {
  if (index === 0) return 'Now';
  const match = /T(\d{2}):/.exec(iso);
  if (!match) return '';
  const hour = Number(match[1]);
  if (hour === 0) return '12a';
  if (hour < 12) return `${hour}a`;
  if (hour === 12) return '12p';
  return `${hour - 12}p`;
}

function formatDayLabel(dateStr: string, index: number): string {
  if (index === 0) return 'Today';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

export interface WeatherHomeWidgetProps {
  size: HomeWidgetSize;
  initialLocations: WeatherLocationRow[];
}

export function WeatherHomeWidget({
  size,
  initialLocations,
}: WeatherHomeWidgetProps) {
  const [locations, setLocations] = useState<WeatherLocationRow[]>(() =>
    sortWeatherLocations(initialLocations)
  );
  const [activeIndex, setActiveIndex] = useState(0);
  const [unit, setUnit] = useState<'F' | 'C'>('F');
  const [forecast, setForecast] = useState<WeatherForecast | null>(() => {
    const first = initialLocations[0];
    return first ? readCachedForecast(first.latitude, first.longitude) : null;
  });
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState(false);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(UNIT_STORAGE_KEY);
      if (stored === 'C' || stored === 'F') {
        setUnit(stored);
      }
    } catch {
      // Ignore storage access errors.
    }
  }, []);

  useEffect(() => {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel('mabs-home-weather-locations-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'weather_locations' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const row = payload.new as WeatherLocationRow;
            setLocations((prev) =>
              prev.some((loc) => loc.id === row.id)
                ? prev
                : sortWeatherLocations([...prev, row])
            );
          } else if (payload.eventType === 'UPDATE') {
            const row = payload.new as WeatherLocationRow;
            setLocations((prev) =>
              sortWeatherLocations(
                prev.map((loc) => (loc.id === row.id ? row : loc))
              )
            );
          } else if (payload.eventType === 'DELETE') {
            const id = (payload.old as { id?: string }).id;
            if (id) {
              setLocations((prev) => prev.filter((loc) => loc.id !== id));
            }
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  const safeIndex =
    locations.length > 0 ? activeIndex % locations.length : 0;
  const activeLocation = locations[safeIndex] ?? null;

  useEffect(() => {
    if (!activeLocation) {
      setForecast(null);
      setLoading(false);
      setFetchError(false);
      return;
    }

    const cached = readCachedForecast(
      activeLocation.latitude,
      activeLocation.longitude
    );
    if (cached) {
      setForecast(cached);
      setLoading(false);
      setFetchError(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setFetchError(false);

    fetch(
      `/api/tools/weather?lat=${encodeURIComponent(String(activeLocation.latitude))}&lon=${encodeURIComponent(String(activeLocation.longitude))}`
    )
      .then(async (res) => {
        if (!res.ok) throw new Error('Weather fetch failed');
        const data = (await res.json()) as { forecast?: WeatherForecast };
        if (!data.forecast) throw new Error('Missing forecast');
        forecastCache.set(
          getCacheKey(activeLocation.latitude, activeLocation.longitude),
          { forecast: data.forecast, fetchedAt: Date.now() }
        );
        if (!cancelled) {
          setForecast(data.forecast);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFetchError(true);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeLocation]);

  function toggleUnit() {
    const next = unit === 'F' ? 'C' : 'F';
    setUnit(next);
    try {
      window.localStorage.setItem(UNIT_STORAGE_KEY, next);
    } catch {
      // Ignore storage access errors.
    }
  }

  const condition = useMemo(() => {
    if (!forecast) return null;
    return mapWmoToWeatherCondition(
      forecast.current.weatherCode,
      forecast.current.isDay
    );
  }, [forecast]);

  const today = forecast?.daily[0] ?? null;

  if (!activeLocation) {
    return (
      <Link
        href="/tools/weather"
        className={`${
          size === 'sm' ? 'vine-box-sm min-h-[172px]' : 'vine-box'
        } flex h-full min-w-0 flex-col items-center justify-center gap-2 rounded-3xl bg-surface p-4 text-center shadow-xs transition hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage`}
      >
        <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blush-soft text-ink">
          <CloudSun className="h-5 w-5" aria-hidden="true" />
        </span>
        <p className="text-sm font-bold text-ink">Weather</p>
        <p className="text-xs text-ink-muted">Add a city in Weather</p>
      </Link>
    );
  }

  const skyTint = condition?.cardTintClass ?? 'from-[#EBF4FA] via-[#FAF7F2] to-[#FFF4D8]/60 dark:from-[#2A313D] dark:via-[#26222C] dark:to-[#322C38]';

  if (size === 'sm') {
    return (
      <Link
        href="/tools/weather"
        className={`vine-box-sm flex h-full min-h-[172px] min-w-0 flex-col justify-between rounded-3xl bg-gradient-to-br ${skyTint} p-3.5 shadow-xs transition hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage`}
      >
        <div className="flex items-start justify-between gap-1.5">
          <p className="flex min-w-0 items-center gap-1 truncate text-xs font-bold text-ink">
            {activeLocation.is_starred && (
              <Star
                className="h-3 w-3 shrink-0 fill-[#D6B95E] text-[#B8860B]"
                aria-hidden="true"
              />
            )}
            <span className="truncate">{activeLocation.name}</span>
          </p>
          <span className="shrink-0 text-xl font-extrabold leading-none text-ink">
            {forecast ? formatTemp(forecast.current.tempF, unit) : loading ? '…' : '--°'}
          </span>
        </div>

        <div className="flex flex-1 items-center justify-center py-1">
          <WeatherArt kind={condition?.kind ?? 'partly-cloudy'} size={52} />
        </div>

        <div className="min-w-0">
          <p className="truncate text-[11px] font-semibold text-ink">
            {fetchError ? 'Unavailable' : condition?.label ?? (loading ? 'Loading…' : '—')}
          </p>
          {today && (
            <p className="text-[10px] font-medium text-ink-muted">
              H:{formatTemp(today.tempMaxF, unit)} L:{formatTemp(today.tempMinF, unit)}
            </p>
          )}
        </div>
      </Link>
    );
  }

  return (
    <article
      className={`vine-box flex h-full min-w-0 flex-col gap-3 rounded-3xl bg-gradient-to-br ${skyTint} p-4 shadow-xs sm:p-5`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          {size === 'md' && locations.length > 1 && (
            <button
              type="button"
              onClick={() =>
                setActiveIndex(
                  (prev) => (prev - 1 + locations.length) % locations.length
                )
              }
              aria-label="Previous saved city"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface/80 text-ink transition hover:bg-surface"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          <div className="min-w-0">
            <h3 className="flex items-center gap-1 truncate text-base font-bold text-ink">
              {activeLocation.is_starred && (
                <Star
                  className="h-3.5 w-3.5 shrink-0 fill-[#D6B95E] text-[#B8860B]"
                  aria-hidden="true"
                />
              )}
              <span className="truncate">{activeLocation.name}</span>
            </h3>
            {activeLocation.admin1 && (
              <p className="truncate text-[11px] font-medium text-ink-muted">
                {activeLocation.admin1}
              </p>
            )}
          </div>
          {size === 'md' && locations.length > 1 && (
            <button
              type="button"
              onClick={() =>
                setActiveIndex((prev) => (prev + 1) % locations.length)
              }
              aria-label="Next saved city"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface/80 text-ink transition hover:bg-surface"
            >
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {size === 'lg' && (
            <button
              type="button"
              onClick={toggleUnit}
              aria-label={`Switch temperature unit to °${unit === 'F' ? 'C' : 'F'}`}
              className="rounded-full border border-border-subtle bg-surface/80 px-2.5 py-1 text-xs font-bold text-ink transition hover:bg-surface"
            >
              °{unit}
            </button>
          )}
          <Link
            href="/tools/weather"
            className="inline-flex items-center gap-1 rounded-full bg-surface/75 px-2.5 py-1 text-xs font-semibold text-sage-ink transition hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            Open
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Large City Pill Switcher */}
      {size === 'lg' && locations.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {locations.map((loc, idx) => (
            <button
              key={loc.id}
              type="button"
              onClick={() => setActiveIndex(idx)}
              className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                idx === safeIndex
                  ? 'bg-sage-ink text-white dark:bg-sage dark:text-canvas'
                  : 'bg-surface/75 text-ink-muted hover:bg-surface hover:text-ink'
              }`}
            >
              {loc.name}
            </button>
          ))}
        </div>
      )}

      {/* Hero Forecast */}
      {fetchError ? (
        <p className="rounded-2xl bg-surface/75 px-3 py-4 text-center text-xs text-ink-muted">
          Couldn&apos;t load forecast right now. Tap Open to retry.
        </p>
      ) : !forecast ? (
        <p className="rounded-2xl bg-surface/65 px-3 py-4 text-center text-xs text-ink-muted">
          Loading forecast…
        </p>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <WeatherArt
                kind={condition?.kind ?? 'partly-cloudy'}
                size={size === 'lg' ? 80 : 64}
                className="shrink-0"
              />
              <div className="min-w-0">
                <p className="text-3xl font-extrabold leading-none text-ink sm:text-4xl">
                  {formatTemp(forecast.current.tempF, unit)}
                </p>
                <p className="mt-1 truncate text-xs font-semibold text-ink">
                  {condition?.label}
                </p>
                <p className="text-[11px] font-medium text-ink-muted">
                  Feels {formatTemp(forecast.current.feelsLikeF, unit)}
                  {today
                    ? ` · H:${formatTemp(today.tempMaxF, unit)} L:${formatTemp(today.tempMinF, unit)}`
                    : ''}
                </p>
              </div>
            </div>
          </div>

          {/* Large Detail Chips */}
          {size === 'lg' && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-2xl bg-surface/75 px-2.5 py-2 text-center">
                <p className="text-[10px] font-semibold uppercase text-ink-muted">
                  Feels
                </p>
                <p className="text-xs font-bold text-ink">
                  {formatTemp(forecast.current.feelsLikeF, unit)}
                </p>
              </div>
              <div className="rounded-2xl bg-surface/75 px-2.5 py-2 text-center">
                <p className="text-[10px] font-semibold uppercase text-ink-muted">
                  Wind
                </p>
                <p className="text-xs font-bold text-ink">
                  {Math.round(forecast.current.windMph)} mph
                </p>
              </div>
              <div className="rounded-2xl bg-surface/75 px-2.5 py-2 text-center">
                <p className="text-[10px] font-semibold uppercase text-ink-muted">
                  Humidity
                </p>
                <p className="text-xs font-bold text-ink">
                  {Math.round(forecast.current.humidity)}%
                </p>
              </div>
              <div className="rounded-2xl bg-surface/75 px-2.5 py-2 text-center">
                <p className="text-[10px] font-semibold uppercase text-ink-muted">
                  UV
                </p>
                <p className="text-xs font-bold text-ink">
                  {Math.round(forecast.current.uvIndex)}
                </p>
              </div>
            </div>
          )}

          {/* Hourly Strip */}
          <div
            className={`grid gap-1.5 rounded-2xl bg-surface/75 p-2.5 ${
              size === 'lg' ? 'grid-cols-6' : 'grid-cols-5'
            }`}
          >
            {forecast.hourly.slice(0, size === 'lg' ? 6 : 5).map((pt, idx) => (
              <div
                key={pt.time || idx}
                className="flex min-w-0 flex-col items-center gap-0.5 text-center"
              >
                <span className="text-[10px] font-semibold text-ink-muted">
                  {formatHourLabel(pt.time, idx)}
                </span>
                <span className="text-xs font-bold text-ink">
                  {formatTemp(pt.tempF, unit)}
                </span>
                <span className="text-[9px] font-medium text-ink-muted">
                  {pt.precipChance > 0 ? `${Math.round(pt.precipChance)}%` : '·'}
                </span>
              </div>
            ))}
          </div>

          {/* Large 5-Day Rows */}
          {size === 'lg' && forecast.daily.length > 0 && (
            <ul className="flex flex-col gap-1.5 rounded-2xl bg-surface/75 p-2.5">
              {forecast.daily.slice(0, 5).map((day, idx) => {
                const dayCond = mapWmoToWeatherCondition(day.weatherCode, true);
                return (
                  <li
                    key={day.date}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="w-12 shrink-0 font-bold text-ink">
                      {formatDayLabel(day.date, idx)}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[11px] text-ink-muted">
                      {dayCond.label}
                    </span>
                    <span className="w-9 shrink-0 text-right text-[10px] font-semibold text-sage-ink">
                      {day.precipChance > 0 ? `${Math.round(day.precipChance)}%` : ''}
                    </span>
                    <span className="shrink-0 font-semibold text-ink">
                      <span className="text-ink-muted">
                        {formatTemp(day.tempMinF, unit)}
                      </span>{' '}
                      / {formatTemp(day.tempMaxF, unit)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </article>
  );
}
