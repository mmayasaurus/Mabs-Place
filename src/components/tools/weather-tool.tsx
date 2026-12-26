'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  CloudSun,
  Navigation,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
  X,
} from '@/components/icons';
import { ToolBackHeader } from '@/components/tools/tool-back-header';
import { WeatherArt } from '@/components/tools/weather-art';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import {
  formatTemp,
  isNearbyLocation,
  mapWmoToWeatherCondition,
  sortWeatherLocations,
  type GeocodedCity,
  type WeatherForecast,
} from '@/lib/tools/weather';
import {
  getCachedWeatherForecast,
  setCachedWeatherForecast,
} from '@/lib/tools/weather-client-cache';
import type { WeatherLocationRow } from '@/lib/types/domain';

const UNIT_STORAGE_KEY = 'mabs-weather-unit';
const WEATHER_TOOL_DAY_FMT = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  timeZone: 'UTC',
});

interface DisplayLocation {
  id: string;
  name: string;
  admin1: string | null;
  country: string | null;
  subtitle: string;
  latitude: number;
  longitude: number;
  timezone: string;
  isStarred: boolean;
  isCurrentGps?: boolean;
}

export interface WeatherToolProps {
  currentUserId: string;
  initialLocations: WeatherLocationRow[];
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
  return WEATHER_TOOL_DAY_FMT.format(new Date(Date.UTC(y, m - 1, d)));
}

function isDuplicateCity(
  saved: Pick<WeatherLocationRow, 'name' | 'admin1' | 'latitude' | 'longitude'>,
  candidate: Pick<GeocodedCity, 'name' | 'admin1' | 'latitude' | 'longitude'>
): boolean {
  if (isNearbyLocation(saved, candidate)) return true;
  const savedName = saved.name.trim().toLowerCase();
  const candidateName = candidate.name.trim().toLowerCase();
  if (!savedName || savedName !== candidateName) return false;
  const savedAdmin = (saved.admin1 ?? '').trim().toLowerCase();
  const candidateAdmin = (candidate.admin1 ?? '').trim().toLowerCase();
  return savedAdmin === candidateAdmin;
}

