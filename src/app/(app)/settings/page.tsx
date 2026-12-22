import { redirect } from 'next/navigation';
import {
  SettingsClient,
  type SettingsProfile,
} from '@/components/settings/settings-client';
import { resolveBackgroundStyle } from '@/lib/background-style';
import { getDefaultBorderStyle, resolveBorderStyle } from '@/lib/border-style';
import {
  getDefaultColorScheme,
  resolveColorScheme,
} from '@/lib/color-schemes';
import { resolveLayoutStyle } from '@/lib/layout-style';
import { parseWidgetSizes } from '@/lib/home/widgets';
import {
  getDefaultDisplayName,
  getPartnerPersonKey,
  type HouseholdContactRecord,
  type PersonKey,
} from '@/lib/household/partner-contact';
import {
  createSupabaseServiceClient,
  getCachedHouseholdContactContext,
  getCachedHouseholdProfiles,
  requireHouseholdUser,
} from '@/lib/supabase/server';
import type {
  BackgroundStyle,
  BoxBorderStyle,
  CalendarSourceRow,
  ColorSchemeId,
  LayoutStyle,
  ListRow,
  NotificationPrefs,
  ThemeMode,
} from '@/lib/types/domain';

export const dynamic = 'force-dynamic';

const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  chat: true,
  nudge: true,
  calendar: true,
  push_google_synced_reminders: true,
  list_tag: true,
  tiebreaker: true,
};

interface RawProfileRow {
  id: string;
  display_name: string | null;
  phone: string | null;
  facetime_handle: string | null;
  cashapp_handle: string | null;
  paypal_handle: string | null;
  theme_mode: string | null;
  border_style: string | null;
  color_scheme: string | null;
  layout_style: string | null;
  dashboard_widget_order: unknown;
  dashboard_widget_sizes: unknown;
  notification_prefs: unknown;
}

function parseThemeMode(value: unknown): ThemeMode {
  if (value === 'light' || value === 'dark' || value === 'system') {
    return value;
  }
  return 'system';
}

function parseWidgetOrder(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const ids = value.filter(
    (entry): entry is string => typeof entry === 'string' && entry.length > 0
  );
  return ids.length > 0 ? ids : null;
}

function parseNotificationPrefs(value: unknown): NotificationPrefs {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
  const raw = value as Record<string, unknown>;
  const prefs: NotificationPrefs = {
    chat: typeof raw.chat === 'boolean' ? raw.chat : true,
    nudge: typeof raw.nudge === 'boolean' ? raw.nudge : true,
    calendar: typeof raw.calendar === 'boolean' ? raw.calendar : true,
    push_google_synced_reminders:
      typeof raw.push_google_synced_reminders === 'boolean'
        ? raw.push_google_synced_reminders
        : true,
    list_tag: typeof raw.list_tag === 'boolean' ? raw.list_tag : true,
    tiebreaker: typeof raw.tiebreaker === 'boolean' ? raw.tiebreaker : true,
  };
  if (typeof raw.morning_digest === 'boolean') {
    prefs.morning_digest = raw.morning_digest;
  }
  if (
    typeof raw.morning_digest_hour === 'number' &&
    Number.isFinite(raw.morning_digest_hour) &&
    raw.morning_digest_hour >= 0 &&
    raw.morning_digest_hour <= 23
  ) {
    prefs.morning_digest_hour = Math.floor(raw.morning_digest_hour);
  }
  if (
    typeof raw.morning_digest_timezone === 'string' &&
    raw.morning_digest_timezone.trim()
  ) {
    prefs.morning_digest_timezone = raw.morning_digest_timezone.trim();
  }
  return prefs;
}

