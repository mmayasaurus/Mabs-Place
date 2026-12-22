'use client';

import { memo, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  CloudSun,
  Star,
} from '@/components/icons';
import { WidgetTitle } from '@/components/home/widget-title';
import { useLayoutStyle } from '@/components/layout/authenticated-shell';
import { WeatherArt } from '@/components/tools/weather-art';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import {
  useHomeRealtimeTable,
  type HomeRealtimePayload,
} from '@/components/home/home-realtime-context';
import {
  formatTemp,
  mapWmoToWeatherCondition,
  sortWeatherLocations,
  type WeatherForecast,
} from '@/lib/tools/weather';
import {
  getCachedWeatherForecast,
  setCachedWeatherForecast,
} from '@/lib/tools/weather-client-cache';
import type { HomeWidgetSize, WeatherLocationRow } from '@/lib/types/domain';

const UNIT_STORAGE_KEY = 'mabs-weather-unit';
const WEATHER_DAY_SHORT_FMT = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  timeZone: 'UTC',
});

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
  return WEATHER_DAY_SHORT_FMT.format(new Date(Date.UTC(y, m - 1, d)));
}

export interface WeatherHomeWidgetProps {
  size: HomeWidgetSize;
  initialLocations: WeatherLocationRow[];
  serverLoaded?: boolean;
}

