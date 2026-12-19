import { isValidHouseholdObjectKey } from '@/lib/storage/r2';
import type {
  CalendarAttachment,
  CalendarSourceRow,
  HouseholdProfileRow,
  RsvpStatus,
} from '@/lib/types/domain';

export const CALENDAR_COLORS = [
  { id: 'sage', label: 'Sage', hex: '#5F8575' },
  { id: 'blush', label: 'Blush', hex: '#F2A7B5' },
  { id: 'olive', label: 'Olive', hex: '#A8B44A' },
  { id: 'lavender', label: 'Lavender', hex: '#8E7FA8' },
  { id: 'amber', label: 'Amber', hex: '#D9A86C' },
  { id: 'slate', label: 'Slate', hex: '#6C7D8C' },
] as const;

export const CALENDAR_CATEGORIES = [
  { value: 'general', label: 'General' },
  { value: 'date-night', label: 'Date Night' },
  { value: 'mabel', label: 'Mabel' },
  { value: 'errand', label: 'Errand' },
  { value: 'appointment', label: 'Appointment' },
  { value: 'travel', label: 'Travel' },
  { value: 'list-item', label: 'From List' },
] as const;

export const COMMON_TIMEZONES = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'UTC',
] as const;

export const REMINDER_PRESETS = [
  { minutes: 0, label: 'At time of event' },
  { minutes: 10, label: '10 minutes before' },
  { minutes: 30, label: '30 minutes before' },
  { minutes: 60, label: '1 hour before' },
  { minutes: 1440, label: '1 day before' },
] as const;

export const WEEKDAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const;

export type WeekdayCode = (typeof WEEKDAY_CODES)[number];

export const ATTACHMENT_BLOCK_MARKER = 'Attachments (Mab\'s Place):';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_RSVP_STATUSES: readonly RsvpStatus[] = [
  'accepted',
  'tentative',
  'declined',
  'needsAction',
];

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return EMAIL_REGEX.test(normalizeEmail(email));
}

export function isValidRsvpStatus(value: unknown): value is RsvpStatus {
  return (
    typeof value === 'string' &&
    (VALID_RSVP_STATUSES as readonly string[]).includes(value)
  );
}

export interface IncomingAttendee {
  email: string;
  display_name?: string | null;
  rsvp_status?: RsvpStatus;
}

export interface ClassifiedAttendee {
  user_id: string | null;
  email: string;
  display_name: string | null;
  is_external: boolean;
  rsvp_status: RsvpStatus;
}

export function classifyAttendees(
  attendees: IncomingAttendee[],
  profiles: HouseholdProfileRow[],
  extraAllowedEmails: readonly string[] = []
): { attendees: ClassifiedAttendee[]; hasExternalGuests: boolean } {
  const profileByEmail = new Map<string, HouseholdProfileRow>();
  const householdEmails = new Set<string>();

  for (const profile of profiles) {
    const clean = normalizeEmail(profile.email);
    if (!clean) continue;
    profileByEmail.set(clean, profile);
    householdEmails.add(clean);
  }
  for (const allowed of extraAllowedEmails) {
    const clean = normalizeEmail(allowed);
    if (clean) householdEmails.add(clean);
  }

  const deduped = new Map<string, ClassifiedAttendee>();
  for (const raw of attendees) {
    const email = normalizeEmail(raw.email ?? '');
    if (!email || !isValidEmail(email)) continue;

    const matchedProfile = profileByEmail.get(email);
    const isExternal = !householdEmails.has(email);
    const rsvpStatus: RsvpStatus = isValidRsvpStatus(raw.rsvp_status)
      ? raw.rsvp_status
      : 'needsAction';

    deduped.set(email, {
      user_id: matchedProfile?.id ?? null,
      email,
      display_name:
        (typeof raw.display_name === 'string' && raw.display_name.trim()) ||
        matchedProfile?.display_name?.trim() ||
        null,
      is_external: isExternal,
      rsvp_status: rsvpStatus,
    });
  }

  const result = Array.from(deduped.values());
  return {
    attendees: result,
    hasExternalGuests: result.some((a) => a.is_external),
  };
}

export function enforceSyncToGoogle(
  requested: boolean,
  hasExternalGuests: boolean
): boolean {
  return hasExternalGuests ? true : Boolean(requested);
}

