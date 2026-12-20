import { RRule } from 'rrule';
import type { CalendarEventRow, CalendarOccurrence } from '@/lib/types/domain';

export interface WallClockParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number; // 0-23
  minute: number; // 0-59
  second: number; // 0-59
  ms: number; // 0-999
}

const DEFAULT_TIME_ZONE = 'America/New_York';
const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})/;
const DAY_MS = 24 * 60 * 60 * 1000;
const SEARCH_PAD_MS = 26 * 60 * 60 * 1000;
const MAX_OCCURRENCES_PER_EVENT = 500;

const validTimeZoneCache = new Map<string, string>();
const wallClockFormatterCache = new Map<string, Intl.DateTimeFormat>();

function getWallClockFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = wallClockFormatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    wallClockFormatterCache.set(timeZone, formatter);
  }
  return formatter;
}

export function resolveTimeZone(timeZone: string | null | undefined): string {
  const candidate = typeof timeZone === 'string' ? timeZone.trim() : '';
  const cached = validTimeZoneCache.get(candidate);
  if (cached) return cached;

  let resolved = '';
  if (candidate) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: candidate });
      resolved = candidate;
    } catch {
      // Fall through to default timezone.
    }
  }
  if (!resolved) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: DEFAULT_TIME_ZONE });
      resolved = DEFAULT_TIME_ZONE;
    } catch {
      resolved = 'UTC';
    }
  }
  validTimeZoneCache.set(candidate, resolved);
  return resolved;
}

/**
 * Extracts YYYY-MM-DD strictly from the UTC date prefix of an ISO timestamp
 * (or date-only string) so all-day events never shift across timezones.
 */
