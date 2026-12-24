import {
  DEAD_LETTER_STORE,
  MUTATION_ENTITY_RECORD_INDEX,
  MUTATION_QUEUE_STORE,
  openMabsDb,
  type CacheStoreName,
} from '@/lib/offline/db';

export interface OfflineMutation {
  id: string;
  entity: 'list_items' | 'mabel_care_logs';
  op: 'upsert' | 'delete';
  recordId: string;
  payload: Record<string, unknown>;
  clientUpdatedAt: string;
  attempts: number;
}

export interface DeadLetterMutation extends OfflineMutation {
  failedAt: string;
  lastError: string;
  errorCode: string | null;
}

type StoredOfflineMutation = OfflineMutation & { revision?: string };

export const MAX_MUTATION_ATTEMPTS = 5;

const PERMANENT_ERROR_CODES = new Set([
  '23503', // foreign_key_violation
  '23502', // not_null_violation
  '22P02', // invalid_text_representation
  '23514', // check_violation
  '42501', // insufficient_privilege
]);

function isPermanentMutationError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  return typeof code === 'string' && PERMANENT_ERROR_CODES.has(code);
}

function extractMutationErrorInfo(err: unknown): {
  message: string;
  code: string | null;
} {
  if (err && typeof err === 'object') {
    const obj = err as { message?: unknown; code?: unknown };
    const code = typeof obj.code === 'string' ? obj.code : null;
    if (typeof obj.message === 'string' && obj.message.trim()) {
      return { message: obj.message.trim().slice(0, 240), code };
    }
    if (code) {
      return { message: `Sync error (${code})`, code };
    }
  }
  if (typeof err === 'string' && err.trim()) {
    return { message: err.trim().slice(0, 240), code: null };
  }
  return { message: 'Failed to sync change.', code: null };
}

/**
 * Computes a monotonic clientUpdatedAt ISO string that is strictly newer
 * than a known remote updated_at so slightly skewed clocks do not lose LWW.
 */
export function computeSafeClientUpdatedAt(
  knownRemoteUpdatedAt?: string | null
): string {
  const nowMs = Date.now();
  const remoteMs = parseTimestamp(knownRemoteUpdatedAt);
  if (remoteMs !== null && remoteMs >= nowMs) {
    return new Date(remoteMs + 1).toISOString();
  }
  return new Date(nowMs).toISOString();
}

export const OFFLINE_QUEUE_CHANGED_EVENT = 'mabs:offline-queue-changed';

let activeFlushPromise: Promise<{ flushed: number; failed: number }> | null =
  null;
let needsAnotherPass = false;
let revisionCounter = 0;

function nextRevision(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  revisionCounter += 1;
  return `${Date.now()}-${revisionCounter}`;
}

function stripRevision(mutation: StoredOfflineMutation): OfflineMutation {
  const { revision: _revision, ...publicMutation } = mutation;
  return publicMutation;
}

function attemptKey(mutation: StoredOfflineMutation): string {
  return (
    mutation.revision ??
    `${mutation.id}:${mutation.clientUpdatedAt}:${mutation.op}`
  );
}

function emitQueueChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OFFLINE_QUEUE_CHANGED_EVENT));
  }
}