export default async function SettingsPage() {
  const auth = await requireHouseholdUser();
  if (!auth) {
    redirect('/login');
  }

  const loadTokenStatus = async (): Promise<{
    calendarConnected: boolean;
    needsReconnect: boolean;
  }> => {
    try {
      const serviceClient = createSupabaseServiceClient();
      const { data: tokenRow } = await serviceClient
        .from('oauth_tokens')
        .select('needs_reconnect, encrypted_access_token, encrypted_refresh_token')
        .eq('user_id', auth.user.id)
        .maybeSingle();

      if (!tokenRow) {
        return { calendarConnected: false, needsReconnect: false };
      }
      const row = tokenRow as {
        needs_reconnect?: boolean;
        encrypted_access_token?: string | null;
        encrypted_refresh_token?: string | null;
      };
      return {
        calendarConnected: Boolean(
          row.encrypted_access_token || row.encrypted_refresh_token
        ),
        needsReconnect: Boolean(row.needs_reconnect),
      };
    } catch {
      return { calendarConnected: false, needsReconnect: false };
    }
  };

  const [cachedProfiles, contactContext, sourcesRes, listsRes, tokenStatus] =
    await Promise.all([
      getCachedHouseholdProfiles(),
      getCachedHouseholdContactContext().catch(() => null),
      auth.supabase
        .from('calendar_sources')
        .select('*')
        .eq('owner_id', auth.user.id)
        .order('is_primary', { ascending: false })
        .order('is_shared', { ascending: false })
        .order('name', { ascending: true }),
      auth.supabase
        .from('lists')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true }),
      loadTokenStatus(),
    ]);

  const currentPersonKey: PersonKey = contactContext?.currentPersonKey ?? 'maya';
  const defaultBorderStyle: BoxBorderStyle =
    getDefaultBorderStyle(currentPersonKey);
  const defaultColorScheme: ColorSchemeId =
    getDefaultColorScheme(currentPersonKey);
  const defaultLayoutStyle: LayoutStyle = 'bento';
  const defaultBackgroundStyle: BackgroundStyle = 'solid';

  let currentProfile: SettingsProfile = {
    id: auth.user.id,
    display_name: '',
    phone: null,
    facetime_handle: null,
    cashapp_handle: null,
    paypal_handle: null,
    theme_mode: 'system',
    border_style: defaultBorderStyle,
    color_scheme: defaultColorScheme,
    layout_style: defaultLayoutStyle,
    background_style: defaultBackgroundStyle,
    dashboard_widget_order: null,
    dashboard_widget_sizes: {},
    notification_prefs: { ...DEFAULT_NOTIFICATION_PREFS },
  };

  const matchedProfileRow =
    cachedProfiles.find((row) => row.id === auth.user.id) ?? null;

  if (matchedProfileRow) {
    const raw = matchedProfileRow;
    const mergedCurrent = contactContext?.currentContact;
    currentProfile = {
      id: raw.id,
      display_name:
        mergedCurrent?.displayName?.trim() || raw.display_name?.trim() || '',
      phone: mergedCurrent?.phone ?? raw.phone ?? null,
      facetime_handle:
        mergedCurrent?.facetimeHandle ?? raw.facetime_handle ?? null,
      cashapp_handle:
        mergedCurrent?.cashappHandle ?? raw.cashapp_handle ?? null,
      paypal_handle: mergedCurrent?.paypalHandle ?? raw.paypal_handle ?? null,
      theme_mode: parseThemeMode(raw.theme_mode),
      border_style: resolveBorderStyle(raw.border_style, currentPersonKey),
      color_scheme: resolveColorScheme(raw.color_scheme, currentPersonKey),
      layout_style: resolveLayoutStyle(raw.layout_style),
      background_style: resolveBackgroundStyle(raw.background_style),
      dashboard_widget_order: parseWidgetOrder(raw.dashboard_widget_order),
      dashboard_widget_sizes: parseWidgetSizes(raw.dashboard_widget_sizes),
      notification_prefs: parseNotificationPrefs(raw.notification_prefs),
    };
  } else if (contactContext?.currentContact) {
    const mergedCurrent = contactContext.currentContact;
    currentProfile = {
      ...currentProfile,
      display_name: mergedCurrent.displayName,
      phone: mergedCurrent.phone,
      facetime_handle: mergedCurrent.facetimeHandle,
      cashapp_handle: mergedCurrent.cashappHandle,
      paypal_handle: mergedCurrent.paypalHandle,
    };
  }

  const partnerPersonKey = getPartnerPersonKey(currentPersonKey);
  const partnerContact: HouseholdContactRecord =
    contactContext?.partnerContact ?? {
      personKey: partnerPersonKey,
      displayName: getDefaultDisplayName(partnerPersonKey),
      phone: null,
      facetimeHandle: null,
      cashappHandle: null,
      paypalHandle: null,
    };

  const calendarSources = (
    !sourcesRes.error && Array.isArray(sourcesRes.data) ? sourcesRes.data : []
  ) as CalendarSourceRow[];

  const allLists = (
    !listsRes.error && Array.isArray(listsRes.data) ? listsRes.data : []
  ) as ListRow[];

  const { calendarConnected, needsReconnect } = tokenStatus;

  return (
    <SettingsClient
      currentUserId={auth.user.id}
      currentPersonKey={currentPersonKey}
      initialProfile={currentProfile}
      partnerContact={partnerContact}
      initialCalendarSources={calendarSources}
      initialCalendarConnected={calendarConnected}
      initialNeedsReconnect={needsReconnect}
      allLists={allLists}
    />
  );
}
