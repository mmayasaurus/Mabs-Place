import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const mockRequireHouseholdUser = vi.fn();
const mockSendHouseholdPush = vi.fn().mockResolvedValue({ sent: 0, pruned: 0 });

vi.mock('@/lib/supabase/server', () => ({
  requireHouseholdUser: () => mockRequireHouseholdUser(),
}));

vi.mock('@/lib/push/send-push', () => ({
  sendHouseholdPush: (...args: unknown[]) => mockSendHouseholdPush(...args),
}));

import {
  DELETE as tiebreakerDELETE,
  GET as tiebreakerGET,
  PATCH as tiebreakerPATCH,
  POST as tiebreakerPOST,
} from '@/app/api/tiebreaker/route';
import {
  pickRandomItem,
  validatePickThreeCandidates,
} from '@/lib/lists/tiebreaker';

interface MockDbState {
  lists: Array<{ id: string; name: string; type: string }>;
  list_items: Array<{
    id: string;
    list_id: string;
    title: string;
    notes: string | null;
    person_tag: string | null;
    due_date: string | null;
    metadata: Record<string, unknown>;
    is_checked: boolean;
  }>;
  profiles: Array<{ id: string; display_name: string | null }>;
  tiebreaker_sessions: Array<Record<string, unknown>>;
}

function createMockSupabase(db: MockDbState) {
  function makeBuilder(table: keyof MockDbState) {
    const filters: Array<(row: Record<string, unknown>) => boolean> = [];
    let operation: 'select' | 'insert' | 'update' = 'select';
    let payload: Record<string, unknown> | null = null;
    let limitCount: number | null = null;

    const execute = () => {
      const rows = db[table] as Array<Record<string, unknown>>;
      if (operation === 'insert' && payload) {
        const created: Record<string, unknown> = {
          id: payload.id ?? `session-${db.tiebreaker_sessions.length + 1}`,
          created_at: '2026-12-19T18:00:00.000Z',
          updated_at: '2026-12-19T18:00:00.000Z',
          ...payload,
        };
        rows.push(created);
        return [created];
      }

      if (operation === 'update' && payload) {
        const matched: Array<Record<string, unknown>> = [];
        for (const row of rows) {
          if (filters.every((fn) => fn(row))) {
            Object.assign(row, payload, {
              updated_at: '2026-12-19T18:05:00.000Z',
            });
            matched.push(row);
          }
        }
        return matched;
      }

      const selected = rows.filter((row) => filters.every((fn) => fn(row)));
      return limitCount !== null ? selected.slice(0, limitCount) : selected;
    };

    const builder: Record<string, unknown> = {
      select() {
        return builder;
      },
      insert(next: Record<string, unknown>) {
        operation = 'insert';
        payload = next;
        return builder;
      },
      update(next: Record<string, unknown>) {
        operation = 'update';
        payload = next;
        return builder;
      },
      eq(col: string, val: unknown) {
        filters.push((row) => row[col] === val);
        return builder;
      },
      neq(col: string, val: unknown) {
        filters.push((row) => row[col] !== val);
        return builder;
      },
      in(col: string, vals: unknown[]) {
        filters.push((row) => vals.includes(row[col]));
        return builder;
      },
      order() {
        return builder;
      },
      limit(count: number) {
        limitCount = count;
        return builder;
      },
      async maybeSingle() {
        const result = execute();
        return { data: result[0] ?? null, error: null };
      },
      async single() {
        const result = execute();
        if (!result[0]) {
          return { data: null, error: { message: 'Not found' } };
        }
        return { data: result[0], error: null };
      },
      then(
        onFulfilled: (value: { data: Record<string, unknown>[]; error: null }) => unknown,
        onRejected?: (reason: unknown) => unknown
      ) {
        return Promise.resolve({ data: execute(), error: null }).then(
          onFulfilled,
          onRejected
        );
      },
    };

    return builder;
  }

  return {
    from(table: keyof MockDbState) {
      return makeBuilder(table);
    },
  };
}