function parseTimestamp(value: string | null | undefined): number | null {
  if (typeof value !== 'string' || value.length === 0) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Compares two ISO timestamp strings.
 * Valid timestamps strictly beat invalid ones; equal or both-invalid returns 0.
 */
function compareTimestamps(a: string, b: string): number {
  const aMs = parseTimestamp(a);
  const bMs = parseTimestamp(b);
  if (aMs !== null && bMs !== null) {
    if (aMs === bMs) return 0;
    return aMs > bMs ? 1 : -1;
  }
  if (aMs !== null) return 1;
  if (bMs !== null) return -1;
  return 0;
}

function pickWinningMutation(
  existing: OfflineMutation,
  incoming: OfflineMutation
): OfflineMutation {
  const cmp = compareTimestamps(
    incoming.clientUpdatedAt,
    existing.clientUpdatedAt
  );

  if (cmp > 0) return incoming;
  if (cmp < 0) return existing;

  // On exact timestamp ties (or both invalid), delete wins so queued deletes
  // are never resurrected by same-millisecond upserts; otherwise prefer incoming.
  if (existing.op === 'delete' && incoming.op === 'upsert') {
    return existing;
  }
  return incoming;
}

function sortMutationsChronologically(
  mutations: OfflineMutation[]
): OfflineMutation[] {
  return [...mutations].sort((a, b) => {
    const aMs = parseTimestamp(a.clientUpdatedAt);
    const bMs = parseTimestamp(b.clientUpdatedAt);
    if (aMs !== null && bMs !== null && aMs !== bMs) {
      return aMs - bMs;
    }
    if (aMs !== null && bMs === null) return -1;
    if (aMs === null && bMs !== null) return 1;
    return a.id.localeCompare(b.id);
  });
}

function isSameMutationVersion(
  stored: StoredOfflineMutation | undefined,
  snapshot: StoredOfflineMutation
): stored is StoredOfflineMutation {
  return (
    stored !== undefined &&
    stored.revision === snapshot.revision &&
    stored.entity === snapshot.entity &&
    stored.recordId === snapshot.recordId &&
    stored.op === snapshot.op &&
    stored.clientUpdatedAt === snapshot.clientUpdatedAt
  );
}

export async function enqueueMutation(
  mutation: Omit<OfflineMutation, 'attempts'>
): Promise<void> {
  const db = await openMabsDb();
  const tx = db.transaction(MUTATION_QUEUE_STORE, 'readwrite');
  const index = tx.store.index(MUTATION_ENTITY_RECORD_INDEX);
  const existingEntries = (await index.getAll([
    mutation.entity,
    mutation.recordId,
  ])) as StoredOfflineMutation[];

  const incoming: StoredOfflineMutation = {
    ...mutation,
    attempts: 0,
    revision: nextRevision(),
  };

  let winner: StoredOfflineMutation = incoming;
  let incomingWon = true;
  if (existingEntries.length > 0) {
    let bestExisting = existingEntries[0];
    for (let i = 1; i < existingEntries.length; i += 1) {
      bestExisting = pickWinningMutation(bestExisting, existingEntries[i]);
    }
    winner = pickWinningMutation(bestExisting, incoming);
    incomingWon = winner === incoming;

    for (const entry of existingEntries) {
      if (entry.id !== winner.id) {
        await tx.store.delete(entry.id);
      }
    }
  }

  if (incomingWon) {
    await tx.store.put(winner);
  }
  await tx.done;

  if (incomingWon && activeFlushPromise) {
    needsAnotherPass = true;
  }
  emitQueueChanged();
}

async function getPendingMutationsInternal(): Promise<StoredOfflineMutation[]> {
  const db = await openMabsDb();
  const rows = (await db.getAll(
    MUTATION_QUEUE_STORE
  )) as StoredOfflineMutation[];
  return sortMutationsChronologically(rows) as StoredOfflineMutation[];
}

export async function getPendingMutations(): Promise<OfflineMutation[]> {
  const rows = await getPendingMutationsInternal();
  return rows.map(stripRevision);
}

export async function getPendingMutationCount(): Promise<number> {
  const db = await openMabsDb();
  return db.count(MUTATION_QUEUE_STORE);
}

export async function getDeadLetterMutations(): Promise<DeadLetterMutation[]> {
  const db = await openMabsDb();
  const rows = (await db.getAll(DEAD_LETTER_STORE)) as DeadLetterMutation[];
  return rows.sort((a, b) => Date.parse(b.failedAt) - Date.parse(a.failedAt));
}

export async function getDeadLetterCount(): Promise<number> {
  const db = await openMabsDb();
  return db.count(DEAD_LETTER_STORE);
}

export async function retryDeadLetterMutation(id: string): Promise<boolean> {
  const db = await openMabsDb();
  const tx = db.transaction([DEAD_LETTER_STORE, MUTATION_QUEUE_STORE], 'readwrite');
  const deadStore = tx.objectStore(DEAD_LETTER_STORE);
  const queueStore = tx.objectStore(MUTATION_QUEUE_STORE);
  const dead = (await deadStore.get(id)) as DeadLetterMutation | undefined;
  if (!dead) {
    await tx.done;
    return false;
  }
  const { failedAt: _failedAt, lastError: _lastError, errorCode: _errorCode, ...rest } = dead;
  const requeued: StoredOfflineMutation = {
    ...rest,
    attempts: 0,
    revision: nextRevision(),
  };
  await queueStore.put(requeued);
  await deadStore.delete(id);
  await tx.done;
  if (activeFlushPromise) {
    needsAnotherPass = true;
  }
  emitQueueChanged();
  return true;
}

export async function dismissDeadLetterMutation(id: string): Promise<void> {
  const db = await openMabsDb();
  const tx = db.transaction(DEAD_LETTER_STORE, 'readwrite');
  await tx.store.delete(id);
  await tx.done;
  emitQueueChanged();
}

export async function clearDeadLetterMutations(): Promise<void> {
  const db = await openMabsDb();
  const tx = db.transaction(DEAD_LETTER_STORE, 'readwrite');
  await tx.store.clear();
  await tx.done;
  emitQueueChanged();
}

async function runFlush(
  executor: (m: OfflineMutation) => Promise<void>
): Promise<{ flushed: number; failed: number }> {
  const attempted = new Set<string>();
  let flushed = 0;
  let failed = 0;
  let mutatedQueue = false;

  while (true) {
    needsAnotherPass = false;
    const pending = await getPendingMutationsInternal();
    const toRun = pending.filter((m) => !attempted.has(attemptKey(m)));

    if (toRun.length === 0) {
      if (!needsAnotherPass) break;
      continue;
    }

    for (const mutation of toRun) {
      attempted.add(attemptKey(mutation));
      try {
        await executor(stripRevision(mutation));
        const db = await openMabsDb();
        const tx = db.transaction(MUTATION_QUEUE_STORE, 'readwrite');
        const stored = (await tx.store.get(mutation.id)) as
          | StoredOfflineMutation
          | undefined;
        if (isSameMutationVersion(stored, mutation)) {
          await tx.store.delete(mutation.id);
          mutatedQueue = true;
        }
        await tx.done;
        flushed += 1;
      } catch (err) {
        const db = await openMabsDb();
        const tx = db.transaction(
          [MUTATION_QUEUE_STORE, DEAD_LETTER_STORE],
          'readwrite'
        );
        const queueStore = tx.objectStore(MUTATION_QUEUE_STORE);
        const deadStore = tx.objectStore(DEAD_LETTER_STORE);
        const stored = (await queueStore.get(mutation.id)) as
          | StoredOfflineMutation
          | undefined;
        if (isSameMutationVersion(stored, mutation)) {
          const nextAttempts = stored.attempts + 1;
          if (
            isPermanentMutationError(err) ||
            nextAttempts >= MAX_MUTATION_ATTEMPTS
          ) {
            // Quarantine failed mutations into dead_letter_queue in the same transaction
            // so users can inspect, retry, or dismiss them without wedging the live queue.
            const { message, code } = extractMutationErrorInfo(err);
            const deadRecord: DeadLetterMutation = {
              ...stripRevision(stored),
              attempts: nextAttempts,
              failedAt: new Date().toISOString(),
              lastError: message,
              errorCode: code,
            };
            await deadStore.put(deadRecord);
            await queueStore.delete(mutation.id);
          } else {
            await queueStore.put({ ...stored, attempts: nextAttempts });
          }
          mutatedQueue = true;
        }
        await tx.done;
        failed += 1;
      }
    }

    if (!needsAnotherPass) {
      break;
    }
  }

  if (mutatedQueue) {
    emitQueueChanged();
  }

  return { flushed, failed };
}

export function flushQueue(
  executor: (m: OfflineMutation) => Promise<void>
): Promise<{ flushed: number; failed: number }> {
  if (activeFlushPromise) {
    return activeFlushPromise;
  }

  activeFlushPromise = runFlush(executor).finally(() => {
    activeFlushPromise = null;
    needsAnotherPass = false;
  });

  return activeFlushPromise;
}

export function mergeByUpdatedAt<T extends { id: string; updated_at: string }>(
  local: T[],
  remote: T[]
): T[] {
  const merged = new Map<string, T>();

  for (const remoteItem of remote) {
    merged.set(remoteItem.id, remoteItem);
  }

  for (const localItem of local) {
    const remoteItem = merged.get(localItem.id);
    if (!remoteItem) {
      merged.set(localItem.id, localItem);
      continue;
    }

    const cmp = compareTimestamps(localItem.updated_at, remoteItem.updated_at);
    if (cmp > 0) {
      merged.set(localItem.id, localItem);
    }
    // On cmp <= 0 (remote newer, equal timestamp, or both invalid), keep remote
    // so both clients converge deterministically on server state without drops.
  }

  return Array.from(merged.values());
}

export async function writeCache<T extends { id: string }>(
  store: CacheStoreName,
  records: T[]
): Promise<void> {
  const db = await openMabsDb();
  const tx = db.transaction(store, 'readwrite');
  await tx.store.clear();
  await Promise.all([
    ...records.map((record) => tx.store.put(record)),
    tx.done,
  ]);
}

export async function writeCacheForListIds<
  T extends { id: string; list_id: string },
>(listIds: readonly string[], records: T[]): Promise<void> {
  if (listIds.length === 0) return;
  const targetIds = new Set(listIds);
  const db = await openMabsDb();
  const existing = (await db.getAll('list_items')) as T[];
  const preserved = existing.filter((row) => !targetIds.has(row.list_id));
  const merged = [...preserved, ...records];
  const tx = db.transaction('list_items', 'readwrite');
  await tx.store.clear();
  await Promise.all([
    ...merged.map((record) => tx.store.put(record)),
    tx.done,
  ]);
}

export async function readCache<T>(store: CacheStoreName): Promise<T[]> {
  const db = await openMabsDb();
  return (await db.getAll(store)) as T[];
}
