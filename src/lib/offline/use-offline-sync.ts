'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  OFFLINE_QUEUE_CHANGED_EVENT,
  flushQueue,
  getPendingMutationCount,
  type OfflineMutation,
} from '@/lib/offline/sync-engine';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

export const OFFLINE_BANNER_MESSAGE = "Offline — Mabel's saving your changes";

async function executeSupabaseMutation(mutation: OfflineMutation): Promise<void> {
  const supabase = createSupabaseBrowserClient();

  if (mutation.op === 'delete') {
    const { error } = await supabase
      .from(mutation.entity)
      .delete()
      .eq('id', mutation.recordId);
    if (error) throw error;
    return;
  }

  const { error } = await supabase
    .from(mutation.entity)
    .upsert({ ...mutation.payload, id: mutation.recordId }, { onConflict: 'id' });
  if (error) throw error;
}

export function useOfflineSync(): {
  isOnline: boolean;
  pendingCount: number;
  isSyncing: boolean;
  triggerSync: () => Promise<void>;
} {
  const [isOnline, setIsOnline] = useState(true);
  const [pendingCount, setPendingCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const mountedRef = useRef(true);

  const refreshPendingCount = useCallback(async (): Promise<number> => {
    try {
      const count = await getPendingMutationCount();
      if (mountedRef.current) {
        setPendingCount(count);
      }
      return count;
    } catch {
      return 0;
    }
  }, []);

  const triggerSync = useCallback(async (): Promise<void> => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      await refreshPendingCount();
      return;
    }

    const count = await refreshPendingCount();
    if (count === 0) return;

    if (mountedRef.current) {
      setIsSyncing(true);
    }

    try {
      await flushQueue(executeSupabaseMutation);
    } finally {
      await refreshPendingCount();
      if (mountedRef.current) {
        setIsSyncing(false);
      }
    }
  }, [refreshPendingCount]);

  useEffect(() => {
    mountedRef.current = true;
    setIsOnline(typeof navigator === 'undefined' ? true : navigator.onLine);

    if (
      typeof window !== 'undefined' &&
      'serviceWorker' in navigator &&
      process.env.NODE_ENV === 'production'
    ) {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
    }

    const handleOnline = () => {
      if (mountedRef.current) {
        setIsOnline(true);
      }
      void triggerSync();
    };

    const handleOffline = () => {
      if (mountedRef.current) {
        setIsOnline(false);
      }
    };

    const handleVisibilityChange = () => {
      if (
        document.visibilityState === 'visible' &&
        (typeof navigator === 'undefined' || navigator.onLine)
      ) {
        void triggerSync();
      }
    };

    const handleQueueChanged = () => {
      void refreshPendingCount();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener(OFFLINE_QUEUE_CHANGED_EVENT, handleQueueChanged);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    if (typeof navigator === 'undefined' || navigator.onLine) {
      void triggerSync();
    } else {
      void refreshPendingCount();
    }

    return () => {
      mountedRef.current = false;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener(OFFLINE_QUEUE_CHANGED_EVENT, handleQueueChanged);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [refreshPendingCount, triggerSync]);

  return {
    isOnline,
    pendingCount,
    isSyncing,
    triggerSync,
  };
}
