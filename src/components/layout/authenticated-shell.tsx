'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { RefreshCw, WifiOff } from '@/components/icons';
import { AppShell } from '@/components/layout/app-shell';
import type { PartnerCallBarProps } from '@/components/layout/partner-call-bar';
import { TiebreakerBanner } from '@/components/lists/tiebreaker-banner';
import { useTheme } from '@/components/theme-provider';
import { ToastProvider } from '@/components/ui/toast-provider';
import {
  BACKGROUND_STYLE_STORAGE_KEY,
  DEFAULT_BACKGROUND_STYLE,
} from '@/lib/background-style';
import { BORDER_STYLE_STORAGE_KEY } from '@/lib/border-style';
import { COLOR_SCHEME_STORAGE_KEY } from '@/lib/color-schemes';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import {
  buildHouseholdMemberProfile,
  normalizeBannerAccent,
  normalizeFavorites,
  type HouseholdMemberProfile,
} from '@/lib/household/member-profiles';
import type { PersonKey } from '@/lib/household/partner-contact';
import { LAYOUT_STYLE_STORAGE_KEY } from '@/lib/layout-style';
import {
  OFFLINE_BANNER_MESSAGE,
  useOfflineSync,
} from '@/lib/offline/use-offline-sync';
import type { DeadLetterMutation } from '@/lib/offline/sync-engine';
import { fetchPresignedUrl } from '@/lib/storage/client-upload';
import { syncMetaThemeColor, THEME_STORAGE_KEY } from '@/lib/theme';
import type {
  BackgroundStyle,
  BoxBorderStyle,
  ColorSchemeId,
  LayoutStyle,
  ThemeMode,
} from '@/lib/types/domain';

export interface OfflineSyncState {
  isOnline: boolean;
  pendingCount: number;
  deadLetterCount: number;
  deadLetters: DeadLetterMutation[];
  isSyncing: boolean;
  triggerSync: () => Promise<void>;
  retryDeadLetter: (id: string) => Promise<void>;
  dismissDeadLetter: (id: string) => Promise<void>;
}

const OfflineSyncContext = createContext<OfflineSyncState>({
  isOnline: true,
  pendingCount: 0,
  deadLetterCount: 0,
  deadLetters: [],
  isSyncing: false,
  triggerSync: async () => {},
  retryDeadLetter: async () => {},
  dismissDeadLetter: async () => {},
});

export function useOfflineSyncContext(): OfflineSyncState {
  return useContext(OfflineSyncContext);
}

export interface BorderStyleContextValue {
  borderStyle: BoxBorderStyle;
  setBorderStyle: (style: BoxBorderStyle) => void;
}

const BorderStyleContext = createContext<BorderStyleContextValue>({
  borderStyle: 'vines',
  setBorderStyle: () => {},
});

export function useBorderStyle(): BorderStyleContextValue {
  return useContext(BorderStyleContext);
}

export interface ColorSchemeContextValue {
  colorScheme: ColorSchemeId;
  setColorScheme: (scheme: ColorSchemeId) => void;
}

const ColorSchemeContext = createContext<ColorSchemeContextValue>({
  colorScheme: 'wisteria',
  setColorScheme: () => {},
});

export function useColorScheme(): ColorSchemeContextValue {
  return useContext(ColorSchemeContext);
}

export interface LayoutStyleContextValue {
  layoutStyle: LayoutStyle;
  setLayoutStyle: (style: LayoutStyle) => void;
}

const LayoutStyleContext = createContext<LayoutStyleContextValue>({
  layoutStyle: 'bento',
  setLayoutStyle: () => {},
});

export function useLayoutStyle(): LayoutStyleContextValue {
  return useContext(LayoutStyleContext);
}

export interface BackgroundStyleContextValue {
  backgroundStyle: BackgroundStyle;
  setBackgroundStyle: (style: BackgroundStyle) => void;
}

const BackgroundStyleContext = createContext<BackgroundStyleContextValue>({
  backgroundStyle: DEFAULT_BACKGROUND_STYLE,
  setBackgroundStyle: () => {},
});