export function extractUtcDateKey(value: string): string {
  const trimmed = value.trim();
  const prefixMatch = DATE_ONLY_REGEX.exec(trimmed);
  if (prefixMatch) {
    return `${prefixMatch[1]}-${prefixMatch[2]}-${prefixMatch[3]}`;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid date value: ${value}`);
  }
  return formatUtcDateKey(parsed);
}

export function formatUtcDateKey(date: Date): string {
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseDateKeyToUtcDate(dateKey: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!match) {
    throw new Error(`Invalid YYYY-MM-DD date key: ${dateKey}`);
  }
  return new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  );
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const utc = parseDateKeyToUtcDate(dateKey);
  utc.setUTCDate(utc.getUTCDate() + days);
  return formatUtcDateKey(utc);
}

export function getWallClockParts(
  date: Date,
  timeZone: string
): WallClockParts {
  const resolvedTz = resolveTimeZone(timeZone);
  const formatter = getWallClockFormatter(resolvedTz);

  const parts = formatter.formatToParts(date);
  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = Number(part.value);
    }
  }

  const rawHour = map.hour ?? 0;
  return {
    year: map.year ?? date.getUTCFullYear(),
    month: map.month ?? date.getUTCMonth() + 1,
    day: map.day ?? date.getUTCDate(),
    hour: rawHour === 24 ? 0 : rawHour,
    minute: map.minute ?? date.getUTCMinutes(),
    second: map.second ?? date.getUTCSeconds(),
    ms: date.getUTCMilliseconds(),
  };
}

export function formatLocalDateKey(date: Date, timeZone: string): string {
  const parts = getWallClockParts(date, timeZone);
  const y = String(parts.year).padStart(4, '0');
  const m = String(parts.month).padStart(2, '0');
  const d = String(parts.day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getTimeZoneOffsetMs(utcMs: number, timeZone: string): number {
  const parts = getWallClockParts(new Date(utcMs), timeZone);
  const wallAsUtcMs = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
    parts.ms
  );
  return wallAsUtcMs - utcMs;
}

/**
 * Converts a local wall-clock timestamp in `timeZone` back to a real UTC Date
 * using Intl.DateTimeFormat offset probing so DST spring-forward and fall-back
 * transitions preserve the exact local wall-clock hour.
 */
export function zonedWallClockToUtc(
  parts: WallClockParts,
  timeZone: string
): Date {
  const resolvedTz = resolveTimeZone(timeZone);
  const guessMs = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
    parts.ms
  );

  const offset1 = getTimeZoneOffsetMs(guessMs, resolvedTz);
  const candidate1 = guessMs - offset1;
  const offset2 = getTimeZoneOffsetMs(candidate1, resolvedTz);
  const candidate2 = guessMs - offset2;

  return new Date(candidate2);
}

function normalizeUntilForFloatingRule(
  rawRule: string,
  timeZone: string,
  allDay: boolean
): string {
  const stripped = rawRule.trim().replace(/^RRULE:/i, '');
  if (!stripped) return '';

  return stripped
    .split(';')
    .filter(Boolean)
    .map((segment) => {
      const eqIdx = segment.indexOf('=');
      if (eqIdx === -1) return segment;
      const key = segment.slice(0, eqIdx).trim().toUpperCase();
      const val = segment.slice(eqIdx + 1).trim();

      if (key !== 'UNTIL') return `${key}=${val}`;

      if (/^\d{8}$/.test(val)) {
        const y = val.slice(0, 4);
        const m = val.slice(4, 6);
        const d = val.slice(6, 8);
        return `UNTIL=${y}${m}${d}T235959Z`;
      }

      if (/^\d{8}T\d{6}Z$/i.test(val)) {
        if (allDay) {
          return `UNTIL=${val.slice(0, 8)}T235959Z`;
        }
        const y = Number(val.slice(0, 4));
        const m = Number(val.slice(4, 6));
        const d = Number(val.slice(6, 8));
        const hh = Number(val.slice(9, 11));
        const mm = Number(val.slice(11, 13));
        const ss = Number(val.slice(13, 15));
        const realUntil = new Date(Date.UTC(y, m - 1, d, hh, mm, ss));
        const wall = getWallClockParts(realUntil, timeZone);
        const pad = (n: number) => String(n).padStart(2, '0');
        return `UNTIL=${wall.year}${pad(wall.month)}${pad(wall.day)}T${pad(wall.hour)}${pad(wall.minute)}${pad(wall.second)}Z`;
      }

      return `${key}=${val}`;
    })
    .join(';');
}

function overlapsWindow(
  startMs: number,
  endMs: number,
  windowStartMs: number,
  windowEndMs: number
): boolean {
  return endMs >= windowStartMs && startMs <= windowEndMs;
}

function buildAllDayOccurrence(
  event: CalendarEventRow,
  startDateKey: string,
  spanDays: number,
  isRecurringInstance: boolean
): CalendarOccurrence {
  const endDateKey = addDaysToDateKey(startDateKey, spanDays);
  const startIso = `${startDateKey}T00:00:00.000Z`;
  const endIso = `${endDateKey}T23:59:59.999Z`;
  return {
    event,
    occurrence_key: `${event.id}::${startDateKey}`,
    start_at: startIso,
    end_at: endIso,
    is_recurring_instance: isRecurringInstance,
    recurrence_id: isRecurringInstance ? startDateKey : event.recurrence_id,
    all_day_start_date: startDateKey,
    all_day_end_date: endDateKey,
  };
}

function buildTimedOccurrence(
  event: CalendarEventRow,
  occStart: Date,
  durationMs: number,
  isRecurringInstance: boolean
): CalendarOccurrence {
  const startIso = occStart.toISOString();
  const endIso = new Date(occStart.getTime() + durationMs).toISOString();
  return {
    event,
    occurrence_key: `${event.id}::${startIso}`,
    start_at: startIso,
    end_at: endIso,
    is_recurring_instance: isRecurringInstance,
    recurrence_id: isRecurringInstance ? startIso : event.recurrence_id,
    all_day_start_date: null,
    all_day_end_date: null,
  };
}

function collectOccurrencesWithCap(
  rule: RRule,
  searchStart: Date,
  searchEnd: Date
): Date[] {
  const results: Date[] = [];
  rule.between(searchStart, searchEnd, true, (date) => {
    results.push(date);
    return results.length < MAX_OCCURRENCES_PER_EVENT;
  });
  return results;
}

export function expandRecurrence(
  event: CalendarEventRow,
  windowStart: Date,
  windowEnd: Date,
  overriddenRecurrenceIds?: ReadonlySet<string>
): CalendarOccurrence[] {
  if (event.cancelled) return [];

  const windowStartMs = windowStart.getTime();
  const windowEndMs = windowEnd.getTime();
  if (
    Number.isNaN(windowStartMs) ||
    Number.isNaN(windowEndMs) ||
    windowEndMs < windowStartMs
  ) {
    return [];
  }

  // Short-circuit non-recurring events outside the window before timezone work
  if (!event.rrule || !event.rrule.trim() || event.recurrence_id) {
    const rawStartMs = Date.parse(event.start_at);
    const rawEndMs = Date.parse(event.end_at);
    if (
      !Number.isNaN(rawStartMs) &&
      !Number.isNaN(rawEndMs) &&
      !overlapsWindow(rawStartMs, rawEndMs, windowStartMs, windowEndMs)
    ) {
      return [];
    }
  }

  const timeZone = resolveTimeZone(event.timezone);

  if (event.all_day) {
    const startKey = extractUtcDateKey(event.start_at);
    const endKey = extractUtcDateKey(event.end_at);
    const startUtc = parseDateKeyToUtcDate(startKey);
    const endUtc = parseDateKeyToUtcDate(endKey);
    const spanDays = Math.max(
      0,
      Math.round((endUtc.getTime() - startUtc.getTime()) / DAY_MS)
    );

    if (!event.rrule || !event.rrule.trim() || event.recurrence_id) {
      const occ = buildAllDayOccurrence(event, startKey, spanDays, false);
      const occStartMs = Date.parse(occ.start_at);
      const occEndMs = Date.parse(occ.end_at);
      return overlapsWindow(occStartMs, occEndMs, windowStartMs, windowEndMs)
        ? [occ]
        : [];
    }

    const normalizedRule = normalizeUntilForFloatingRule(
      event.rrule,
      timeZone,
      true
    );
    let rule: RRule;
    try {
      const parsedOptions = RRule.parseString(normalizedRule);
      rule = new RRule({ ...parsedOptions, dtstart: startUtc });
    } catch {
      const fallback = buildAllDayOccurrence(event, startKey, spanDays, false);
      return overlapsWindow(
        Date.parse(fallback.start_at),
        Date.parse(fallback.end_at),
        windowStartMs,
        windowEndMs
      )
        ? [fallback]
        : [];
    }

    const searchStart = new Date(
      windowStartMs - spanDays * DAY_MS - SEARCH_PAD_MS
    );
    const searchEnd = new Date(windowEndMs + SEARCH_PAD_MS);
    const dates = collectOccurrencesWithCap(rule, searchStart, searchEnd);
    const out: CalendarOccurrence[] = [];

    for (const date of dates) {
      const occDateKey = formatUtcDateKey(date);
      if (overriddenRecurrenceIds?.has(occDateKey)) continue;
      const occ = buildAllDayOccurrence(event, occDateKey, spanDays, true);
      if (
        overlapsWindow(
          Date.parse(occ.start_at),
          Date.parse(occ.end_at),
          windowStartMs,
          windowEndMs
        )
      ) {
        out.push(occ);
      }
    }
    return out;
  }

  const eventStart = new Date(event.start_at);
  const eventEnd = new Date(event.end_at);
  if (Number.isNaN(eventStart.getTime()) || Number.isNaN(eventEnd.getTime())) {
    return [];
  }
  const durationMs = Math.max(0, eventEnd.getTime() - eventStart.getTime());

  if (!event.rrule || !event.rrule.trim() || event.recurrence_id) {
    return overlapsWindow(
      eventStart.getTime(),
      eventStart.getTime() + durationMs,
      windowStartMs,
      windowEndMs
    )
      ? [buildTimedOccurrence(event, eventStart, durationMs, false)]
      : [];
  }

  const wallStart = getWallClockParts(eventStart, timeZone);
  const pseudoStart = new Date(
    Date.UTC(
      wallStart.year,
      wallStart.month - 1,
      wallStart.day,
      wallStart.hour,
      wallStart.minute,
      wallStart.second,
      0
    )
  );

  const normalizedRule = normalizeUntilForFloatingRule(
    event.rrule,
    timeZone,
    false
  );
  let rule: RRule;
  try {
    const parsedOptions = RRule.parseString(normalizedRule);
    rule = new RRule({ ...parsedOptions, dtstart: pseudoStart });
  } catch {
    return overlapsWindow(
      eventStart.getTime(),
      eventStart.getTime() + durationMs,
      windowStartMs,
      windowEndMs
    )
      ? [buildTimedOccurrence(event, eventStart, durationMs, false)]
      : [];
  }

  const searchStart = new Date(windowStartMs - durationMs - SEARCH_PAD_MS);
  const searchEnd = new Date(windowEndMs + SEARCH_PAD_MS);
  const floatingDates = collectOccurrencesWithCap(rule, searchStart, searchEnd);
  const out: CalendarOccurrence[] = [];

  for (const floating of floatingDates) {
    const realStart = zonedWallClockToUtc(
      {
        year: floating.getUTCFullYear(),
        month: floating.getUTCMonth() + 1,
        day: floating.getUTCDate(),
        hour: floating.getUTCHours(),
        minute: floating.getUTCMinutes(),
        second: floating.getUTCSeconds(),
        ms: wallStart.ms,
      },
      timeZone
    );
    const startIso = realStart.toISOString();
    if (overriddenRecurrenceIds?.has(startIso)) continue;
    if (
      overlapsWindow(
        realStart.getTime(),
        realStart.getTime() + durationMs,
        windowStartMs,
        windowEndMs
      )
    ) {
      out.push(buildTimedOccurrence(event, realStart, durationMs, true));
    }
  }

  return out;
}
