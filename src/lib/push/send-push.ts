import {
  sendNotification as webPushSendNotification,
  type PushSubscription as WebPushSubscription,
  type RequestOptions,
  type SendResult,
} from 'web-push';
import { createSupabaseServiceClient } from '@/lib/supabase/server';
import type { NotificationPrefs, PushCategory } from '@/lib/types/domain';

export type { PushCategory };

export const VALID_PUSH_CATEGORIES: readonly PushCategory[] = [
  'chat',
  'nudge',
  'calendar',
  'list_tag',
  'tiebreaker',
] as const;

export const MAX_PUSH_TITLE_LENGTH = 120;
export const MAX_PUSH_BODY_LENGTH = 300;
export const MAX_PUSH_TAG_LENGTH = 120;

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  chat: true,
  nudge: true,
  calendar: true,
  push_google_synced_reminders: true,
  list_tag: true,
  tiebreaker: true,
  morning_digest: true,
  morning_digest_hour: 8,
  morning_digest_timezone: 'America/New_York',
};

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

interface ProfilePrefsRow {
  id: string;
  notification_prefs: Partial<NotificationPrefs> | null;
}

interface StoredSubscriptionRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushSupabaseClient {
  from(table: string): unknown;
}

type ProfilesQueryChain = PromiseLike<{
  data: ProfilePrefsRow[] | null;
  error: { message: string } | null;
}> & {
  in(column: string, values: string[]): ProfilesQueryChain;
};

type SubscriptionsSelectChain = {
  in(
    column: string,
    values: string[]
  ): PromiseLike<{
    data: StoredSubscriptionRow[] | null;
    error: { message: string } | null;
  }>;
};

type SubscriptionsDeleteChain = {
  in(
    column: string,
    values: string[]
  ): PromiseLike<{ error: { message: string } | null }>;
};

export interface PushPayloadInput {
  recipientUserIds?: string[];
  excludeUserId?: string;
  excludeUserIds?: string[];
  category: PushCategory;
  title: string;
  body: string;
  url?: string;
  tag?: string;
  isGoogleSyncedEvent?: boolean;
  activeUserIds?: string[];
  supabase?: PushSupabaseClient;
  sendNotificationFn?: (
    subscription: WebPushSubscription,
    payload?: string | Buffer | null,
    options?: RequestOptions
  ) => Promise<SendResult>;
  vapidConfig?: VapidConfig | null;
}

export function isPushCategory(value: unknown): value is PushCategory {
  return (
    typeof value === 'string' &&
    (VALID_PUSH_CATEGORIES as readonly string[]).includes(value)
  );
}

export function normalizeNotificationPrefs(raw: unknown): NotificationPrefs {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
  const record = raw as Record<string, unknown>;
  const rawDigestHour =
    typeof record.morning_digest_hour === 'number' &&
    Number.isFinite(record.morning_digest_hour)
      ? Math.max(5, Math.min(12, Math.round(record.morning_digest_hour)))
      : 8;
  const rawDigestTz =
    typeof record.morning_digest_timezone === 'string' &&
    record.morning_digest_timezone.trim().length > 0
      ? record.morning_digest_timezone.trim()
      : 'America/New_York';

  return {
    chat: typeof record.chat === 'boolean' ? record.chat : true,
    nudge: typeof record.nudge === 'boolean' ? record.nudge : true,
    calendar: typeof record.calendar === 'boolean' ? record.calendar : true,
    push_google_synced_reminders:
      typeof record.push_google_synced_reminders === 'boolean'
        ? record.push_google_synced_reminders
        : true,
    list_tag: typeof record.list_tag === 'boolean' ? record.list_tag : true,
    tiebreaker:
      typeof record.tiebreaker === 'boolean' ? record.tiebreaker : true,
    morning_digest:
      typeof record.morning_digest === 'boolean' ? record.morning_digest : true,
    morning_digest_hour: rawDigestHour,
    morning_digest_timezone: rawDigestTz,
  };
}

/**
 * Validates that a notification URL is a strict same-origin relative path
 * beginning with a single `/` (never protocol-relative `//` or external URLs).
 */
export function isSafeRelativePushUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return false;
  if (/[\u0000-\u001f\u007f\\]/.test(trimmed)) return false;

  try {
    const sentinel = 'https://mabs-place.invalid';
    const parsed = new URL(trimmed, sentinel);
    if (parsed.origin !== sentinel) return false;
    const normalized = parsed.pathname + parsed.search + parsed.hash;
    return normalized.startsWith('/') && !normalized.startsWith('//');
  } catch {
    return false;
  }
}

export function sanitizePushUrl(value: unknown): string {
  if (!isSafeRelativePushUrl(value)) return '/';
  const trimmed = value.trim();
  const sentinel = 'https://mabs-place.invalid';
  const parsed = new URL(trimmed, sentinel);
  return parsed.pathname + parsed.search + parsed.hash;
}

export function shouldSendPushForUser(
  prefs: NotificationPrefs,
  category: PushCategory,
  isGoogleSyncedEvent = false,
  isUserActiveOnScreen = false
): boolean {
  if (isUserActiveOnScreen) return false;
  if (!prefs[category]) return false;
  if (
    category === 'calendar' &&
    isGoogleSyncedEvent &&
    !prefs.push_google_synced_reminders
  ) {
    return false;
  }
  return true;
}

