'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  Lock,
  MapPin,
  Plus,
  RefreshCw,
  Repeat,
  Sparkles,
  WifiOff,
  X,
} from '@/components/icons';
import type { EventModalSavePayload } from '@/components/calendar/event-modal';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';

const EventModal = dynamic(
  () =>
    import('@/components/calendar/event-modal').then((mod) => mod.EventModal),
  { ssr: false }
);
import {
  canWriteCalendarSource,
  formatRsvpLabel,
  normalizeEmail,
} from '@/lib/calendar/helpers';
import {
  addDaysToDateKey,
  expandRecurrence,
  extractUtcDateKey,
  formatLocalDateKey,
  formatUtcDateKey,
  parseDateKeyToUtcDate,
} from '@/lib/calendar/recurrence';
import { scheduleIdlePreload } from '@/lib/perf/idle-preload';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import { readCache, writeCache } from '@/lib/offline/sync-engine';
import type {
  CalendarEventRow,
  CalendarOccurrence,
  CalendarSourceRow,
  EventAttendeeRow,
  HouseholdProfileRow,
  RsvpStatus,
} from '@/lib/types/domain';

export type CalendarViewMode = 'month' | 'week' | 'day' | 'agenda';

export interface CalendarViewProps {
  currentUserId: string;
  currentUserEmail: string;
  profiles: HouseholdProfileRow[];
  initialSources: CalendarSourceRow[];
  initialEvents: CalendarEventRow[];
  initialAttendeesByEvent: Record<string, EventAttendeeRow[]>;
  initialNeedsReconnect: boolean;
  serverLoaded: boolean;
  initialRangeStart?: string;
  initialRangeEnd?: string;
}

const DISPLAY_TIMEZONE = 'America/New_York';
const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const EMPTY_ATTENDEES: EventAttendeeRow[] = [];

function buildMonthGridKeys(anchorDateKey: string): string[] {
  const anchor = parseDateKeyToUtcDate(anchorDateKey);
  const firstOfMonth = new Date(
    Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), 1)
  );
  const startDow = firstOfMonth.getUTCDay();
  const gridStart = new Date(firstOfMonth);
  gridStart.setUTCDate(firstOfMonth.getUTCDate() - startDow);

  const keys: string[] = [];
  for (let i = 0; i < 42; i += 1) {
    const d = new Date(gridStart);
    d.setUTCDate(gridStart.getUTCDate() + i);
    keys.push(formatUtcDateKey(d));
  }
  return keys;
}

function buildWeekKeys(anchorDateKey: string): string[] {
  const anchor = parseDateKeyToUtcDate(anchorDateKey);
  const startDow = anchor.getUTCDay();
  const startKey = addDaysToDateKey(anchorDateKey, -startDow);
  return Array.from({ length: 7 }, (_, i) => addDaysToDateKey(startKey, i));
}

const CAL_MONTH_YEAR_FMT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  month: 'long',
  year: 'numeric',
});
const CAL_SHORT_MD_FMT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  month: 'short',
  day: 'numeric',
});
const CAL_SHORT_MDY_FMT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});
const CAL_DAY_FULL_FMT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  weekday: 'long',
  month: 'long',
  day: 'numeric',
});
const CAL_DATE_HEADING_FMT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  weekday: 'short',
  month: 'short',
  day: 'numeric',
});
const calTimeFormatterCache = new Map<string, Intl.DateTimeFormat>();
function getTimeFormatter(tz: string): Intl.DateTimeFormat {
  let fmt = calTimeFormatterCache.get(tz);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hour: 'numeric',
      minute: '2-digit',
    });
    calTimeFormatterCache.set(tz, fmt);
  }
  return fmt;
}

function formatHeadingLabel(anchorDateKey: string, view: CalendarViewMode): string {
  const date = parseDateKeyToUtcDate(anchorDateKey);
  if (view === 'month') {
    return CAL_MONTH_YEAR_FMT.format(date);
  }
  if (view === 'week') {
    const week = buildWeekKeys(anchorDateKey);
    const startLabel = CAL_SHORT_MD_FMT.format(parseDateKeyToUtcDate(week[0]));
    const endLabel = CAL_SHORT_MDY_FMT.format(parseDateKeyToUtcDate(week[6]));
    return `${startLabel} – ${endLabel}`;
  }
  if (view === 'day') {
    return CAL_DAY_FULL_FMT.format(date);
  }
  const endKey = addDaysToDateKey(anchorDateKey, 29);
  return `${CAL_SHORT_MD_FMT.format(date)} – ${CAL_SHORT_MDY_FMT.format(
    parseDateKeyToUtcDate(endKey)
  )}`;
}

function formatDateHeading(dateKey: string): string {
  return CAL_DATE_HEADING_FMT.format(parseDateKeyToUtcDate(dateKey));
}

function formatTimeRange(occ: CalendarOccurrence): string {
  if (occ.event.all_day) return 'All day';
  const tz = occ.event.timezone || DISPLAY_TIMEZONE;
  const formatter = getTimeFormatter(tz);
  return `${formatter.format(new Date(occ.start_at))} – ${formatter.format(
    new Date(occ.end_at)
  )}`;
}

function buildOverrideIds(
  parentEvent: CalendarEventRow,
  allEvents: CalendarEventRow[]
): Set<string> {
  const overridden = new Set<string>();
  const prefix = `${parentEvent.id}::`;
  for (const candidate of allEvents) {
    if (candidate.id === parentEvent.id || !candidate.recurrence_id) continue;
    if (candidate.recurrence_id.startsWith(prefix)) {
      overridden.add(candidate.recurrence_id.slice(prefix.length));
    } else if (
      parentEvent.google_event_id &&
      candidate.source_id === parentEvent.source_id &&
      candidate.google_event_id?.startsWith(`${parentEvent.google_event_id}_`)
    ) {
      overridden.add(candidate.recurrence_id);
    }
  }
  return overridden;
}

