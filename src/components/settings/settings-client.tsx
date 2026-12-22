'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowDown,
  ArrowUp,
  Bell,
  CalendarDays,
  Check,
  CloudOff,
  LayoutGrid,
  LogOut,
  Monitor,
  Moon,
  RefreshCw,
  Sparkles,
  Sun,
  UserRound,
  Wifi,
} from '@/components/icons';
import {
  MORNING_DIGEST_HOUR_OPTIONS,
  formatDigestHourLabel,
} from '@/lib/push/morning-digest';
import {
  BUILTIN_HOME_WIDGETS,
  TOOL_HOME_WIDGETS,
  getHomeWidgetLabel,
  resolveHomeWidgetOrder,
  resolveWidgetSize,
} from '@/lib/home/widgets';
import { WidgetSizeSlider } from '@/components/home/widget-size-slider';
import type {
  HouseholdContactRecord,
  PersonKey,
} from '@/lib/household/partner-contact';
import {
  ALL_LAYOUT_STYLES,
  DEFAULT_LAYOUT_STYLE,
  getLayoutStyleLabel,
} from '@/lib/layout-style';
import {
  ALL_BACKGROUND_STYLES,
  DEFAULT_BACKGROUND_STYLE,
  getBackgroundStyleLabel,
} from '@/lib/background-style';
import {
  ALL_BORDER_STYLES,
  getBorderStyleLabel,
  getDefaultBorderStyle,
} from '@/lib/border-style';
import {
  COLOR_SCHEMES,
  getColorSchemeById,
  getDefaultColorScheme,
  type ColorSchemeDefinition,
} from '@/lib/color-schemes';
import {
  useBackgroundStyle,
  useBorderStyle,
  useColorScheme,
  useLayoutStyle,
  useOfflineSyncContext,
  usePartnerContact,
} from '@/components/layout/authenticated-shell';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';
import { useTheme } from '@/components/theme-provider';
import {
  formatShortTimestamp,
  tryCreateBrowserSupabaseClient,
} from '@/lib/home/client-utils';
import { clearAllOfflineData } from '@/lib/offline/db';
import {
  getPushOnboardingState,
  hasBrowserPushSupport,
  subscribeToPushNotifications,
  unsubscribeFromPushNotifications,
  type PushOnboardingState,
} from '@/lib/push/subscribe';
import { THEME_STORAGE_KEY } from '@/lib/theme';
import type {
  BackgroundStyle,
  BoxBorderStyle,
  CalendarSourceRow,
  ColorSchemeId,
  HomeWidgetSizeMap,
  LayoutStyle,
  ListRow,
  NotificationPrefs,
  ThemeMode,
} from '@/lib/types/domain';

export interface SettingsProfile {
  id: string;
  display_name: string;
  phone: string | null;
  facetime_handle: string | null;
  cashapp_handle: string | null;
  paypal_handle: string | null;
  theme_mode: ThemeMode;
  border_style?: BoxBorderStyle;
  color_scheme?: ColorSchemeId;
  layout_style?: LayoutStyle;
  background_style?: BackgroundStyle;
  dashboard_widget_order: string[] | null;
  dashboard_widget_sizes?: HomeWidgetSizeMap;
  notification_prefs: NotificationPrefs;
}

export interface SettingsClientProps {
  currentUserId: string;
  currentPersonKey: PersonKey;
  initialProfile: SettingsProfile;
  partnerContact: HouseholdContactRecord;
  initialCalendarSources: CalendarSourceRow[];
  initialCalendarConnected: boolean;
  initialNeedsReconnect: boolean;
  allLists: ListRow[];
}

interface SectionMessage {
  kind: 'success' | 'error' | 'info';
  text: string;
}

const THEME_OPTIONS: ReadonlyArray<{
  mode: ThemeMode;
  label: string;
  description: string;
  Icon: typeof Monitor;
}> = [
  {
    mode: 'system',
    label: 'System',
    description: 'Match iOS / macOS appearance',
    Icon: Monitor,
  },
  {
    mode: 'light',
    label: 'Light',
    description: 'Bright soft pastel canvas',
    Icon: Sun,
  },
  {
    mode: 'dark',
    label: 'Dark',
    description: 'Deep dark palette',
    Icon: Moon,
  },
];

function ColorSchemePreviewBox({ scheme }: { scheme: ColorSchemeDefinition }) {
  const { light, dark } = scheme.preview;
  return (
    <div
      aria-hidden="true"
      className="grid h-14 w-full grid-cols-2 overflow-hidden rounded-xl border border-black/10 dark:border-white/15"
    >
      {/* Light half */}
      <div
        className="flex flex-col justify-between p-1.5"
        style={{ backgroundColor: light.canvas }}
      >
        <div
          className="flex items-center gap-1 rounded-md px-1.5 py-1 shadow-2xs"
          style={{ backgroundColor: light.surface }}
        >
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: light.accent }}
          />
          <span
            className="h-1.5 flex-1 rounded-full"
            style={{ backgroundColor: light.accentSoft }}
          />
        </div>
        <div className="flex items-center gap-1">
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: light.accent }}
          />
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: light.secondary }}
          />
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: light.moss }}
          />
        </div>
      </div>
      {/* Dark half */}
      <div
        className="flex flex-col justify-between p-1.5"
        style={{ backgroundColor: dark.canvas }}
      >
        <div
          className="flex items-center gap-1 rounded-md px-1.5 py-1"
          style={{ backgroundColor: dark.surface }}
        >
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: dark.accent }}
          />
          <span
            className="h-1.5 flex-1 rounded-full"
            style={{ backgroundColor: dark.accentSoft }}
          />
        </div>
        <div className="flex items-center gap-1">
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: dark.accent }}
          />
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: dark.secondary }}
          />
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: dark.moss }}
          />
        </div>
      </div>
    </div>
  );
}

function LayoutStylePreview({ style }: { style: LayoutStyle }) {
  if (style === 'bento') {
    return (
      <div
        aria-hidden="true"
        className="grid h-12 w-14 shrink-0 grid-cols-2 gap-1 rounded-lg border border-border-subtle bg-canvas p-1"
      >
        <span className="col-span-2 h-2 rounded-sm bg-sage/70" />
        <span className="rounded-sm bg-surface ring-1 ring-border-subtle" />
        <span className="rounded-sm bg-sage-soft ring-1 ring-border-subtle" />
        <span className="col-span-2 h-2.5 rounded-sm bg-surface ring-1 ring-border-subtle" />
      </div>
    );
  }
  return (
    <div
      aria-hidden="true"
      className="flex h-12 w-14 shrink-0 flex-col gap-1.5 rounded-lg border-2 border-border-control/40 bg-canvas p-1.5"
    >
      <span className="h-3 rounded-md bg-surface ring-1 ring-border-subtle" />
      <span className="flex-1 rounded-md bg-surface ring-1 ring-border-subtle" />
    </div>
  );
}