function readVapidConfigFromEnv(): VapidConfig | null {
  const publicKey =
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ||
    process.env.VAPID_PUBLIC_KEY?.trim() ||
    '';
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() ?? '';
  const subject = process.env.VAPID_SUBJECT?.trim() ?? '';

  if (!publicKey || !privateKey || !subject) {
    return null;
  }
  if (!subject.startsWith('mailto:') && !subject.startsWith('https://')) {
    return null;
  }
  return { publicKey, privateKey, subject };
}

function clampText(value: string, maxLength: number): string {
  const trimmed = value.trim();
  return trimmed.length > maxLength ? trimmed.slice(0, maxLength) : trimmed;
}

function getErrorStatusCode(error: unknown): number | null {
  if (!error || typeof error !== 'object') return null;
  const code = (error as { statusCode?: unknown }).statusCode;
  return typeof code === 'number' ? code : null;
}

export async function sendHouseholdPush(
  input: PushPayloadInput
): Promise<{ sent: number; pruned: number }> {
  const vapidConfig =
    input.vapidConfig !== undefined
      ? input.vapidConfig
      : readVapidConfigFromEnv();

  if (!vapidConfig?.publicKey || !vapidConfig.privateKey || !vapidConfig.subject) {
    return { sent: 0, pruned: 0 };
  }

  if (
    Array.isArray(input.recipientUserIds) &&
    input.recipientUserIds.length === 0
  ) {
    return { sent: 0, pruned: 0 };
  }

  const supabase = input.supabase ?? (createSupabaseServiceClient() as PushSupabaseClient);
  const profilesTable = supabase.from('profiles') as {
    select(columns: string): ProfilesQueryChain;
  };

  let profilesQuery = profilesTable.select('id, notification_prefs');
  if (Array.isArray(input.recipientUserIds)) {
    profilesQuery = profilesQuery.in('id', input.recipientUserIds);
  }

  const { data: profiles, error: profilesError } = await profilesQuery;
  if (profilesError || !profiles || profiles.length === 0) {
    return { sent: 0, pruned: 0 };
  }

  const activeSet = new Set(input.activeUserIds ?? []);
  const excludedSet = new Set<string>(input.excludeUserIds ?? []);
  if (input.excludeUserId) {
    excludedSet.add(input.excludeUserId);
  }
  const eligibleUserIds = profiles
    .filter((profile) => {
      if (excludedSet.has(profile.id)) {
        return false;
      }
      const prefs = normalizeNotificationPrefs(profile.notification_prefs);
      return shouldSendPushForUser(
        prefs,
        input.category,
        Boolean(input.isGoogleSyncedEvent),
        activeSet.has(profile.id)
      );
    })
    .map((profile) => profile.id);

  if (eligibleUserIds.length === 0) {
    return { sent: 0, pruned: 0 };
  }

  const subscriptionsTable = supabase.from('push_subscriptions') as {
    select(columns: string): SubscriptionsSelectChain;
    delete(): SubscriptionsDeleteChain;
  };

  const { data: subscriptions, error: subsError } = await subscriptionsTable
    .select('id, user_id, endpoint, p256dh, auth')
    .in('user_id', eligibleUserIds);

  if (subsError || !subscriptions || subscriptions.length === 0) {
    return { sent: 0, pruned: 0 };
  }

  const payloadObject: Record<string, string> = {
    title: clampText(input.title, MAX_PUSH_TITLE_LENGTH) || "Mab's Place",
    body: clampText(input.body, MAX_PUSH_BODY_LENGTH),
    url: sanitizePushUrl(input.url),
  };
  if (input.tag?.trim()) {
    payloadObject.tag = clampText(input.tag, MAX_PUSH_TAG_LENGTH);
  }
  const serializedPayload = JSON.stringify(payloadObject);

  const sendFn = input.sendNotificationFn ?? webPushSendNotification;
  const expiredIds: string[] = [];
  let sent = 0;

  const outcomes = await Promise.allSettled(
    subscriptions.map((sub) =>
      sendFn(
        {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
        },
        serializedPayload,
        {
          vapidDetails: {
            subject: vapidConfig.subject,
            publicKey: vapidConfig.publicKey,
            privateKey: vapidConfig.privateKey,
          },
          TTL: 60 * 60,
        }
      )
    )
  );

  outcomes.forEach((outcome, index) => {
    if (outcome.status === 'fulfilled') {
      sent += 1;
      return;
    }
    const statusCode = getErrorStatusCode(outcome.reason);
    if (statusCode === 410 || statusCode === 404) {
      const sub = subscriptions[index];
      if (sub) expiredIds.push(sub.id);
    }
  });

  let pruned = 0;
  if (expiredIds.length > 0) {
    const { error: deleteError } = await subscriptionsTable
      .delete()
      .in('id', expiredIds);
    if (!deleteError) {
      pruned = expiredIds.length;
    }
  }

  return { sent, pruned };
}
