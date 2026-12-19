'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import type { PartnerCallBarProps } from '@/components/layout/partner-call-bar';
import { TiebreakerBanner } from '@/components/lists/tiebreaker-banner';
import {
  OFFLINE_BANNER_MESSAGE,
  useOfflineSync,
} from '@/lib/offline/use-offline-sync';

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

export interface AuthenticatedShellProps {
  children: ReactNode;
  currentUserId: string;
  partnerContact: PartnerCallBarProps;
}

export function AuthenticatedShell({
  children,
  currentUserId,
  partnerContact,
}: AuthenticatedShellProps) {
  const offlineSync = useOfflineSync();
  const { isOnline, pendingCount, isSyncing } = offlineSync;

  const offlineStatus = !isOnline
    ? 'offline'
    : isSyncing
      ? 'syncing'
      : 'online';

  return (
    <OfflineSyncContext.Provider value={offlineSync}>
      <AppShell
        partnerContact={partnerContact}
        offlineStatus={offlineStatus}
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

        {isOnline && (isSyncing || pendingCount > 0) && (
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

        {children}
      </AppShell>
    </OfflineSyncContext.Provider>
  );
}
