import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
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
  getPendingMutations,
  mergeByUpdatedAt,
  readCache,
  writeCache,
  type OfflineMutation,
} from '@/lib/offline/sync-engine';
import {
  executeSupabaseMutation,
  type MutationSupabaseClient,
} from '@/lib/offline/use-offline-sync';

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

  test('flushQueue does not clobber same-id same-millisecond updates queued in flight and drains them before resolving', async () => {
    const itemId = '55555555-5555-4555-8555-555555555555';
    const sameTimestamp = '2026-12-19T18:20:00.000Z';

    await enqueueMutation({
      id: 'mut-same-id',
      entity: 'list_items',
      op: 'upsert',
      recordId: itemId,
      payload: { id: itemId, title: 'Initial' },
      clientUpdatedAt: sameTimestamp,
    });

    const executed: Array<{ title: unknown; attempts: number }> = [];
    let enqueuedFollowUp = false;

    const result = await flushQueue(async (m) => {
      executed.push({ title: m.payload.title, attempts: m.attempts });
      if (!enqueuedFollowUp) {
        enqueuedFollowUp = true;
        await enqueueMutation({
          id: 'mut-same-id',
          entity: 'list_items',
          op: 'upsert',
          recordId: itemId,
          payload: { id: itemId, title: 'Updated same millisecond' },
          clientUpdatedAt: sameTimestamp,
        });
      }
    });

    expect(result).toEqual({ flushed: 2, failed: 0 });
    expect(executed).toEqual([
      { title: 'Initial', attempts: 0 },
      { title: 'Updated same millisecond', attempts: 0 },
    ]);
    expect(await getPendingMutationCount()).toBe(0);
  });

  test('flushQueue drains mutations enqueued mid-flush without infinitely retrying failing mutations', async () => {
    const failingId = '77777777-7777-4777-8777-777777777777';
    const newId = '88888888-8888-4888-8888-888888888888';

    await enqueueMutation({
      id: 'mut-fail-first',
      entity: 'list_items',
      op: 'upsert',
      recordId: failingId,
      payload: { id: failingId, title: 'Fails once' },
      clientUpdatedAt: '2026-12-19T18:21:00.000Z',
    });

    const calls: string[] = [];
    let enqueuedNew = false;

    const result = await flushQueue(async (m) => {
      calls.push(m.id);
      if (m.id === 'mut-fail-first') {
        if (!enqueuedNew) {
          enqueuedNew = true;
          await enqueueMutation({
            id: 'mut-new-mid-flush',
            entity: 'list_items',
            op: 'upsert',
            recordId: newId,
            payload: { id: newId, title: 'Enqueued mid-flush' },
            clientUpdatedAt: '2026-12-19T18:21:01.000Z',
          });
        }
        throw new Error('Transient failure');
      }
    });

    expect(result).toEqual({ flushed: 1, failed: 1 });
    expect(calls).toEqual(['mut-fail-first', 'mut-new-mid-flush']);

    const remaining = await getPendingMutations();
    expect(remaining).toHaveLength(1);
    expect(remaining[0]).toMatchObject({ id: 'mut-fail-first', attempts: 1 });
  });

  test('flushQueue does not bump attempts on a newer same-id same-ms mutation when the old attempt fails', async () => {
    const itemId = '99999999-9999-4999-8999-999999999999';
    const sameTimestamp = '2026-12-19T18:22:00.000Z';

    await enqueueMutation({
      id: 'mut-race-fail',
      entity: 'list_items',
      op: 'upsert',
      recordId: itemId,
      payload: { id: itemId, title: 'Old payload' },
      clientUpdatedAt: sameTimestamp,
    });

    const seen: Array<{ title: unknown; attempts: number }> = [];
    let replaced = false;

    const result = await flushQueue(async (m) => {
      seen.push({ title: m.payload.title, attempts: m.attempts });
      if (!replaced) {
        replaced = true;
        await enqueueMutation({
          id: 'mut-race-fail',
          entity: 'list_items',
          op: 'upsert',
          recordId: itemId,
          payload: { id: itemId, title: 'Newer payload' },
          clientUpdatedAt: sameTimestamp,
        });
        throw new Error('Old attempt failed');
      }
    });

    expect(result).toEqual({ flushed: 1, failed: 1 });
    expect(seen).toEqual([
      { title: 'Old payload', attempts: 0 },
      { title: 'Newer payload', attempts: 0 },
    ]);
    expect(await getPendingMutationCount()).toBe(0);
  });

  test('executeSupabaseMutation enforces LWW on upsert without clobbering newer remote rows', async () => {
    const recordId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const mutation: OfflineMutation = {
      id: 'mut-lww-stale',
      entity: 'list_items',
      op: 'upsert',
      recordId,
      payload: { title: 'Stale offline edit', is_checked: false },
      clientUpdatedAt: '2026-12-19T18:00:00.000Z',
      attempts: 0,
    };

    const insertSpy = vi.fn(async () => ({ error: null }));
    const deleteSpy = vi.fn(async () => ({ error: null }));
    const staleClient: MutationSupabaseClient = {
      from: () => ({
        update: () => ({
          eq: () => ({
            lte: () => ({
              select: async () => ({ data: [], error: null }),
            }),
          }),
        }),
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { id: recordId, updated_at: '2026-12-19T18:05:00.000Z' },
              error: null,
            }),
          }),
        }),
        insert: insertSpy,
        delete: () => ({ eq: deleteSpy }),
      }),
    };

    await executeSupabaseMutation(mutation, staleClient);
    expect(insertSpy).not.toHaveBeenCalled();

    const insertMissingSpy = vi.fn(async () => ({
      error: { message: 'duplicate key', code: '23505' },
    }));
    const missingClient: MutationSupabaseClient = {
      from: () => ({
        update: () => ({
          eq: () => ({
            lte: () => ({
              select: async () => ({ data: [], error: null }),
            }),
          }),
        }),
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
        insert: insertMissingSpy,
        delete: () => ({ eq: deleteSpy }),
      }),
    };

    await executeSupabaseMutation(mutation, missingClient);
    expect(insertMissingSpy).toHaveBeenCalledWith({
      title: 'Stale offline edit',
      is_checked: false,
      id: recordId,
    });

    const deleteEqSpy = vi.fn(async () => ({ error: null }));
    const deleteClient: MutationSupabaseClient = {
      ...staleClient,
      from: () => ({
        ...staleClient.from('list_items'),
        delete: () => ({ eq: deleteEqSpy }),
      }),
    };
    await executeSupabaseMutation({ ...mutation, op: 'delete' }, deleteClient);
    expect(deleteEqSpy).toHaveBeenCalledWith('id', recordId);
  });

  test('service worker sanitizes tricky double-slash URLs and returns live responses when cache.put fails', async () => {
    const swCode = fs.readFileSync(
      path.resolve(process.cwd(), 'public/sw.js'),
      'utf8'
    );
    const listeners = new Map<string, (event: unknown) => void>();
    const showNotification = vi.fn(async () => {});
    const quotaError = new Error('QuotaExceededError');
    const mockCache = {
      match: vi.fn(async () => undefined),
      put: vi.fn(async () => {
        throw quotaError;
      }),
      addAll: vi.fn(async () => {}),
    };
    const makeBasicResponse = (body: string, contentType: string) => {
      const res = new Response(body, {
        status: 200,
        headers: { 'Content-Type': contentType },
      });
      Object.defineProperty(res, 'type', { value: 'basic' });
      Object.defineProperty(res, 'url', { value: 'https://mabs.place/' });
      return res;
    };
    const mockFetch = vi.fn(async () =>
      makeBasicResponse('live-ok', 'text/html')
    );

    const sandbox = {
      URL,
      Response,
      Promise,
      Set,
      Map,
      caches: {
        open: vi.fn(async () => mockCache),
        keys: vi.fn(async () => []),
        delete: vi.fn(async () => true),
      },
      fetch: mockFetch,
      self: {
        location: { origin: 'https://mabs.place' },
        addEventListener: (type: string, fn: (event: unknown) => void) => {
          listeners.set(type, fn);
        },
        skipWaiting: vi.fn(),
        clients: {
          claim: vi.fn(),
          matchAll: vi.fn(async () => []),
          openWindow: vi.fn(async () => undefined),
        },
        registration: {
          showNotification,
        },
      },
    };

    vm.runInNewContext(swCode, sandbox);

    const pushHandler = listeners.get('push');
    expect(pushHandler).toBeDefined();

    const badUrls = [
      'https://mabs.place//evil.com',
      'https://mabs.place/\t/evil.com',
      '//evil.com',
      '/\\evil.com',
      'https://evil.com/phish',
    ];

    for (const badUrl of badUrls) {
      let pending: Promise<unknown> = Promise.resolve();
      pushHandler!({
        data: {
          json: () => ({ title: 'Test', body: 'Hello', url: badUrl }),
          text: () => '',
        },
        waitUntil: (p: Promise<unknown>) => {
          pending = p;
        },
      });
      await pending;
      expect(showNotification).toHaveBeenLastCalledWith(
        'Test',
        expect.objectContaining({ data: { url: '/' } })
      );
    }

    let validPending: Promise<unknown> = Promise.resolve();
    pushHandler!({
      data: {
        json: () => ({
          title: 'Chat',
          body: 'Hi',
          url: '/chat?tab=nudge#latest',
        }),
        text: () => '',
      },
      waitUntil: (p: Promise<unknown>) => {
        validPending = p;
      },
    });
    await validPending;
    expect(showNotification).toHaveBeenLastCalledWith(
      'Chat',
      expect.objectContaining({ data: { url: '/chat?tab=nudge#latest' } })
    );

    const fetchHandler = listeners.get('fetch');
    expect(fetchHandler).toBeDefined();

    let navResponsePromise: Promise<Response> | undefined;
    fetchHandler!({
      request: {
        method: 'GET',
        url: 'https://mabs.place/',
        mode: 'navigate',
      },
      respondWith: (p: Promise<Response>) => {
        navResponsePromise = p;
      },
    });
    const navResponse = await navResponsePromise!;
    expect(navResponse.status).toBe(200);
    expect(await navResponse.text()).toBe('live-ok');

    let staticResponsePromise: Promise<Response> | undefined;
    fetchHandler!({
      request: {
        method: 'GET',
        url: 'https://mabs.place/icons/app-icon-pwa-192.png',
        mode: 'no-cors',
      },
      respondWith: (p: Promise<Response>) => {
        staticResponsePromise = p;
      },
      waitUntil: () => {},
    });
    const staticResponse = await staticResponsePromise!;
    expect(staticResponse.status).toBe(200);
    expect(await staticResponse.text()).toBe('live-ok');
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
