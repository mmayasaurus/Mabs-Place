import type { NotificationPrefs } from '@/lib/types/domain';

export const MORNING_DIGEST_HOUR_OPTIONS = [6, 7, 8, 9, 10, 11] as const;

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
  prefs: Partial<NotificationPrefs>,
  alreadySentToday: boolean
): boolean {
  if (alreadySentToday) return false;
  if (prefs.morning_digest === false) return false;
  const targetHour =
    typeof prefs.morning_digest_hour === 'number' &&
    prefs.morning_digest_hour >= 5 &&
    prefs.morning_digest_hour <= 12
      ? Math.round(prefs.morning_digest_hour)
      : 8;
  const timeZone = prefs.morning_digest_timezone?.trim() || 'America/New_York';
  const local = getLocalClockParts(now, timeZone);
  return local.hour === targetHour && local.minute < 15;
}

export function formatDigestHourLabel(hour: number): string {
  if (hour === 0) return '12:00 AM';
  if (hour < 12) return `${hour}:00 AM`;
  if (hour === 12) return '12:00 PM';
  return `${hour - 12}:00 PM`;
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