function createSeedDb(): MockDbState {
  return {
    lists: [
      { id: '11111111-1111-4111-8111-111111111101', name: 'Things to Watch', type: 'watch' },
      { id: '11111111-1111-4111-8111-111111111102', name: 'Groceries', type: 'grocery' },
      { id: '11111111-1111-4111-8111-111111111103', name: 'Places to Go', type: 'place' },
    ],
    list_items: [
      {
        id: '22222222-2222-4222-8222-222222222201',
        list_id: '11111111-1111-4111-8111-111111111101',
        title: 'Past Lives',
        notes: 'Rainy Friday pick',
        person_tag: 'both',
        due_date: null,
        metadata: {},
        is_checked: false,
      },
      {
        id: '22222222-2222-4222-8222-222222222202',
        list_id: '11111111-1111-4111-8111-111111111101',
        title: 'In the Mood for Love',
        notes: null,
        person_tag: 'maya',
        due_date: null,
        metadata: {},
        is_checked: false,
      },
      {
        id: '22222222-2222-4222-8222-222222222203',
        list_id: '11111111-1111-4111-8111-111111111101',
        title: 'Portrait of a Lady on Fire',
        notes: null,
        person_tag: 'sheridan',
        due_date: null,
        metadata: {},
        is_checked: false,
      },
      {
        id: '22222222-2222-4222-8222-222222222204',
        list_id: '11111111-1111-4111-8111-111111111101',
        title: 'Already Watched',
        notes: null,
        person_tag: null,
        due_date: null,
        metadata: {},
        is_checked: true,
      },
      {
        id: '22222222-2222-4222-8222-222222222205',
        list_id: '11111111-1111-4111-8111-111111111103',
        title: 'Botanic Garden',
        notes: null,
        person_tag: null,
        due_date: null,
        metadata: {},
        is_checked: false,
      },
    ],
    profiles: [
      { id: 'user-maya', display_name: 'Maya' },
      { id: 'user-sheridan', display_name: 'Sheridan' },
    ],
    tiebreaker_sessions: [],
  };
}

test('pickRandomItem returns deterministic item with injected rng and null on empty list', () => {
  expect(pickRandomItem([])).toBeNull();
  expect(pickRandomItem(['a', 'b', 'c'], () => 0)).toBe('a');
  expect(pickRandomItem(['a', 'b', 'c'], () => 0.45)).toBe('b');
  expect(pickRandomItem(['a', 'b', 'c'], () => 0.99)).toBe('c');
  expect(pickRandomItem(['a', 'b', 'c'], () => 1)).toBe('c');
  expect(pickRandomItem(['a', 'b', 'c'], () => -0.5)).toBe('a');
});

test('validatePickThreeCandidates enforces 2 to 3 unique item IDs', () => {
  expect(validatePickThreeCandidates([])).toBe(false);
  expect(validatePickThreeCandidates(['item-1'])).toBe(false);
  expect(validatePickThreeCandidates(['item-1', 'item-1'])).toBe(false);
  expect(validatePickThreeCandidates(['item-1', '   '])).toBe(false);
  expect(validatePickThreeCandidates(['item-1', 'item-2'])).toBe(true);
  expect(validatePickThreeCandidates(['item-1', 'item-2', 'item-3'])).toBe(true);
  expect(
    validatePickThreeCandidates(['item-1', 'item-2', 'item-3', 'item-4'])
  ).toBe(false);
});

