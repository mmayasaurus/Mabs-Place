import type { OfflineMutation } from '@/lib/offline/sync-engine';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

export function reconcileQueuedEntity<
  T extends { id: string; updated_at: string },
>(
  serverRows: T[],
  cachedRows: T[],
  pendingMutations: OfflineMutation[],
  entity: OfflineMutation['entity']
): T[] {
  const pendingForEntity = pendingMutations.filter((m) => m.entity === entity);
  const pendingDeletes = new Set<string>();
  const pendingUpserts = new Map<string, OfflineMutation>();

  for (const mutation of pendingForEntity) {
    if (mutation.op === 'delete') {
      pendingDeletes.add(mutation.recordId);
    } else {
      pendingUpserts.set(mutation.recordId, mutation);
    }
  }

  const cachedById = new Map(cachedRows.map((row) => [row.id, row]));
  const result = new Map<string, T>();

  for (const row of serverRows) {
    if (pendingDeletes.has(row.id)) continue;
    result.set(row.id, row);
  }

  for (const [recordId, mutation] of pendingUpserts.entries()) {
    if (pendingDeletes.has(recordId)) continue;
    const existingServer = result.get(recordId);
    const existingCached = cachedById.get(recordId);
    const payloadRow = mutation.payload as Partial<T>;

    if (existingServer) {
      const serverMs = Date.parse(existingServer.updated_at);
      const mutMs = Date.parse(mutation.clientUpdatedAt);
      if (
        !Number.isFinite(serverMs) ||
        (Number.isFinite(mutMs) && mutMs >= serverMs)
      ) {
        result.set(recordId, {
          ...existingServer,
          ...payloadRow,
          id: recordId,
          updated_at: mutation.clientUpdatedAt,
        });
      }
    } else if (existingCached) {
      result.set(recordId, {
        ...existingCached,
        ...payloadRow,
        id: recordId,
        updated_at:
          (payloadRow.updated_at as string | undefined) ??
          mutation.clientUpdatedAt,
      });
    } else if (typeof payloadRow.id === 'string') {
      result.set(recordId, {
        ...payloadRow,
        id: recordId,
        updated_at:
          (payloadRow.updated_at as string | undefined) ??
          mutation.clientUpdatedAt,
      } as T);
    }
  }

  return Array.from(result.values());
}

export function createClientUuid(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const rand = (Math.random() * 16) | 0;
    const value = char === 'x' ? rand : (rand & 0x3) | 0x8;
    return value.toString(16);
  });
}

export function tryCreateBrowserSupabaseClient() {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return null;
  }

  try {
    return createSupabaseBrowserClient();
  } catch {
    return null;
  }
}

const SHORT_TIMESTAMP_TIME_FMT = new Intl.DateTimeFormat(undefined, {
  hour: 'numeric',
  minute: '2-digit',
});

const SHORT_TIMESTAMP_DAY_FMT = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
});

export function formatShortTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  const now = new Date();
  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  const timeLabel = SHORT_TIMESTAMP_TIME_FMT.format(date);
  if (isSameDay) return timeLabel;

  return `${SHORT_TIMESTAMP_DAY_FMT.format(date)}, ${timeLabel}`;
}
