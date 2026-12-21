'use client';

import {
  createContext,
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
import { BORDER_STYLE_STORAGE_KEY } from '@/lib/border-style';
import { COLOR_SCHEME_STORAGE_KEY } from '@/lib/color-schemes';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import type { PersonKey } from '@/lib/household/partner-contact';
import { LAYOUT_STYLE_STORAGE_KEY } from '@/lib/layout-style';
import {
  OFFLINE_BANNER_MESSAGE,
  useOfflineSync,
} from '@/lib/offline/use-offline-sync';
import { syncMetaThemeColor, THEME_STORAGE_KEY } from '@/lib/theme';
import type {
  BoxBorderStyle,
  ColorSchemeId,
  LayoutStyle,
  ThemeMode,
} from '@/lib/types/domain';

export interface OfflineSyncState {
  isOnline: boolean;
  pendingCount: number;
  isSyncing: boolean;
  triggerSync: () => Promise<void>;
}

const OfflineSyncContext = createContext<OfflineSyncState>({
  isOnline: true,
  pendingCount: 0,
  isSyncing: false,
  triggerSync: async () => {},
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
  partnerContact: PartnerCallBarProps;
  partnerPersonKey?: PersonKey;
  initialBorderStyle?: BoxBorderStyle;
  initialColorScheme?: ColorSchemeId;
  initialLayoutStyle?: LayoutStyle;
  initialThemeMode?: ThemeMode;
}

export function AuthenticatedShell({
  children,
  currentUserId,
  partnerContact,
  partnerPersonKey,
  initialBorderStyle = 'vines',
  initialColorScheme = 'wisteria',
  initialLayoutStyle = 'bento',
  initialThemeMode = 'system',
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
  const [livePartnerContact, setLivePartnerContact] =
    useState<PartnerCallBarProps>(partnerContact);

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
    setLivePartnerContact(partnerContact);
  }, [
    partnerContact.partnerName,
    partnerContact.phone,
    partnerContact.facetimeHandle,
  ]);

  useEffect(() => {
    if (!partnerPersonKey) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel(`mabs-partner-contact-${partnerPersonKey}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'household_contacts',
          filter: `person_key=eq.${partnerPersonKey}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const row = payload.new as {
              display_name?: string | null;
              phone?: string | null;
              facetime_handle?: string | null;
            };
            const cleanName = row.display_name?.trim();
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
        }
      )
      .subscribe();

    return () => {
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
      <LayoutStyleContext.Provider value={layoutStyleContextValue}>
        <PartnerContactContext.Provider value={partnerContactContextValue}>
          <BorderStyleContext.Provider value={borderContextValue}>
            <OfflineSyncContext.Provider value={offlineSync}>
              <ToastProvider>
                <AppShell
                  partnerContact={livePartnerContact}
                  offlineStatus={offlineStatus}
                  borderTheme={borderStyle}
                  layoutStyle={layoutStyle}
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

              {children}
                </AppShell>
              </ToastProvider>
            </OfflineSyncContext.Provider>
          </BorderStyleContext.Provider>
        </PartnerContactContext.Provider>
      </LayoutStyleContext.Provider>
    </ColorSchemeContext.Provider>
  );
}