export const WeatherHomeWidget = memo(function WeatherHomeWidget({
  size,
  initialLocations,
  serverLoaded = true,
}: WeatherHomeWidgetProps) {
  const [locations, setLocations] = useState<WeatherLocationRow[]>(() =>
    sortWeatherLocations(initialLocations)
  );
  const [activeIndex, setActiveIndex] = useState(0);
  const [unit, setUnit] = useState<'F' | 'C'>('F');
  const [forecast, setForecast] = useState<WeatherForecast | null>(() => {
    const first = sortWeatherLocations(initialLocations)[0];
    return first ? getCachedWeatherForecast(first.latitude, first.longitude) : null;
  });
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState(false);

  useEffect(() => {
    if (serverLoaded) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    let cancelled = false;
    void (async () => {
      try {
        const { data, error } = await supabase
          .from('weather_locations')
          .select('*')
          .order('is_starred', { ascending: false })
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true })
          .limit(10);
        if (!cancelled && !error && Array.isArray(data)) {
          setLocations(sortWeatherLocations(data as WeatherLocationRow[]));
        }
      } catch {
        // Ignore transient offline error.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [serverLoaded]);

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

  const handleRealtimeWeather = (payload: HomeRealtimePayload) => {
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
  };

  const isMultiplexed = useHomeRealtimeTable(
    'weather_locations',
    handleRealtimeWeather
  );

  useEffect(() => {
    if (isMultiplexed) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel('mabs-home-weather-locations-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'weather_locations' },
        (payload) => handleRealtimeWeather(payload as HomeRealtimePayload)
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [isMultiplexed]);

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

    const cached = getCachedWeatherForecast(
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
    setForecast(null);
    setLoading(true);
    setFetchError(false);

    fetch(
      `/api/tools/weather?lat=${encodeURIComponent(String(activeLocation.latitude))}&lon=${encodeURIComponent(String(activeLocation.longitude))}`
    )
      .then(async (res) => {
        if (!res.ok) throw new Error('Weather fetch failed');
        const data = (await res.json()) as { forecast?: WeatherForecast };
        if (!data.forecast) throw new Error('Missing forecast');
        setCachedWeatherForecast(
          activeLocation.latitude,
          activeLocation.longitude,
          data.forecast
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

  const { layoutStyle } = useLayoutStyle();
  const isBento = layoutStyle === 'bento';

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
          size === 'xs'
            ? 'vine-box-sm min-h-[92px] flex-row gap-2.5 px-3 py-2 text-left'
            : size === 'sm'
              ? `vine-box-sm flex-col gap-2 ${isBento ? 'min-h-[138px] p-3' : 'min-h-[172px] p-4'} text-center`
              : size === 'tall'
                ? 'vine-box-sm min-h-[260px] flex-col gap-2 p-3 text-center'
                : `vine-box flex-col gap-2 ${isBento ? 'p-3' : 'p-4'} text-center`
        } flex h-full min-w-0 items-center justify-center rounded-3xl bg-surface shadow-xs transition hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage`}
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-blush-soft text-ink">
          <CloudSun className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className={size === 'xs' ? 'min-w-0 flex-1' : 'w-full min-w-0'}>
          <WidgetTitle as="p" className="text-sm font-bold text-ink">
            Weather
          </WidgetTitle>
          <p className="truncate text-xs text-ink-muted">Add a city</p>
        </div>
      </Link>
    );
  }

  const skyTint =
    condition?.cardTintClass ??
    'from-[#EBF4FA]/90 via-surface to-[#FFF4D8]/50 dark:from-[#2A313D]/80 dark:via-surface dark:to-[#322C38]/80';

  if (size === 'xs') {
    return (
      <Link
        href="/tools/weather"
        className={`vine-box-sm flex h-full min-h-[92px] min-w-0 items-center justify-between gap-2 rounded-3xl bg-gradient-to-br ${skyTint} p-2.5 shadow-xs transition hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1">
            {activeLocation.is_starred && (
              <Star
                className="h-2.5 w-2.5 shrink-0 fill-[#D6B95E] text-[#B8860B]"
                aria-hidden="true"
              />
            )}
            <WidgetTitle as="p" className="text-[11px] font-bold text-ink">
              {activeLocation.name}
            </WidgetTitle>
          </div>
          <p className="mt-0.5 text-xl font-extrabold leading-none text-ink">
            {forecast ? formatTemp(forecast.current.tempF, unit) : loading ? '…' : '--°'}
          </p>
          <p className="mt-0.5 truncate text-[10px] font-medium text-ink-muted">
            {fetchError ? 'Unavailable' : condition?.label ?? (loading ? 'Loading…' : '—')}
          </p>
        </div>
        <div className="shrink-0">
          {fetchError || !forecast ? (
            <CloudSun className="h-8 w-8 text-ink-muted" aria-hidden="true" />
          ) : (
            <WeatherArt kind={condition?.kind ?? 'partly-cloudy'} size={32} />
          )}
        </div>
      </Link>
    );
  }

  if (size === 'tall') {
    const days = forecast?.daily.slice(0, 4) ?? [];
    return (
      <article
        className={`vine-box-sm flex h-full min-h-[260px] min-w-0 flex-col justify-between gap-2 rounded-3xl bg-gradient-to-br ${skyTint} p-2.5 shadow-xs`}
      >
        <div className="flex items-start justify-between gap-1">
          <div className="flex min-w-0 flex-1 items-center gap-1">
            {locations.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setActiveIndex(
                    (prev) => (prev - 1 + locations.length) % locations.length
                  )
                }
                aria-label="Previous saved city"
                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface/80 text-ink transition hover:bg-surface"
              >
                <ChevronLeft className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
            <Link
              href="/tools/weather"
              className="flex min-w-0 flex-1 items-center gap-1 hover:opacity-80"
            >
              {activeLocation.is_starred && (
                <Star
                  className="h-3 w-3 shrink-0 fill-[#D6B95E] text-[#B8860B]"
                  aria-hidden="true"
                />
              )}
              <WidgetTitle as="span" className="text-xs font-bold text-ink">
                {activeLocation.name}
              </WidgetTitle>
            </Link>
            {locations.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setActiveIndex((prev) => (prev + 1) % locations.length)
                }
                aria-label="Next saved city"
                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface/80 text-ink transition hover:bg-surface"
              >
                <ChevronRight className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>
          <span className="shrink-0 text-xl font-extrabold leading-none text-ink">
            {forecast ? formatTemp(forecast.current.tempF, unit) : loading ? '…' : '--°'}
          </span>
        </div>

        <Link
          href="/tools/weather"
          className="flex flex-1 flex-col justify-between gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
        >
          <div className="flex items-center gap-2">
            {fetchError || !forecast ? (
              <CloudSun className="h-10 w-10 shrink-0 text-ink-muted" aria-hidden="true" />
            ) : (
              <WeatherArt
                kind={condition?.kind ?? 'partly-cloudy'}
                size={44}
                className="shrink-0"
              />
            )}
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-ink">
                {fetchError ? 'Unavailable' : condition?.label ?? (loading ? 'Loading…' : '—')}
              </p>
              {today && (
                <p className="text-[10px] font-medium text-ink-muted">
                  H:{formatTemp(today.tempMaxF, unit)} L:{formatTemp(today.tempMinF, unit)}
                </p>
              )}
            </div>
          </div>

          {days.length > 0 ? (
            <ul className="flex flex-1 flex-col justify-end divide-y divide-border-subtle/50 rounded-2xl bg-surface/75 px-2 py-1">
              {days.map((day, idx) => {
                const dayCond = mapWmoToWeatherCondition(day.weatherCode, true);
                return (
                  <li
                    key={day.date}
                    className="flex items-center justify-between gap-1.5 py-1 text-[11px]"
                  >
                    <span className="w-10 shrink-0 font-semibold text-ink">
                      {formatDayLabel(day.date, idx)}
                    </span>
                    <WeatherArt kind={dayCond.kind} size={22} className="shrink-0" />
                    <span className="shrink-0 tabular-nums text-ink-muted">
                      {formatTemp(day.tempMinF, unit)}
                    </span>
                    <span className="shrink-0 font-bold tabular-nums text-ink">
                      {formatTemp(day.tempMaxF, unit)}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="rounded-2xl bg-surface/70 px-2 py-3 text-center text-[11px] text-ink-muted">
              {fetchError ? 'Tap to retry' : loading ? 'Loading…' : 'No forecast'}
            </p>
          )}
        </Link>
      </article>
    );
  }

  if (size === 'sm') {
    return (
      <article
        className={`vine-box-sm flex h-full min-w-0 flex-col justify-between rounded-3xl bg-gradient-to-br ${skyTint} shadow-xs ${
          isBento ? 'min-h-[138px] p-2.5' : 'min-h-[172px] p-3.5'
        }`}
      >
        <div className="flex items-start justify-between gap-1">
          <div className="flex min-w-0 items-center gap-1">
            {locations.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setActiveIndex(
                    (prev) => (prev - 1 + locations.length) % locations.length
                  )
                }
                aria-label="Previous saved city"
                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface/80 text-ink transition hover:bg-surface"
              >
                <ChevronLeft className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
            <Link
              href="/tools/weather"
              className="flex min-w-0 flex-1 items-center gap-1 hover:opacity-80"
            >
              {activeLocation.is_starred && (
                <Star
                  className="h-3 w-3 shrink-0 fill-[#D6B95E] text-[#B8860B]"
                  aria-hidden="true"
                />
              )}
              <WidgetTitle as="span" className="text-xs font-bold text-ink">
                {activeLocation.name}
              </WidgetTitle>
            </Link>
            {locations.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setActiveIndex((prev) => (prev + 1) % locations.length)
                }
                aria-label="Next saved city"
                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface/80 text-ink transition hover:bg-surface"
              >
                <ChevronRight className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>
          <span className="shrink-0 text-xl font-extrabold leading-none text-ink">
            {forecast ? formatTemp(forecast.current.tempF, unit) : loading ? '…' : '--°'}
          </span>
        </div>

        <Link
          href="/tools/weather"
          className="flex flex-1 flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
        >
          <div className="flex flex-1 items-center justify-center py-1">
            {fetchError || !forecast ? (
              <CloudSun
                className="h-9 w-9 text-ink-muted"
                aria-hidden="true"
              />
            ) : (
              <WeatherArt kind={condition?.kind ?? 'partly-cloudy'} size={52} />
            )}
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
      </article>
    );
  }

  return (
    <article
      className={`vine-box flex h-full min-w-0 flex-col rounded-3xl bg-gradient-to-br ${skyTint} shadow-xs ${
        isBento ? 'gap-2 p-3' : 'gap-3 p-4 sm:p-5'
      }`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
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
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1">
              {activeLocation.is_starred && (
                <Star
                  className="h-3.5 w-3.5 shrink-0 fill-[#D6B95E] text-[#B8860B]"
                  aria-hidden="true"
                />
              )}
              <WidgetTitle as="h3" className="text-base font-bold text-ink">
                {activeLocation.name}
              </WidgetTitle>
            </div>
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
        <div className="flex flex-col items-center gap-1.5 rounded-2xl bg-surface/75 px-3 py-4 text-center text-xs text-ink-muted">
          <CloudSun className="h-7 w-7 text-ink-muted" aria-hidden="true" />
          <p>Couldn&apos;t load forecast right now. Tap Open to retry.</p>
        </div>
      ) : !forecast ? (
        <div className="flex flex-col items-center gap-1.5 rounded-2xl bg-surface/65 px-3 py-4 text-center text-xs text-ink-muted">
          <WeatherArt kind="partly-cloudy" size={56} />
          <p>Loading forecast…</p>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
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
                  {size === 'lg'
                    ? today
                      ? `H:${formatTemp(today.tempMaxF, unit)} L:${formatTemp(today.tempMinF, unit)}`
                      : ''
                    : `Feels ${formatTemp(forecast.current.feelsLikeF, unit)}${
                        today
                          ? ` · H:${formatTemp(today.tempMaxF, unit)} L:${formatTemp(today.tempMinF, unit)}`
                          : ''
                      }`}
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
            className={
              isBento
                ? 'mabs-rail gap-2 rounded-2xl bg-surface/75 px-2.5 py-2'
                : `grid gap-1.5 rounded-2xl bg-surface/75 p-2.5 ${
                    size === 'lg' ? 'grid-cols-6' : 'grid-cols-5'
                  }`
            }
          >
            {forecast.hourly.slice(0, isBento ? 8 : size === 'lg' ? 6 : 5).map((pt, idx) => {
              const hrCond = mapWmoToWeatherCondition(
                pt.weatherCode,
                pt.isDay
              );
              return (
                <div
                  key={pt.time || idx}
                  className={`flex flex-col items-center gap-0.5 text-center ${
                    isBento ? 'min-w-[52px] shrink-0 snap-start' : 'min-w-0'
                  }`}
                >
                  <span className="text-[10px] font-semibold text-ink-muted">
                    {formatHourLabel(pt.time, idx)}
                  </span>
                  <WeatherArt kind={hrCond.kind} size={28} />
                  <span className="text-xs font-bold text-ink">
                    {formatTemp(pt.tempF, unit)}
                  </span>
                  <span className="text-[9px] font-medium text-ink-muted">
                    {pt.precipChance > 0 ? `${Math.round(pt.precipChance)}%` : '·'}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Large 5-Day Rows */}
          {size === 'lg' && forecast.daily.length > 0 && (() => {
            const days = forecast.daily.slice(0, 5);
            const weekMin = Math.min(...days.map((d) => d.tempMinF));
            const weekMax = Math.max(...days.map((d) => d.tempMaxF));
            const weekSpan = Math.max(1, weekMax - weekMin);
            return (
              <ul className="flex flex-col gap-1.5 rounded-2xl bg-surface/75 p-2.5">
                {days.map((day, idx) => {
                  const dayCond = mapWmoToWeatherCondition(day.weatherCode, true);
                  const leftPct = ((day.tempMinF - weekMin) / weekSpan) * 100;
                  const widthPct = Math.max(
                    12,
                    ((day.tempMaxF - day.tempMinF) / weekSpan) * 100
                  );
                  return (
                    <li
                      key={day.date}
                      className="flex items-center gap-2 text-xs"
                    >
                      <span className="w-11 shrink-0 font-bold text-ink">
                        {formatDayLabel(day.date, idx)}
                      </span>
                      <WeatherArt
                        kind={dayCond.kind}
                        size={26}
                        className="shrink-0"
                      />
                      <span className="w-7 shrink-0 text-right text-[10px] font-semibold text-sage-ink">
                        {day.precipChance > 0 ? `${Math.round(day.precipChance)}%` : ''}
                      </span>
                      <span className="w-7 shrink-0 text-right font-semibold text-ink-muted">
                        {formatTemp(day.tempMinF, unit)}
                      </span>
                      <div className="relative h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-muted">
                        <div
                          className="absolute inset-y-0 rounded-full bg-gradient-to-r from-sage to-blush"
                          style={{
                            left: `${leftPct}%`,
                            width: `${Math.min(100 - leftPct, widthPct)}%`,
                          }}
                        />
                      </div>
                      <span className="w-7 shrink-0 text-right font-bold text-ink">
                        {formatTemp(day.tempMaxF, unit)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            );
          })()}
        </>
      )}
    </article>
  );
});