export function useBackgroundStyle(): BackgroundStyleContextValue {
  return useContext(BackgroundStyleContext);
}

const DEFAULT_MEMBER_PROFILES: Record<PersonKey, HouseholdMemberProfile> = {
  maya: buildHouseholdMemberProfile('maya', null, null),
  sheridan: buildHouseholdMemberProfile('sheridan', null, null),
};

export interface HouseholdProfilesContextValue {
  currentPersonKey: PersonKey;
  profiles: Record<PersonKey, HouseholdMemberProfile>;
  userIdToPersonKey: Record<string, PersonKey>;
  updateMemberProfile: (
    personKey: PersonKey,
    next: HouseholdMemberProfile
  ) => void;
  hasProvider: boolean;
}

const HouseholdProfilesContext = createContext<HouseholdProfilesContextValue>({
  currentPersonKey: 'maya',
  profiles: DEFAULT_MEMBER_PROFILES,
  userIdToPersonKey: {},
  updateMemberProfile: () => {},
  hasProvider: false,
});

export function useHouseholdProfiles(): HouseholdProfilesContextValue {
  return useContext(HouseholdProfilesContext);
}

export interface PartnerContactContextValue {
  partnerContact: PartnerCallBarProps;
  setPartnerContact: (next: PartnerCallBarProps) => void;
  hasProvider: boolean;
}

export const PartnerContactContext = createContext<PartnerContactContextValue>({
  partnerContact: { partnerName: 'Partner', phone: null, facetimeHandle: null },
  setPartnerContact: () => {},
  hasProvider: false,
});

export function usePartnerContact(): PartnerContactContextValue {
  return useContext(PartnerContactContext);
}

export interface AuthenticatedShellProps {
  children: ReactNode;
  currentUserId: string;
  currentPersonKey?: PersonKey;
  partnerContact: PartnerCallBarProps;
  partnerPersonKey?: PersonKey;
  initialBorderStyle?: BoxBorderStyle;
  initialColorScheme?: ColorSchemeId;
  initialLayoutStyle?: LayoutStyle;
  initialBackgroundStyle?: BackgroundStyle;
  initialThemeMode?: ThemeMode;
  initialMemberProfiles?: Record<PersonKey, HouseholdMemberProfile>;
  userIdToPersonKey?: Record<string, PersonKey>;
}

