import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  CACHE_STORE_NAMES,
  MABS_DB_NAME,
  closeMabsDb,
  openMabsDb,
} from '@/lib/offline/db';
import {
  OFFLINE_QUEUE_CHANGED_EVENT,
  enqueueMutation,
  flushQueue,
  getPendingMutationCount,
  mergeByUpdatedAt,
  readCache,
  writeCache,
  type OfflineMutation,
} from '@/lib/offline/sync-engine';

async function resetDatabase(): Promise<void> {
  await closeMabsDb();
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(MABS_DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => resolve();
  });
}

describe('offline db and sync engine', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterEach(async () => {
    await resetDatabase();
    vi.restoreAllMocks();
  });

  test('openMabsDb creates all 7 readable cache stores and mutation_queue', async () => {
    const db = await openMabsDb();
    for (const storeName of CACHE_STORE_NAMES) {
      expect(db.objectStoreNames.contains(storeName)).toBe(true);
    }
    expect(db.objectStoreNames.contains('mutation_queue')).toBe(true);
  });

  test('enqueueMutation deduplicates same recordId upsert by keeping newest payload and replays idempotently', async () => {
    const itemId = '11111111-1111-4111-8111-111111111111';

    await enqueueMutation({
      id: 'mut-1',
      entity: 'list_items',
      op: 'upsert',
      recordId: itemId,
      payload: { id: itemId, title: 'Oat milk', is_checked: false },
      clientUpdatedAt: '2026-12-19T18:00:00.000Z',
    });

    await enqueueMutation({
      id: 'mut-2',
      entity: 'list_items',
      op: 'upsert',
      recordId: itemId,
      payload: { id: itemId, title: 'Oat milk (barista)', is_checked: true },
      clientUpdatedAt: '2026-12-19T18:01:00.000Z',
    });

    // Out-of-order older edit must not overwrite the newer payload.
    await enqueueMutation({
      id: 'mut-stale',
      entity: 'list_items',
      op: 'upsert',
      recordId: itemId,
      payload: { id: itemId, title: 'Stale edit', is_checked: false },
      clientUpdatedAt: '2026-12-19T17:59:00.000Z',
    });

    expect(await getPendingMutationCount()).toBe(1);

    const executed: OfflineMutation[] = [];
    const firstResult = await flushQueue(async (m) => {
      executed.push(m);
    });

    expect(firstResult).toEqual({ flushed: 1, failed: 0 });
    expect(executed).toHaveLength(1);
    expect(executed[0]).toMatchObject({
      entity: 'list_items',
      op: 'upsert',
      recordId: itemId,
      payload: { id: itemId, title: 'Oat milk (barista)', is_checked: true },
      clientUpdatedAt: '2026-12-19T18:01:00.000Z',
      attempts: 0,
    });
    expect(await getPendingMutationCount()).toBe(0);

    const secondExecutor = vi.fn(async () => {});
    const secondResult = await flushQueue(secondExecutor);
    expect(secondResult).toEqual({ flushed: 0, failed: 0 });
    expect(secondExecutor).not.toHaveBeenCalled();
  });

  test('enqueueMutation handles upsert-then-delete without resurrecting the record', async () => {
    const itemId = '22222222-2222-4222-8222-222222222222';

    await enqueueMutation({
      id: 'mut-upsert',
      entity: 'list_items',
      op: 'upsert',
      recordId: itemId,
      payload: { id: itemId, title: 'Temporary item' },
      clientUpdatedAt: '2026-12-19T18:00:00.000Z',
    });

    await enqueueMutation({
      id: 'mut-delete',
      entity: 'list_items',
      op: 'delete',
      recordId: itemId,
      payload: { id: itemId },
      clientUpdatedAt: '2026-12-19T18:00:00.000Z',
    });

    // An older or equal-timestamp upsert after a delete must not resurrect the item.
    await enqueueMutation({
      id: 'mut-resurrect',
      entity: 'list_items',
      op: 'upsert',
      recordId: itemId,
      payload: { id: itemId, title: 'Zombie item' },
      clientUpdatedAt: '2026-12-19T18:00:00.000Z',
    });

    expect(await getPendingMutationCount()).toBe(1);

    const executed: OfflineMutation[] = [];
    await flushQueue(async (m) => {
      executed.push(m);
    });

    expect(executed).toHaveLength(1);
    expect(executed[0].op).toBe('delete');
    expect(executed[0].recordId).toBe(itemId);
  });

  test('mergeByUpdatedAt resolves concurrent offline check-off and online edit via last-write-wins without dropping either record', () => {
    const local = [
      {
        id: 'item-1',
        title: 'Strawberries',
        is_checked: true,
        updated_at: '2026-12-19T18:05:00.000Z',
      },
      {
        id: 'item-local-only',
        title: 'Matcha powder',
        is_checked: false,
        updated_at: '2026-12-19T18:04:00.000Z',
      },
    ];

    const remote = [
      {
        id: 'item-1',
        title: 'Strawberries (organic)',
        is_checked: false,
        updated_at: '2026-12-19T18:02:00.000Z',
      },
      {
        id: 'item-remote-new',
        title: 'Sourdough loaf',
        is_checked: false,
        updated_at: '2026-12-19T18:06:00.000Z',
      },
    ];

    const merged = mergeByUpdatedAt(local, remote);
    const byId = new Map(merged.map((row) => [row.id, row]));

    expect(byId.size).toBe(3);
    expect(byId.get('item-1')).toEqual(local[0]);
    expect(byId.get('item-local-only')).toEqual(local[1]);
    expect(byId.get('item-remote-new')).toEqual(remote[1]);
  });

  test('mergeByUpdatedAt handles equal and invalid timestamps deterministically without dropping records', () => {
    const local = [
      { id: 'tie', value: 'local', updated_at: '2026-12-19T18:00:00.000Z' },
      { id: 'local-valid', value: 'local', updated_at: '2026-12-19T18:00:00.000Z' },
      { id: 'remote-valid', value: 'local', updated_at: 'not-a-date' },
      { id: 'both-invalid', value: 'local', updated_at: 'bad-a' },
    ];

    const remote = [
      { id: 'tie', value: 'remote', updated_at: '2026-12-19T18:00:00.000Z' },
      { id: 'local-valid', value: 'remote', updated_at: 'not-a-date' },
      { id: 'remote-valid', value: 'remote', updated_at: '2026-12-19T18:00:00.000Z' },
      { id: 'both-invalid', value: 'remote', updated_at: 'bad-b' },
    ];

    const merged = mergeByUpdatedAt(local, remote);
    const byId = new Map(merged.map((row) => [row.id, row]));

    expect(byId.size).toBe(4);
    expect(byId.get('tie')?.value).toBe('remote');
    expect(byId.get('local-valid')?.value).toBe('local');
    expect(byId.get('remote-valid')?.value).toBe('remote');
    expect(byId.get('both-invalid')?.value).toBe('remote');
  });

  test('flushQueue retains failed mutations when offline executor throws and retries on next flush', async () => {
    const logId = '33333333-3333-4333-8333-333333333333';

    await enqueueMutation({
      id: 'mut-care-1',
      entity: 'mabel_care_logs',
      op: 'upsert',
      recordId: logId,
      payload: { id: logId, care_type: 'fed', note: 'Morning kibble' },
      clientUpdatedAt: '2026-12-19T12:00:00.000Z',
    });

    const failingExecutor = vi.fn(async () => {
      throw new Error('Network offline');
    });

    const firstAttempt = await flushQueue(failingExecutor);
    expect(firstAttempt).toEqual({ flushed: 0, failed: 1 });
    expect(failingExecutor).toHaveBeenCalledTimes(1);
    expect(await getPendingMutationCount()).toBe(1);

    const seenAttempts: number[] = [];
    const retryResult = await flushQueue(async (m) => {
      seenAttempts.push(m.attempts);
    });

    expect(retryResult).toEqual({ flushed: 1, failed: 0 });
    expect(seenAttempts).toEqual([1]);
    expect(await getPendingMutationCount()).toBe(0);
  });

  test('flushQueue serializes concurrent invocations so mutations are not replayed twice concurrently', async () => {
    const itemId = '44444444-4444-4444-8444-444444444444';
    await enqueueMutation({
      id: 'mut-concurrent',
      entity: 'list_items',
      op: 'upsert',
      recordId: itemId,
      payload: { id: itemId, title: 'Treats for Mabel' },
      clientUpdatedAt: '2026-12-19T18:10:00.000Z',
    });

    let releaseExecutor!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseExecutor = resolve;
    });

    let callCount = 0;
    const executor = vi.fn(async () => {
      callCount += 1;
      await gate;
    });

    const flushA = flushQueue(executor);
    const flushB = flushQueue(executor);

    await vi.waitFor(() => {
      expect(callCount).toBe(1);
    });

    releaseExecutor();
    const [resultA, resultB] = await Promise.all([flushA, flushB]);

    expect(executor).toHaveBeenCalledTimes(1);
    expect(resultA).toEqual({ flushed: 1, failed: 0 });
    expect(resultB).toEqual({ flushed: 1, failed: 0 });
    expect(await getPendingMutationCount()).toBe(0);
  });

  test('flushQueue does not clobber a newer mutation with the same id enqueued while in flight', async () => {
    const itemId = '55555555-5555-4555-8555-555555555555';
    await enqueueMutation({
      id: 'mut-same-id',
      entity: 'list_items',
      op: 'upsert',
      recordId: itemId,
      payload: { id: itemId, title: 'Initial' },
      clientUpdatedAt: '2026-12-19T18:20:00.000Z',
    });

    let sawInitial = false;
    await flushQueue(async (m) => {
      sawInitial = m.payload.title === 'Initial';
      await enqueueMutation({
        id: 'mut-same-id',
        entity: 'list_items',
        op: 'upsert',
        recordId: itemId,
        payload: { id: itemId, title: 'Updated in flight' },
        clientUpdatedAt: '2026-12-19T18:20:05.000Z',
      });
    });

    expect(sawInitial).toBe(true);
    expect(await getPendingMutationCount()).toBe(1);

    const nextExecuted: OfflineMutation[] = [];
    await flushQueue(async (m) => {
      nextExecuted.push(m);
    });
    expect(nextExecuted).toHaveLength(1);
    expect(nextExecuted[0].payload.title).toBe('Updated in flight');
    expect(await getPendingMutationCount()).toBe(0);
  });

  test('writeCache replaces store records atomically and emits queue events on queue changes', async () => {
    const events: string[] = [];
    const listener = () => events.push('changed');
    window.addEventListener(OFFLINE_QUEUE_CHANGED_EVENT, listener);

    try {
      await writeCache('bulletin_notes', [
        { id: 'note-1', title: 'Buy catnip', updated_at: '2026-12-19T10:00:00.000Z' },
        { id: 'note-2', title: 'Vet appt', updated_at: '2026-12-19T11:00:00.000Z' },
      ]);
      expect(await readCache('bulletin_notes')).toHaveLength(2);

      await writeCache('bulletin_notes', [
        { id: 'note-3', title: 'Fresh note', updated_at: '2026-12-19T12:00:00.000Z' },
      ]);
      expect(await readCache<{ id: string; title: string }>('bulletin_notes')).toEqual([
        { id: 'note-3', title: 'Fresh note', updated_at: '2026-12-19T12:00:00.000Z' },
      ]);

      await enqueueMutation({
        id: 'evt-mut',
        entity: 'mabel_care_logs',
        op: 'upsert',
        recordId: '66666666-6666-4666-8666-666666666666',
        payload: { care_type: 'litter' },
        clientUpdatedAt: '2026-12-19T12:00:00.000Z',
      });
      await flushQueue(async () => {});

      expect(events).toEqual(['changed', 'changed']);
    } finally {
      window.removeEventListener(OFFLINE_QUEUE_CHANGED_EVENT, listener);
    }
  });
});
