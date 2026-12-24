import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, test, vi } from 'vitest';

const mockRequireHouseholdUser = vi.fn();
const mockCreateSupabaseServiceClient = vi.fn();
const mockWebPushSendNotification = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  requireHouseholdUser: () => mockRequireHouseholdUser(),
  createSupabaseServiceClient: () => mockCreateSupabaseServiceClient(),
}));

vi.mock('web-push', () => ({
  sendNotification: (...args: unknown[]) =>
    mockWebPushSendNotification(...args),
}));

vi.mock('@/lib/ai/fetch-recipe-url', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/lib/ai/fetch-recipe-url')>();
  return {
    ...actual,
    resolveAndValidatePublicHost: vi.fn(async () => ({
      address: '17.57.145.10',
      family: 4 as const,
    })),
  };
});

import {
  sendHouseholdPush,
  shouldSendPushForUser,
  type PushSupabaseClient,
} from '@/lib/push/send-push';
import {
  IOS_ADD_TO_HOME_SCREEN_TIP,
  getPushOnboardingState,
  isIosNonStandalone,
} from '@/lib/push/subscribe';
import {
  DELETE as subscribeDELETE,
  POST as subscribePOST,
} from '@/app/api/push/subscribe/route';
import { POST as sendPOST } from '@/app/api/push/send/route';
import type { NotificationPrefs } from '@/lib/types/domain';

function makePrefs(
  overrides: Partial<NotificationPrefs> = {}
): NotificationPrefs {
  return {
    chat: true,
    nudge: true,
    calendar: true,
    push_google_synced_reminders: true,
    list_tag: true,
    tiebreaker: true,
    ...overrides,
  };
}