export function AuthenticatedShell({
  children,
  currentUserId,
  currentPersonKey = 'maya',
  partnerContact,
  partnerPersonKey,
  initialBorderStyle = 'vines',
  initialColorScheme = 'wisteria',
  initialLayoutStyle = 'bento',
  initialBackgroundStyle = DEFAULT_BACKGROUND_STYLE,
  initialThemeMode = 'system',
  initialMemberProfiles,
  userIdToPersonKey = {},
}: AuthenticatedShellProps) {
  const { resolvedTheme, setMode } = useTheme();
  const offlineSync = useOfflineSync();
  const { isOnline, pendingCount, isSyncing } = offlineSync;
  const [borderStyle, setBorderStyle] =
    useState<BoxBorderStyle>(initialBorderStyle);
  const [colorScheme, setColorScheme] =
    useState<ColorSchemeId>(initialColorScheme);
  const [layoutStyle, setLayoutStyle] =
    useState<LayoutStyle>(initialLayoutStyle);
  const [backgroundStyle, setBackgroundStyle] =
    useState<BackgroundStyle>(initialBackgroundStyle);
  const [livePartnerContact, setLivePartnerContact] =
    useState<PartnerCallBarProps>(partnerContact);
  const [memberProfiles, setMemberProfiles] = useState<
    Record<PersonKey, HouseholdMemberProfile>
  >(() => initialMemberProfiles ?? DEFAULT_MEMBER_PROFILES);

  useEffect(() => {
    setBorderStyle(initialBorderStyle);
  }, [initialBorderStyle]);

  useEffect(() => {
    setColorScheme(initialColorScheme);
  }, [initialColorScheme]);

  useEffect(() => {
    setLayoutStyle(initialLayoutStyle);
  }, [initialLayoutStyle]);

  useEffect(() => {
    setBackgroundStyle(initialBackgroundStyle);
  }, [initialBackgroundStyle]);

  useEffect(() => {
    if (initialMemberProfiles) {
      setMemberProfiles(initialMemberProfiles);
    }
  }, [initialMemberProfiles]);

  useEffect(() => {
    if (initialThemeMode !== 'light' && initialThemeMode !== 'dark') return;
    try {
      const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (!stored) {
        setMode(initialThemeMode);
      }
    } catch {
      // Ignore storage access errors.
    }
  }, [initialThemeMode, setMode]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.colorScheme = colorScheme;
      syncMetaThemeColor(colorScheme, resolvedTheme);
    }
    try {
      window.localStorage.setItem(COLOR_SCHEME_STORAGE_KEY, colorScheme);
    } catch {
      // Ignore storage write errors.
    }
  }, [colorScheme, resolvedTheme]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.borderTheme = borderStyle;
    }
    try {
      window.localStorage.setItem(BORDER_STYLE_STORAGE_KEY, borderStyle);
    } catch {
      // Ignore storage write errors.
    }
  }, [borderStyle]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.layoutStyle = layoutStyle;
    }
    try {
      window.localStorage.setItem(LAYOUT_STYLE_STORAGE_KEY, layoutStyle);
    } catch {
      // Ignore storage write errors.
    }
  }, [layoutStyle]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.backgroundStyle = backgroundStyle;
    }
    try {
      window.localStorage.setItem(
        BACKGROUND_STYLE_STORAGE_KEY,
        backgroundStyle
      );
    } catch {
      // Ignore storage write errors.
    }
  }, [backgroundStyle]);

  useEffect(() => {
    setLivePartnerContact(partnerContact);
  }, [
    partnerContact.partnerName,
    partnerContact.phone,
    partnerContact.facetimeHandle,
  ]);

  const updateMemberProfile = useCallback(
    (personKey: PersonKey, next: HouseholdMemberProfile) => {
      setMemberProfiles((prev) => ({ ...prev, [personKey]: next }));
      if (partnerPersonKey && personKey === partnerPersonKey) {
        setLivePartnerContact((prev) => ({
          partnerName: next.displayName.trim() || prev.partnerName,
          phone: next.phone ?? prev.phone,
          facetimeHandle: next.facetimeHandle ?? prev.facetimeHandle,
        }));
      }
    },
    [partnerPersonKey]
  );

  useEffect(() => {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    let active = true;

    const channel = supabase
      .channel('mabs-household-contacts-live')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'household_contacts',
        },
        (payload) => {
          if (payload.eventType !== 'INSERT' && payload.eventType !== 'UPDATE') {
            return;
          }
          const row = payload.new as {
            person_key?: string | null;
            display_name?: string | null;
            phone?: string | null;
            facetime_handle?: string | null;
            cashapp_handle?: string | null;
            paypal_handle?: string | null;
            avatar_key?: string | null;
            banner_accent?: string | null;
            bio?: string | null;
            status_text?: string | null;
            pronouns?: string | null;
            favorites?: unknown;
            updated_at?: string | null;
          };
          const key =
            row.person_key === 'maya' || row.person_key === 'sheridan'
              ? row.person_key
              : null;
          if (!key) return;

          const cleanName = row.display_name?.trim();
          if (partnerPersonKey && key === partnerPersonKey) {
            setLivePartnerContact((prev) => ({
              partnerName: cleanName || prev.partnerName,
              phone:
                row.phone !== undefined ? row.phone?.trim() || null : prev.phone,
              facetimeHandle:
                row.facetime_handle !== undefined
                  ? row.facetime_handle?.trim() || null
                  : prev.facetimeHandle,
            }));
          }

          let avatarKeyChanged: string | null = null;
          setMemberProfiles((prev) => {
            const current = prev[key];
            const nextAvatarKey =
              row.avatar_key !== undefined
                ? row.avatar_key?.trim() || null
                : current.avatarKey;
            if (nextAvatarKey && nextAvatarKey !== current.avatarKey) {
              avatarKeyChanged = nextAvatarKey;
            }
            return {
              ...prev,
              [key]: {
                ...current,
                displayName: cleanName || current.displayName,
                phone:
                  row.phone !== undefined
                    ? row.phone?.trim() || null
                    : current.phone,
                facetimeHandle:
                  row.facetime_handle !== undefined
                    ? row.facetime_handle?.trim() || null
                    : current.facetimeHandle,
                cashappHandle:
                  row.cashapp_handle !== undefined
                    ? row.cashapp_handle?.trim() || null
                    : current.cashappHandle,
                paypalHandle:
                  row.paypal_handle !== undefined
                    ? row.paypal_handle?.trim() || null
                    : current.paypalHandle,
                avatarKey: nextAvatarKey,
                avatarUrl:
                  nextAvatarKey === null
                    ? null
                    : nextAvatarKey === current.avatarKey
                      ? current.avatarUrl
                      : null,
                bannerAccent:
                  row.banner_accent !== undefined
                    ? normalizeBannerAccent(row.banner_accent, key)
                    : current.bannerAccent,
                bio:
                  row.bio !== undefined
                    ? row.bio?.trim() || null
                    : current.bio,
                statusText:
                  row.status_text !== undefined
                    ? row.status_text?.trim() || null
                    : current.statusText,
                pronouns:
                  row.pronouns !== undefined
                    ? row.pronouns?.trim() || null
                    : current.pronouns,
                favorites:
                  row.favorites !== undefined
                    ? normalizeFavorites(row.favorites)
                    : current.favorites,
                updatedAt: row.updated_at ?? current.updatedAt,
              },
            };
          });

          if (avatarKeyChanged) {
            const keyToSign = avatarKeyChanged;
            void fetchPresignedUrl(keyToSign).then((url) => {
              if (!active || !url) return;
              setMemberProfiles((prev) => {
                if (prev[key].avatarKey !== keyToSign) return prev;
                return { ...prev, [key]: { ...prev[key], avatarUrl: url } };
              });
            });
          }
        }
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [partnerPersonKey]);

  const borderContextValue = useMemo(
    () => ({ borderStyle, setBorderStyle }),
    [borderStyle]
  );

  const colorSchemeContextValue = useMemo(
    () => ({ colorScheme, setColorScheme }),
    [colorScheme]
  );

  const layoutStyleContextValue = useMemo(
    () => ({ layoutStyle, setLayoutStyle }),
    [layoutStyle]
  );

  const backgroundStyleContextValue = useMemo(
    () => ({ backgroundStyle, setBackgroundStyle }),
    [backgroundStyle]
  );

  const householdProfilesContextValue = useMemo<HouseholdProfilesContextValue>(
    () => ({
      currentPersonKey,
      profiles: memberProfiles,
      userIdToPersonKey,
      updateMemberProfile,
      hasProvider: true,
    }),
    [currentPersonKey, memberProfiles, userIdToPersonKey, updateMemberProfile]
  );

  const partnerContactContextValue = useMemo<PartnerContactContextValue>(
    () => ({
      partnerContact: livePartnerContact,
      setPartnerContact: setLivePartnerContact,
      hasProvider: true,
    }),
    [livePartnerContact]
  );

  const offlineStatus = !isOnline
    ? 'offline'
    : isSyncing
      ? 'syncing'
      : 'online';

  return (
    <ColorSchemeContext.Provider value={colorSchemeContextValue}>
      <BackgroundStyleContext.Provider value={backgroundStyleContextValue}>
        <LayoutStyleContext.Provider value={layoutStyleContextValue}>
          <HouseholdProfilesContext.Provider
            value={householdProfilesContextValue}
          >
            <PartnerContactContext.Provider value={partnerContactContextValue}>
              <BorderStyleContext.Provider value={borderContextValue}>
                <OfflineSyncContext.Provider value={offlineSync}>
                  <ToastProvider>
                    <AppShell
                      partnerContact={livePartnerContact}
                      offlineStatus={offlineStatus}
                      borderTheme={borderStyle}
                      layoutStyle={layoutStyle}
                      backgroundStyle={backgroundStyle}
                      currentPersonKey={currentPersonKey}
                      memberProfiles={memberProfiles}
                      topBanner={
                        <TiebreakerBanner
                          currentUserId={currentUserId}
                          partnerName={livePartnerContact.partnerName}
                        />
                      }
                    >
              {!isOnline && (
                <div
                  role="status"
                  aria-live="polite"
                  className="mb-4 flex items-center gap-2.5 rounded-2xl border border-blush/50 bg-blush-soft px-4 py-2.5 text-sm font-medium text-ink shadow-xs"
                >
                  <WifiOff className="h-4 w-4 shrink-0 text-ink" aria-hidden="true" />
                  <span>
                    {OFFLINE_BANNER_MESSAGE}
                    {pendingCount > 0 ? ` · ${pendingCount} queued` : ''}
                  </span>
                </div>
              )}

              {isOnline && isSyncing && (
                <div
                  role="status"
                  aria-live="polite"
                  className="mb-4 flex items-center gap-2.5 rounded-2xl border border-sage/35 bg-sage-soft px-4 py-2.5 text-sm font-medium text-sage-ink shadow-xs"
                >
                  <RefreshCw
                    className="h-4 w-4 shrink-0 animate-spin"
                    aria-hidden="true"
                  />
                  <span>
                    {pendingCount > 0
                      ? `Syncing ${pendingCount} ${pendingCount === 1 ? 'change' : 'changes'}…`
                      : 'Syncing your changes…'}
                  </span>
                </div>
              )}

              {isOnline && !isSyncing && pendingCount > 0 && (
                <div
                  role="status"
                  aria-live="polite"
                  className="mb-4 flex items-center justify-between gap-2.5 rounded-2xl border border-sage/35 bg-sage-soft px-4 py-2.5 text-sm font-medium text-sage-ink shadow-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {pendingCount}{' '}
                      {pendingCount === 1 ? 'change' : 'changes'} waiting to sync
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void offlineSync.triggerSync()}
                    className="shrink-0 rounded-full border border-sage/40 bg-surface px-3 py-1 text-xs font-semibold text-sage-ink transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                  >
                    Retry
                  </button>
                </div>
              )}

              {offlineSync.deadLetterCount > 0 && (
                <div
                  role="alert"
                  className="mb-4 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-blush/60 bg-blush-soft px-4 py-2.5 text-sm font-medium text-ink shadow-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      {offlineSync.deadLetterCount}{' '}
                      {offlineSync.deadLetterCount === 1
                        ? 'offline edit needs attention'
                        : 'offline edits need attention'}
                    </p>
                    {offlineSync.deadLetters[0]?.lastError && (
                      <p className="truncate text-xs text-ink-muted">
                        {offlineSync.deadLetters[0].lastError}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const first = offlineSync.deadLetters[0];
                        if (first) void offlineSync.retryDeadLetter(first.id);
                      }}
                      className="min-h-9 rounded-full border border-border-control bg-surface px-3 py-1 text-xs font-semibold text-ink transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                    >
                      Retry
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const first = offlineSync.deadLetters[0];
                        if (first) void offlineSync.dismissDeadLetter(first.id);
                      }}
                      className="min-h-9 rounded-full border border-border-subtle bg-transparent px-3 py-1 text-xs font-semibold text-ink-muted transition hover:bg-surface/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              )}

              {children}
                    </AppShell>
                  </ToastProvider>
                </OfflineSyncContext.Provider>
              </BorderStyleContext.Provider>
            </PartnerContactContext.Provider>
          </HouseholdProfilesContext.Provider>
        </LayoutStyleContext.Provider>
      </BackgroundStyleContext.Provider>
    </ColorSchemeContext.Provider>
  );
}
