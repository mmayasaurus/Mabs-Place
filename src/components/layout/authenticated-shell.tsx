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
import {
  OFFLINE_BANNER_MESSAGE,
  useOfflineSync,
} from '@/lib/offline/use-offline-sync';
import type { BoxBorderStyle } from '@/lib/types/domain';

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

export interface AuthenticatedShellProps {
  children: ReactNode;
  currentUserId: string;
  partnerContact: PartnerCallBarProps;
  initialBorderStyle?: BoxBorderStyle;
}

export function AuthenticatedShell({
  children,
  currentUserId,
  partnerContact,
  initialBorderStyle = 'vines',
}: AuthenticatedShellProps) {
  const offlineSync = useOfflineSync();
  const { isOnline, pendingCount, isSyncing } = offlineSync;
  const [borderStyle, setBorderStyle] =
    useState<BoxBorderStyle>(initialBorderStyle);

  useEffect(() => {
    setBorderStyle(initialBorderStyle);
  }, [initialBorderStyle]);

  const borderContextValue = useMemo(
    () => ({ borderStyle, setBorderStyle }),
    [borderStyle]
  );

  const offlineStatus = !isOnline
    ? 'offline'
    : isSyncing
      ? 'syncing'
      : 'online';

  return (
    <BorderStyleContext.Provider value={borderContextValue}>
      <OfflineSyncContext.Provider value={offlineSync}>
        <AppShell
          partnerContact={partnerContact}
          offlineStatus={offlineStatus}
          borderTheme={borderStyle}
          topBanner={
          <TiebreakerBanner
            currentUserId={currentUserId}
            partnerName={partnerContact.partnerName}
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
      </OfflineSyncContext.Provider>
    </BorderStyleContext.Provider>
  );
}