function makeMockPushDb(
  profiles: Array<{ id: string; notification_prefs: Partial<NotificationPrefs> | null }>,
  subscriptions: Array<{
    id: string;
    user_id: string;
    endpoint: string;
    p256dh: string;
    auth: string;
  }>
) {
  const deletedIds: string[] = [];

  const client: PushSupabaseClient = {
    from(table: string) {
      if (table === 'profiles') {
        return {
          select() {
            const state = { ids: null as string[] | null };
            const query = {
              in(_col: string, values: string[]) {
                state.ids = values;
                return query;
              },
              then(
                onFulfilled?: (value: {
                  data: typeof profiles;
                  error: null;
                }) => unknown
              ) {
                const filtered = state.ids
                  ? profiles.filter((p) => state.ids!.includes(p.id))
                  : profiles;
                return Promise.resolve({ data: filtered, error: null }).then(
                  onFulfilled
                );
              },
            };
            return query;
          },
        };
      }

      if (table === 'push_subscriptions') {
        return {
          select() {
            return {
              async in(_col: string, values: string[]) {
                return {
                  data: subscriptions.filter((sub) =>
                    values.includes(sub.user_id)
                  ),
                  error: null,
                };
              },
            };
          },
          delete() {
            return {
              async in(_col: string, values: string[]) {
                deletedIds.push(...values);
                return { error: null };
              },
            };
          },
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    },
  };

  return { client, deletedIds };
}

describe('Web Push helpers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('shouldSendPushForUser suppresses push when category disabled, active on screen, or Google-synced reminder toggle is off', () => {
    expect(shouldSendPushForUser(makePrefs(), 'chat')).toBe(true);
    expect(shouldSendPushForUser(makePrefs({ chat: false }), 'chat')).toBe(false);
    expect(shouldSendPushForUser(makePrefs({ nudge: false }), 'nudge')).toBe(false);
    expect(shouldSendPushForUser(makePrefs({ list_tag: false }), 'list_tag')).toBe(
      false
    );
    expect(
      shouldSendPushForUser(makePrefs({ tiebreaker: false }), 'tiebreaker')
    ).toBe(false);

    // Active on screen suppresses every category
    expect(shouldSendPushForUser(makePrefs(), 'chat', false, true)).toBe(false);
    expect(shouldSendPushForUser(makePrefs(), 'calendar', false, true)).toBe(false);

    // Google-synced reminder toggle applies to calendar events synced with Google
    expect(
      shouldSendPushForUser(
        makePrefs({ push_google_synced_reminders: false }),
        'calendar',
        true,
        false
      )
    ).toBe(false);
    expect(
      shouldSendPushForUser(
        makePrefs({ push_google_synced_reminders: false }),
        'calendar',
        false,
        false
      )
    ).toBe(true);
    expect(
      shouldSendPushForUser(
        makePrefs({ calendar: false, push_google_synced_reminders: true }),
        'calendar',
        true,
        false
      )
    ).toBe(false);
  });

  test('sendHouseholdPush prunes 410 Gone expired subscriptions cleanly', async () => {
    const { client, deletedIds } = makeMockPushDb(
      [
        { id: 'user-maya', notification_prefs: makePrefs() },
        { id: 'user-sheridan', notification_prefs: makePrefs() },
      ],
      [
        {
          id: 'sub-live',
          user_id: 'user-sheridan',
          endpoint: 'https://web.push.apple.com/live',
          p256dh: 'p256dh-live',
          auth: 'auth-live',
        },
        {
          id: 'sub-gone',
          user_id: 'user-sheridan',
          endpoint: 'https://web.push.apple.com/gone',
          p256dh: 'p256dh-gone',
          auth: 'auth-gone',
        },
        {
          id: 'sub-404',
          user_id: 'user-sheridan',
          endpoint: 'https://fcm.googleapis.com/missing',
          p256dh: 'p256dh-404',
          auth: 'auth-404',
        },
        {
          id: 'sub-500',
          user_id: 'user-sheridan',
          endpoint: 'https://fcm.googleapis.com/temp-error',
          p256dh: 'p256dh-500',
          auth: 'auth-500',
        },
      ]
    );

    const sendNotificationFn = vi.fn(async (sub: { endpoint: string }) => {
      if (sub.endpoint.endsWith('/gone')) {
        throw Object.assign(new Error('Gone'), { statusCode: 410 });
      }
      if (sub.endpoint.endsWith('/missing')) {
        throw Object.assign(new Error('Not Found'), { statusCode: 404 });
      }
      if (sub.endpoint.endsWith('/temp-error')) {
        throw Object.assign(new Error('Server Error'), { statusCode: 500 });
      }
      return { statusCode: 201, body: '', headers: {} };
    });

    const result = await sendHouseholdPush({
      recipientUserIds: ['user-sheridan'],
      category: 'nudge',
      title: 'Mabel nudge',
      body: 'Heading home soon!',
      url: '/chat',
      tag: 'nudge-1',
      supabase: client,
      sendNotificationFn: sendNotificationFn as never,
      vapidConfig: {
        publicKey: 'test-public-key',
        privateKey: 'test-private-key',
        subject: 'mailto:test@example.com',
      },
    });

    expect(result).toEqual({ sent: 1, pruned: 2 });
    expect(deletedIds).toEqual(['sub-gone', 'sub-404']);
    expect(sendNotificationFn).toHaveBeenCalledTimes(4);
  });

  test('sendHouseholdPush returns zero counts gracefully when VAPID keys are missing', async () => {
    const { client } = makeMockPushDb(
      [{ id: 'user-sheridan', notification_prefs: makePrefs() }],
      []
    );

    const result = await sendHouseholdPush({
      recipientUserIds: ['user-sheridan'],
      category: 'chat',
      title: 'Hi',
      body: 'Hello!',
      supabase: client,
      vapidConfig: null,
    });

    expect(result).toEqual({ sent: 0, pruned: 0 });
  });

  test('isIosNonStandalone detects iPhone Safari outside Home Screen and surfaces Mabel tip', () => {
    expect(
      isIosNonStandalone({
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15',
        maxTouchPoints: 5,
        isStandalone: false,
      })
    ).toBe(true);

    expect(
      isIosNonStandalone({
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15',
        maxTouchPoints: 5,
        isStandalone: true,
      })
    ).toBe(false);

    expect(
      getPushOnboardingState({
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
        maxTouchPoints: 5,
        isStandalone: false,
        hasPushSupport: false,
        permission: 'default',
      })
    ).toEqual({
      status: 'ios_needs_install',
      tip: IOS_ADD_TO_HOME_SCREEN_TIP,
    });
  });

  test('/api/push/subscribe validates auth, https endpoint, keys, and scopes DELETE to user.id', async () => {
    mockRequireHouseholdUser.mockResolvedValueOnce(null);
    const unauthRes = await subscribePOST(
      new NextRequest('http://localhost/api/push/subscribe', {
        method: 'POST',
        body: JSON.stringify({}),
      })
    );
    expect(unauthRes.status).toBe(401);

    const eqCalls: Array<[string, string]> = [];
    const upsertMock = vi.fn().mockReturnValue({
      select: () => ({
        single: async () => ({ data: { id: 'sub-1' }, error: null }),
      }),
    });
    const deleteMock = vi.fn().mockReturnValue({
      eq(col: string, val: string) {
        eqCalls.push([col, val]);
        return {
          async eq(col2: string, val2: string) {
            eqCalls.push([col2, val2]);
            return { error: null };
          },
        };
      },
    });

    const mockSubClient = {
      from() {
        return {
          upsert: upsertMock,
          delete: deleteMock,
        };
      },
    };
    mockRequireHouseholdUser.mockResolvedValue({
      user: { id: 'user-maya', email: 'maya@example.com' },
      supabase: mockSubClient,
    });
    mockCreateSupabaseServiceClient.mockReturnValue(mockSubClient);

    const httpRes = await subscribePOST(
      new NextRequest('http://localhost/api/push/subscribe', {
        method: 'POST',
        body: JSON.stringify({
          endpoint: 'http://insecure.example.com/push',
          keys: { p256dh: 'abc', auth: 'def' },
        }),
      })
    );
    expect(httpRes.status).toBe(400);

    const jsRes = await subscribePOST(
      new NextRequest('http://localhost/api/push/subscribe', {
        method: 'POST',
        body: JSON.stringify({
          endpoint: 'javascript:alert(1)',
          keys: { p256dh: 'abc', auth: 'def' },
        }),
      })
    );
    expect(jsRes.status).toBe(400);

    const missingKeysRes = await subscribePOST(
      new NextRequest('http://localhost/api/push/subscribe', {
        method: 'POST',
        body: JSON.stringify({
          endpoint: 'https://web.push.apple.com/sub-1',
          keys: { p256dh: '', auth: 'def' },
        }),
      })
    );
    expect(missingKeysRes.status).toBe(400);

    const okRes = await subscribePOST(
      new NextRequest('http://localhost/api/push/subscribe', {
        method: 'POST',
        body: JSON.stringify({
          endpoint: 'https://web.push.apple.com/sub-1',
          keys: { p256dh: 'p256dh-val', auth: 'auth-val' },
        }),
      })
    );
    expect(okRes.status).toBe(201);
    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'user-maya',
        endpoint: 'https://web.push.apple.com/sub-1',
        p256dh: 'p256dh-val',
        auth: 'auth-val',
      }),
      { onConflict: 'endpoint' }
    );

    const delRes = await subscribeDELETE(
      new NextRequest('http://localhost/api/push/subscribe', {
        method: 'DELETE',
        body: JSON.stringify({
          endpoint: 'https://web.push.apple.com/sub-1',
        }),
      })
    );
    expect(delRes.status).toBe(200);
    expect(eqCalls).toContainEqual(['user_id', 'user-maya']);
    expect(eqCalls).toContainEqual([
      'endpoint',
      'https://web.push.apple.com/sub-1',
    ]);
  });

  test('/api/push/send enforces auth, category enum, and same-origin relative URL', async () => {
    mockRequireHouseholdUser.mockResolvedValueOnce(null);
    const unauthRes = await sendPOST(
      new NextRequest('http://localhost/api/push/send', {
        method: 'POST',
        body: JSON.stringify({}),
      })
    );
    expect(unauthRes.status).toBe(401);

    mockRequireHouseholdUser.mockResolvedValue({
      user: { id: 'user-maya', email: 'maya@example.com' },
      supabase: {
        from() {
          throw new Error('Should not query DB on validation error');
        },
      },
    });

    const badCategory = await sendPOST(
      new NextRequest('http://localhost/api/push/send', {
        method: 'POST',
        body: JSON.stringify({
          category: 'marketing',
          title: 'Nope',
          body: 'Nope',
          url: '/',
        }),
      })
    );
    expect(badCategory.status).toBe(400);

    const badUrlProtocol = await sendPOST(
      new NextRequest('http://localhost/api/push/send', {
        method: 'POST',
        body: JSON.stringify({
          category: 'chat',
          title: 'Hi',
          body: 'Click me',
          url: 'https://evil.example.com/phish',
        }),
      })
    );
    expect(badUrlProtocol.status).toBe(400);

    const badUrlDoubleSlash = await sendPOST(
      new NextRequest('http://localhost/api/push/send', {
        method: 'POST',
        body: JSON.stringify({
          category: 'chat',
          title: 'Hi',
          body: 'Click me',
          url: '//evil.example.com/phish',
        }),
      })
    );
    expect(badUrlDoubleSlash.status).toBe(400);

    const badPersonTag = await sendPOST(
      new NextRequest('http://localhost/api/push/send', {
        method: 'POST',
        body: JSON.stringify({
          category: 'list_tag',
          personTag: 'stranger',
          title: 'Tagged',
          body: 'Nope',
          url: '/lists',
        }),
      })
    );
    expect(badPersonTag.status).toBe(400);
  });

  test('/api/push/send happy path returns { sent, pruned } for valid household notification', async () => {
    const origPub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    const origPriv = process.env.VAPID_PRIVATE_KEY;
    const origSubj = process.env.VAPID_SUBJECT;
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'pub-key';
    process.env.VAPID_PRIVATE_KEY = 'priv-key';
    process.env.VAPID_SUBJECT = 'mailto:test@example.com';

    try {
      const { client } = makeMockPushDb(
        [
          { id: 'user-maya', notification_prefs: makePrefs() },
          { id: 'user-sheridan', notification_prefs: makePrefs() },
        ],
        [
          {
            id: 'sub-sheridan-1',
            user_id: 'user-sheridan',
            endpoint: 'https://web.push.apple.com/sheridan-1',
            p256dh: 'p256dh-val',
            auth: 'auth-val',
          },
        ]
      );
      mockCreateSupabaseServiceClient.mockReturnValue(client);
      mockWebPushSendNotification.mockResolvedValueOnce({
        statusCode: 201,
        body: '',
        headers: {},
      });
      mockRequireHouseholdUser.mockResolvedValue({
        user: { id: 'user-maya', email: 'maya@example.com' },
        supabase: {
          from() {
            throw new Error('Should not query user client without personTag');
          },
        },
      });

      const res = await sendPOST(
        new NextRequest('http://localhost/api/push/send', {
          method: 'POST',
          body: JSON.stringify({
            category: 'chat',
            title: 'Hey!',
            body: 'Dinner is ready',
            url: '/chat?thread=main',
          }),
        })
      );

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ sent: 1, pruned: 0 });
      expect(mockWebPushSendNotification).toHaveBeenCalledTimes(1);
    } finally {
      if (origPub === undefined) delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      else process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = origPub;
      if (origPriv === undefined) delete process.env.VAPID_PRIVATE_KEY;
      else process.env.VAPID_PRIVATE_KEY = origPriv;
      if (origSubj === undefined) delete process.env.VAPID_SUBJECT;
      else process.env.VAPID_SUBJECT = origSubj;
    }
  });

  test('/api/push/send fails closed on personTag lookup error or missing person_key', async () => {
    // DB error on household_allowlist -> 500, no push broadcast
    mockRequireHouseholdUser.mockResolvedValue({
      user: { id: 'user-maya', email: 'maya@example.com' },
      supabase: {
        from() {
          return {
            select() {
              return {
                eq: async () => ({
                  data: null,
                  error: { message: 'allowlist unavailable' },
                }),
              };
            },
          };
        },
      },
    });

    const errRes = await sendPOST(
      new NextRequest('http://localhost/api/push/send', {
        method: 'POST',
        body: JSON.stringify({
          category: 'list_tag',
          personTag: 'sheridan',
          title: 'Tagged',
          body: 'Check this out',
          url: '/lists',
        }),
      })
    );
    expect(errRes.status).toBe(500);
    expect(mockCreateSupabaseServiceClient).not.toHaveBeenCalled();

    // Missing person_key row -> 200 { sent: 0, pruned: 0 }, no push broadcast
    mockRequireHouseholdUser.mockResolvedValue({
      user: { id: 'user-maya', email: 'maya@example.com' },
      supabase: {
        from() {
          return {
            select() {
              return {
                eq: async () => ({ data: [], error: null }),
              };
            },
          };
        },
      },
    });

    const missingRes = await sendPOST(
      new NextRequest('http://localhost/api/push/send', {
        method: 'POST',
        body: JSON.stringify({
          category: 'list_tag',
          personTag: 'sheridan',
          title: 'Tagged',
          body: 'Check this out',
          url: '/lists',
        }),
      })
    );
    expect(missingRes.status).toBe(200);
    expect(await missingRes.json()).toEqual({ sent: 0, pruned: 0 });
    expect(mockCreateSupabaseServiceClient).not.toHaveBeenCalled();
  });

  test('/api/push/send resolves personTag across multiple allowlisted emails', async () => {
    const origPub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    const origPriv = process.env.VAPID_PRIVATE_KEY;
    const origSubj = process.env.VAPID_SUBJECT;
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'pub-key';
    process.env.VAPID_PRIVATE_KEY = 'priv-key';
    process.env.VAPID_SUBJECT = 'mailto:test@example.com';

    let receivedInColumn: string | null = null;
    let receivedInValues: string[] = [];

    try {
      const { client } = makeMockPushDb(
        [
          { id: 'user-maya', notification_prefs: makePrefs() },
          { id: 'user-sheridan-alt', notification_prefs: makePrefs() },
        ],
        [
          {
            id: 'sub-sheridan-alt-1',
            user_id: 'user-sheridan-alt',
            endpoint: 'https://web.push.apple.com/sheridan-alt-1',
            p256dh: 'p256dh-val',
            auth: 'auth-val',
          },
        ]
      );
      mockCreateSupabaseServiceClient.mockReturnValue(client);
      mockWebPushSendNotification.mockResolvedValueOnce({
        statusCode: 201,
        body: '',
        headers: {},
      });
      mockRequireHouseholdUser.mockResolvedValue({
        user: { id: 'user-maya', email: 'maya@example.com' },
        supabase: {
          from(table: string) {
            if (table === 'household_allowlist') {
              return {
                select() {
                  return {
                    eq: async () => ({
                      data: [
                        {
                          email: 'Sheridan-Primary@example.com',
                          person_key: 'sheridan',
                        },
                        {
                          email: 'sheridan-alt@example.com',
                          person_key: 'sheridan',
                        },
                      ],
                      error: null,
                    }),
                  };
                },
              };
            }
            if (table === 'profiles') {
              return {
                select() {
                  return {
                    in: async (column: string, values: string[]) => {
                      receivedInColumn = column;
                      receivedInValues = values;
                      return {
                        data: [{ id: 'user-sheridan-alt' }],
                        error: null,
                      };
                    },
                  };
                },
              };
            }
            throw new Error(`Unexpected table: ${table}`);
          },
        },
      });

      const res = await sendPOST(
        new NextRequest('http://localhost/api/push/send', {
          method: 'POST',
          body: JSON.stringify({
            category: 'list_tag',
            personTag: 'sheridan',
            title: 'Tagged',
            body: 'Check this out',
            url: '/lists',
          }),
        })
      );

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ sent: 1, pruned: 0 });
      expect(receivedInColumn).toBe('email');
      expect(receivedInValues).toEqual([
        'sheridan-primary@example.com',
        'sheridan-alt@example.com',
      ]);
      expect(mockWebPushSendNotification).toHaveBeenCalledTimes(1);
    } finally {
      if (origPub === undefined) delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      else process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = origPub;
      if (origPriv === undefined) delete process.env.VAPID_PRIVATE_KEY;
      else process.env.VAPID_PRIVATE_KEY = origPriv;
      if (origSubj === undefined) delete process.env.VAPID_SUBJECT;
      else process.env.VAPID_SUBJECT = origSubj;
    }
  });

  test('/api/push/subscribe returns 401 for unauthenticated DELETE and 409 on 42501 RLS conflict', async () => {
    mockRequireHouseholdUser.mockResolvedValueOnce(null);
    const unauthDel = await subscribeDELETE(
      new NextRequest('http://localhost/api/push/subscribe', {
        method: 'DELETE',
        body: JSON.stringify({ endpoint: 'https://web.push.apple.com/sub-1' }),
      })
    );
    expect(unauthDel.status).toBe(401);

    const conflictClient = {
      from() {
        return {
          upsert: () => ({
            select: () => ({
              single: async () => ({
                data: null,
                error: { code: '42501', message: 'RLS violation' },
              }),
            }),
          }),
        };
      },
    };
    mockRequireHouseholdUser.mockResolvedValueOnce({
      user: { id: 'user-maya', email: 'maya@example.com' },
      supabase: conflictClient,
    });
    mockCreateSupabaseServiceClient.mockReturnValueOnce(conflictClient);

    const conflictRes = await subscribePOST(
      new NextRequest('http://localhost/api/push/subscribe', {
        method: 'POST',
        body: JSON.stringify({
          endpoint: 'https://web.push.apple.com/owned-by-other',
          keys: { p256dh: 'p256dh-val', auth: 'auth-val' },
        }),
      })
    );
    expect(conflictRes.status).toBe(409);
  });
});