export function sanitizeAttachmentList(
  raw: unknown
): { ok: true; attachments: CalendarAttachment[] } | { ok: false; error: string } {
  if (raw === undefined || raw === null) {
    return { ok: true, attachments: [] };
  }
  if (!Array.isArray(raw)) {
    return { ok: false, error: 'Attachments must be an array.' };
  }

  const sanitized: CalendarAttachment[] = [];
  const seenKeys = new Set<string>();

  for (const entry of raw) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return { ok: false, error: 'Each attachment must be an object.' };
    }
    const obj = entry as Record<string, unknown>;
    const key = typeof obj.key === 'string' ? obj.key.trim() : '';
    if (!isValidHouseholdObjectKey(key)) {
      return { ok: false, error: 'Invalid attachment storage key.' };
    }
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    const fileName =
      typeof obj.fileName === 'string' && obj.fileName.trim()
        ? obj.fileName.trim().slice(0, 160)
        : key.split('/').pop() ?? 'attachment';
    const mimeType =
      typeof obj.mimeType === 'string' && obj.mimeType.trim()
        ? obj.mimeType.trim().toLowerCase().slice(0, 120)
        : 'application/octet-stream';
    const sizeBytes =
      typeof obj.sizeBytes === 'number' &&
      Number.isFinite(obj.sizeBytes) &&
      obj.sizeBytes >= 0
        ? Math.round(obj.sizeBytes)
        : 0;

    sanitized.push({ key, fileName, mimeType, sizeBytes });
  }

  return { ok: true, attachments: sanitized };
}

export function stripExistingAttachmentBlock(description: string): string {
  const markerIndex = description.indexOf(`\n---\n${ATTACHMENT_BLOCK_MARKER}`);
  if (markerIndex !== -1) {
    return description.slice(0, markerIndex).trimEnd();
  }
  const startIndex = description.indexOf(`---\n${ATTACHMENT_BLOCK_MARKER}`);
  if (startIndex === 0) {
    return '';
  }
  return description.trimEnd();
}

/**
 * Appends app-authenticated private R2 presign links to a Google Calendar
 * event description without requesting Google Drive OAuth scopes.
 */
export function appendAttachmentLinksToDescription(
  description: string | null | undefined,
  attachments: readonly CalendarAttachment[],
  appBaseUrl: string
): string | null {
  const cleanBase = appBaseUrl.trim().replace(/\/+$/, '');
  const baseDescription = description
    ? stripExistingAttachmentBlock(description)
    : '';

  if (attachments.length === 0) {
    return baseDescription || null;
  }

  const lines = attachments.map((attachment) => {
    const safeLabel = attachment.fileName.replace(/[\r\n]+/g, ' ').trim();
    const url = `${cleanBase}/api/storage/presign?key=${encodeURIComponent(
      attachment.key
    )}`;
    return `- ${safeLabel}: ${url}`;
  });

  const block = `---\n${ATTACHMENT_BLOCK_MARKER}\n${lines.join('\n')}`;
  return baseDescription ? `${baseDescription}\n\n${block}` : block;
}

export function normalizeReminderOffsets(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const unique = new Set<number>();
  for (const val of raw) {
    const num = typeof val === 'number' ? val : Number(val);
    if (Number.isFinite(num) && num >= 0 && num <= 40320) {
      unique.add(Math.round(num));
    }
  }
  return Array.from(unique).sort((a, b) => a - b);
}

export function isPartnerPrimarySource(
  source: Pick<CalendarSourceRow, 'owner_id' | 'is_primary'> | null,
  userId: string
): boolean {
  return Boolean(source && source.owner_id !== userId && source.is_primary);
}

export function canWriteCalendarSource(
  source: Pick<
    CalendarSourceRow,
    'owner_id' | 'is_primary' | 'is_shared' | 'is_enabled' | 'access_role'
  > | null,
  userId: string
): boolean {
  if (!source) return true;
  if (isPartnerPrimarySource(source, userId)) return false;
  if (source.owner_id === userId) {
    return source.access_role !== 'reader';
  }
  return (
    source.is_shared &&
    source.is_enabled &&
    source.access_role !== 'reader'
  );
}