function BorderStyleSwatch({ style }: { style: BoxBorderStyle }) {
  if (style === 'clean') {
    return (
      <span
        aria-hidden="true"
        className="inline-flex h-7 w-9 shrink-0 items-center justify-center rounded-lg border border-border-control/70 bg-surface"
      >
        <span className="h-2.5 w-4 rounded-sm bg-surface-muted" />
      </span>
    );
  }
  if (style === 'nails') {
    return (
      <svg
        viewBox="0 0 36 28"
        width="36"
        height="28"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M5 22 L28 6"
          stroke="#252830"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <path
          d="M5 22 L28 6"
          stroke="#8A94A3"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <path
          d="M5 6 L28 22"
          stroke="#252830"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <path
          d="M5 6 L28 22"
          stroke="#CED6E0"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <ellipse
          cx="6"
          cy="6.5"
          rx="4"
          ry="2.8"
          transform="rotate(-30 6 6.5)"
          fill="#CED6E0"
          stroke="#252830"
          strokeWidth="1.2"
        />
        <ellipse
          cx="6"
          cy="21.5"
          rx="4"
          ry="2.8"
          transform="rotate(30 6 21.5)"
          fill="#8A94A3"
          stroke="#252830"
          strokeWidth="1.2"
        />
      </svg>
    );
  }

  if (style === 'ferns') {
    return (
      <svg
        viewBox="0 0 36 28"
        width="36"
        height="28"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M3 20 C 12 14, 24 10, 33 7"
          fill="none"
          stroke="#2A4738"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path
          d="M9 17 C 7 10, 12 7, 14 13 Z"
          fill="#5A8E62"
          stroke="#2A4738"
          strokeWidth="1"
        />
        <path
          d="M18 13 C 16 6, 22 4, 23 10 Z"
          fill="#72B495"
          stroke="#2A4738"
          strokeWidth="1"
        />
        <path
          d="M15 16 C 19 18, 20 22, 14 21 Z"
          fill="#437860"
          stroke="#2A4738"
          strokeWidth="1"
        />
        <circle cx="27" cy="20" r="3.4" fill="#6D93B8" stroke="#2E425B" strokeWidth="1" />
        <circle cx="26" cy="19" r="1" fill="#DCEAF7" />
      </svg>
    );
  }

  if (style === 'constellations') {
    return (
      <svg
        viewBox="0 0 36 28"
        width="36"
        height="28"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M4 18 L16 8 L28 19 L33 9"
          fill="none"
          stroke="#89A4F5"
          strokeWidth="1.6"
          strokeDasharray="3 2"
          strokeLinecap="round"
        />
        <path
          d="M16 2 L18 7.5 L23.5 9.5 L18 11.5 L16 17 L14 11.5 L8.5 9.5 L14 7.5 Z"
          fill="#F2D480"
          stroke="#7D6333"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
        <circle cx="6" cy="19" r="2.2" fill="#9F7AEA" stroke="#4D3480" strokeWidth="0.9" />
        <circle cx="28" cy="19" r="2.4" fill="#C1A0F8" stroke="#4D3480" strokeWidth="0.9" />
      </svg>
    );
  }

  if (style === 'yarn') {
    return (
      <svg
        viewBox="0 0 36 28"
        width="36"
        height="28"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M3 17 C 10 25, 22 6, 33 15"
          fill="none"
          stroke="#365373"
          strokeWidth="5.6"
          strokeLinecap="round"
        />
        <path
          d="M3 17 C 10 25, 22 6, 33 15"
          fill="none"
          stroke="#5E8FC2"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path
          d="M3 12 C 12 4, 24 23, 33 12"
          fill="none"
          stroke="#472E66"
          strokeWidth="5.6"
          strokeLinecap="round"
        />
        <path
          d="M3 12 C 12 4, 24 23, 33 12"
          fill="none"
          stroke="#8C67BA"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <circle cx="27" cy="19" r="4.8" fill="#7D5BA6" stroke="#3B2654" strokeWidth="1.1" />
        <path d="M25.2 17.2 L28.8 20.8 M28.8 17.2 L25.2 20.8" stroke="#F8F3FC" strokeWidth="1.2" strokeLinecap="round" />
      </svg>
    );
  }

  if (style === 'waves') {
    return (
      <svg
        viewBox="0 0 36 28"
        width="36"
        height="28"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M2 10 Q9 4, 18 10 T34 10"
          fill="none"
          stroke="#2E6F7E"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path
          d="M2 18 Q9 12, 18 18 T34 18"
          fill="none"
          stroke="#5BA8B8"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (style === 'stitches') {
    return (
      <svg
        viewBox="0 0 36 28"
        width="36"
        height="28"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="3"
          y="4"
          width="30"
          height="20"
          rx="5"
          fill="none"
          stroke="#3E7560"
          strokeWidth="2.4"
          strokeDasharray="5 3"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (style === 'double') {
    return (
      <span
        aria-hidden="true"
        className="inline-flex h-7 w-9 shrink-0 items-center justify-center rounded-lg border-[3px] border-double border-sage-ink bg-surface"
      >
        <span className="h-2.5 w-4 rounded-sm bg-sage-soft" />
      </span>
    );
  }

  if (style === 'glow') {
    return (
      <span
        aria-hidden="true"
        className="inline-flex h-7 w-9 shrink-0 items-center justify-center rounded-lg border border-sage bg-surface shadow-[0_0_8px_var(--accent)]"
      >
        <span className="h-2.5 w-4 rounded-sm bg-sage-soft" />
      </span>
    );
  }

  return (
    <svg
      viewBox="0 0 36 28"
      width="36"
      height="28"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d="M3 16 C 10 7, 22 23, 33 12"
        fill="none"
        stroke="#4B2E1B"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path
        d="M3 16 C 10 7, 22 23, 33 12"
        fill="none"
        stroke="#926441"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M11 11 C 9 4, 17 2, 19 8 C 20 11, 15 13, 11 11 Z"
        fill="#4D7E5F"
        stroke="#2E543D"
        strokeWidth="1"
      />
      <circle cx="24" cy="17" r="4.2" fill="#F2A7B5" stroke="#9B5568" strokeWidth="1" />
      <circle cx="24" cy="17" r="1.7" fill="#F4CE6A" />
    </svg>
  );
}

const NOTIFICATION_TOGGLES: ReadonlyArray<{
  key: keyof NotificationPrefs;
  label: string;
  description: string;
}> = [
  {
    key: 'chat',
    label: 'Chat messages',
    description: 'New texts, photos, videos, files, and GIFs',
  },
  {
    key: 'nudge',
    label: 'Mabel Nudges',
    description: 'Quick illustrated check-ins like "On my way home"',
  },
  {
    key: 'calendar',
    label: 'Calendar',
    description: 'Shared event invites, updates, and reminders',
  },
  {
    key: 'push_google_synced_reminders',
    label: 'Push reminders for Google-synced events',
    description:
      'Get Mab\'s Place push alerts for events synced from Google Calendar too',
  },
  {
    key: 'list_tag',
    label: 'List tags',
    description: 'When your partner tags you on a list item',
  },
  {
    key: 'tiebreaker',
    label: 'Tiebreaker',
    description: 'When it is your turn to pick from 3 options',
  },
];

function emptyToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function StatusNote({ message }: { message: SectionMessage | null }) {
  if (!message) return null;
  const styles =
    message.kind === 'error'
      ? 'border-blush/60 bg-blush-soft text-ink'
      : message.kind === 'success'
        ? 'border-sage/40 bg-sage-soft text-sage-ink'
        : 'border-border-subtle bg-surface-muted text-ink';
  return (
    <div
      role={message.kind === 'error' ? 'alert' : 'status'}
      className={`rounded-2xl border px-3.5 py-2 text-xs font-medium ${styles}`}
    >
      {message.text}
    </div>
  );
}

export function SettingsClient({
  currentUserId,
  currentPersonKey,
  initialProfile,
  partnerContact,
  initialCalendarSources,
  initialCalendarConnected,
  initialNeedsReconnect,
  allLists,
}: SettingsClientProps) {
  const router = useRouter();
  const { mode: activeThemeMode, setMode: setThemeMode } = useTheme();
  const { borderStyle: activeBorderStyle, setBorderStyle } = useBorderStyle();
  const { colorScheme: activeColorScheme, setColorScheme } = useColorScheme();
  const { layoutStyle: activeLayoutStyle, setLayoutStyle } = useLayoutStyle();
  const { backgroundStyle: activeBackgroundStyle, setBackgroundStyle } =
    useBackgroundStyle();
  const { setPartnerContact } = usePartnerContact();
  const { isOnline, pendingCount, isSyncing, triggerSync } =
    useOfflineSyncContext();

  // 1. Appearance
  const [hydrated, setHydrated] = useState(false);
  const [selectedTheme, setSelectedTheme] = useState<ThemeMode>(
    initialProfile.theme_mode
  );
  const [themeMessage, setThemeMessage] = useState<SectionMessage | null>(null);
  const [savingTheme, setSavingTheme] = useState(false);
  const [selectedColorScheme, setSelectedColorScheme] =
    useState<ColorSchemeId>(
      initialProfile.color_scheme ?? getDefaultColorScheme(currentPersonKey)
    );
  const [schemeMessage, setSchemeMessage] = useState<SectionMessage | null>(
    null
  );
  const [savingColorScheme, setSavingColorScheme] = useState(false);
  const [selectedBorderStyle, setSelectedBorderStyle] =
    useState<BoxBorderStyle>(
      initialProfile.border_style ?? getDefaultBorderStyle(currentPersonKey)
    );
  const [borderMessage, setBorderMessage] = useState<SectionMessage | null>(
    null
  );
  const [savingBorderStyle, setSavingBorderStyle] = useState(false);
  const [selectedLayoutStyle, setSelectedLayoutStyle] = useState<LayoutStyle>(
    initialProfile.layout_style ?? DEFAULT_LAYOUT_STYLE
  );
  const [layoutMessage, setLayoutMessage] = useState<SectionMessage | null>(
    null
  );
  const [savingLayoutStyle, setSavingLayoutStyle] = useState(false);
  const [selectedBackgroundStyle, setSelectedBackgroundStyle] =
    useState<BackgroundStyle>(
      initialProfile.background_style ?? DEFAULT_BACKGROUND_STYLE
    );
  const [backgroundMessage, setBackgroundMessage] =
    useState<SectionMessage | null>(null);
  const [savingBackgroundStyle, setSavingBackgroundStyle] = useState(false);
  const hydratedThemeRef = useRef(false);

  useEffect(() => {
    setSelectedColorScheme(activeColorScheme);
  }, [activeColorScheme]);

  useEffect(() => {
    setSelectedBorderStyle(activeBorderStyle);
  }, [activeBorderStyle]);

  useEffect(() => {
    setSelectedLayoutStyle(activeLayoutStyle);
  }, [activeLayoutStyle]);

  useEffect(() => {
    setSelectedBackgroundStyle(activeBackgroundStyle);
  }, [activeBackgroundStyle]);

  useEffect(() => {
    setHydrated(true);
    if (!hydratedThemeRef.current) {
      hydratedThemeRef.current = true;
      try {
        const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
        if (!stored && initialProfile.theme_mode !== 'system') {
          setThemeMode(initialProfile.theme_mode);
          setSelectedTheme(initialProfile.theme_mode);
          return;
        }
      } catch {
        // Ignore storage access errors.
      }
    }
    setSelectedTheme(activeThemeMode);
  }, [activeThemeMode, initialProfile.theme_mode, setThemeMode]);

  // 2. Contact & Payment Handles
  const [displayName, setDisplayName] = useState(initialProfile.display_name);
  const [phone, setPhone] = useState(initialProfile.phone ?? '');
  const [facetimeHandle, setFacetimeHandle] = useState(
    initialProfile.facetime_handle ?? ''
  );
  const [cashappHandle, setCashappHandle] = useState(
    initialProfile.cashapp_handle ?? ''
  );
  const [paypalHandle, setPaypalHandle] = useState(
    initialProfile.paypal_handle ?? ''
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState<SectionMessage | null>(
    null
  );

  // 2b. Partner Contact & Payment Handles (editable even before partner signs in)
  const [partnerDisplayName, setPartnerDisplayName] = useState(
    partnerContact.displayName
  );
  const [partnerPhone, setPartnerPhone] = useState(partnerContact.phone ?? '');
  const [partnerFacetimeHandle, setPartnerFacetimeHandle] = useState(
    partnerContact.facetimeHandle ?? ''
  );
  const [partnerCashappHandle, setPartnerCashappHandle] = useState(
    partnerContact.cashappHandle ?? ''
  );
  const [partnerPaypalHandle, setPartnerPaypalHandle] = useState(
    partnerContact.paypalHandle ?? ''
  );
  const [savingPartner, setSavingPartner] = useState(false);
  const [partnerMessage, setPartnerMessage] = useState<SectionMessage | null>(
    null
  );

  // 3. Google Calendar Sources
  const [calendarSources, setCalendarSources] = useState<CalendarSourceRow[]>(
    initialCalendarSources
  );
  const [availableGoogleCalendars, setAvailableGoogleCalendars] = useState<
    Array<{
      id: string;
      summary: string;
      primary: boolean;
      accessRole: string;
      backgroundColor: string;
      selected: boolean;
      persisted: boolean;
    }>
  >([]);
  const [enablingCalendarId, setEnablingCalendarId] = useState<string | null>(
    null
  );
  const [calendarConnected, setCalendarConnected] = useState(
    initialCalendarConnected
  );
  const [needsReconnect, setNeedsReconnect] = useState(initialNeedsReconnect);
  const [syncingCalendar, setSyncingCalendar] = useState(false);
  const [reconnectingGoogle, setReconnectingGoogle] = useState(false);
  const [togglingSourceId, setTogglingSourceId] = useState<string | null>(null);
  const [calendarMessage, setCalendarMessage] = useState<SectionMessage | null>(
    null
  );

  const [loadingGoogleCalendars, setLoadingGoogleCalendars] = useState(false);

  async function handleBrowseGoogleCalendars() {
    if (!calendarConnected || needsReconnect || typeof fetch !== 'function') {
      return;
    }
    setLoadingGoogleCalendars(true);
    setCalendarMessage(null);
    try {
      const res = await fetch('/api/calendar/sync?include_google=1');
      const payload = (await res.json().catch(() => null)) as {
        needs_reconnect?: boolean;
        error?: string;
        google_calendars?: Array<{
          id: string;
          summary: string;
          primary: boolean;
          accessRole: string;
          backgroundColor: string;
          selected: boolean;
          persisted: boolean;
        }>;
      } | null;
      if (!res.ok || !payload) {
        setCalendarMessage({
          kind: 'error',
          text: payload?.error ?? "Couldn't load calendars from Google right now.",
        });
        return;
      }
      if (payload.needs_reconnect) {
        setNeedsReconnect(true);
        return;
      }
      if (Array.isArray(payload.google_calendars)) {
        const extra = payload.google_calendars.filter(
          (cal) => !cal.primary && !cal.persisted
        );
        setAvailableGoogleCalendars(extra);
        if (extra.length === 0) {
          setCalendarMessage({
            kind: 'success',
            text: 'All of your Google calendars are already listed above.',
          });
        }
      }
    } catch {
      setCalendarMessage({
        kind: 'error',
        text: "Couldn't reach Google Calendar right now.",
      });
    } finally {
      setLoadingGoogleCalendars(false);
    }
  }

  // 4. Notifications
  const [pushState, setPushState] = useState<PushOnboardingState | null>(null);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [updatingPush, setUpdatingPush] = useState(false);
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>(
    initialProfile.notification_prefs
  );
  const [notifMessage, setNotifMessage] = useState<SectionMessage | null>(null);
  const [testingDigest, setTestingDigest] = useState(false);
  const [digestPreview, setDigestPreview] = useState<{
    title: string;
    body: string;
    sent: number;
  } | null>(null);

  useEffect(() => {
    let active = true;
    const state = getPushOnboardingState();
    setPushState(state);

    if (hasBrowserPushSupport()) {
      navigator.serviceWorker.ready
        .then((registration) => registration.pushManager.getSubscription())
        .then((subscription) => {
          if (active) setIsSubscribed(Boolean(subscription));
        })
        .catch(() => {
          if (active) setIsSubscribed(false);
        });
    }

    return () => {
      active = false;
    };
  }, []);

  // 5. Home Dashboard Widgets
  const [draftWidgetOrder, setDraftWidgetOrder] = useState<string[]>(() =>
    resolveHomeWidgetOrder(initialProfile.dashboard_widget_order, allLists).map(
      (widget) => widget.id
    )
  );
  const [draftWidgetSizes, setDraftWidgetSizes] = useState<HomeWidgetSizeMap>(
    () => ({ ...(initialProfile.dashboard_widget_sizes ?? {}) })
  );
  const [savingWidgets, setSavingWidgets] = useState(false);
  const [widgetMessage, setWidgetMessage] = useState<SectionMessage | null>(
    null
  );

  const orderedActiveWidgets = useMemo(
    () =>
      draftWidgetOrder.length === 0
        ? []
        : resolveHomeWidgetOrder(draftWidgetOrder, allLists).filter((widget) =>
            draftWidgetOrder.includes(widget.id)
          ),
    [allLists, draftWidgetOrder]
  );

  const availableToolWidgets = useMemo(
    () =>
      TOOL_HOME_WIDGETS.filter(
        (widget) => !draftWidgetOrder.includes(widget.id)
      ),
    [draftWidgetOrder]
  );

  const availableBuiltinWidgets = useMemo(
    () =>
      BUILTIN_HOME_WIDGETS.filter(
        (widget) => !draftWidgetOrder.includes(widget.id)
      ),
    [draftWidgetOrder]
  );

  const unpinnedLists = useMemo(
    () => allLists.filter((list) => !draftWidgetOrder.includes(list.id)),
    [allLists, draftWidgetOrder]
  );

  // 6. Account sign out
  const [signingOut, setSigningOut] = useState(false);
  const [accountMessage, setAccountMessage] = useState<SectionMessage | null>(
    null
  );

  async function handleSelectTheme(nextMode: ThemeMode) {
    setSelectedTheme(nextMode);
    setThemeMode(nextMode);
    setThemeMessage(null);

    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setThemeMessage({
        kind: 'info',
        text: 'Updated on this device — will persist once connected.',
      });
      return;
    }

    setSavingTheme(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ theme_mode: nextMode })
        .eq('id', currentUserId);
      if (error) throw error;
      setThemeMessage({
        kind: 'success',
        text: `Theme saved as ${nextMode}.`,
      });
    } catch {
      setThemeMessage({
        kind: 'error',
        text: "Updated locally, but couldn't save theme preference to Supabase.",
      });
    } finally {
      setSavingTheme(false);
    }
  }

  async function handleSelectColorScheme(nextScheme: ColorSchemeId) {
    const scheme = getColorSchemeById(nextScheme);
    const defaultBorder = scheme.defaultBorder;
    setSelectedColorScheme(nextScheme);
    setColorScheme(nextScheme);
    setSelectedBorderStyle(defaultBorder);
    setBorderStyle(defaultBorder);
    setSchemeMessage(null);
    setBorderMessage(null);

    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setSchemeMessage({
        kind: 'info',
        text: `Previewing ${scheme.name} on this device — will save once connected.`,
      });
      return;
    }

    setSavingColorScheme(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ color_scheme: nextScheme, border_style: defaultBorder })
        .eq('id', currentUserId);
      if (error) throw error;
      setSchemeMessage({
        kind: 'success',
        text: `Switched to ${scheme.name} with ${getBorderStyleLabel(defaultBorder)} border — you can mix & match any border below!`,
      });
    } catch {
      setSchemeMessage({
        kind: 'error',
        text: "Updated locally, but couldn't save color theme to Supabase.",
      });
    } finally {
      setSavingColorScheme(false);
    }
  }

  async function handleSelectBorderStyle(nextStyle: BoxBorderStyle) {
    setSelectedBorderStyle(nextStyle);
    setBorderStyle(nextStyle);
    setBorderMessage(null);

    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setBorderMessage({
        kind: 'info',
        text: 'Updated on this device — will save once connected.',
      });
      return;
    }

    setSavingBorderStyle(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ border_style: nextStyle })
        .eq('id', currentUserId);
      if (error) throw error;
      setBorderMessage({
        kind: 'success',
        text: `Box border saved as ${getBorderStyleLabel(nextStyle)}.`,
      });
    } catch {
      setBorderMessage({
        kind: 'error',
        text: "Updated locally, but couldn't save border preference to Supabase.",
      });
    } finally {
      setSavingBorderStyle(false);
    }
  }

  async function handleSelectLayoutStyle(nextStyle: LayoutStyle) {
    setSelectedLayoutStyle(nextStyle);
    setLayoutStyle(nextStyle);
    setLayoutMessage(null);

    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setLayoutMessage({
        kind: 'info',
        text: 'Updated on this device — will save once connected.',
      });
      return;
    }

    setSavingLayoutStyle(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ layout_style: nextStyle })
        .eq('id', currentUserId);
      if (error) throw error;
      setLayoutMessage({
        kind: 'success',
        text: `Layout switched to ${getLayoutStyleLabel(nextStyle)}.`,
      });
    } catch {
      setLayoutMessage({
        kind: 'error',
        text: "Updated locally, but couldn't save layout preference to Supabase.",
      });
    } finally {
      setSavingLayoutStyle(false);
    }
  }

  async function handleSelectBackgroundStyle(nextBg: BackgroundStyle) {
    setSelectedBackgroundStyle(nextBg);
    setBackgroundStyle(nextBg);
    setBackgroundMessage(null);

    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setBackgroundMessage({
        kind: 'info',
        text: 'Updated on this device — will save once connected.',
      });
      return;
    }

    setSavingBackgroundStyle(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ background_style: nextBg })
        .eq('id', currentUserId);
      if (error) throw error;
      setBackgroundMessage({
        kind: 'success',
        text: `Canvas background saved as ${getBackgroundStyleLabel(nextBg)}.`,
      });
    } catch {
      setBackgroundMessage({
        kind: 'error',
        text: "Updated locally, but couldn't save background preference to Supabase.",
      });
    } finally {
      setSavingBackgroundStyle(false);
    }
  }

  async function handleSaveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setProfileMessage({
        kind: 'error',
        text: "Couldn't save your profile while offline — try again when connected.",
      });
      return;
    }

    setSavingProfile(true);
    setProfileMessage(null);

    try {
      const trimmedName = displayName.trim();
      const cleanPhone = emptyToNull(phone);
      const cleanFacetime = emptyToNull(facetimeHandle);
      const cleanCashapp = emptyToNull(cashappHandle);
      const cleanPaypal = emptyToNull(paypalHandle);

      const { error } = await supabase
        .from('profiles')
        .update({
          display_name: trimmedName,
          phone: cleanPhone,
          facetime_handle: cleanFacetime,
          cashapp_handle: cleanCashapp,
          paypal_handle: cleanPaypal,
        })
        .eq('id', currentUserId);

      if (error) throw error;

      const { error: contactError } = await supabase
        .from('household_contacts')
        .upsert(
          {
            person_key: currentPersonKey,
            display_name:
              trimmedName || (currentPersonKey === 'maya' ? 'Maya' : 'Sheridan'),
            phone: cleanPhone,
            facetime_handle: cleanFacetime,
            cashapp_handle: cleanCashapp,
            paypal_handle: cleanPaypal,
            updated_by: currentUserId,
          },
          { onConflict: 'person_key' }
        );

      if (contactError) throw contactError;

      setProfileMessage({
        kind: 'success',
        text: 'Saved your contact details and payment handles.',
      });
      router.refresh();
    } catch {
      setProfileMessage({
        kind: 'error',
        text: "Couldn't save your contact details right now. Please try again.",
      });
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleSavePartner(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setPartnerMessage({
        kind: 'error',
        text: "Couldn't save partner handles while offline — try again when connected.",
      });
      return;
    }

    setSavingPartner(true);
    setPartnerMessage(null);

    try {
      const defaultName =
        partnerContact.personKey === 'maya' ? 'Maya' : 'Sheridan';
      const trimmedName = partnerDisplayName.trim() || defaultName;
      const { error } = await supabase.from('household_contacts').upsert(
        {
          person_key: partnerContact.personKey,
          display_name: trimmedName,
          phone: emptyToNull(partnerPhone),
          facetime_handle: emptyToNull(partnerFacetimeHandle),
          cashapp_handle: emptyToNull(partnerCashappHandle),
          paypal_handle: emptyToNull(partnerPaypalHandle),
          updated_by: currentUserId,
        },
        { onConflict: 'person_key' }
      );
      if (error) throw error;

      setPartnerDisplayName(trimmedName);
      setPartnerContact({
        partnerName: trimmedName,
        phone: emptyToNull(partnerPhone),
        facetimeHandle: emptyToNull(partnerFacetimeHandle),
      });
      setPartnerMessage({
        kind: 'success',
        text: `Saved ${trimmedName}'s contact details and payment handles.`,
      });
      router.refresh();
    } catch {
      setPartnerMessage({
        kind: 'error',
        text: "Couldn't save partner handles right now. Please try again.",
      });
    } finally {
      setSavingPartner(false);
    }
  }

  async function handleToggleCalendarSource(source: CalendarSourceRow) {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setCalendarMessage({
        kind: 'error',
        text: "Couldn't update calendar sources while offline.",
      });
      return;
    }

    const nextEnabled = !source.is_enabled;
    setTogglingSourceId(source.id);
    setCalendarMessage(null);
    setCalendarSources((prev) =>
      prev.map((row) =>
        row.id === source.id ? { ...row, is_enabled: nextEnabled } : row
      )
    );

    try {
      const { error } = await supabase
        .from('calendar_sources')
        .update({ is_enabled: nextEnabled })
        .eq('id', source.id)
        .eq('owner_id', currentUserId);
      if (error) throw error;
    } catch {
      setCalendarSources((prev) =>
        prev.map((row) =>
          row.id === source.id ? { ...row, is_enabled: source.is_enabled } : row
        )
      );
      setCalendarMessage({
        kind: 'error',
        text: "Couldn't update that calendar source. Please try again.",
      });
    } finally {
      setTogglingSourceId(null);
    }
  }

  async function handleSyncCalendarNow() {
    setSyncingCalendar(true);
    setCalendarMessage(null);

    try {
      const response = await fetch('/api/calendar/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        code?: string;
        needs_reconnect?: boolean;
        synced_sources?: number;
        upserted_events?: number;
        sources?: CalendarSourceRow[];
        message?: string;
        error?: string;
      };

      if (!response.ok) {
        setCalendarMessage({
          kind: 'error',
          text: payload.error ?? 'Could not sync Google Calendar right now.',
        });
        return;
      }

      if (payload.code === 'NEEDS_RECONNECT' || payload.needs_reconnect) {
        setNeedsReconnect(true);
        setCalendarMessage({
          kind: 'info',
          text:
            payload.message ??
            'Reconnect Google Calendar to resume syncing. Your cached events are safe.',
        });
        return;
      }

      setCalendarConnected(true);
      setNeedsReconnect(false);

      if (Array.isArray(payload.sources)) {
        const ownUpdates = payload.sources.filter(
          (source) => source.owner_id === currentUserId
        );
        setCalendarSources((prev) => {
          const byId = new Map(prev.map((item) => [item.id, item]));
          for (const updated of ownUpdates) {
            byId.set(updated.id, updated);
          }
          return Array.from(byId.values()).sort((a, b) => {
            if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
            if (a.is_shared !== b.is_shared) return a.is_shared ? -1 : 1;
            return a.name.localeCompare(b.name);
          });
        });
      }

      const sourcesCount = payload.synced_sources ?? 0;
      const eventsCount = payload.upserted_events ?? 0;
      setCalendarMessage({
        kind: 'success',
        text: `Synced ${sourcesCount} ${sourcesCount === 1 ? 'calendar' : 'calendars'} (${eventsCount} ${eventsCount === 1 ? 'event' : 'events'} updated).`,
      });
    } catch {
      setCalendarMessage({
        kind: 'error',
        text: 'Unable to reach Google Calendar sync right now.',
      });
    } finally {
      setSyncingCalendar(false);
    }
  }

  async function handleEnableGoogleCalendar(googleCalendarId: string) {
    setEnablingCalendarId(googleCalendarId);
    setCalendarMessage(null);
    try {
      const response = await fetch('/api/calendar/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enable_calendar_ids: [googleCalendarId] }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        code?: string;
        needs_reconnect?: boolean;
        sources?: CalendarSourceRow[];
        message?: string;
        error?: string;
      };
      if (!response.ok) {
        setCalendarMessage({
          kind: 'error',
          text: payload.error ?? 'Could not add that Google calendar right now.',
        });
        return;
      }
      if (payload.code === 'NEEDS_RECONNECT' || payload.needs_reconnect) {
        setNeedsReconnect(true);
        setCalendarMessage({
          kind: 'info',
          text:
            payload.message ??
            'Reconnect Google Calendar to resume syncing. Your cached events are safe.',
        });
        return;
      }
      if (Array.isArray(payload.sources)) {
        const ownUpdates = payload.sources.filter(
          (source) => source.owner_id === currentUserId
        );
        setCalendarSources((prev) => {
          const byId = new Map(prev.map((item) => [item.id, item]));
          for (const updated of ownUpdates) {
            byId.set(updated.id, updated);
          }
          return Array.from(byId.values()).sort((a, b) => {
            if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
            if (a.is_shared !== b.is_shared) return a.is_shared ? -1 : 1;
            return a.name.localeCompare(b.name);
          });
        });
      }
      setAvailableGoogleCalendars((prev) =>
        prev.filter((cal) => cal.id !== googleCalendarId)
      );
      setCalendarMessage({
        kind: 'success',
        text: 'Added Google calendar to your synced sources.',
      });
    } catch {
      setCalendarMessage({
        kind: 'error',
        text: 'Unable to reach Google Calendar sync right now.',
      });
    } finally {
      setEnablingCalendarId(null);
    }
  }

  async function handleReconnectGoogleCalendar() {
    setReconnectingGoogle(true);
    setCalendarMessage(null);

    try {
      const supabase = tryCreateBrowserSupabaseClient();
      if (!supabase) {
        throw new Error('Supabase client unavailable');
      }
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=/settings`,
          scopes: 'https://www.googleapis.com/auth/calendar',
          queryParams: {
            access_type: 'offline',
            prompt: 'consent',
          },
        },
      });
      if (error) throw error;
    } catch {
      setCalendarMessage({
        kind: 'error',
        text: "Couldn't open Google Calendar reconnect. Please try again.",
      });
      setReconnectingGoogle(false);
    }
  }

  async function handleTogglePushSubscription() {
    setUpdatingPush(true);
    setNotifMessage(null);

    try {
      if (isSubscribed) {
        const ok = await unsubscribeFromPushNotifications();
        if (ok) {
          setIsSubscribed(false);
          setNotifMessage({
            kind: 'success',
            text: 'Push notifications turned off on this device.',
          });
        } else {
          setNotifMessage({
            kind: 'error',
            text: "Couldn't disable push notifications on this device.",
          });
        }
        return;
      }

      const result = await subscribeToPushNotifications();
      if (result.status === 'subscribed') {
        setIsSubscribed(true);
        setPushState({ status: 'granted', tip: null });
        setNotifMessage({
          kind: 'success',
          text: 'Push notifications enabled on this device.',
        });
      } else if (result.status === 'ios_needs_install') {
        setPushState({ status: 'ios_needs_install', tip: result.tip });
        setNotifMessage({
          kind: 'info',
          text:
            result.tip ??
            'Tap Share → Add to Home Screen to unlock iPhone push notifications!',
        });
      } else if (result.status === 'denied') {
        setPushState({ status: 'denied', tip: null });
        setNotifMessage({
          kind: 'error',
          text: 'Notifications are blocked in browser settings. Enable them for Mab\'s Place to receive alerts.',
        });
      } else if (result.status === 'missing_vapid_key') {
        setNotifMessage({
          kind: 'info',
          text: 'Push notifications are not configured yet (VAPID key missing).',
        });
      } else if (result.status === 'unsupported') {
        setPushState({ status: 'unsupported', tip: null });
        setNotifMessage({
          kind: 'info',
          text: 'This browser does not support Web Push notifications.',
        });
      } else {
        setNotifMessage({
          kind: 'error',
          text: result.error ?? 'Could not enable push notifications right now.',
        });
      }
    } finally {
      setUpdatingPush(false);
    }
  }

  async function handleToggleNotifPref(key: keyof NotificationPrefs) {
    const previous = notifPrefs;
    const updated: NotificationPrefs = {
      ...notifPrefs,
      [key]: !notifPrefs[key],
    };
    setNotifPrefs(updated);
    setNotifMessage(null);

    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setNotifPrefs(previous);
      setNotifMessage({
        kind: 'error',
        text: "Couldn't save notification preferences while offline.",
      });
      return;
    }

    try {
      const { error } = await supabase
        .from('profiles')
        .update({ notification_prefs: updated })
        .eq('id', currentUserId);
      if (error) throw error;
    } catch {
      setNotifPrefs(previous);
      setNotifMessage({
        kind: 'error',
        text: "Couldn't save notification preferences right now.",
      });
    }
  }

  async function handleUpdateDigestPrefs(
    patch: Partial<
      Pick<
        NotificationPrefs,
        'morning_digest' | 'morning_digest_hour' | 'morning_digest_timezone'
      >
    >
  ) {
    const detectedTz =
      Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York';
    const previous = notifPrefs;
    const updated: NotificationPrefs = {
      ...notifPrefs,
      morning_digest_timezone: detectedTz,
      ...patch,
    };
    setNotifPrefs(updated);
    setNotifMessage(null);

    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setNotifPrefs(previous);
      setNotifMessage({
        kind: 'error',
        text: "Couldn't save Morning Digest settings while offline.",
      });
      return;
    }

    try {
      const { error } = await supabase
        .from('profiles')
        .update({ notification_prefs: updated })
        .eq('id', currentUserId);
      if (error) throw error;
      setNotifMessage({
        kind: 'success',
        text: 'Morning Mabel Digest settings saved.',
      });
    } catch {
      setNotifPrefs(previous);
      setNotifMessage({
        kind: 'error',
        text: "Couldn't save Morning Digest settings right now.",
      });
    }
  }

  async function handlePreviewTestDigest() {
    setTestingDigest(true);
    setNotifMessage(null);
    try {
      const res = await fetch('/api/push/digest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sendPush: isSubscribed }),
      });
      const body = (await res.json().catch(() => null)) as {
        title?: string;
        body?: string;
        sent?: number;
        error?: string;
      } | null;
      if (!res.ok || !body?.title || !body?.body) {
        setNotifMessage({
          kind: 'error',
          text: body?.error ?? "Couldn't build Morning Digest preview right now.",
        });
        return;
      }
      setDigestPreview({
        title: body.title,
        body: body.body,
        sent: body.sent ?? 0,
      });
      setNotifMessage({
        kind: 'success',
        text:
          (body.sent ?? 0) > 0
            ? 'Sent a live test digest push to your device!'
            : 'Preview ready below (enable Push on this device to receive it as an alert).',
      });
    } catch {
      setNotifMessage({
        kind: 'error',
        text: "Couldn't reach the Morning Digest endpoint right now.",
      });
    } finally {
      setTestingDigest(false);
    }
  }

  function toggleListInDraft(listId: string) {
    setWidgetMessage(null);
    setDraftWidgetOrder((prev) =>
      prev.includes(listId)
        ? prev.filter((id) => id !== listId)
        : [...prev, listId]
    );
  }

  function moveWidget(listId: string, direction: -1 | 1) {
    setWidgetMessage(null);
    setDraftWidgetOrder((prev) => {
      const index = prev.indexOf(listId);
      const targetIndex = index + direction;
      if (index === -1 || targetIndex < 0 || targetIndex >= prev.length) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(targetIndex, 0, moved);
      return next;
    });
  }

  async function saveWidgetOrder(
    nextOrder: string[] | null,
    nextSizes: HomeWidgetSizeMap = draftWidgetSizes
  ) {
    if (nextOrder !== null && nextOrder.length === 0) {
      setWidgetMessage({
        kind: 'error',
        text: 'Keep at least one widget on Home, or reset to defaults.',
      });
      return;
    }

    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setWidgetMessage({
        kind: 'error',
        text: "Couldn't save widget layout while offline.",
      });
      return;
    }

    setSavingWidgets(true);
    setWidgetMessage(null);

    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          dashboard_widget_order: nextOrder,
          dashboard_widget_sizes: nextSizes,
        })
        .eq('id', currentUserId);
      if (error) throw error;

      if (nextOrder === null) {
        setDraftWidgetOrder(
          resolveHomeWidgetOrder(null, allLists).map((widget) => widget.id)
        );
        setDraftWidgetSizes({});
      }

      setWidgetMessage({
        kind: 'success',
        text:
          nextOrder === null
            ? 'Home widgets reset to defaults.'
            : 'Saved your Home dashboard widget layout & sizes.',
      });
      router.refresh();
    } catch {
      setWidgetMessage({
        kind: 'error',
        text: "Couldn't save your Home widget layout right now.",
      });
    } finally {
      setSavingWidgets(false);
    }
  }

  async function handleSignOut() {
    setSigningOut(true);
    setAccountMessage(null);

    try {
      const supabase = tryCreateBrowserSupabaseClient();
      if (!supabase) throw new Error('Supabase client unavailable');

      // Best-effort device cleanup before signing out so shared devices never leak cached data.
      await unsubscribeFromPushNotifications().catch(() => false);
      await clearAllOfflineData().catch(() => {});

      if (typeof navigator !== 'undefined' && navigator.serviceWorker?.controller) {
        try {
          navigator.serviceWorker.controller.postMessage({
            type: 'CLEAR_USER_DATA',
          });
        } catch {
          // Ignore SW messaging failures.
        }
      }
      if (typeof window !== 'undefined' && 'caches' in window) {
        try {
          const keys = await window.caches.keys();
          await Promise.all(keys.map((key) => window.caches.delete(key)));
        } catch {
          // Ignore Cache API errors.
        }
      }
      if (typeof window !== 'undefined') {
        try {
          const toRemove: string[] = [];
          for (let i = 0; i < window.localStorage.length; i += 1) {
            const key = window.localStorage.key(i);
            if (key && key.startsWith('mabs-')) {
              toRemove.push(key);
            }
          }
          for (const key of toRemove) {
            window.localStorage.removeItem(key);
          }
        } catch {
          // Ignore storage access errors.
        }
      }

      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      window.location.assign('/login');
    } catch {
      setAccountMessage({
        kind: 'error',
        text: "Couldn't sign out right now. Please try again.",
      });
      setSigningOut(false);
    }
  }

  const partnerName =
    partnerDisplayName.trim() || partnerContact.displayName || 'Partner';

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <section className="vine-box flex items-center gap-4 rounded-3xl bg-surface px-5 py-4 shadow-xs sm:px-6 sm:py-5">
        <MabelIllustration
          mood="loaf"
          size={68}
          className="shrink-0"
          label="Mabel watching over your settings"
        />
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Settings
          </h1>
          <p className="mt-0.5 text-sm text-ink-muted">
            Personalize appearance, partner handles, calendars, alerts &amp;
            Home widgets
          </p>
        </div>
      </section>

      {/* 1. Appearance */}
      <section
        aria-labelledby="settings-appearance-heading"
        className="vine-box flex flex-col gap-4 rounded-3xl bg-surface p-4 shadow-xs sm:p-6"
      >
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-sage-soft text-sage-ink">
            <Sun className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2
              id="settings-appearance-heading"
              className="text-base font-bold text-ink"
            >
              Appearance
            </h2>
            <p className="text-xs text-ink-muted">
              Choose layout density, theme mode, palette &amp; border style
            </p>
          </div>
        </div>

        {/* Layout Style */}
        <div className="flex flex-col gap-2.5">
          <div>
            <h3 className="text-sm font-bold text-ink">Layout style</h3>
            <p className="text-xs text-ink-muted">
              Switch between compact Bento &amp; edge-to-edge or the original framed layout
            </p>
          </div>
          <div
            role="radiogroup"
            aria-label="Layout style"
            className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
          >
            {ALL_LAYOUT_STYLES.map(({ style, label, description }) => {
              const active = selectedLayoutStyle === style;
              return (
                <button
                  key={style}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={savingLayoutStyle}
                  onClick={() => void handleSelectLayoutStyle(style)}
                  className={`flex items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                    active
                      ? 'border-sage bg-sage-soft text-sage-ink'
                      : 'border-border-subtle bg-canvas text-ink hover:bg-surface-muted'
                  }`}
                >
                  <LayoutStylePreview style={style} />
                  <div className="min-w-0">
                    <p className="text-sm font-bold">{label}</p>
                    <p
                      className={`text-[11px] leading-snug ${
                        active ? 'text-sage-ink' : 'text-ink-muted'
                      }`}
                    >
                      {description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
          <StatusNote message={layoutMessage} />
        </div>

        <div className="border-t border-border-subtle pt-4" />

        <div
          role="radiogroup"
          aria-label="Theme mode"
          className="grid grid-cols-1 gap-2.5 sm:grid-cols-3"
        >
          {THEME_OPTIONS.map(({ mode, label, description, Icon }) => {
            const active = selectedTheme === mode;
            return (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={savingTheme}
                onClick={() => void handleSelectTheme(mode)}
                className={`flex items-center gap-3 rounded-2xl border px-4 py-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                  active
                    ? 'border-sage bg-sage-soft text-sage-ink'
                    : 'border-border-subtle bg-canvas text-ink hover:bg-surface-muted'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-sm font-bold">{label}</p>
                  <p
                    className={`truncate text-[11px] ${
                      active ? 'text-sage-ink' : 'text-ink-muted'
                    }`}
                  >
                    {description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        <StatusNote message={themeMessage} />

        {/* Color Theme Preview Gallery */}
        <div className="flex flex-col gap-3 border-t border-border-subtle pt-4">
          <div>
            <h3 className="text-sm font-bold text-ink">Color theme</h3>
            <p className="text-xs text-ink-muted">
              Each palette has its own Light &amp; Dark colors plus a paired
              default box border
            </p>
          </div>

          <div
            role="radiogroup"
            aria-label="Color theme"
            className="grid grid-cols-1 gap-3 sm:grid-cols-2"
          >
            {COLOR_SCHEMES.map((scheme) => {
              const active = selectedColorScheme === scheme.id;
              return (
                <button
                  key={scheme.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={savingColorScheme}
                  onClick={() => void handleSelectColorScheme(scheme.id)}
                  className={`flex flex-col gap-2.5 rounded-2xl border p-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                    active
                      ? 'border-sage bg-sage-soft/75 ring-1 ring-sage/40'
                      : 'border-border-subtle bg-canvas hover:bg-surface-muted'
                  }`}
                >
                  <ColorSchemePreviewBox scheme={scheme} />
                  <div className="flex min-w-0 items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-ink">
                        {scheme.name}
                      </p>
                      <p className="mt-0.5 text-[11px] leading-snug text-ink-muted">
                        {scheme.tagline}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-surface px-2 py-0.5 text-[10px] font-semibold text-sage-ink">
                      {getBorderStyleLabel(scheme.defaultBorder)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <StatusNote message={schemeMessage} />
        </div>

        <div className="flex flex-col gap-3 border-t border-border-subtle pt-4">
          <div>
            <h3 className="text-sm font-bold text-ink">Box border style</h3>
            <p className="text-xs text-ink-muted">
              Mix &amp; match any hand-drawn border with any color theme
            </p>
          </div>

          <div
            role="radiogroup"
            aria-label="Box border style"
            className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
          >
            {ALL_BORDER_STYLES.map(({ style, label, description }) => {
              const active = selectedBorderStyle === style;
              return (
                <button
                  key={style}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={savingBorderStyle}
                  onClick={() => void handleSelectBorderStyle(style)}
                  className={`flex items-center gap-3 rounded-2xl border px-4 py-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                    active
                      ? 'border-sage bg-sage-soft text-sage-ink'
                      : 'border-border-subtle bg-canvas text-ink hover:bg-surface-muted'
                  }`}
                >
                  <BorderStyleSwatch style={style} />
                  <div className="min-w-0">
                    <p className="text-sm font-bold">{label}</p>
                    <p
                      className={`text-[11px] leading-snug ${
                        active ? 'text-sage-ink' : 'text-ink-muted'
                      }`}
                    >
                      {description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <StatusNote message={borderMessage} />
        </div>

        <div className="flex flex-col gap-3 border-t border-border-subtle pt-4">
          <div>
            <h3 className="text-sm font-bold text-ink">Canvas background</h3>
            <p className="text-xs text-ink-muted">
              Choose a subtle pattern or keep a solid canvas backdrop
            </p>
          </div>

          <div
            role="radiogroup"
            aria-label="Canvas background"
            className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
          >
            {ALL_BACKGROUND_STYLES.map(({ style, label, description }) => {
              const active = selectedBackgroundStyle === style;
              return (
                <button
                  key={style}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={savingBackgroundStyle}
                  onClick={() => void handleSelectBackgroundStyle(style)}
                  className={`flex items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                    active
                      ? 'border-sage bg-sage-soft text-sage-ink'
                      : 'border-border-subtle bg-canvas text-ink hover:bg-surface-muted'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    data-background-style={style}
                    className="mabs-app-canvas h-10 w-12 shrink-0 rounded-xl border border-border-control/50 bg-canvas"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-bold">{label}</p>
                    <p
                      className={`text-[11px] leading-snug ${
                        active ? 'text-sage-ink' : 'text-ink-muted'
                      }`}
                    >
                      {description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <StatusNote message={backgroundMessage} />
        </div>
      </section>

      {/* 2. My Contact & Payment Handles */}
      <section
        id="handles"
        aria-labelledby="settings-handles-heading"
        className="vine-box flex flex-col gap-4 rounded-3xl bg-surface p-4 shadow-xs sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-blush-soft text-ink">
              <UserRound className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="settings-handles-heading"
                className="text-base font-bold text-ink"
              >
                My Contact &amp; Payment Handles
              </h2>
              <p className="text-xs text-ink-muted">
                Used by your partner&apos;s Call/FaceTime bar and Cash App /
                PayPal shortcuts
              </p>
            </div>
          </div>
          <Link
            href={`/profile/${currentPersonKey}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border-subtle bg-canvas px-3.5 text-xs font-semibold text-ink transition hover:bg-sage-soft hover:text-sage-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            Open my profile page
          </Link>
        </div>

        <form
          onSubmit={(event) => void handleSaveProfile(event)}
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2"
        >
          <label className="flex flex-col gap-1.5 text-xs font-semibold text-ink sm:col-span-2">
            Display name
            <input
              type="text"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder="Maya or Sheridan"
              className="rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm font-normal text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-xs font-semibold text-ink">
            Phone number
            <input
              type="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="(555) 123-4567"
              className="rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm font-normal text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-xs font-semibold text-ink">
            FaceTime Apple ID / phone
            <input
              type="text"
              value={facetimeHandle}
              onChange={(event) => setFacetimeHandle(event.target.value)}
              placeholder="Apple ID email or phone"
              className="rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm font-normal text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-xs font-semibold text-ink">
            Cash App $cashtag
            <input
              type="text"
              value={cashappHandle}
              onChange={(event) => setCashappHandle(event.target.value)}
              placeholder="$yourcashtag"
              className="rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm font-normal text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-xs font-semibold text-ink">
            PayPal paypal.me handle
            <input
              type="text"
              value={paypalHandle}
              onChange={(event) => setPaypalHandle(event.target.value)}
              placeholder="yourhandle"
              className="rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm font-normal text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
            />
          </label>

          <div className="flex items-center justify-end sm:col-span-2">
            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex min-h-10 items-center gap-2 rounded-full bg-sage-ink px-5 py-2 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas dark:hover:bg-sage-ink"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              {savingProfile ? 'Saving…' : 'Save Contact & Handles'}
            </button>
          </div>
        </form>

        <StatusNote message={profileMessage} />

        <div className="flex flex-col gap-3.5 border-t border-border-subtle pt-5">
          <div>
            <h3 className="text-sm font-bold text-ink">
              {partnerName}&apos;s Contact &amp; Payment Handles
            </h3>
            <p className="text-xs text-ink-muted">
              Used by your Call/FaceTime bar and Cash App / PayPal shortcuts —
              you can add or update these even before {partnerName} signs in.
            </p>
          </div>

          <form
            onSubmit={(event) => void handleSavePartner(event)}
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2"
          >
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-ink sm:col-span-2">
              {partnerName}&apos;s display name
              <input
                type="text"
                value={partnerDisplayName}
                onChange={(event) => setPartnerDisplayName(event.target.value)}
                placeholder="Maya or Sheridan"
                className="rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm font-normal text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
              />
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-ink">
              Phone number
              <input
                type="tel"
                value={partnerPhone}
                onChange={(event) => setPartnerPhone(event.target.value)}
                placeholder="(555) 123-4567"
                className="rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm font-normal text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
              />
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-ink">
              FaceTime Apple ID / phone
              <input
                type="text"
                value={partnerFacetimeHandle}
                onChange={(event) => setPartnerFacetimeHandle(event.target.value)}
                placeholder="Apple ID email or phone"
                className="rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm font-normal text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
              />
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-ink">
              Cash App $cashtag
              <input
                type="text"
                value={partnerCashappHandle}
                onChange={(event) => setPartnerCashappHandle(event.target.value)}
                placeholder="$partnercashtag"
                className="rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm font-normal text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
              />
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-ink">
              PayPal paypal.me handle
              <input
                type="text"
                value={partnerPaypalHandle}
                onChange={(event) => setPartnerPaypalHandle(event.target.value)}
                placeholder="partnerhandle"
                className="rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm font-normal text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
              />
            </label>

            <div className="flex items-center justify-end sm:col-span-2">
              <button
                type="submit"
                disabled={savingPartner}
                className="inline-flex min-h-10 items-center gap-2 rounded-full bg-sage-ink px-5 py-2 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas dark:hover:bg-sage-ink"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                {savingPartner ? 'Saving…' : 'Save Partner Handles'}
              </button>
            </div>
          </form>

          <StatusNote message={partnerMessage} />
        </div>
      </section>

      {/* 3. Google Calendar Sources */}
      <section
        aria-labelledby="settings-calendar-heading"
        className="vine-box flex flex-col gap-4 rounded-3xl bg-surface p-4 shadow-xs sm:p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-sage-soft text-sage-ink">
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="settings-calendar-heading"
                className="text-base font-bold text-ink"
              >
                Google Calendar Sources
              </h2>
              <p className="text-xs text-ink-muted">
                Choose which of your calendars sync into Mab&apos;s Place
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center rounded-full px-3 py-1 text-[11px] font-semibold ${
              needsReconnect
                ? 'bg-blush-soft text-ink'
                : calendarConnected
                  ? 'bg-sage-soft text-sage-ink'
                  : 'bg-surface-muted text-ink-muted'
            }`}
          >
            {needsReconnect
              ? 'Reconnect needed'
              : calendarConnected
                ? 'Connected'
                : 'Not connected'}
          </span>
        </div>

        {calendarSources.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border-subtle bg-canvas px-4 py-4 text-xs text-ink-muted">
            No synced calendars yet. Defaults include your primary calendar and
            the shared Maya &amp; Sheridan calendar once connected.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {calendarSources.map((source) => (
              <li
                key={source.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2.5"
              >
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    checked={source.is_enabled}
                    disabled={togglingSourceId === source.id}
                    onChange={() => void handleToggleCalendarSource(source)}
                    className="h-4 w-4 shrink-0 rounded accent-sage"
                  />
                  <span
                    className="h-3 w-3 shrink-0 rounded-full ring-1 ring-black/10"
                    style={{ backgroundColor: source.color || '#5F8575' }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-ink">
                      {source.name}
                    </p>
                    <p className="text-[11px] text-ink-muted">
                      {source.last_synced_at
                        ? hydrated
                          ? `Last synced ${formatShortTimestamp(source.last_synced_at)}`
                          : 'Synced'
                        : 'Not synced yet'}
                    </p>
                  </div>
                </label>

                <div className="flex shrink-0 items-center gap-1.5">
                  {source.is_primary && (
                    <span className="rounded-full bg-sage-soft px-2 py-0.5 text-[10px] font-bold text-sage-ink">
                      Primary
                    </span>
                  )}
                  {source.is_shared && (
                    <span className="rounded-full bg-blush-soft px-2 py-0.5 text-[10px] font-bold text-ink">
                      Shared
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        {availableGoogleCalendars.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              More calendars in Google
            </p>
            <ul className="flex flex-col gap-2">
              {availableGoogleCalendars.map((cal) => (
                <li
                  key={cal.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-dashed border-border-subtle bg-canvas px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="h-3 w-3 shrink-0 rounded-full ring-1 ring-black/10"
                      style={{ backgroundColor: cal.backgroundColor || '#5F8575' }}
                      aria-hidden="true"
                    />
                    <p className="truncate text-sm font-medium text-ink">
                      {cal.summary}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={enablingCalendarId === cal.id}
                    onClick={() => void handleEnableGoogleCalendar(cal.id)}
                    className="inline-flex min-h-8 shrink-0 items-center rounded-full border border-sage/40 bg-sage-soft px-3 py-1 text-xs font-semibold text-sage-ink transition hover:opacity-90 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                  >
                    {enablingCalendarId === cal.id ? 'Adding…' : 'Add'}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={syncingCalendar}
            onClick={() => void handleSyncCalendarNow()}
            className="inline-flex min-h-10 items-center gap-2 rounded-full bg-sage-ink px-4 py-2 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas dark:hover:bg-sage-ink"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${syncingCalendar ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {syncingCalendar ? 'Syncing…' : 'Sync Now'}
          </button>

          <button
            type="button"
            disabled={reconnectingGoogle}
            onClick={() => void handleReconnectGoogleCalendar()}
            className="inline-flex min-h-10 items-center gap-2 rounded-full border border-border-subtle bg-surface px-4 py-2 text-xs font-semibold text-ink transition hover:bg-surface-muted disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            {reconnectingGoogle
              ? 'Opening Google…'
              : 'Reconnect Google Calendar'}
          </button>

          {calendarConnected && !needsReconnect && (
            <button
              type="button"
              disabled={loadingGoogleCalendars}
              onClick={() => void handleBrowseGoogleCalendars()}
              className="inline-flex min-h-10 items-center gap-2 rounded-full border border-border-subtle bg-canvas px-4 py-2 text-xs font-semibold text-ink transition hover:bg-surface-muted disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
            >
              {loadingGoogleCalendars
                ? 'Checking Google…'
                : 'Browse more Google calendars'}
            </button>
          )}
        </div>

        <StatusNote message={calendarMessage} />
      </section>

      {/* 4. Notifications */}
      <section
        aria-labelledby="settings-notifications-heading"
        className="vine-box flex flex-col gap-4 rounded-3xl bg-surface p-4 shadow-xs sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-blush-soft text-ink">
              <Bell className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="settings-notifications-heading"
                className="text-base font-bold text-ink"
              >
                Notifications
              </h2>
              <p className="text-xs text-ink-muted">
                Web Push alerts and per-category preferences
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={updatingPush}
            onClick={() => void handleTogglePushSubscription()}
            className={`inline-flex min-h-10 items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
              isSubscribed
                ? 'border border-border-subtle bg-surface-muted text-ink hover:bg-blush-soft'
                : 'bg-sage-ink text-white hover:opacity-90 dark:bg-sage dark:text-canvas dark:hover:bg-sage-ink'
            }`}
          >
            {updatingPush
              ? 'Updating…'
              : isSubscribed
                ? 'Disable Push'
                : 'Enable Push'}
          </button>
        </div>

        {pushState?.status === 'ios_needs_install' && pushState.tip && (
          <div
            role="note"
            className="rounded-2xl border border-blush/60 bg-blush-soft px-4 py-3 text-xs font-medium text-ink"
          >
            {pushState.tip}
          </div>
        )}

        {pushState?.status === 'denied' && (
          <div
            role="note"
            className="rounded-2xl border border-blush/60 bg-blush-soft px-4 py-3 text-xs font-medium text-ink"
          >
            Notifications are currently blocked in this browser&apos;s site
            settings.
          </div>
        )}

        <ul className="flex flex-col gap-2">
          {NOTIFICATION_TOGGLES.map(({ key, label, description }) => (
            <li
              key={key}
              className="flex items-center justify-between gap-3 rounded-2xl border border-border-subtle bg-canvas px-4 py-3"
            >
              <label
                htmlFor={`notif-pref-${key}`}
                className="min-w-0 flex-1 cursor-pointer"
              >
                <p className="text-sm font-semibold text-ink">{label}</p>
                <p className="text-xs text-ink-muted">{description}</p>
              </label>
              <input
                id={`notif-pref-${key}`}
                type="checkbox"
                checked={Boolean(notifPrefs[key])}
                onChange={() => void handleToggleNotifPref(key)}
                className="h-5 w-5 shrink-0 cursor-pointer rounded accent-sage"
              />
            </li>
          ))}
        </ul>

        <div className="flex flex-col gap-3 rounded-2xl border border-sage/30 bg-sage-soft/45 p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <label
              htmlFor="notif-pref-morning-digest"
              className="min-w-0 flex-1 cursor-pointer"
            >
              <p className="flex items-center gap-1.5 text-sm font-bold text-ink">
                <Sparkles className="h-4 w-4 text-sage-ink" aria-hidden="true" />
                Morning Mabel Digest
              </p>
              <p className="text-xs text-ink-muted">
                Daily summary: weather, today&apos;s calendar, countdowns, due
                items &amp; Mabel care
              </p>
            </label>
            <input
              id="notif-pref-morning-digest"
              type="checkbox"
              checked={notifPrefs.morning_digest !== false}
              onChange={() =>
                void handleUpdateDigestPrefs({
                  morning_digest: notifPrefs.morning_digest === false,
                })
              }
              className="h-5 w-5 shrink-0 cursor-pointer rounded accent-sage"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-ink">
              Send around
              <select
                aria-label="Morning digest delivery hour"
                value={notifPrefs.morning_digest_hour ?? 8}
                onChange={(e) =>
                  void handleUpdateDigestPrefs({
                    morning_digest_hour: Number(e.target.value),
                  })
                }
                className="rounded-full border border-border-subtle bg-surface px-3 py-1.5 text-xs font-semibold text-ink"
              >
                {MORNING_DIGEST_HOUR_OPTIONS.map((hr) => (
                  <option key={hr} value={hr}>
                    {formatDigestHourLabel(hr)}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              disabled={testingDigest}
              onClick={() => void handlePreviewTestDigest()}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-sage-ink px-4 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-60 dark:bg-sage dark:text-canvas"
            >
              {testingDigest
                ? 'Building…'
                : isSubscribed
                  ? 'Preview & Send Test'
                  : 'Preview Digest'}
            </button>
          </div>

          {digestPreview && (
            <div className="rounded-2xl border border-border-subtle bg-surface px-3.5 py-2.5 text-xs">
              <p className="font-bold text-ink">{digestPreview.title}</p>
              <p className="mt-0.5 text-ink-muted">{digestPreview.body}</p>
            </div>
          )}
        </div>

        <StatusNote message={notifMessage} />
      </section>

      {/* 5. Home Dashboard Widgets */}
      <section
        aria-labelledby="settings-widgets-heading"
        className="vine-box flex flex-col gap-4 rounded-3xl bg-surface p-4 shadow-xs sm:p-6"
      >
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-sage-soft text-sage-ink">
            <LayoutGrid className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2
              id="settings-widgets-heading"
              className="text-base font-bold text-ink"
            >
              Home Dashboard Widgets
            </h2>
            <p className="text-xs text-ink-muted">
              Show, hide, and reorder every widget on your personal Home screen
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
              On your Home
            </p>
            {orderedActiveWidgets.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-border-subtle bg-canvas px-3 py-4 text-center text-xs text-ink-muted">
                No widgets selected — toggle widgets below or reset to defaults.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {orderedActiveWidgets.map((widget, index) => {
                  const label = getHomeWidgetLabel(widget);
                  const currentSize = resolveWidgetSize(
                    widget.id,
                    draftWidgetSizes,
                    selectedLayoutStyle,
                    widget.kind === 'list' ? widget.list.slug : null
                  );
                  return (
                    <li
                      key={widget.id}
                      className="flex flex-col gap-2 rounded-2xl border border-sage/35 bg-sage-soft/50 px-3 py-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked
                            onChange={() => toggleListInDraft(widget.id)}
                            className="h-4 w-4 rounded accent-sage"
                          />
                          <span className="truncate text-sm font-semibold text-ink">
                            {label}
                          </span>
                        </label>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => moveWidget(widget.id, -1)}
                            disabled={index === 0}
                            aria-label={`Move ${label} up`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-surface text-ink transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                          >
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveWidget(widget.id, 1)}
                            disabled={index === orderedActiveWidgets.length - 1}
                            aria-label={`Move ${label} down`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-surface text-ink transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                          >
                            <ArrowDown
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          </button>
                        </div>
                      </div>

                      <WidgetSizeSlider
                        label={label}
                        value={currentSize}
                        onChange={(sz) =>
                          setDraftWidgetSizes((prev) => ({
                            ...prev,
                            [widget.id]: sz,
                          }))
                        }
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {(availableToolWidgets.length > 0 ||
            availableBuiltinWidgets.length > 0 ||
            unpinnedLists.length > 0) && (
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Available widgets &amp; lists
              </p>
              <ul className="flex flex-col gap-2">
                {availableToolWidgets.map((widget) => (
                  <li
                    key={widget.id}
                    className="flex items-center gap-2.5 rounded-2xl border border-border-subtle bg-canvas px-3 py-2.5"
                  >
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={false}
                        onChange={() => toggleListInDraft(widget.id)}
                        className="h-4 w-4 rounded accent-sage"
                      />
                      <span className="truncate text-sm font-medium text-ink">
                        {widget.label}
                      </span>
                      <span className="rounded-full bg-sage-soft px-1.5 py-0.5 text-[10px] font-semibold text-sage-ink">
                        Tool
                      </span>
                    </label>
                  </li>
                ))}
                {availableBuiltinWidgets.map((widget) => (
                  <li
                    key={widget.id}
                    className="flex items-center gap-2.5 rounded-2xl border border-border-subtle bg-canvas px-3 py-2.5"
                  >
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={false}
                        onChange={() => toggleListInDraft(widget.id)}
                        className="h-4 w-4 rounded accent-sage"
                      />
                      <span className="truncate text-sm font-medium text-ink">
                        {widget.label}
                      </span>
                    </label>
                  </li>
                ))}
                {unpinnedLists.map((list) => (
                  <li
                    key={list.id}
                    className="flex items-center gap-2.5 rounded-2xl border border-border-subtle bg-canvas px-3 py-2.5"
                  >
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={false}
                        onChange={() => toggleListInDraft(list.id)}
                        className="h-4 w-4 rounded accent-sage"
                      />
                      <span className="truncate text-sm font-medium text-ink">
                        {list.name}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={savingWidgets}
              onClick={() => void saveWidgetOrder(null, {})}
              className="inline-flex min-h-10 items-center rounded-full border border-border-subtle bg-surface px-4 py-2 text-xs font-semibold text-ink transition hover:bg-surface-muted disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
            >
              Reset to Defaults
            </button>

            <button
              type="button"
              disabled={savingWidgets}
              onClick={() =>
                void saveWidgetOrder(draftWidgetOrder, draftWidgetSizes)
              }
              className="inline-flex min-h-10 items-center gap-2 rounded-full bg-sage-ink px-5 py-2 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas dark:hover:bg-sage-ink"
            >
              {savingWidgets ? 'Saving…' : 'Save Layout'}
            </button>
          </div>
        </div>

        <StatusNote message={widgetMessage} />
      </section>

      {/* 6. Offline Cache & Account */}
      <section
        aria-labelledby="settings-offline-heading"
        className="vine-box flex flex-col gap-4 rounded-3xl bg-surface p-4 shadow-xs sm:p-6"
      >
        <div className="flex items-center gap-2.5">
          <span
            className={`flex h-9 w-9 items-center justify-center rounded-2xl ${
              isOnline
                ? 'bg-sage-soft text-sage-ink'
                : 'bg-blush-soft text-ink'
            }`}
          >
            {isOnline ? (
              <Wifi className="h-4 w-4" aria-hidden="true" />
            ) : (
              <CloudOff className="h-4 w-4" aria-hidden="true" />
            )}
          </span>
          <div>
            <h2
              id="settings-offline-heading"
              className="text-base font-bold text-ink"
            >
              Offline Cache &amp; Account
            </h2>
            <p className="text-xs text-ink-muted">
              {isOnline ? 'Online' : 'Offline'} · {pendingCount}{' '}
              {pendingCount === 1 ? 'pending change' : 'pending changes'}
              {isSyncing ? ' · Syncing…' : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            disabled={!isOnline || isSyncing}
            onClick={() => void triggerSync()}
            className="inline-flex min-h-10 items-center gap-2 rounded-full bg-sage-ink px-4 py-2 text-xs font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas dark:hover:bg-sage-ink"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Sync Pending Changes Now
          </button>

          <button
            type="button"
            disabled={signingOut}
            onClick={() => void handleSignOut()}
            className="inline-flex min-h-10 items-center gap-2 rounded-full border border-blush/60 bg-blush-soft px-4 py-2 text-xs font-semibold text-ink transition hover:opacity-90 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            {signingOut ? 'Signing Out…' : 'Sign Out'}
          </button>
        </div>

        <StatusNote message={accountMessage} />
      </section>
    </div>
  );
}