describe('/api/tiebreaker', () => {
  let db: MockDbState;

  beforeEach(() => {
    vi.clearAllMocks();
    db = createSeedDb();
    mockRequireHouseholdUser.mockResolvedValue({
      supabase: createMockSupabase(db),
      user: { id: 'user-maya', email: 'maya@example.com' },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('GET, POST, PATCH, and DELETE return 401 when unauthenticated', async () => {
    mockRequireHouseholdUser.mockResolvedValue(null);

    const getRes = await tiebreakerGET(
      new NextRequest('http://localhost/api/tiebreaker')
    );
    const postRes = await tiebreakerPOST(
      new NextRequest('http://localhost/api/tiebreaker', {
        method: 'POST',
        body: JSON.stringify({ list_id: 'list-watch', mode: 'random' }),
      })
    );
    const patchRes = await tiebreakerPATCH(
      new NextRequest('http://localhost/api/tiebreaker', {
        method: 'PATCH',
        body: JSON.stringify({ session_id: 's1', winner_item_id: 'item-1' }),
      })
    );
    const deleteRes = await tiebreakerDELETE(
      new NextRequest('http://localhost/api/tiebreaker?id=s1', {
        method: 'DELETE',
      })
    );

    expect(getRes.status).toBe(401);
    expect(postRes.status).toBe(401);
    expect(patchRes.status).toBe(401);
    expect(deleteRes.status).toBe(401);
  });

  test('POST rejects grocery/basic lists and invalid, checked, or cross-list candidates', async () => {
    const groceryRes = await tiebreakerPOST(
      new NextRequest('http://localhost/api/tiebreaker', {
        method: 'POST',
        body: JSON.stringify({
          list_id: '11111111-1111-4111-8111-111111111102',
          mode: 'pick_three',
          candidate_item_ids: ['22222222-2222-4222-8222-222222222201', '22222222-2222-4222-8222-222222222202'],
        }),
      })
    );
    expect(groceryRes.status).toBe(400);

    const duplicateRes = await tiebreakerPOST(
      new NextRequest('http://localhost/api/tiebreaker', {
        method: 'POST',
        body: JSON.stringify({
          list_id: '11111111-1111-4111-8111-111111111101',
          mode: 'pick_three',
          candidate_item_ids: ['22222222-2222-4222-8222-222222222201', '22222222-2222-4222-8222-222222222201'],
        }),
      })
    );
    expect(duplicateRes.status).toBe(400);

    const checkedRes = await tiebreakerPOST(
      new NextRequest('http://localhost/api/tiebreaker', {
        method: 'POST',
        body: JSON.stringify({
          list_id: '11111111-1111-4111-8111-111111111101',
          mode: 'pick_three',
          candidate_item_ids: ['22222222-2222-4222-8222-222222222201', '22222222-2222-4222-8222-222222222204'],
        }),
      })
    );
    expect(checkedRes.status).toBe(400);

    const crossListRes = await tiebreakerPOST(
      new NextRequest('http://localhost/api/tiebreaker', {
        method: 'POST',
        body: JSON.stringify({
          list_id: '11111111-1111-4111-8111-111111111101',
          mode: 'pick_three',
          candidate_item_ids: ['22222222-2222-4222-8222-222222222201', '22222222-2222-4222-8222-222222222205'],
        }),
      })
    );
    expect(crossListRes.status).toBe(400);
  });

  test('POST pick_three creates awaiting_partner session for partner and invokes live push sender', async () => {
    mockSendHouseholdPush.mockClear();

    const res = await tiebreakerPOST(
      new NextRequest('http://localhost/api/tiebreaker', {
        method: 'POST',
        body: JSON.stringify({
          list_id: '11111111-1111-4111-8111-111111111101',
          mode: 'pick_three',
          candidate_item_ids: ['22222222-2222-4222-8222-222222222201', '22222222-2222-4222-8222-222222222202', '22222222-2222-4222-8222-222222222203'],
        }),
      })
    );

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.session).toMatchObject({
      list_id: '11111111-1111-4111-8111-111111111101',
      list_name: 'Things to Watch',
      mode: 'pick_three',
      status: 'awaiting_partner',
      candidate_item_ids: ['22222222-2222-4222-8222-222222222201', '22222222-2222-4222-8222-222222222202', '22222222-2222-4222-8222-222222222203'],
      created_by: 'user-maya',
      chooser_id: 'user-sheridan',
      creator_name: 'Maya',
      chooser_name: 'Sheridan',
      winner_item_id: null,
    });
    expect(body.session.candidates).toHaveLength(3);
    expect(mockSendHouseholdPush).toHaveBeenCalledTimes(1);
    expect(mockSendHouseholdPush).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientUserIds: ['user-sheridan'],
        category: 'tiebreaker',
        title: 'Maya sent you a Pick 3!',
        url: '/lists?list=11111111-1111-4111-8111-111111111101',
      })
    );
  });

  test('PATCH enforces chooser identity, candidate membership, and awaiting_partner status', async () => {
    db.tiebreaker_sessions.push({
      id: '33333333-3333-4333-8333-333333333301',
      list_id: '11111111-1111-4111-8111-111111111101',
      mode: 'pick_three',
      status: 'awaiting_partner',
      candidate_item_ids: ['22222222-2222-4222-8222-222222222201', '22222222-2222-4222-8222-222222222202', '22222222-2222-4222-8222-222222222203'],
      winner_item_id: null,
      created_by: 'user-maya',
      chooser_id: 'user-sheridan',
      resolved_at: null,
      created_at: '2026-12-19T18:00:00.000Z',
      updated_at: '2026-12-19T18:00:00.000Z',
    });

    // Partner A (creator) cannot pick on Partner B's behalf
    const wrongUserRes = await tiebreakerPATCH(
      new NextRequest('http://localhost/api/tiebreaker', {
        method: 'PATCH',
        body: JSON.stringify({
          session_id: '33333333-3333-4333-8333-333333333301',
          winner_item_id: '22222222-2222-4222-8222-222222222202',
        }),
      })
    );
    expect(wrongUserRes.status).toBe(403);

    // Switch to Partner B (chooser)
    mockRequireHouseholdUser.mockResolvedValue({
      supabase: createMockSupabase(db),
      user: { id: 'user-sheridan', email: 'sheridan@example.com' },
    });

    // Non-candidate winner rejected
    const badCandidateRes = await tiebreakerPATCH(
      new NextRequest('http://localhost/api/tiebreaker', {
        method: 'PATCH',
        body: JSON.stringify({
          session_id: '33333333-3333-4333-8333-333333333301',
          winner_item_id: '22222222-2222-4222-8222-222222222205',
        }),
      })
    );
    expect(badCandidateRes.status).toBe(400);

    // Valid pick succeeds
    mockSendHouseholdPush.mockClear();
    const winRes = await tiebreakerPATCH(
      new NextRequest('http://localhost/api/tiebreaker', {
        method: 'PATCH',
        body: JSON.stringify({
          session_id: '33333333-3333-4333-8333-333333333301',
          winner_item_id: '22222222-2222-4222-8222-222222222202',
        }),
      })
    );
    expect(winRes.status).toBe(200);
    const winBody = await winRes.json();
    expect(winBody.session).toMatchObject({
      id: '33333333-3333-4333-8333-333333333301',
      status: 'completed',
      winner_item_id: '22222222-2222-4222-8222-222222222202',
    });
    expect(winBody.session.winner?.title).toBe('In the Mood for Love');
    expect(mockSendHouseholdPush).toHaveBeenCalledTimes(1);
    expect(mockSendHouseholdPush).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientUserIds: ['user-maya'],
        category: 'tiebreaker',
        title: 'Sheridan picked "In the Mood for Love"!',
        url: '/lists?list=11111111-1111-4111-8111-111111111101',
      })
    );

    // Picking again fails with 409 because status is no longer awaiting_partner
    const repeatRes = await tiebreakerPATCH(
      new NextRequest('http://localhost/api/tiebreaker', {
        method: 'PATCH',
        body: JSON.stringify({
          session_id: '33333333-3333-4333-8333-333333333301',
          winner_item_id: '22222222-2222-4222-8222-222222222201',
        }),
      })
    );
    expect(repeatRes.status).toBe(409);
  });

  test('DELETE cancels an awaiting_partner session for participants', async () => {
    db.tiebreaker_sessions.push({
      id: '33333333-3333-4333-8333-333333333302',
      list_id: '11111111-1111-4111-8111-111111111101',
      mode: 'pick_three',
      status: 'awaiting_partner',
      candidate_item_ids: ['22222222-2222-4222-8222-222222222201', '22222222-2222-4222-8222-222222222202'],
      winner_item_id: null,
      created_by: 'user-maya',
      chooser_id: 'user-sheridan',
      resolved_at: null,
      created_at: '2026-12-19T18:00:00.000Z',
      updated_at: '2026-12-19T18:00:00.000Z',
    });

    const delRes = await tiebreakerDELETE(
      new NextRequest('http://localhost/api/tiebreaker?id=33333333-3333-4333-8333-333333333302', {
        method: 'DELETE',
      })
    );
    expect(delRes.status).toBe(200);
    const body = await delRes.json();
    expect(body.session.status).toBe('cancelled');
  });

  test('GET returns 500 when enrichment query fails instead of swallowing errors', async () => {
    db.tiebreaker_sessions.push({
      id: '33333333-3333-4333-8333-333333333303',
      list_id: '11111111-1111-4111-8111-111111111101',
      mode: 'pick_three',
      status: 'awaiting_partner',
      candidate_item_ids: ['22222222-2222-4222-8222-222222222201', '22222222-2222-4222-8222-222222222202'],
      winner_item_id: null,
      created_by: 'user-maya',
      chooser_id: 'user-sheridan',
      resolved_at: null,
      created_at: '2026-12-19T18:00:00.000Z',
      updated_at: '2026-12-19T18:00:00.000Z',
    });

    const baseSupabase = createMockSupabase(db);
    mockRequireHouseholdUser.mockResolvedValue({
      user: { id: 'user-maya', email: 'maya@example.com' },
      supabase: {
        from(table: keyof MockDbState) {
          if (table === 'list_items') {
            return {
              select() {
                return this;
              },
              in() {
                return Promise.resolve({
                  data: null,
                  error: { message: 'database read failed' },
                });
              },
            };
          }
          return baseSupabase.from(table);
        },
      },
    });

    const res = await tiebreakerGET(
      new NextRequest('http://localhost/api/tiebreaker?status=awaiting_partner')
    );
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: 'Failed to load tiebreaker details.',
    });
  });

  test('rejects invalid UUIDs and non-array candidate_item_ids in random mode with 400', async () => {
    const badGet = await tiebreakerGET(
      new NextRequest('http://localhost/api/tiebreaker?list_id=not-a-uuid')
    );
    expect(badGet.status).toBe(400);

    const badRandom = await tiebreakerPOST(
      new NextRequest('http://localhost/api/tiebreaker', {
        method: 'POST',
        body: JSON.stringify({
          list_id: '11111111-1111-4111-8111-111111111101',
          mode: 'random',
          candidate_item_ids: 'not-an-array',
        }),
      })
    );
    expect(badRandom.status).toBe(400);

    const badPatch = await tiebreakerPATCH(
      new NextRequest('http://localhost/api/tiebreaker', {
        method: 'PATCH',
        body: JSON.stringify({ session_id: 'not-a-uuid', action: 'cancel' }),
      })
    );
    expect(badPatch.status).toBe(400);

    const badDelete = await tiebreakerDELETE(
      new NextRequest('http://localhost/api/tiebreaker?id=not-a-uuid', {
        method: 'DELETE',
      })
    );
    expect(badDelete.status).toBe(400);
  });
});