export function isVisibleCalendarSource(
  source: Pick<
    CalendarSourceRow,
    'owner_id' | 'is_primary' | 'is_shared' | 'is_enabled'
  >,
  userId: string
): boolean {
  if (source.owner_id === userId) {
    return source.is_primary || source.is_shared || source.is_enabled;
  }
  return source.is_enabled && (source.is_primary || source.is_shared);
}

export function shouldPersistGoogleCalendar(
  googleCal: { id: string; primary: boolean },
  existing: { is_shared: boolean; is_enabled: boolean } | null | undefined,
  sharedCalendarId?: string | null,
  explicitlyEnabledIds?: ReadonlySet<string>
): boolean {
  if (googleCal.primary) return true;
  if (existing?.is_shared) return true;
  if (existing?.is_enabled) return true;
  if (sharedCalendarId && googleCal.id === sharedCalendarId) return true;
  if (explicitlyEnabledIds?.has(googleCal.id)) return true;
  return false;
}

export function buildMapsUrl(location: string): string {
  const query = encodeURIComponent(location.trim());
  return `https://maps.google.com/?q=${query}`;
}

export function formatReminderLabel(minutes: number): string {
  if (minutes === 0) return 'At event time';
  if (minutes < 60) return `${minutes}m before`;
  if (minutes % 1440 === 0) {
    const days = minutes / 1440;
    return `${days} ${days === 1 ? 'day' : 'days'} before`;
  }
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return `${hours} ${hours === 1 ? 'hour' : 'hours'} before`;
  }
  return `${minutes}m before`;
}

export function formatRsvpLabel(status: RsvpStatus): string {
  switch (status) {
    case 'accepted':
      return 'Going';
    case 'tentative':
      return 'Maybe';
    case 'declined':
      return 'Declined';
    default:
      return 'Awaiting';
  }
}

export function buildRruleString(config: {
  freq: 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY' | 'CUSTOM';
  interval?: number;
  byDay?: WeekdayCode[];
  until?: string;
  count?: number | null;
  custom?: string;
}): string | null {
  if (config.freq === 'NONE') return null;
  if (config.freq === 'CUSTOM') {
    const trimmed = (config.custom ?? '').trim().replace(/^RRULE:/i, '');
    return trimmed ? `RRULE:${trimmed}` : null;
  }

  const parts = [`FREQ=${config.freq}`];
  const interval = Math.max(1, Math.round(config.interval ?? 1));
  if (interval > 1) {
    parts.push(`INTERVAL=${interval}`);
  }
  if (config.freq === 'WEEKLY' && config.byDay && config.byDay.length > 0) {
    parts.push(`BYDAY=${config.byDay.join(',')}`);
  }
  if (config.count && config.count > 0) {
    parts.push(`COUNT=${Math.round(config.count)}`);
  } else if (config.until && /^\d{4}-\d{2}-\d{2}$/.test(config.until)) {
    parts.push(`UNTIL=${config.until.replace(/-/g, '')}T235959Z`);
  }
  return `RRULE:${parts.join(';')}`;
}

export function formatRruleSummary(rrule: string | null | undefined): string {
  if (!rrule) return 'Does not repeat';
  const clean = rrule.replace(/^RRULE:/i, '').toUpperCase();
  const map = new Map<string, string>();
  for (const part of clean.split(';')) {
    const [k, v] = part.split('=');
    if (k && v) map.set(k.trim(), v.trim());
  }
  const freq = map.get('FREQ');
  const interval = Number(map.get('INTERVAL') ?? '1');
  const byDay = map.get('BYDAY');
  const count = map.get('COUNT');

  let base = 'Repeats';
  if (freq === 'DAILY') base = interval > 1 ? `Every ${interval} days` : 'Daily';
  else if (freq === 'WEEKLY') {
    base = interval > 1 ? `Every ${interval} weeks` : 'Weekly';
    if (byDay) base += ` on ${byDay.split(',').join(', ')}`;
  } else if (freq === 'MONTHLY') {
    base = interval > 1 ? `Every ${interval} months` : 'Monthly';
  } else if (freq === 'YEARLY') {
    base = interval > 1 ? `Every ${interval} years` : 'Yearly';
  }

  if (count) base += ` (${count} times)`;
  return base;
}
