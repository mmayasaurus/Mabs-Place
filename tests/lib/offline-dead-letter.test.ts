import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { MABS_DB_NAME, closeMabsDb } from '@/lib/offline/db';
import {
  MAX_MUTATION_ATTEMPTS,
  dismissDeadLetterMutation,
  enqueueMutation,
  flushQueue,
  getDeadLetterCount,
  getDeadLetterMutations,
  getPendingMutationCount,
  retryDeadLetterMutation,
  type OfflineMutation,
} from '@/lib/offline/sync-engine';
import {
  executeSupabaseMutation,
  type MutationSupabaseClient,
} from '@/lib/offline/use-offline-sync';

async function resetDb(): Promise<void> {
  await closeMabsDb();
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(MABS_DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  });
}

beforeEach(async () => {
  await resetDb();
});

afterEach(async () => {
  await resetDb();
  vi.restoreAllMocks();
});

describe('offline dead-letter queue and strict LWW enforcement', () => {
  test('permanent Postgres error moves mutation atomically to dead_letter_queue with error details', async () => {
    await enqueueMutation({
      id: 'mut-fk',
      entity: 'list_items',
      op: 'upsert',
      recordId: 'rec-fk-1',
      payload: { title: 'Broken ref' },
      clientUpdatedAt: '2026-12-24T12:00:00.000Z',
    });

    const summary = await flushQueue(async () => {
      const err = new Error('foreign key constraint violated') as Error & {
        code: string;
      };
      err.code = '23503';
      throw err;
    });

    expect(summary).toEqual({ flushed: 0, failed: 1 });
    expect(await getPendingMutationCount()).toBe(0);
    expect(await getDeadLetterCount()).toBe(1);

    const dead = await getDeadLetterMutations();
    expect(dead[0]).toMatchObject({
      id: 'mut-fk',
      errorCode: '23503',
      lastError: 'foreign key constraint violated',
      attempts: 1,
    });
  });

  test('transient errors quarantine into dead_letter_queue after MAX_MUTATION_ATTEMPTS', async () => {
    await enqueueMutation({
      id: 'mut-transient',
      entity: 'list_items',
      op: 'upsert',
      recordId: 'rec-tr-1',
      payload: { title: 'Flaky edit' },
      clientUpdatedAt: '2026-12-24T12:00:00.000Z',
    });

    for (let i = 1; i < MAX_MUTATION_ATTEMPTS; i += 1) {
      await flushQueue(async () => {
        throw new Error('network timeout');
      });
      expect(await getPendingMutationCount()).toBe(1);
      expect(await getDeadLetterCount()).toBe(0);
    }

    await flushQueue(async () => {
      throw new Error('network timeout');
    });
    expect(await getPendingMutationCount()).toBe(0);
    expect(await getDeadLetterCount()).toBe(1);
  });

  test('retryDeadLetterMutation requeues with attempts=0 and dismissDeadLetterMutation clears dead letter', async () => {
    await enqueueMutation({
      id: 'mut-recover',
      entity: 'mabel_care_logs',
      op: 'upsert',
      recordId: 'rec-care-1',
      payload: { care_type: 'fed' },
      clientUpdatedAt: '2026-12-24T12:00:00.000Z',
    });

    await flushQueue(async () => {
      const err = new Error('temporary check mismatch') as Error & { code: string };
      err.code = '23514';
      throw err;
    });
    expect(await getDeadLetterCount()).toBe(1);

    expect(await retryDeadLetterMutation('mut-recover')).toBe(true);
    expect(await getDeadLetterCount()).toBe(0);
    expect(await getPendingMutationCount()).toBe(1);

    const retrySummary = await flushQueue(async () => {});
    expect(retrySummary).toEqual({ flushed: 1, failed: 0 });
    expect(await getPendingMutationCount()).toBe(0);

    await enqueueMutation({
      id: 'mut-dismiss',
      entity: 'list_items',
      op: 'upsert',
      recordId: 'rec-dismiss-1',
      payload: { title: 'Drop me' },
      clientUpdatedAt: '2026-12-24T12:01:00.000Z',
    });
    await flushQueue(async () => {
      const err = new Error('bad uuid') as Error & { code: string };
      err.code = '22P02';
      throw err;
    });
    expect(await getDeadLetterCount()).toBe(1);
    await dismissDeadLetterMutation('mut-dismiss');
    expect(await getDeadLetterCount()).toBe(0);
  });

  test('executeSupabaseMutation throws when existing row updated_at is NOT strictly newer than clientUpdatedAt', async () => {
    const mutation: OfflineMutation = {
      id: 'mut-ambiguous',
      entity: 'list_items',
      op: 'upsert',
      recordId: 'rec-amb-1',
      payload: { title: 'Local edit' },
      clientUpdatedAt: '2026-12-24T12:00:00.000Z',
      attempts: 0,
    };

    const ambiguousClient: MutationSupabaseClient = {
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
              data: { id: 'rec-amb-1', updated_at: '2026-12-24T12:00:00.000Z' },
              error: null,
            }),
          }),
        }),
        insert: vi.fn(async () => ({ error: null })),
        delete: () => ({ eq: vi.fn(async () => ({ error: null })) }),
      }),
    };

    await expect(
      executeSupabaseMutation(mutation, ambiguousClient)
    ).rejects.toThrow(/keeping queued/i);
  });
});
