'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  OFFLINE_QUEUE_CHANGED_EVENT,
  flushQueue,
  getPendingMutationCount,
  type OfflineMutation,
} from '@/lib/offline/sync-engine';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

export const OFFLINE_BANNER_MESSAGE = "Offline — Mabel's saving your changes";

export interface MutationSupabaseClient {
  from(table: OfflineMutation['entity']): {
    update(values: Record<string, unknown>): {
      eq(column: string, value: string): {
        lte(column: string, value: string): {
          select(columns: string): PromiseLike<{
            data: unknown[] | null;
            error: { message: string; code?: string } | null;
          }>;
        };
      };
    };
    select(columns: string): {
      eq(column: string, value: string): {
        maybeSingle(): PromiseLike<{
          data: unknown | null;
          error: { message: string; code?: string } | null;
        }>;
      };
    };
    insert(values: Record<string, unknown>): PromiseLike<{
      error: { message: string; code?: string } | null;
    }>;
    delete(): {
      eq(column: string, value: string): PromiseLike<{
        error: { message: string; code?: string } | null;
      }>;
    };
  };
}

export async function executeSupabaseMutation(
  mutation: OfflineMutation,
  client?: MutationSupabaseClient
): Promise<void> {
  const supabase = client ?? createSupabaseBrowserClient();

  if (mutation.op === 'delete') {
    const { error } = await supabase
      .from(mutation.entity)
      .delete()
      .eq('id', mutation.recordId);
    if (error) throw error;
    return;
  }

  const { data: updatedRows, error: updateError } = await supabase
    .from(mutation.entity)
    .update(mutation.payload)
    .eq('id', mutation.recordId)
    .lte('updated_at', mutation.clientUpdatedAt)
    .select('id');
  if (updateError) throw updateError;
  if (Array.isArray(updatedRows) && updatedRows.length > 0) {
    return;
  }

  const { data: existingRow, error: selectError } = await supabase
    .from(mutation.entity)
    .select('id')
    .eq('id', mutation.recordId)
    .maybeSingle();
  if (selectError) throw selectError;
  if (existingRow) {
    // Row already exists with a newer remote updated_at; remote wins cleanly.
    return;
  }

  const { error: insertError } = await supabase
    .from(mutation.entity)
    .insert({ ...mutation.payload, id: mutation.recordId });
  if (insertError && insertError.code !== '23505') {
    throw insertError;
  }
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
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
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
      } catch {
        // Keep queued items intact for retry without leaking unhandled rejections.
      } finally {
        await refreshPendingCount();
        if (mountedRef.current) {
          setIsSyncing(false);
        }
      }
    } catch {
      if (mountedRef.current) {
        setIsSyncing(false);
      }
    }
  }, [refreshPendingCount]);

  useEffect(() => {
    mountedRef.current = true;
    setIsOnline(typeof navigator === 'undefined' ? true : navigator.onLine !== false);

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
      const online =
        typeof navigator === 'undefined' ? true : navigator.onLine !== false;
      if (document.visibilityState === 'visible') {
        if (mountedRef.current) {
          setIsOnline(online);
        }
        if (online) {
          void triggerSync();
        }
      }
    };

    const handleQueueChanged = () => {
      void refreshPendingCount();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener(OFFLINE_QUEUE_CHANGED_EVENT, handleQueueChanged);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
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

  return useMemo(
    () => ({
      isOnline,
      pendingCount,
      isSyncing,
      triggerSync,
    }),
    [isOnline, pendingCount, isSyncing, triggerSync]
  );
}
