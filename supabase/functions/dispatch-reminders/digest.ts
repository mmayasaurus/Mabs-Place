import type { NotificationPrefs } from './types.ts';

export interface LocalClockParts {
  dateKey: string;
  hour: number;
  minute: number;
}

export interface MorningDigestInput {
  userName?: string | null;
  weatherSummary?: string | null;
  eventTitlesToday?: string[];
  nextCountdown?: { title: string; daysUntil: number } | null;
  dueItemsCount?: number;
  mabelFedToday?: boolean;
}

export function getLocalClockParts(
  now: Date,
  timeZone: string
): LocalClockParts {
  let effectiveTz = 'America/New_York';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(now);
    effectiveTz = timeZone;
  } catch {
    effectiveTz = 'America/New_York';
  }

  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: effectiveTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(now);
  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';

  const rawHour = Number(pick('hour'));
  const hour = rawHour === 24 ? 0 : Number.isFinite(rawHour) ? rawHour : 8;
  const minute = Number(pick('minute'));
  const dateKey = `${pick('year')}-${pick('month')}-${pick('day')}`;

  return {
    dateKey,
    hour,
    minute: Number.isFinite(minute) ? minute : 0,
  };
}

export function isMorningDigestDue(
  now: Date,
  prefs: Partial<NotificationPrefs> | null | undefined,
  alreadySentToday: boolean
): boolean {
  if (alreadySentToday) return false;
  if (prefs?.morning_digest === false) return false;
  const targetHour =
    typeof prefs?.morning_digest_hour === 'number' &&
    prefs.morning_digest_hour >= 5 &&
    prefs.morning_digest_hour <= 12
      ? Math.round(prefs.morning_digest_hour)
      : 8;
  const timeZone = prefs?.morning_digest_timezone?.trim() || 'America/New_York';
  const local = getLocalClockParts(now, timeZone);
  return local.hour === targetHour && local.minute < 15;
}

export function mapWmoLabel(code: number): string {
  if (code === 0) return 'Clear';
  if (code === 1 || code === 2) return 'Partly cloudy';
  if (code === 3) return 'Cloudy';
  if (code === 45 || code === 48) return 'Foggy';
  if (code >= 51 && code <= 67) return 'Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Showers';
  if (code >= 85 && code <= 86) return 'Snow showers';
  if (code >= 95) return 'Storms';
  return 'Forecast';
}

export function composeMorningDigestMessage(input: MorningDigestInput): {
  title: string;
  body: string;
  url: string;
} {
  const firstName = input.userName?.trim().split(/\s+/)[0] || '';
  const title = firstName
    ? `Good morning, ${firstName} & Mabel`
    : 'Good morning from Mabel';

  const segments: string[] = [];

  if (input.weatherSummary?.trim()) {
    segments.push(input.weatherSummary.trim());
  }

  const events = (input.eventTitlesToday ?? []).filter((t) => t.trim().length > 0);
  if (events.length === 1) {
    segments.push(`Today: ${events[0]}`);
  } else if (events.length > 1) {
    segments.push(`${events.length} events today (next: ${events[0]})`);
  } else {
    segments.push('Open calendar today');
  }

  if (
    input.nextCountdown &&
    input.nextCountdown.daysUntil >= 0 &&
    input.nextCountdown.daysUntil <= 30
  ) {
    const label =
      input.nextCountdown.daysUntil === 0
        ? `${input.nextCountdown.title} is today!`
        : `${input.nextCountdown.daysUntil}d until ${input.nextCountdown.title}`;
    segments.push(label);
  }

  if ((input.dueItemsCount ?? 0) > 0) {
    const count = input.dueItemsCount!;
    segments.push(`${count} list item${count === 1 ? '' : 's'} due today`);
  }

  if (input.mabelFedToday === false) {
    segments.push("Mabel's breakfast hasn't been logged yet");
  }

  const body = segments.join(' · ').slice(0, 290);
  return { title: title.slice(0, 120), body, url: '/' };
}