function getOccurrenceDateSpan(occ: CalendarOccurrence): {
  startKey: string;
  endKey: string;
} {
  if (occ.event.all_day) {
    return {
      startKey: occ.all_day_start_date ?? extractUtcDateKey(occ.start_at),
      endKey: occ.all_day_end_date ?? extractUtcDateKey(occ.end_at),
    };
  }
  const tz = occ.event.timezone || DISPLAY_TIMEZONE;
  return {
    startKey: formatLocalDateKey(new Date(occ.start_at), tz),
    endKey: formatLocalDateKey(new Date(occ.end_at), tz),
  };
}

export function CalendarView({
  currentUserId,
  currentUserEmail,
  profiles,
  initialSources,
  initialEvents,
  initialAttendeesByEvent,
  initialNeedsReconnect,
  serverLoaded,
  initialRangeStart,
  initialRangeEnd,
}: CalendarViewProps) {
  const todayKey = useMemo(
    () => formatLocalDateKey(new Date(), DISPLAY_TIMEZONE),
    []
  );

  const [viewMode, setViewMode] = useState<CalendarViewMode>('month');
  const [anchorDateKey, setAnchorDateKey] = useState<string>(todayKey);
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [activeFilter, setActiveFilter] = useState<string>('all');

  const [sources, setSources] = useState<CalendarSourceRow[]>(initialSources);
  const [events, setEvents] = useState<CalendarEventRow[]>(initialEvents);
  const [attendeesByEvent, setAttendeesByEvent] = useState<
    Record<string, EventAttendeeRow[]>
  >(initialAttendeesByEvent);

  const [isOnline, setIsOnline] = useState(true);
  const [networkChecked, setNetworkChecked] = useState(false);
  const [loadedFromCache, setLoadedFromCache] = useState(false);
  const [needsReconnect, setNeedsReconnect] = useState(initialNeedsReconnect);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [selectedOccurrence, setSelectedOccurrence] =
    useState<CalendarOccurrence | null>(null);
  const [modalDefaultDate, setModalDefaultDate] = useState<string>(todayKey);

  const sourcesById = useMemo(
    () => new Map(sources.map((s) => [s.id, s])),
    [sources]
  );

  // Idle-preload EventModal so tapping an event or New Event opens instantly
  useEffect(() => {
    return scheduleIdlePreload(() => {
      void import('@/components/calendar/event-modal');
    }, 2200);
  }, []);

  // Track online/offline status & IndexedDB cache persistence/fallback
  useEffect(() => {
    const updateOnline = () => {
      setIsOnline(typeof navigator === 'undefined' ? true : navigator.onLine);
      setNetworkChecked(true);
    };
    updateOnline();
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);
    return () => {
      window.removeEventListener('online', updateOnline);
      window.removeEventListener('offline', updateOnline);
    };
  }, []);

  useEffect(() => {
    if (!networkChecked) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    if (serverLoaded && isOnline) {
      writeCache('calendar_events', events).catch(() => {});
      setLoadedFromCache(false);
    }
  }, [events, serverLoaded, isOnline, networkChecked]);

  useEffect(() => {
    const offlineNow =
      typeof navigator !== 'undefined' && !navigator.onLine;
    if (serverLoaded && isOnline && !offlineNow) return;
    let active = true;
    readCache<CalendarEventRow>('calendar_events')
      .then((cached) => {
        if (!active) return;
        if (cached.length > 0 && events.length === 0) {
          setEvents(cached);
          setLoadedFromCache(true);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [serverLoaded, isOnline, events.length]);

  const refreshTimerRef = useRef<number | null>(null);
  const refreshInFlightRef = useRef(false);
  const refreshPendingRef = useRef(false);
  const loadedRangeRef = useRef<{ startMs: number; endMs: number } | null>(
    initialRangeStart && initialRangeEnd
      ? {
          startMs: Date.parse(initialRangeStart),
          endMs: Date.parse(initialRangeEnd),
        }
      : null
  );
  const fetchingRangeRef = useRef(false);
  const [briefLoading, setBriefLoading] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);
  const [dailyBrief, setDailyBrief] = useState<{
    headline: string;
    bullets: string[];
  } | null>(null);

  async function handleLoadDailyBrief() {
    setBriefLoading(true);
    setBriefError(null);
    try {
      const res = await fetch('/api/ai/daily-brief');
      const data = (await res.json().catch(() => null)) as {
        headline?: string;
        bullets?: string[];
        error?: string;
      } | null;
      if (!res.ok || !data?.headline) {
        setBriefError(data?.error || 'Could not load Daily Brief.');
        return;
      }
      setDailyBrief({
        headline: data.headline,
        bullets: Array.isArray(data.bullets) ? data.bullets : [],
      });
    } catch {
      setBriefError('Network error loading Daily Brief.');
    } finally {
      setBriefLoading(false);
    }
  }

  const refreshFromServer = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    if (refreshInFlightRef.current) {
      refreshPendingRef.current = true;
      return;
    }
    refreshInFlightRef.current = true;
    try {
      const currentRange = loadedRangeRef.current;
      const qs =
        currentRange &&
        Number.isFinite(currentRange.startMs) &&
        Number.isFinite(currentRange.endMs)
          ? `?start=${encodeURIComponent(new Date(currentRange.startMs).toISOString())}&end=${encodeURIComponent(new Date(currentRange.endMs).toISOString())}`
          : '';
      const res = await fetch(`/api/calendar/events${qs}`);
      if (!res.ok) return;
      const data = (await res.json()) as {
        sources?: CalendarSourceRow[];
        events?: CalendarEventRow[];
        attendeesByEvent?: Record<string, EventAttendeeRow[]>;
      };
      if (Array.isArray(data.sources)) setSources(data.sources);
      if (Array.isArray(data.events)) setEvents(data.events);
      if (data.attendeesByEvent) setAttendeesByEvent(data.attendeesByEvent);
    } catch {
      // Keep current cached view if refresh fails.
    } finally {
      refreshInFlightRef.current = false;
      if (refreshPendingRef.current) {
        refreshPendingRef.current = false;
        void refreshFromServer();
      }
    }
  }, []);

  const scheduleRealtimeRefresh = useCallback(() => {
    if (refreshTimerRef.current !== null) {
      window.clearTimeout(refreshTimerRef.current);
    }
    refreshTimerRef.current = window.setTimeout(() => {
      refreshTimerRef.current = null;
      void refreshFromServer();
    }, 450);
  }, [refreshFromServer]);

  // Realtime updates for events & RSVPs (debounced to prevent sync storms)
  useEffect(() => {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel('mabs-calendar-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'calendar_events' },
        () => {
          scheduleRealtimeRefresh();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'event_attendees' },
        () => {
          scheduleRealtimeRefresh();
        }
      )
      .subscribe();

    return () => {
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
      void supabase.removeChannel(channel);
    };
  }, [scheduleRealtimeRefresh]);

  const filterPills = useMemo(() => {
    const pills: Array<{ id: string; label: string; color?: string }> = [
      { id: 'all', label: 'All' },
      { id: 'shared', label: 'Shared', color: '#F2A7B5' },
    ];
    for (const profile of profiles) {
      const label = profile.display_name?.trim() || 'Partner';
      pills.push({
        id: `person:${profile.id}`,
        label,
        color: profile.id === currentUserId ? '#5F8575' : '#A8B44A',
      });
    }
    pills.push({ id: 'native', label: "Mab's Place", color: '#8E7FA8' });
    return pills;
  }, [profiles, currentUserId]);

  const filteredEvents = useMemo(() => {
    return events.filter((evt) => {
      if (evt.cancelled && !evt.recurrence_id) return false;
      const source = evt.source_id ? sourcesById.get(evt.source_id) : null;
      if (source && !source.is_enabled) return false;
      if (activeFilter === 'all') return true;
      if (activeFilter === 'native') return evt.source_id === null;
      if (activeFilter === 'shared') {
        return Boolean(source?.is_shared);
      }
      if (activeFilter.startsWith('person:')) {
        const personId = activeFilter.slice('person:'.length);
        return Boolean(
          source &&
            source.owner_id === personId &&
            source.is_enabled &&
            !source.is_shared
        );
      }
      return true;
    });
  }, [events, sourcesById, activeFilter]);

  const visibleDateRange = useMemo(() => {
    if (viewMode === 'month') {
      const keys = buildMonthGridKeys(anchorDateKey);
      return { startKey: keys[0], endKey: keys[keys.length - 1], keys };
    }
    if (viewMode === 'week') {
      const keys = buildWeekKeys(anchorDateKey);
      return { startKey: keys[0], endKey: keys[keys.length - 1], keys };
    }
    if (viewMode === 'day') {
      return { startKey: anchorDateKey, endKey: anchorDateKey, keys: [anchorDateKey] };
    }
    const keys = Array.from({ length: 30 }, (_, i) =>
      addDaysToDateKey(anchorDateKey, i)
    );
    return { startKey: keys[0], endKey: keys[keys.length - 1], keys };
  }, [viewMode, anchorDateKey]);

  // Expand loaded calendar window automatically when navigating outside the SSR window
  useEffect(() => {
    const loaded = loadedRangeRef.current;
    if (!loaded || !Number.isFinite(loaded.startMs) || !Number.isFinite(loaded.endMs)) {
      return;
    }
    if (!isOnline || fetchingRangeRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const visStartMs = Date.parse(`${visibleDateRange.startKey}T00:00:00.000Z`);
    const visEndMs = Date.parse(`${visibleDateRange.endKey}T23:59:59.999Z`);
    if (visStartMs >= loaded.startMs && visEndMs <= loaded.endMs) return;

    const padMs = 60 * 86_400_000;
    const reqStartMs = Math.min(visStartMs - padMs, loaded.startMs);
    const reqEndMs = Math.max(visEndMs + padMs, loaded.endMs);
    fetchingRangeRef.current = true;

    fetch(
      `/api/calendar/events?start=${encodeURIComponent(new Date(reqStartMs).toISOString())}&end=${encodeURIComponent(new Date(reqEndMs).toISOString())}`
    )
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json().catch(() => null)) as {
          sources?: CalendarSourceRow[];
          events?: CalendarEventRow[];
          attendeesByEvent?: Record<string, EventAttendeeRow[]>;
        } | null;
        if (!data) return;
        if (Array.isArray(data.sources)) setSources(data.sources);
        if (Array.isArray(data.events)) {
          const incomingEvents = data.events;
          setEvents((prev) => {
            const byId = new Map(prev.map((e) => [e.id, e]));
            for (const ev of incomingEvents) {
              byId.set(ev.id, ev);
            }
            return Array.from(byId.values()).sort((a, b) =>
              a.start_at.localeCompare(b.start_at)
            );
          });
        }
        if (data.attendeesByEvent) {
          setAttendeesByEvent((prev) => ({
            ...prev,
            ...data.attendeesByEvent,
          }));
        }
        loadedRangeRef.current = { startMs: reqStartMs, endMs: reqEndMs };
      })
      .catch(() => {
        // Keep current loaded events if range expansion fails.
      })
      .finally(() => {
        fetchingRangeRef.current = false;
      });
  }, [visibleDateRange.startKey, visibleDateRange.endKey, isOnline]);

  const expandedOccurrences = useMemo(() => {
    // Pad UTC window by ±1 day so evening events in US timezones don't vanish
    const paddedStartKey = addDaysToDateKey(visibleDateRange.startKey, -1);
    const paddedEndKey = addDaysToDateKey(visibleDateRange.endKey, 1);
    const windowStart = new Date(`${paddedStartKey}T00:00:00.000Z`);
    const windowEnd = new Date(`${paddedEndKey}T23:59:59.999Z`);
    const active = filteredEvents.filter((evt) => !evt.cancelled);
    const overrideCandidates = events.filter((candidate) =>
      Boolean(candidate.recurrence_id)
    );
    const emptyOverrides = new Set<string>();

    return active
      .flatMap((event) =>
        expandRecurrence(
          event,
          windowStart,
          windowEnd,
          event.rrule
            ? buildOverrideIds(event, overrideCandidates)
            : emptyOverrides
        )
      )
      .sort((a, b) => {
        if (a.event.all_day && !b.event.all_day) return -1;
        if (!a.event.all_day && b.event.all_day) return 1;
        return Date.parse(a.start_at) - Date.parse(b.start_at);
      });
  }, [filteredEvents, events, visibleDateRange]);

  const occurrencesByDateKey = useMemo(() => {
    const map = new Map<string, CalendarOccurrence[]>();
    for (const dateKey of visibleDateRange.keys) {
      map.set(dateKey, []);
    }
    const minKey = visibleDateRange.startKey;
    const maxKey = visibleDateRange.endKey;
    for (const occ of expandedOccurrences) {
      const { startKey, endKey } = getOccurrenceDateSpan(occ);
      const clampedStart = startKey < minKey ? minKey : startKey;
      const clampedEnd = endKey > maxKey ? maxKey : endKey;
      if (clampedStart > clampedEnd) continue;
      let cursor = clampedStart;
      let guard = 0;
      while (cursor <= clampedEnd && guard < 62) {
        const bucket = map.get(cursor);
        if (bucket) bucket.push(occ);
        if (cursor === clampedEnd) break;
        cursor = addDaysToDateKey(cursor, 1);
        guard += 1;
      }
    }
    return map;
  }, [visibleDateRange.keys, visibleDateRange.startKey, visibleDateRange.endKey, expandedOccurrences]);

  function shiftRange(direction: -1 | 1) {
    const anchor = parseDateKeyToUtcDate(anchorDateKey);
    let nextKey: string;
    if (viewMode === 'month') {
      anchor.setUTCDate(1);
      anchor.setUTCMonth(anchor.getUTCMonth() + direction);
      nextKey = formatUtcDateKey(anchor);
    } else if (viewMode === 'week') {
      nextKey = addDaysToDateKey(anchorDateKey, direction * 7);
    } else if (viewMode === 'day') {
      nextKey = addDaysToDateKey(anchorDateKey, direction);
    } else {
      nextKey = addDaysToDateKey(anchorDateKey, direction * 30);
    }
    setAnchorDateKey(nextKey);
    setSelectedDateKey(nextKey);
  }

  async function handleGoogleSync() {
    if (!isOnline) {
      setSyncNotice('Offline — showing cached events.');
      return;
    }
    setIsSyncing(true);
    setSyncNotice(null);
    try {
      const res = await fetch('/api/calendar/sync', { method: 'POST' });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        code?: string;
        needs_reconnect?: boolean;
        upserted_events?: number;
        error?: string;
        message?: string;
      } | null;

      if (data?.code === 'NEEDS_RECONNECT' || data?.needs_reconnect) {
        setNeedsReconnect(true);
        setSyncNotice(
          data.message ||
            'Reconnect Google Calendar to resume syncing. Your cached events are safe.'
        );
        return;
      }

      if (!res.ok || !data?.ok) {
        setSyncNotice(data?.error || 'Could not sync Google Calendar right now.');
        return;
      }

      setNeedsReconnect(false);
      setSyncNotice(
        `Synced ${data.upserted_events ?? 0} Google Calendar ${
          data.upserted_events === 1 ? 'event' : 'events'
        }.`
      );
      await refreshFromServer();
    } catch {
      setSyncNotice('Sync paused — check your connection.');
    } finally {
      setIsSyncing(false);
    }
  }

  async function handleReconnectGoogle() {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      window.location.href = '/login';
      return;
    }
    try {
      await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=/calendar`,
          scopes: 'https://www.googleapis.com/auth/calendar',
          queryParams: {
            access_type: 'offline',
            prompt: 'consent',
          },
        },
      });
    } catch {
      window.location.href = '/login';
    }
  }

  function openNewEvent(dateKey: string) {
    setSelectedOccurrence(null);
    setModalDefaultDate(dateKey);
    setModalOpen(true);
  }

  function openExistingOccurrence(occ: CalendarOccurrence) {
    setSelectedOccurrence(occ);
    setModalDefaultDate(
      occ.all_day_start_date ??
        formatLocalDateKey(new Date(occ.start_at), occ.event.timezone || DISPLAY_TIMEZONE)
    );
    setModalOpen(true);
  }

  async function handleSaveEvent(payload: EventModalSavePayload) {
    if (!isOnline) {
      throw new Error('Reconnect to the internet to save calendar changes.');
    }
    const isEdit = Boolean(payload.id);
    const res = await fetch('/api/calendar/events', {
      method: isEdit ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => null)) as {
      error?: string;
      google_sync?: { ok?: boolean; code?: string } | null;
    } | null;

    if (!res.ok) {
      throw new Error(data?.error || 'Could not save event.');
    }
    if (data?.google_sync?.ok === false) {
      if (data.google_sync.code === 'NEEDS_RECONNECT') {
        setNeedsReconnect(true);
        setSyncNotice(
          "Saved in Mab's Place, but Google Calendar needs to be reconnected."
        );
      } else {
        setSyncNotice(
          "Saved in Mab's Place, but syncing to Google Calendar failed. Tap Sync to retry."
        );
      }
    }
    await refreshFromServer();
  }

  async function handleDeleteEvent(params: {
    id: string;
    edit_scope: 'single' | 'series';
    occurrence_start: string | null;
  }) {
    if (!isOnline) {
      throw new Error('Reconnect to the internet to delete events.');
    }
    const qs = new URLSearchParams({
      id: params.id,
      edit_scope: params.edit_scope,
    });
    if (params.occurrence_start) {
      qs.set('occurrence_start', params.occurrence_start);
    }
    const res = await fetch(`/api/calendar/events?${qs.toString()}`, {
      method: 'DELETE',
    });
    const data = (await res.json().catch(() => null)) as {
      error?: string;
      google_sync?: { ok?: boolean; code?: string } | null;
    } | null;
    if (!res.ok) {
      throw new Error(data?.error || 'Could not delete event.');
    }
    if (data?.google_sync?.ok === false) {
      if (data.google_sync.code === 'NEEDS_RECONNECT') {
        setNeedsReconnect(true);
        setSyncNotice(
          "Removed from Mab's Place, but Google Calendar needs to be reconnected."
        );
      } else {
        setSyncNotice(
          "Removed from Mab's Place, but deleting from Google Calendar failed."
        );
      }
    }
    await refreshFromServer();
  }

  async function handleRsvp(eventId: string, status: RsvpStatus) {
    if (!isOnline) {
      throw new Error('Reconnect to the internet to update your RSVP.');
    }
    const res = await fetch('/api/calendar/rsvp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event_id: eventId, status }),
    });
    const data = (await res.json().catch(() => null)) as {
      error?: string;
      google_sync?: { ok?: boolean; code?: string } | null;
    } | null;
    if (!res.ok) {
      throw new Error(data?.error || 'Could not update RSVP.');
    }
    if (data?.google_sync?.ok === false) {
      if (data.google_sync.code === 'NEEDS_RECONNECT') {
        setNeedsReconnect(true);
        setSyncNotice(
          'RSVP saved here, but Google Calendar needs to be reconnected.'
        );
      } else {
        setSyncNotice(
          'RSVP saved here, but syncing RSVP to Google Calendar failed.'
        );
      }
    }
    await refreshFromServer();
  }

  function getEventColor(event: CalendarEventRow): string {
    if (event.color) return event.color;
    const source = event.source_id ? sourcesById.get(event.source_id) : null;
    return source?.color || '#5F8575';
  }

  function getOwnRsvp(eventId: string): RsvpStatus | null {
    const list = attendeesByEvent[eventId];
    if (!list) return null;
    const mine = list.find(
      (a) => normalizeEmail(a.email) === normalizeEmail(currentUserEmail)
    );
    return mine?.rsvp_status ?? null;
  }

  const selectedSource = selectedOccurrence?.event.source_id
    ? sourcesById.get(selectedOccurrence.event.source_id) ?? null
    : null;
  const selectedReadOnly = !canWriteCalendarSource(selectedSource, currentUserId);
  const currentMonthIndex = parseDateKeyToUtcDate(anchorDateKey).getUTCMonth();

  return (
    <div className="space-y-4">
      {/* Header Controls */}
      <div className="vine-box flex flex-col gap-3 rounded-3xl bg-surface p-3.5 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">
            {formatHeadingLabel(anchorDateKey, viewMode)}
          </h1>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => shiftRange(-1)}
              aria-label="Previous"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border-subtle bg-canvas text-ink hover:bg-surface-muted"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                setAnchorDateKey(todayKey);
                setSelectedDateKey(todayKey);
              }}
              className="min-h-11 rounded-full border border-border-subtle bg-canvas px-3.5 py-1 text-xs font-semibold text-ink hover:bg-surface-muted"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => shiftRange(1)}
              aria-label="Next"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border-subtle bg-canvas text-ink hover:bg-surface-muted"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Calendar view mode"
            onKeyDown={(event) => {
              const modes = ['month', 'week', 'day', 'agenda'] as const;
              const currentIdx = modes.indexOf(viewMode);
              let nextIdx = -1;
              if (event.key === 'ArrowRight') nextIdx = (currentIdx + 1) % modes.length;
              else if (event.key === 'ArrowLeft') nextIdx = (currentIdx - 1 + modes.length) % modes.length;
              else if (event.key === 'Home') nextIdx = 0;
              else if (event.key === 'End') nextIdx = modes.length - 1;
              if (nextIdx >= 0) {
                event.preventDefault();
                setViewMode(modes[nextIdx]);
                const btns = event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]');
                btns[nextIdx]?.focus();
              }
            }}
            className="inline-flex rounded-full border border-border-subtle bg-canvas p-0.5"
          >
            {(['month', 'week', 'day', 'agenda'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                role="tab"
                aria-selected={viewMode === mode}
                tabIndex={viewMode === mode ? 0 : -1}
                onClick={() => setViewMode(mode)}
                className={`min-h-11 rounded-full px-3 py-1.5 text-xs font-semibold capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                  viewMode === mode
                    ? 'bg-sage-soft text-sage-ink'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void handleLoadDailyBrief()}
            disabled={briefLoading}
            className="inline-flex items-center gap-1.5 rounded-full border border-sage/35 bg-sage-soft/70 px-3 py-1.5 text-xs font-semibold text-sage-ink hover:bg-sage-soft disabled:opacity-60"
          >
            {briefLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Daily Brief</span>
          </button>

          <button
            type="button"
            onClick={handleGoogleSync}
            disabled={isSyncing}
            className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-canvas px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Sync</span>
          </button>

          <button
            type="button"
            onClick={() =>
              openNewEvent(viewMode === 'month' ? selectedDateKey : anchorDateKey)
            }
            className="inline-flex items-center gap-1.5 rounded-full bg-sage-ink px-4 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90 dark:bg-sage dark:text-canvas"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>New Event</span>
          </button>
        </div>
      </div>

      {/* Reconnect Banner */}
      {(briefError || dailyBrief) && (
        <div
          role={briefError ? 'alert' : 'status'}
          className="vine-box-sm flex flex-col gap-2 rounded-2xl bg-surface p-3.5 text-xs shadow-xs"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="font-bold text-ink">
                {briefError ? briefError : dailyBrief?.headline}
              </p>
              {!briefError && dailyBrief && dailyBrief.bullets.length > 0 && (
                <ul className="mt-1.5 ml-4 list-disc space-y-1 text-ink-muted">
                  {dailyBrief.bullets.map((bullet, idx) => (
                    <li key={idx}>{bullet}</li>
                  ))}
                </ul>
              )}
            </div>
            <button
              type="button"
              aria-label="Dismiss daily brief"
              onClick={() => {
                setDailyBrief(null);
                setBriefError(null);
              }}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-canvas text-ink-muted hover:text-ink"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
      {needsReconnect && (
        <div
          role="alert"
          className="flex flex-col gap-2 rounded-2xl border border-blush bg-blush-soft px-4 py-3 text-sm text-ink sm:flex-row sm:items-center sm:justify-between"
        >
          <span>
            Google Calendar needs to be reconnected to sync updates. Your cached
            events are safe and visible.
          </span>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleReconnectGoogle}
              className="rounded-full bg-surface px-3.5 py-1.5 text-xs font-semibold text-ink shadow-xs hover:bg-surface-muted"
            >
              Reconnect Google
            </button>
            <Link
              href="/settings"
              className="text-xs font-semibold text-ink underline"
            >
              Settings
            </Link>
          </div>
        </div>
      )}

      {/* Sync / Cache Notice */}
      {syncNotice && !needsReconnect && (
        <div
          role="status"
          className="flex items-center justify-between rounded-2xl border border-sage/30 bg-sage-soft px-4 py-2 text-xs font-medium text-sage-ink"
        >
          <span>{syncNotice}</span>
          <button
            type="button"
            onClick={() => setSyncNotice(null)}
            className="font-bold hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {loadedFromCache && !isOnline && (
        <div className="flex items-center gap-2 rounded-2xl border border-border-subtle bg-surface-muted px-4 py-2 text-xs font-medium text-ink">
          <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Showing saved offline calendar events.</span>
        </div>
      )}

      {/* Source Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        {filterPills.map((pill) => {
          const active = activeFilter === pill.id;
          return (
            <button
              key={pill.id}
              type="button"
              onClick={() => setActiveFilter(pill.id)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                active
                  ? 'border-sage bg-sage-soft text-sage-ink'
                  : 'border-border-subtle bg-surface text-ink-muted hover:bg-surface-muted hover:text-ink'
              }`}
            >
              {pill.color && (
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: pill.color }}
                  aria-hidden="true"
                />
              )}
              <span>{pill.label}</span>
            </button>
          );
        })}
      </div>

      {/* Offline empty state */}
      {!isOnline && events.length === 0 && (
        <div className="vine-box flex flex-col items-center rounded-3xl bg-surface px-5 py-10 text-center sm:px-6 sm:py-12">
          <MabelIllustration mood="offline" size={110} />
          <p className="mt-3 text-base font-bold text-ink">
            Waiting for connection
          </p>
          <p className="mt-1 max-w-sm text-sm text-ink-muted">
            Mabel will load your shared calendar as soon as you&apos;re back online.
          </p>
        </div>
      )}

      {/* MONTH VIEW */}
      {viewMode === 'month' && (isOnline || events.length > 0) && (
        <>
          {/* Mobile dot-indicator month grid */}
          <div className="vine-box overflow-hidden rounded-3xl bg-surface shadow-xs sm:hidden">
            <div className="grid grid-cols-7 border-b border-border-subtle bg-canvas text-center text-[11px] font-bold uppercase tracking-wide text-ink-muted">
              {DAY_LABELS.map((day) => (
                <div key={day} className="min-w-0 py-2">
                  {day.slice(0, 1)}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 divide-x divide-y divide-border-subtle">
              {visibleDateRange.keys.map((dateKey) => {
                const dayDate = parseDateKeyToUtcDate(dateKey);
                const inCurrentMonth = dayDate.getUTCMonth() === currentMonthIndex;
                const isToday = dateKey === todayKey;
                const isSelected = dateKey === selectedDateKey;
                const dayOccs = occurrencesByDateKey.get(dateKey) ?? [];
                const dotOccs = dayOccs.slice(0, 3);
                const hasOverflow = dayOccs.length > 3;

                return (
                  <button
                    key={dateKey}
                    type="button"
                    onClick={() => setSelectedDateKey(dateKey)}
                    aria-pressed={isSelected}
                    aria-label={`${formatDateHeading(dateKey)}, ${dayOccs.length} ${dayOccs.length === 1 ? 'event' : 'events'}`}
                    className={`flex min-h-[54px] min-w-0 overflow-hidden flex-col items-center justify-start gap-1 p-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sage ${
                      isSelected
                        ? 'bg-sage-soft/55 ring-2 ring-inset ring-sage'
                        : inCurrentMonth
                          ? 'bg-surface'
                          : 'bg-canvas/45 text-ink-muted'
                    }`}
                  >
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                        isToday
                          ? 'bg-sage-ink text-white dark:bg-sage dark:text-canvas'
                          : inCurrentMonth
                            ? 'text-ink'
                            : 'text-ink-muted'
                      }`}
                    >
                      {dayDate.getUTCDate()}
                    </span>
                    <span className="flex min-h-[8px] items-center justify-center gap-0.5">
                      {dotOccs.map((occ) => (
                        <span
                          key={occ.occurrence_key}
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: getEventColor(occ.event) }}
                          aria-hidden="true"
                        />
                      ))}
                      {hasOverflow && (
                        <span
                          className="text-[8px] font-bold leading-none text-ink-muted"
                          aria-hidden="true"
                        >
                          +
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mobile Selected Day Agenda */}
          <section
            aria-label={`Agenda for ${formatDateHeading(selectedDateKey)}`}
            className="vine-box rounded-3xl bg-surface p-4 shadow-xs sm:hidden"
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="truncate text-sm font-bold text-ink">
                  {selectedDateKey === todayKey
                    ? `Today · ${formatDateHeading(selectedDateKey)}`
                    : formatDateHeading(selectedDateKey)}
                </h2>
                <p className="text-[11px] text-ink-muted">Selected Day Agenda</p>
              </div>
              <button
                type="button"
                onClick={() => openNewEvent(selectedDateKey)}
                className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full bg-sage-ink px-3 text-xs font-semibold text-white dark:bg-sage dark:text-canvas"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                New event
              </button>
            </div>

            {(occurrencesByDateKey.get(selectedDateKey) ?? []).length === 0 ? (
              <p className="rounded-2xl border border-dashed border-border-subtle bg-canvas/70 px-3 py-5 text-center text-xs text-ink-muted">
                No events scheduled for this day.
              </p>
            ) : (
              <ul className="space-y-2">
                {(occurrencesByDateKey.get(selectedDateKey) ?? []).map((occ) => {
                  const source = occ.event.source_id
                    ? sourcesById.get(occ.event.source_id) ?? null
                    : null;
                  const readOnly = !canWriteCalendarSource(source, currentUserId);
                  const ownRsvp = getOwnRsvp(occ.event.id);
                  const color = getEventColor(occ.event);

                  return (
                    <li key={occ.occurrence_key}>
                      <button
                        type="button"
                        onClick={() => openExistingOccurrence(occ)}
                        className="flex w-full items-center justify-between gap-2.5 rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-left transition hover:bg-surface-muted"
                        style={{ borderLeft: `4px solid ${color}` }}
                      >
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 truncate text-sm font-bold text-ink">
                            {readOnly && (
                              <Lock className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
                            )}
                            <span className="truncate">{occ.event.title}</span>
                          </p>
                          <p className="text-xs text-ink-muted">
                            {formatTimeRange(occ)}
                            {source ? ` · ${source.name}` : " · Mab's Place"}
                          </p>
                        </div>
                        {ownRsvp && (
                          <span className="shrink-0 rounded-full bg-sage-soft px-2 py-0.5 text-[10px] font-semibold text-sage-ink">
                            {formatRsvpLabel(ownRsvp)}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Tablet / Desktop full pill Month Grid */}
          <div className="vine-box hidden overflow-hidden rounded-3xl bg-surface shadow-xs sm:block">
            <div className="grid grid-cols-7 border-b border-border-subtle bg-canvas text-center text-[11px] font-bold uppercase tracking-wide text-ink-muted">
              {DAY_LABELS.map((day) => (
                <div key={day} className="min-w-0 py-2">
                  {day}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 divide-x divide-y divide-border-subtle">
              {visibleDateRange.keys.map((dateKey) => {
                const dayDate = parseDateKeyToUtcDate(dateKey);
                const inCurrentMonth = dayDate.getUTCMonth() === currentMonthIndex;
                const isToday = dateKey === todayKey;
                const dayOccs = occurrencesByDateKey.get(dateKey) ?? [];
                const shown = dayOccs.slice(0, 3);
                const overflow = dayOccs.length - shown.length;

                return (
                  <div
                    key={dateKey}
                    className={`group min-w-0 overflow-hidden min-h-[108px] p-2 transition-colors hover:bg-canvas/70 ${
                      inCurrentMonth ? 'bg-surface' : 'bg-canvas/45 text-ink-muted'
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => openNewEvent(dateKey)}
                        aria-label={`Add event on ${formatDateHeading(dateKey)}`}
                        className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold transition-colors hover:ring-1 hover:ring-sage ${
                          isToday
                            ? 'bg-sage-ink text-white dark:bg-sage dark:text-canvas'
                            : inCurrentMonth
                              ? 'text-ink'
                              : 'text-ink-muted'
                        }`}
                      >
                        {dayDate.getUTCDate()}
                      </button>
                      <button
                        type="button"
                        onClick={() => openNewEvent(dateKey)}
                        aria-label={`New event on ${formatDateHeading(dateKey)}`}
                        className="hidden h-5 w-5 items-center justify-center rounded-full text-ink-muted opacity-0 transition-opacity hover:bg-surface-muted hover:text-ink focus-visible:opacity-100 group-hover:opacity-100 sm:inline-flex"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="space-y-1">
                      {shown.map((occ) => {
                        const source = occ.event.source_id
                          ? sourcesById.get(occ.event.source_id) ?? null
                          : null;
                        const isReadOnly = !canWriteCalendarSource(
                          source,
                          currentUserId
                        );
                        const color = getEventColor(occ.event);

                        return (
                          <button
                            key={occ.occurrence_key}
                            type="button"
                            onClick={() => openExistingOccurrence(occ)}
                            className="flex w-full min-w-0 items-center gap-1 overflow-hidden rounded-md px-1.5 py-0.5 text-left text-[11px] font-semibold text-ink transition-opacity hover:opacity-85"
                            style={{
                              backgroundColor: `${color}28`,
                              borderLeft: `3px solid ${color}`,
                            }}
                          >
                            {isReadOnly && (
                              <Lock className="h-2.5 w-2.5 shrink-0 opacity-70" aria-hidden="true" />
                            )}
                            <span className="min-w-0 truncate">{occ.event.title}</span>
                          </button>
                        );
                      })}
                      {overflow > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setAnchorDateKey(dateKey);
                            setSelectedDateKey(dateKey);
                            setViewMode('day');
                          }}
                          className="rounded px-1 text-left text-[10px] font-semibold text-sage-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                        >
                          +{overflow} more
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* WEEK VIEW */}
      {viewMode === 'week' && (isOnline || events.length > 0) && (
        <div className="grid gap-3 md:grid-cols-7">
          {visibleDateRange.keys.map((dateKey) => {
            const isToday = dateKey === todayKey;
            const dayOccs = occurrencesByDateKey.get(dateKey) ?? [];
            return (
              <div
                key={dateKey}
                className={`vine-box-sm flex flex-col rounded-2xl p-2.5 sm:p-3 ${
                  isToday
                    ? 'bg-sage-soft/25'
                    : 'bg-surface'
                }`}
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-bold text-ink">
                    {formatDateHeading(dateKey)}
                  </span>
                  <button
                    type="button"
                    onClick={() => openNewEvent(dateKey)}
                    aria-label={`Add event on ${formatDateHeading(dateKey)}`}
                    className="inline-flex h-6 w-6 items-center justify-center rounded-full text-ink-muted hover:bg-surface-muted hover:text-ink"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                {dayOccs.length === 0 ? (
                  <p className="text-[11px] text-ink-muted">Free day</p>
                ) : (
                  <div className="space-y-1.5">
                    {dayOccs.map((occ) => {
                      const color = getEventColor(occ.event);
                      return (
                        <button
                          key={occ.occurrence_key}
                          type="button"
                          onClick={() => openExistingOccurrence(occ)}
                          className="w-full rounded-xl p-2 text-left transition-opacity hover:opacity-85"
                          style={{
                            backgroundColor: `${color}22`,
                            borderLeft: `3px solid ${color}`,
                          }}
                        >
                          <p className="truncate text-xs font-bold text-ink">
                            {occ.event.title}
                          </p>
                          <p className="text-[10px] text-ink-muted">
                            {formatTimeRange(occ)}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* DAY VIEW */}
      {viewMode === 'day' && (isOnline || events.length > 0) && (
        <div className="vine-box rounded-3xl bg-surface p-4 shadow-xs sm:p-5">
          {(occurrencesByDateKey.get(anchorDateKey) ?? []).length === 0 ? (
            <div className="flex flex-col items-center py-8 text-center">
              <MabelIllustration mood="sleepy" size={110} />
              <p className="mt-3 text-base font-bold text-ink">
                {anchorDateKey === todayKey
                  ? 'Nothing scheduled today'
                  : 'Nothing scheduled for this day'}
              </p>
              <p className="mt-1 text-sm text-ink-muted">
                No events scheduled for this day.
              </p>
              <button
                type="button"
                onClick={() => openNewEvent(anchorDateKey)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-sage-ink px-4 py-2 text-xs font-semibold text-white dark:bg-sage dark:text-canvas"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add event
              </button>
            </div>
          ) : (
            <ul className="space-y-2.5">
              {(occurrencesByDateKey.get(anchorDateKey) ?? []).map((occ) => {
                const source = occ.event.source_id
                  ? sourcesById.get(occ.event.source_id) ?? null
                  : null;
                const readOnly = !canWriteCalendarSource(source, currentUserId);
                const ownRsvp = getOwnRsvp(occ.event.id);
                const color = getEventColor(occ.event);

                return (
                  <li key={occ.occurrence_key}>
                    <button
                      type="button"
                      onClick={() => openExistingOccurrence(occ)}
                      className="flex w-full flex-col gap-1.5 rounded-2xl border border-border-subtle bg-canvas p-4 text-left transition-colors hover:bg-surface-muted sm:flex-row sm:items-center sm:justify-between"
                      style={{ borderLeft: `4px solid ${color}` }}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-ink">
                            {occ.event.title}
                          </span>
                          {occ.event.rrule && (
                            <Repeat
                              className="h-3.5 w-3.5 text-ink-muted"
                              aria-label="Recurring event"
                            />
                          )}
                          {readOnly && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
                              <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                              View-only
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-ink-muted">
                          {formatTimeRange(occ)}
                          {source ? ` · ${source.name}` : " · Mab's Place"}
                        </p>
                        {occ.event.location && (
                          <p className="inline-flex items-center gap-1 text-xs text-ink-muted">
                            <MapPin className="h-3 w-3" aria-hidden="true" />
                            <span>{occ.event.location}</span>
                          </p>
                        )}
                      </div>
                      {ownRsvp && (
                        <span className="shrink-0 self-start rounded-full bg-sage-soft px-2.5 py-1 text-[11px] font-semibold text-sage-ink sm:self-center">
                          {formatRsvpLabel(ownRsvp)}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* AGENDA VIEW */}
      {viewMode === 'agenda' && (isOnline || events.length > 0) && (
        <div className="space-y-3">
          {expandedOccurrences.length === 0 ? (
            <div className="vine-box flex flex-col items-center rounded-3xl bg-surface px-5 py-10 text-center sm:px-6 sm:py-12">
              <MabelIllustration mood="loaf" size={110} />
              <p className="mt-3 text-base font-bold text-ink">
                No upcoming events in the next 30 days
              </p>
              <p className="mt-1 text-sm text-ink-muted">
                Sync Google Calendar or create a new event to fill in the month.
              </p>
            </div>
          ) : (
            visibleDateRange.keys.map((dateKey) => {
              const dayOccs = occurrencesByDateKey.get(dateKey) ?? [];
              if (dayOccs.length === 0) return null;
              return (
                <section
                  key={dateKey}
                  className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-xs"
                >
                  <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-muted">
                    {dateKey === todayKey
                      ? `Today · ${formatDateHeading(dateKey)}`
                      : formatDateHeading(dateKey)}
                  </h2>
                  <ul className="space-y-2">
                    {dayOccs.map((occ) => {
                      const source = occ.event.source_id
                        ? sourcesById.get(occ.event.source_id) ?? null
                        : null;
                      const readOnly = !canWriteCalendarSource(
                        source,
                        currentUserId
                      );
                      const color = getEventColor(occ.event);

                      return (
                        <li key={occ.occurrence_key}>
                          <button
                            type="button"
                            onClick={() => openExistingOccurrence(occ)}
                            className="flex w-full items-center justify-between gap-3 rounded-xl bg-canvas px-3.5 py-2.5 text-left transition-colors hover:bg-surface-muted"
                            style={{ borderLeft: `4px solid ${color}` }}
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold text-ink">
                                {occ.event.title}
                              </p>
                              <p className="text-xs text-ink-muted">
                                {formatTimeRange(occ)}
                                {source ? ` · ${source.name}` : " · Mab's Place"}
                              </p>
                            </div>
                            {readOnly && (
                              <Lock
                                className="h-4 w-4 shrink-0 text-ink-muted"
                                aria-label="View-only"
                              />
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })
          )}
        </div>
      )}

      <EventModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        currentUserId={currentUserId}
        currentUserEmail={currentUserEmail}
        profiles={profiles}
        sources={sources}
        occurrence={selectedOccurrence}
        attendees={
          selectedOccurrence
            ? attendeesByEvent[selectedOccurrence.event.id] ?? EMPTY_ATTENDEES
            : EMPTY_ATTENDEES
        }
        defaultDateKey={modalDefaultDate}
        readOnly={selectedReadOnly}
        onSave={handleSaveEvent}
        onDelete={handleDeleteEvent}
        onRsvp={handleRsvp}
      />
    </div>
  );
}
