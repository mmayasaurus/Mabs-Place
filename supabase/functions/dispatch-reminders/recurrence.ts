// Mirrors src/lib/calendar/recurrence.ts for self-contained Deno Edge deployment.
import * as rruleModule from 'rrule';
import type { RRule as RRuleType } from 'rrule';

const RRule = (
  'RRule' in rruleModule
    ? rruleModule.RRule
    : (
        rruleModule as unknown as {
          default: { RRule: typeof RRuleType };
        }
      ).default.RRule
) as typeof RRuleType;
import type { CalendarEventRow, CalendarOccurrence } from './types.ts';

interface WallClockParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  ms: number;
}

const DEFAULT_TIME_ZONE = 'America/New_York';
const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})/;
const DAY_MS = 24 * 60 * 60 * 1000;
const SEARCH_PAD_MS = 26 * 60 * 60 * 1000;
const MAX_OCCURRENCES_PER_EVENT = 500;

function resolveTimeZone(timeZone: string | null | undefined): string {
  const candidate = typeof timeZone === 'string' ? timeZone.trim() : '';
  if (candidate) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: candidate });
      return candidate;
    } catch {
      // Fall through to default timezone.
    }
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: DEFAULT_TIME_ZONE });
    return DEFAULT_TIME_ZONE;
  } catch {
    return 'UTC';
  }
}

function formatUtcDateKey(date: Date): string {
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function extractUtcDateKey(value: string): string {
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

function parseDateKeyToUtcDate(dateKey: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!match) {
    throw new Error(`Invalid YYYY-MM-DD date key: ${dateKey}`);
  }
  return new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  );
}

function addDaysToDateKey(dateKey: string, days: number): string {
  const utc = parseDateKeyToUtcDate(dateKey);
  utc.setUTCDate(utc.getUTCDate() + days);
  return formatUtcDateKey(utc);
}

function getWallClockParts(date: Date, timeZone: string): WallClockParts {
  const resolvedTz = resolveTimeZone(timeZone);
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: resolvedTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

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

export function zonedWallClockToUtc(parts: WallClockParts, timeZone: string): Date {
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
        return `UNTIL=${val.slice(0, 4)}${val.slice(4, 6)}${val.slice(6, 8)}T235959Z`;
      }

      if (/^\d{8}T\d{6}Z$/i.test(val)) {
        if (allDay) {
          return `UNTIL=${val.slice(0, 8)}T235959Z`;
        }
        const realUntil = new Date(
          Date.UTC(
            Number(val.slice(0, 4)),
            Number(val.slice(4, 6)) - 1,
            Number(val.slice(6, 8)),
            Number(val.slice(9, 11)),
            Number(val.slice(11, 13)),
            Number(val.slice(13, 15))
          )
        );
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
  return {
    event,
    occurrence_key: `${event.id}::${startDateKey}`,
    start_at: `${startDateKey}T00:00:00.000Z`,
    end_at: `${endDateKey}T23:59:59.999Z`,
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
  rule: RRuleType,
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
      return overlapsWindow(
        Date.parse(occ.start_at),
        Date.parse(occ.end_at),
        windowStartMs,
        windowEndMs
      )
        ? [occ]
        : [];
    }

    const normalizedRule = normalizeUntilForFloatingRule(
      event.rrule,
      timeZone,
      true
    );
    let rule: RRuleType;
    try {
      rule = new RRule({ ...RRule.parseString(normalizedRule), dtstart: startUtc });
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
  let rule: RRuleType;
  try {
    rule = new RRule({ ...RRule.parseString(normalizedRule), dtstart: pseudoStart });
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
