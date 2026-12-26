'use client';

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';

export type HomeRealtimeTable =
  | 'bulletin_notes'
  | 'countdowns'
  | 'mabel_care_logs'
  | 'mabel_care_schedules'
  | 'lists'
  | 'list_items'
  | 'shared_timers'
  | 'journal_entries'
  | 'journal_replies'
  | 'photo_albums'
  | 'album_photos'
  | 'vault_items'
  | 'weather_locations'
  | 'calendar_events'
  | 'chat_messages';

const HOME_REALTIME_TABLES: readonly HomeRealtimeTable[] = [
  'bulletin_notes',
  'countdowns',
  'mabel_care_logs',
  'mabel_care_schedules',
  'lists',
  'list_items',
  'shared_timers',
  'journal_entries',
  'journal_replies',
  'photo_albums',
  'album_photos',
  'vault_items',
  'weather_locations',
  'calendar_events',
  'chat_messages',
];

export interface HomeRealtimePayload {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE' | string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  new: Record<string, any>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  old: Record<string, any>;
}

type TableListener = (payload: HomeRealtimePayload) => void;

interface HomeRealtimeContextValue {
  subscribe: (table: HomeRealtimeTable, listener: TableListener) => () => void;
}

const HomeRealtimeContext = createContext<HomeRealtimeContextValue | null>(null);

/**
 * Opens one multiplexed Supabase Realtime channel across all Home widget tables
 * so mounted Home widgets share a single WebSocket subscription.
 */
export function HomeRealtimeProvider({ children }: { children: ReactNode }) {
  const listenersRef = useRef<Map<HomeRealtimeTable, Set<TableListener>>>(
    new Map()
  );

  useEffect(() => {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;

    let channel = supabase.channel('mabs-home-multiplex');
    for (const table of HOME_REALTIME_TABLES) {
      channel = channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        (payload) => {
          const tableListeners = listenersRef.current.get(table);
          if (!tableListeners || tableListeners.size === 0) return;
          for (const listener of tableListeners) {
            listener(payload as HomeRealtimePayload);
          }
        }
      );
    }
    channel.subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  const value = useMemo<HomeRealtimeContextValue>(
    () => ({
      subscribe: (table, listener) => {
        let set = listenersRef.current.get(table);
        if (!set) {
          set = new Set();
          listenersRef.current.set(table, set);
        }
        set.add(listener);
        return () => {
          const current = listenersRef.current.get(table);
          if (!current) return;
          current.delete(listener);
          if (current.size === 0) {
            listenersRef.current.delete(table);
          }
        };
      },
    }),
    []
  );

  return (
    <HomeRealtimeContext.Provider value={value}>
      {children}
    </HomeRealtimeContext.Provider>
  );
}

/**
 * Registers a table listener with HomeRealtimeProvider when present.
 * Returns `true` when multiplexed (caller should skip opening its own channel),
 * or `false` when rendered standalone outside Home.
 */
export function useHomeRealtimeTable(
  table: HomeRealtimeTable,
  handler: TableListener
): boolean {
  const ctx = useContext(HomeRealtimeContext);
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!ctx) return;
    return ctx.subscribe(table, (payload) => handlerRef.current(payload));
  }, [ctx, table]);

  return ctx !== null;
}