export function WeatherTool({
  currentUserId,
  initialLocations,
}: WeatherToolProps) {
  const [locations, setLocations] = useState<WeatherLocationRow[]>(() =>
    sortWeatherLocations(initialLocations)
  );
  const [gpsLocation, setGpsLocation] = useState<DisplayLocation | null>(null);
  const [unit, setUnit] = useState<'F' | 'C'>('F');
  const [activeIndex, setActiveIndex] = useState(0);
  const [forecasts, setForecasts] = useState<Record<string, WeatherForecast>>({});
  const [loadingById, setLoadingById] = useState<Record<string, boolean>>({});
  const [errorById, setErrorById] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [manageOpen, setManageOpen] = useState(initialLocations.length === 0);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GeocodedCity[]>([]);
  const [searching, setSearching] = useState(false);
  const [pendingRemoveCity, setPendingRemoveCity] = useState<WeatherLocationRow | null>(null);

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const scrollTimerRef = useRef<number | null>(null);
  const addingCityKeysRef = useRef<Set<string>>(new Set());
  const forecastsRef = useRef<Record<string, WeatherForecast>>({});
  const loadingRef = useRef<Record<string, boolean>>({});
  const errorRef = useRef<Record<string, string>>({});
  forecastsRef.current = forecasts;
  loadingRef.current = loadingById;
  errorRef.current = errorById;

  useEffect(() => {
    return () => {
      if (scrollTimerRef.current !== null) {
        window.clearTimeout(scrollTimerRef.current);
        scrollTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(UNIT_STORAGE_KEY);
      if (saved === 'C' || saved === 'F') setUnit(saved);
    } catch {
      // Ignore storage access errors.
    }
  }, []);

  useEffect(() => {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel('mabs-weather-locations-realtime')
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

  const displayLocations: DisplayLocation[] = useMemo(() => {
    const saved = locations.map((loc) => ({
      id: loc.id,
      name: loc.name,
      admin1: loc.admin1,
      country: loc.country,
      subtitle: [loc.admin1, loc.country].filter(Boolean).join(', '),
      latitude: loc.latitude,
      longitude: loc.longitude,
      timezone: loc.timezone || 'auto',
      isStarred: Boolean(loc.is_starred),
    }));
    return gpsLocation ? [gpsLocation, ...saved] : saved;
  }, [gpsLocation, locations]);

  const fetchForecastFor = useCallback(
    async (loc: DisplayLocation, forceRefresh = false) => {
      if (!forceRefresh) {
        const cached = getCachedWeatherForecast(loc.latitude, loc.longitude);
        if (cached) {
          setForecasts((prev) => ({ ...prev, [loc.id]: cached }));
          return;
        }
      }
      setLoadingById((prev) => ({ ...prev, [loc.id]: true }));
      setErrorById((prev) => {
        const next = { ...prev };
        delete next[loc.id];
        return next;
      });
      try {
        const res = await fetch(
          `/api/tools/weather?lat=${encodeURIComponent(loc.latitude)}&lon=${encodeURIComponent(loc.longitude)}`
        );
        const data = (await res.json().catch(() => null)) as {
          forecast?: WeatherForecast;
          error?: string;
        } | null;
        if (!res.ok || !data?.forecast) {
          throw new Error(data?.error || 'Could not load forecast.');
        }
        setCachedWeatherForecast(loc.latitude, loc.longitude, data.forecast);
        setForecasts((prev) => ({ ...prev, [loc.id]: data.forecast! }));
      } catch (err) {
        setErrorById((prev) => ({
          ...prev,
          [loc.id]: err instanceof Error ? err.message : 'Forecast unavailable.',
        }));
      } finally {
        setLoadingById((prev) => ({ ...prev, [loc.id]: false }));
      }
    },
    []
  );

  useEffect(() => {
    if (displayLocations.length === 0) return;
    const minIdx = Math.max(0, activeIndex - 1);
    const maxIdx = Math.min(displayLocations.length - 1, activeIndex + 1);
    for (let idx = minIdx; idx <= maxIdx; idx += 1) {
      const loc = displayLocations[idx];
      if (
        loc &&
        !forecastsRef.current[loc.id] &&
        !loadingRef.current[loc.id] &&
        !errorRef.current[loc.id]
      ) {
        void fetchForecastFor(loc);
      }
    }
  }, [displayLocations, activeIndex, fetchForecastFor]);

  function toggleUnit() {
    const next = unit === 'F' ? 'C' : 'F';
    setUnit(next);
    try {
      window.localStorage.setItem(UNIT_STORAGE_KEY, next);
    } catch {
      // Ignore storage access errors.
    }
  }

  function scrollToCard(index: number) {
    if (typeof window === 'undefined' || !scrollerRef.current) return;
    const bounded = Math.max(0, Math.min(displayLocations.length - 1, index));
    setActiveIndex(bounded);
    const el = scrollerRef.current;
    const width = el.clientWidth || 1;
    if (typeof el.scrollTo === 'function') {
      el.scrollTo({ left: bounded * width, behavior: 'smooth' });
    } else {
      el.scrollLeft = bounded * width;
    }
  }

  function scheduleScrollToCard(index: number, delayMs: number) {
    if (typeof window === 'undefined') return;
    if (scrollTimerRef.current !== null) {
      window.clearTimeout(scrollTimerRef.current);
    }
    scrollTimerRef.current = window.setTimeout(() => {
      scrollTimerRef.current = null;
      scrollToCard(index);
    }, delayMs);
  }

  function handleLocateMe() {
    setNotice(null);
    setErrorMsg(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setErrorMsg('Location is not available on this device.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lon = Number(pos.coords.longitude.toFixed(4));
        const next: DisplayLocation = {
          id: 'gps-current',
          name: 'My Location',
          admin1: null,
          country: null,
          subtitle: 'Current GPS coordinates',
          latitude: lat,
          longitude: lon,
          timezone: 'auto',
          isStarred: false,
          isCurrentGps: true,
        };
        setGpsLocation(next);
        setForecasts((prev) => {
          const copy = { ...prev };
          delete copy['gps-current'];
          return copy;
        });
        setErrorById((prev) => {
          const copy = { ...prev };
          delete copy['gps-current'];
          return copy;
        });
        scheduleScrollToCard(0, 50);

        fetch(
          `/api/tools/weather?reverse=1&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`
        )
          .then(async (res) => {
            if (!res.ok) return;
            const data = (await res.json().catch(() => null)) as {
              city?: GeocodedCity | null;
            } | null;
            const resolved = data?.city;
            if (!resolved) return;
            setGpsLocation((current) => {
              if (!current || current.latitude !== lat || current.longitude !== lon) {
                return current;
              }
              return {
                ...current,
                name: resolved.name,
                admin1: resolved.admin1,
                country: resolved.country,
                subtitle: [resolved.admin1, resolved.country]
                  .filter(Boolean)
                  .join(', '),
              };
            });
          })
          .catch(() => {
            // Keep "My Location" label if reverse geocoding is unavailable.
          });
      },
      () => {
        setErrorMsg(
          'Location access denied — search for your city, state, or ZIP below instead.'
        );
      }
    );
  }

  async function handleSearchCities(e: React.FormEvent) {
    e.preventDefault();
    const q = searchQuery.trim();
    if (q.length < 2) return;
    setSearching(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/tools/weather?q=${encodeURIComponent(q)}`);
      const data = (await res.json().catch(() => null)) as {
        cities?: GeocodedCity[];
        error?: string;
      } | null;
      if (!res.ok) throw new Error(data?.error || 'Search failed.');
      setSearchResults(data?.cities ?? []);
      if ((data?.cities ?? []).length === 0) {
        setNotice('No matching cities found — try adding the state or a 5-digit ZIP.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Search unavailable.');
    } finally {
      setSearching(false);
    }
  }

  async function handleAddCity(
    city: GeocodedCity,
    options?: { star?: boolean; clearGps?: boolean }
  ) {
    const cityKey = `${city.latitude.toFixed(2)},${city.longitude.toFixed(2)}`;
    if (addingCityKeysRef.current.has(cityKey)) return;

    const existing = locations.find((saved) => isDuplicateCity(saved, city));
    if (existing) {
      if (options?.clearGps) {
        setGpsLocation(null);
      }
      setNotice(`${existing.name} is already saved!`);
      return;
    }

    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setNotice('Reconnect to save weather locations.');
      return;
    }

    addingCityKeysRef.current.add(cityKey);
    try {
      const maxSort = locations.reduce(
        (max, loc) => (loc.sort_order > max ? loc.sort_order : max),
        0
      );
      const shouldStar = options?.star ?? true;
      const { data, error } = await supabase
        .from('weather_locations')
        .insert({
          name: city.name,
          admin1: city.admin1,
          country: city.country,
          latitude: city.latitude,
          longitude: city.longitude,
          timezone: city.timezone || 'auto',
          sort_order: maxSort + 1,
          is_starred: shouldStar,
          created_by: currentUserId || null,
        })
        .select('*')
        .single();

      if (error || !data) {
        setNotice("Couldn't save that city right now.");
        return;
      }

      const created = data as WeatherLocationRow;
      if (options?.clearGps) {
        setGpsLocation(null);
      }
      setLocations((prev) =>
        sortWeatherLocations(
          prev.some((loc) => loc.id === created.id) ? prev : [...prev, created]
        )
      );
      setSearchResults([]);
      setSearchQuery('');
      setNotice(shouldStar ? `Saved & starred ${created.name}!` : `Saved ${created.name}!`);
      scheduleScrollToCard(0, 100);
    } finally {
      addingCityKeysRef.current.delete(cityKey);
    }
  }

  async function handleToggleStar(id: string) {
    const target = locations.find((loc) => loc.id === id);
    if (!target) return;
    const nextStarred = !Boolean(target.is_starred);
    const previous = locations;
    setLocations((prev) =>
      sortWeatherLocations(
        prev.map((loc) =>
          loc.id === id ? { ...loc, is_starred: nextStarred } : loc
        )
      )
    );

    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    const { error } = await supabase
      .from('weather_locations')
      .update({ is_starred: nextStarred })
      .eq('id', id);
    if (error) {
      setLocations(previous);
      setNotice("Couldn't update star status right now.");
      return;
    }
    setNotice(
      nextStarred ? `Starred ${target.name} to the front!` : `Unstarred ${target.name}.`
    );
  }

  async function handleRemoveCity(id: string) {
    const target = locations.find((loc) => loc.id === id);
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setNotice('Reconnect to remove weather locations.');
      return;
    }
    const { error } = await supabase
      .from('weather_locations')
      .delete()
      .eq('id', id);
    if (error) {
      setNotice("Couldn't remove that city right now.");
      return;
    }
    const remainingSavedCount = locations.filter((loc) => loc.id !== id).length;
    const nextTotal = remainingSavedCount + (gpsLocation ? 1 : 0);
    const nextIndex = Math.min(activeIndex, Math.max(0, nextTotal - 1));
    setLocations((prev) => prev.filter((loc) => loc.id !== id));
    setActiveIndex(nextIndex);
    setNotice(target ? `Removed ${target.name}.` : 'Removed city.');
    scheduleScrollToCard(nextIndex, 50);
  }

  async function handleMoveCity(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= locations.length) return;
    if (Boolean(locations[index]?.is_starred) !== Boolean(locations[target]?.is_starred)) {
      return;
    }
    const reordered = [...locations];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);
    const updated = reordered.map((loc, idx) => ({ ...loc, sort_order: idx + 1 }));
    setLocations(sortWeatherLocations(updated));

    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    await Promise.all(
      updated.map((loc) =>
        supabase
          .from('weather_locations')
          .update({ sort_order: loc.sort_order })
          .eq('id', loc.id)
      )
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ToolBackHeader
        title="Weather"
        subtitle="Saved cities & local forecasts"
        icon={<CloudSun className="h-6 w-6" aria-hidden="true" />}
        action={
          <>
            <button
              type="button"
              onClick={toggleUnit}
              aria-label={`Switch temperature unit to °${unit === 'F' ? 'C' : 'F'}`}
              className="inline-flex h-9 items-center rounded-full border border-border-subtle bg-canvas px-3 text-xs font-bold text-ink hover:bg-surface-muted"
            >
              °{unit}
            </button>
            <button
              type="button"
              onClick={() => setManageOpen((prev) => !prev)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-sage-ink px-3.5 text-xs font-semibold text-white hover:opacity-90 dark:bg-sage dark:text-canvas"
            >
              {manageOpen ? (
                <>
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Done
                </>
              ) : (
                <>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Cities
                </>
              )}
            </button>
          </>
        }
      />

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-blush/50 bg-blush-soft px-4 py-2 text-xs font-medium text-ink"
        >
          {errorMsg}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-2xl border border-sage/35 bg-sage-soft/60 px-4 py-2 text-xs font-medium text-ink"
        >
          {notice}
        </div>
      )}

      {/* Manage Cities Drawer / Inline Panel */}
      {manageOpen && (
        <section className="vine-box flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-xs sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-ink">Save &amp; star cities</h2>
            <button
              type="button"
              onClick={handleLocateMe}
              className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-canvas px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted"
            >
              <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
              Use my location
            </button>
          </div>

          <form onSubmit={(e) => void handleSearchCities(e)} className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-muted"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search city, state, or ZIP (e.g. Austin, TX or 78701)…"
                aria-label="Search weather city"
                className="w-full rounded-full border border-border-subtle bg-canvas py-2 pr-3 pl-9 text-sm text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="shrink-0 rounded-full bg-sage-ink px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 dark:bg-sage dark:text-canvas"
            >
              {searching ? 'Searching…' : 'Search'}
            </button>
          </form>

          {searchResults.length > 0 && (
            <ul className="flex flex-col gap-1.5">
              {searchResults.map((city) => {
                const alreadySaved = locations.some((saved) =>
                  isDuplicateCity(saved, city)
                );
                return (
                  <li
                    key={`${city.name}-${city.latitude}-${city.longitude}`}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-ink">
                        {city.name}
                      </p>
                      <p className="truncate text-[11px] text-ink-muted">
                        {[city.admin1, city.country].filter(Boolean).join(', ')}
                      </p>
                    </div>
                    {alreadySaved ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface-muted px-3 py-1.5 text-xs font-semibold text-ink-muted">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Saved
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleAddCity(city, { star: true })}
                        className="inline-flex shrink-0 items-center gap-1 rounded-full bg-sage-soft px-3 py-1.5 text-xs font-semibold text-sage-ink hover:opacity-90"
                      >
                        <Star className="h-3.5 w-3.5" aria-hidden="true" />
                        Save
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {locations.length > 0 && (
            <div className="flex flex-col gap-2 border-t border-border-subtle pt-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                Saved cities — star, reorder, or remove
              </p>
              <ul className="flex flex-col gap-1.5">
              {locations.map((loc, idx) => (
                <li
                  key={loc.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-border-subtle bg-canvas px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 truncate text-sm font-semibold text-ink">
                      <span className="truncate">{loc.name}</span>
                      {loc.is_starred && (
                        <span className="shrink-0 rounded-full bg-[#FDF3D1] px-1.5 py-0.5 text-[10px] font-bold text-[#7A5B10] dark:bg-amber-900/40 dark:text-amber-200">
                          Starred
                        </span>
                      )}
                    </p>
                    <p className="truncate text-[11px] text-ink-muted">
                      {[loc.admin1, loc.country].filter(Boolean).join(', ')}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void handleToggleStar(loc.id)}
                      aria-pressed={Boolean(loc.is_starred)}
                      aria-label={
                        loc.is_starred
                          ? `Unstar ${loc.name}`
                          : `Star ${loc.name}`
                      }
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-full transition ${
                        loc.is_starred
                          ? 'bg-[#FDF3D1] text-[#7A5B10] dark:bg-amber-900/40 dark:text-amber-200'
                          : 'bg-surface text-ink-muted hover:text-ink'
                      }`}
                    >
                      <Star
                        filled={Boolean(loc.is_starred)}
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                    </button>
                    <button
                      type="button"
                      disabled={
                        idx === 0 ||
                        Boolean(locations[idx - 1]?.is_starred) !==
                          Boolean(loc.is_starred)
                      }
                      onClick={() => void handleMoveCity(idx, -1)}
                      aria-label={`Move ${loc.name} up`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-surface text-ink disabled:opacity-35"
                    >
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={
                        idx === locations.length - 1 ||
                        Boolean(locations[idx + 1]?.is_starred) !==
                          Boolean(loc.is_starred)
                      }
                      onClick={() => void handleMoveCity(idx, 1)}
                      aria-label={`Move ${loc.name} down`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-surface text-ink disabled:opacity-35"
                    >
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingRemoveCity(loc)}
                      aria-label={`Remove ${loc.name}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-blush-soft text-ink"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* Swipeable Location Cards */}
      {displayLocations.length === 0 ? (
        <div className="vine-box flex flex-col items-center rounded-3xl bg-surface px-6 py-10 text-center">
          <WeatherArt kind="partly-cloudy" size={120} />
          <p className="mt-2 text-base font-bold text-ink">
            No weather cities saved yet
          </p>
          <p className="mt-1 max-w-sm text-xs text-ink-muted">
            Search for your city, state, or ZIP above or tap &ldquo;Use my
            location&rdquo; to get a swipeable forecast and star it to keep it
            here.
          </p>
        </div>
      ) : (
        <>
          <div
            ref={scrollerRef}
            onScroll={(e) => {
              const width = e.currentTarget.clientWidth || 1;
              const idx = Math.round(e.currentTarget.scrollLeft / width);
              if (idx !== activeIndex) setActiveIndex(idx);
            }}
            className="flex w-full min-w-0 snap-x snap-mandatory overflow-x-auto pb-1"
          >
            {displayLocations.map((loc) => {
              const forecast = forecasts[loc.id];
              const isLoading = loadingById[loc.id];
              const err = errorById[loc.id];
              const condition = forecast
                ? mapWmoToWeatherCondition(
                    forecast.current.weatherCode,
                    forecast.current.isDay
                  )
                : mapWmoToWeatherCondition(1, true);

              const weekMin = forecast
                ? Math.min(...forecast.daily.map((d) => d.tempMinF))
                : 0;
              const weekMax = forecast
                ? Math.max(...forecast.daily.map((d) => d.tempMaxF))
                : 100;
              const weekSpan = Math.max(1, weekMax - weekMin);

              return (
                <article
                  key={loc.id}
                  className={`vine-box w-full min-w-full shrink-0 snap-center rounded-3xl bg-gradient-to-br p-4 shadow-xs sm:p-6 ${condition.cardTintClass}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="flex items-center gap-1.5 truncate text-xl font-bold text-ink sm:text-2xl">
                        {loc.isCurrentGps && (
                          <Navigation className="h-4 w-4 shrink-0" aria-hidden="true" />
                        )}
                        <span className="truncate">{loc.name}</span>
                      </h2>
                      {loc.subtitle && (
                        <p className="truncate text-xs text-ink-muted">
                          {loc.subtitle}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {loc.isCurrentGps ? (
                        <button
                          type="button"
                          onClick={() =>
                            void handleAddCity(
                              {
                                name: loc.name,
                                admin1: loc.admin1,
                                country: loc.country,
                                latitude: loc.latitude,
                                longitude: loc.longitude,
                                timezone: loc.timezone,
                              },
                              { star: true, clearGps: true }
                            )
                          }
                          aria-label={`Star and save ${loc.name}`}
                          className="inline-flex h-8 items-center gap-1 rounded-full bg-[#FDF3D1] px-3 text-xs font-bold text-[#7A5B10] shadow-2xs transition hover:opacity-90 dark:bg-amber-900/40 dark:text-amber-200"
                        >
                          <Star filled={false} className="h-3.5 w-3.5" aria-hidden="true" />
                          Save
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleToggleStar(loc.id)}
                          aria-pressed={loc.isStarred}
                          aria-label={
                            loc.isStarred
                              ? `Unstar ${loc.name}`
                              : `Star ${loc.name}`
                          }
                          title={
                            loc.isStarred
                              ? 'Starred (pinned first)'
                              : 'Star to pin first'
                          }
                          className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition ${
                            loc.isStarred
                              ? 'border-[#E6CE82] bg-[#FDF3D1] text-[#7A5B10] dark:border-amber-600/60 dark:bg-amber-900/40 dark:text-amber-200'
                              : 'border-border-subtle bg-surface/80 text-ink-muted hover:bg-surface hover:text-ink'
                          }`}
                        >
                          <Star
                            filled={loc.isStarred}
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void fetchForecastFor(loc, true)}
                        aria-label={`Refresh weather for ${loc.name}`}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border-subtle bg-surface/80 text-ink hover:bg-surface"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                      </button>
                      {loc.isCurrentGps ? (
                        <button
                          type="button"
                          onClick={() => setGpsLocation(null)}
                          aria-label={`Dismiss ${loc.name}`}
                          title="Dismiss current location"
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border-subtle bg-surface/80 text-ink-muted hover:bg-surface hover:text-ink"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            const row = locations.find(
                              (entry) => entry.id === loc.id
                            );
                            if (row) setPendingRemoveCity(row);
                          }}
                          aria-label={`Remove ${loc.name}`}
                          title="Remove city"
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border-subtle bg-blush-soft/90 text-ink transition hover:opacity-90"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  {err ? (
                    <div className="py-12 text-center text-sm text-ink-muted">
                      {err}
                    </div>
                  ) : !forecast ? (
                    <div className="flex flex-col items-center py-12 text-center">
                      <WeatherArt kind="partly-cloudy" size={110} />
                      <p className="mt-2 text-xs font-medium text-ink-muted">
                        Loading forecast…
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="mt-2 flex flex-col items-center gap-2 sm:flex-row sm:justify-between">
                        <div className="flex items-center gap-3">
                          <WeatherArt kind={condition.kind} size={116} />
                          <div>
                            <p className="text-5xl font-bold tracking-tight text-ink">
                              {formatTemp(forecast.current.tempF, unit)}
                            </p>
                            <p className="text-sm font-semibold text-ink">
                              {condition.label}
                            </p>
                            <p className="text-xs text-ink-muted">
                              Feels {formatTemp(forecast.current.feelsLikeF, unit)}{' '}
                              · H:{formatTemp(forecast.daily[0]?.tempMaxF ?? forecast.current.tempF, unit)}{' '}
                              L:{formatTemp(forecast.daily[0]?.tempMinF ?? forecast.current.tempF, unit)}
                            </p>
                          </div>
                        </div>

                        <div className="grid w-full grid-cols-3 gap-2 sm:w-auto">
                          <div className="rounded-2xl border border-border-subtle/70 bg-surface/75 px-3 py-2 text-center">
                            <p className="text-[10px] font-bold uppercase text-ink-muted">
                              Humidity
                            </p>
                            <p className="text-sm font-bold text-ink">
                              {Math.round(forecast.current.humidity)}%
                            </p>
                          </div>
                          <div className="rounded-2xl border border-border-subtle/70 bg-surface/75 px-3 py-2 text-center">
                            <p className="text-[10px] font-bold uppercase text-ink-muted">
                              Wind
                            </p>
                            <p className="text-sm font-bold text-ink">
                              {Math.round(forecast.current.windMph)} mph
                            </p>
                          </div>
                          <div className="rounded-2xl border border-border-subtle/70 bg-surface/75 px-3 py-2 text-center">
                            <p className="text-[10px] font-bold uppercase text-ink-muted">
                              UV
                            </p>
                            <p className="text-sm font-bold text-ink">
                              {Math.round(forecast.current.uvIndex)}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Hourly Strip */}
                      <div className="mt-4 rounded-2xl border border-border-subtle/70 bg-surface/75 p-3">
                        <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                          Hourly Forecast
                        </p>
                        <div className="flex min-w-0 gap-3 overflow-x-auto pb-1">
                          {forecast.hourly.slice(0, 18).map((hr, idx) => {
                            const hrCond = mapWmoToWeatherCondition(
                              hr.weatherCode,
                              hr.isDay
                            );
                            return (
                              <div
                                key={`${hr.time}-${idx}`}
                                className="flex shrink-0 flex-col items-center gap-1 text-center"
                              >
                                <span className="text-[11px] font-semibold text-ink-muted">
                                  {formatHourLabel(hr.time, idx)}
                                </span>
                                <WeatherArt kind={hrCond.kind} size={36} />
                                <span className="text-xs font-bold text-ink">
                                  {formatTemp(hr.tempF, unit)}
                                </span>
                                {hr.precipChance >= 15 ? (
                                  <span className="text-[10px] font-semibold text-sage-ink">
                                    {Math.round(hr.precipChance)}%
                                  </span>
                                ) : (
                                  <span className="h-3.5" aria-hidden="true" />
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* 7-Day Forecast */}
                      <div className="mt-3 rounded-2xl border border-border-subtle/70 bg-surface/75 p-3">
                        <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                          7-Day Forecast
                        </p>
                        <ul className="flex flex-col divide-y divide-border-subtle/60">
                          {forecast.daily.map((day, idx) => {
                            const dayCond = mapWmoToWeatherCondition(
                              day.weatherCode,
                              true
                            );
                            const leftPct = ((day.tempMinF - weekMin) / weekSpan) * 100;
                            const widthPct = Math.max(
                              12,
                              ((day.tempMaxF - day.tempMinF) / weekSpan) * 100
                            );
                            return (
                              <li
                                key={day.date}
                                className="flex items-center gap-2 py-2 text-xs"
                              >
                                <span className="w-11 shrink-0 font-bold text-ink">
                                  {formatDayLabel(day.date, idx)}
                                </span>
                                <WeatherArt kind={dayCond.kind} size={30} />
                                <span className="w-7 shrink-0 text-right font-semibold text-ink-muted">
                                  {formatTemp(day.tempMinF, unit)}
                                </span>
                                <div className="relative h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-muted">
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
                      </div>
                    </>
                  )}
                </article>
              );
            })}
          </div>

          {displayLocations.length > 1 && (
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => scrollToCard(activeIndex - 1)}
                disabled={activeIndex <= 0}
                aria-label="Previous city"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-surface text-ink disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <div className="flex items-center gap-0.5">
                {displayLocations.map((loc, idx) => (
                  <button
                    key={loc.id}
                    type="button"
                    aria-label={`Show ${loc.name}`}
                    onClick={() => scrollToCard(idx)}
                    className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                  >
                    <span
                      className={`h-2.5 rounded-full transition-colors ${
                        idx === activeIndex
                          ? 'w-6 bg-sage-ink dark:bg-sage'
                          : 'w-2.5 bg-border-control/60 hover:bg-ink-muted'
                      }`}
                    />
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => scrollToCard(activeIndex + 1)}
                disabled={activeIndex >= displayLocations.length - 1}
                aria-label="Next city"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-surface text-ink disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={Boolean(pendingRemoveCity)}
        title={`Remove "${pendingRemoveCity?.name ?? 'city'}"?`}
        description="This removes the saved weather location for both phones."
        confirmLabel="Remove"
        tone="danger"
        onConfirm={() => {
          const target = pendingRemoveCity;
          setPendingRemoveCity(null);
          if (target) void handleRemoveCity(target.id);
        }}
        onCancel={() => setPendingRemoveCity(null)}
      />
    </div>
  );
}
