import 'fake-indexeddb/auto';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ListScreen } from '@/components/lists/list-screen';
import { TiebreakerBanner } from '@/components/lists/tiebreaker-banner';
import { TiebreakerModal } from '@/components/lists/tiebreaker-modal';
import type { TiebreakerEnrichedSession } from '@/lib/lists/tiebreaker';
import type { ListItemRow, ListRow } from '@/lib/types/domain';

const mockRemoveChannel = vi.fn();
const mockTryCreateBrowserSupabaseClient = vi.fn();
type RealtimePayload = {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  new?: Record<string, unknown>;
  old?: Record<string, unknown>;
};
let capturedRealtimeHandlers: Record<string, (payload: RealtimePayload) => void> =
  {};

vi.mock('@/lib/home/client-utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/home/client-utils')>();
  return {
    ...actual,
    tryCreateBrowserSupabaseClient: () => mockTryCreateBrowserSupabaseClient(),
  };
});

function makeItem(id: string, title: string): ListItemRow {
  return {
    id,
    list_id: 'list-watch',
    title,
    notes: null,
    url: null,
    is_checked: false,
    checked_at: null,
    checked_by: null,
    due_date: null,
    person_tag: null,
    metadata: {},
    add_to_calendar: false,
    linked_event_id: null,
    memory_note: null,
    memory_photos: [],
    sort_order: 1,
    created_by: 'user-maya',
    updated_by: 'user-maya',
    created_at: '2026-12-19T12:00:00.000Z',
    updated_at: '2026-12-19T12:00:00.000Z',
  };
}

const ITEMS: ListItemRow[] = [
  makeItem('item-1', 'Past Lives'),
  makeItem('item-2', 'In the Mood for Love'),
  makeItem('item-3', 'Portrait of a Lady on Fire'),
  makeItem('item-4', 'Spirited Away'),
];

function setNavigatorOnline(online: boolean) {
  Object.defineProperty(window.navigator, 'onLine', {
    configurable: true,
    value: online,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  capturedRealtimeHandlers = {};
  setNavigatorOnline(true);
  mockTryCreateBrowserSupabaseClient.mockReturnValue({
    channel: () => ({
      on(
        _event: string,
        filter: { table?: string },
        callback: (payload: RealtimePayload) => void
      ) {
        if (filter?.table) {
          capturedRealtimeHandlers[filter.table] = callback;
        }
        return this;
      },
      subscribe() {
        return this;
      },
    }),
    removeChannel: mockRemoveChannel,
  });
});

afterEach(() => {
  cleanup();
  setNavigatorOnline(true);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test('Partner A selects 3 candidates and creates awaiting_partner session; Partner B sees banner and picks final winner', async () => {
  let storedSession: TiebreakerEnrichedSession | null = null;

  const fetchSpy = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url.startsWith('/api/tiebreaker') && method === 'POST') {
        const body = JSON.parse(String(init?.body)) as {
          list_id: string;
          mode: 'pick_three';
          candidate_item_ids: string[];
        };
        storedSession = {
          id: 'session-1',
          list_id: body.list_id,
          mode: 'pick_three',
          status: 'awaiting_partner',
          candidate_item_ids: body.candidate_item_ids,
          winner_item_id: null,
          created_by: 'user-maya',
          chooser_id: 'user-sheridan',
          resolved_at: null,
          created_at: '2026-12-19T18:00:00.000Z',
          updated_at: '2026-12-19T18:00:00.000Z',
          list_name: 'Things to Watch',
          list_type: 'watch',
          creator_name: 'Maya',
          chooser_name: 'Sheridan',
          candidates: body.candidate_item_ids.map((id) => {
            const match = ITEMS.find((item) => item.id === id)!;
            return {
              id: match.id,
              title: match.title,
              notes: null,
              person_tag: null,
              due_date: null,
              metadata: {},
            };
          }),
          winner: null,
        };
        return new Response(JSON.stringify({ session: storedSession }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.startsWith('/api/tiebreaker') && method === 'GET') {
        const sessions =
          storedSession && storedSession.status === 'awaiting_partner'
            ? [storedSession]
            : [];
        return new Response(JSON.stringify({ sessions }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.startsWith('/api/tiebreaker') && method === 'PATCH') {
        const body = JSON.parse(String(init?.body)) as {
          session_id: string;
          winner_item_id: string;
        };
        const winnerItem = ITEMS.find(
          (item) => item.id === body.winner_item_id
        )!;
        storedSession = {
          ...storedSession!,
          status: 'completed',
          winner_item_id: winnerItem.id,
          resolved_at: '2026-12-19T18:05:00.000Z',
          winner: {
            id: winnerItem.id,
            title: winnerItem.title,
            notes: null,
            person_tag: null,
            due_date: null,
            metadata: {},
          },
        };
        return new Response(JSON.stringify({ session: storedSession }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return new Response('Not found', { status: 404 });
    });

  // Partner A (Maya) opens modal, selects 3 movies, and sends to Sheridan
  const { unmount } = render(
    <TiebreakerModal
      initialTab="pick_three"
      listId="list-watch"
      listName="Things to Watch"
      listType="watch"
      items={ITEMS}
      currentUserId="user-maya"
      partnerName="Sheridan"
      onClose={vi.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /past lives/i }));
  fireEvent.click(screen.getByRole('button', { name: /in the mood for love/i }));
  fireEvent.click(screen.getByRole('button', { name: /spirited away/i }));

  fireEvent.click(screen.getByRole('button', { name: /send to sheridan/i }));

  await waitFor(() => {
    expect(screen.getByText(/waiting for sheridan to pick/i)).toBeInTheDocument();
  });

  expect(fetchSpy).toHaveBeenCalledWith(
    '/api/tiebreaker',
    expect.objectContaining({
      method: 'POST',
    })
  );
  unmount();

  // Partner B (Sheridan) sees the live top banner and chooses the winner
  const { unmount: unmountBanner } = render(
    <TiebreakerBanner currentUserId="user-sheridan" partnerName="Maya" />
  );

  await waitFor(() => {
    expect(
      screen.getByText(/maya picked 3 on things to watch/i)
    ).toBeInTheDocument();
  });

  fireEvent.click(screen.getByRole('button', { name: /choose 1/i }));

  await waitFor(() => {
    expect(
      screen.getByRole('button', { name: /in the mood for love/i })
    ).toBeInTheDocument();
  });

  fireEvent.click(screen.getByRole('button', { name: /in the mood for love/i }));

  await waitFor(() => {
    expect(screen.getByText(/it's in the mood for love/i)).toBeInTheDocument();
  });

  // Banner disappears once completed
  expect(
    screen.queryByText(/maya picked 3 on things to watch/i)
  ).not.toBeInTheDocument();

  unmountBanner();
  expect(mockRemoveChannel).toHaveBeenCalledTimes(1);
});

test('Random Spin works completely offline and reveals a winner', async () => {
  setNavigatorOnline(false);
  vi.useFakeTimers();
  vi.spyOn(Math, 'random').mockReturnValue(0.6);

  render(
    <TiebreakerModal
      initialTab="random"
      listId="list-watch"
      listName="Things to Watch"
      listType="watch"
      items={ITEMS}
      currentUserId="user-maya"
      partnerName="Sheridan"
      onClose={vi.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /spin/i }));
  act(() => {
    vi.advanceTimersByTime(900);
  });

  expect(
    screen.getByText(/portrait of a lady on fire/i)
  ).toBeInTheDocument();
});

test('Pass the Phone mode works offline and hides choices until handed over', () => {
  setNavigatorOnline(false);

  render(
    <TiebreakerModal
      initialTab="pass_phone"
      listId="list-watch"
      listName="Things to Watch"
      listType="watch"
      items={ITEMS}
      currentUserId="user-maya"
      partnerName="Sheridan"
      onClose={vi.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /past lives/i }));
  fireEvent.click(screen.getByRole('button', { name: /spirited away/i }));
  fireEvent.click(screen.getByRole('button', { name: /pass the phone/i }));

  expect(screen.getByText(/no peeking/i)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /show choices/i }));

  fireEvent.click(screen.getByRole('button', { name: /spirited away/i }));
  expect(screen.getByText(/it's spirited away/i)).toBeInTheDocument();
});

test('Pick 3 shows Waiting for connection notice and disables Send even after selecting candidates offline', () => {
  setNavigatorOnline(false);

  render(
    <TiebreakerModal
      initialTab="pick_three"
      listId="list-watch"
      listName="Things to Watch"
      listType="watch"
      items={ITEMS}
      currentUserId="user-maya"
      partnerName="Sheridan"
      onClose={vi.fn()}
    />
  );

  const first = screen.getByRole('button', { name: /past lives/i });
  const second = screen.getByRole('button', { name: /in the mood for love/i });
  fireEvent.click(first);
  fireEvent.click(second);

  expect(first).toHaveAttribute('aria-pressed', 'true');
  expect(second).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByText(/waiting for connection/i)).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: /send to sheridan/i })
  ).toBeDisabled();
});

test('Chooser view shows friendly removed-items fallback when candidates are empty', () => {
  const emptySession: TiebreakerEnrichedSession = {
    id: 'session-empty',
    list_id: 'list-watch',
    mode: 'pick_three',
    status: 'awaiting_partner',
    candidate_item_ids: ['deleted-1', 'deleted-2'],
    winner_item_id: null,
    created_by: 'user-maya',
    chooser_id: 'user-sheridan',
    resolved_at: null,
    created_at: '2026-12-19T18:00:00.000Z',
    updated_at: '2026-12-19T18:00:00.000Z',
    list_name: 'Things to Watch',
    list_type: 'watch',
    creator_name: 'Maya',
    chooser_name: 'Sheridan',
    candidates: [],
    winner: null,
  };

  render(
    <TiebreakerModal
      mode="choose"
      listId="list-watch"
      listName="Things to Watch"
      listType="watch"
      items={[]}
      currentUserId="user-sheridan"
      partnerName="Maya"
      activeSession={emptySession}
      onClose={vi.fn()}
    />
  );

  expect(screen.getByText(/those picked items were removed/i)).toBeInTheDocument();
  expect(screen.queryByText(/picked 0/i)).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /dismiss/i })).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: /cancel tiebreaker/i })
  ).toBeInTheDocument();
});

test('TiebreakerBanner updates open chooser modal when session is cancelled via Realtime', async () => {
  const pendingSession: TiebreakerEnrichedSession = {
    id: 'session-live',
    list_id: 'list-watch',
    mode: 'pick_three',
    status: 'awaiting_partner',
    candidate_item_ids: ['item-1', 'item-2'],
    winner_item_id: null,
    created_by: 'user-maya',
    chooser_id: 'user-sheridan',
    resolved_at: null,
    created_at: '2026-12-19T18:00:00.000Z',
    updated_at: '2026-12-19T18:00:00.000Z',
    list_name: 'Things to Watch',
    list_type: 'watch',
    creator_name: 'Maya',
    chooser_name: 'Sheridan',
    candidates: [
      {
        id: 'item-1',
        title: 'Past Lives',
        notes: null,
        person_tag: null,
        due_date: null,
        metadata: {},
      },
      {
        id: 'item-2',
        title: 'In the Mood for Love',
        notes: null,
        person_tag: null,
        due_date: null,
        metadata: {},
      },
    ],
    winner: null,
  };

  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
    new Response(JSON.stringify({ sessions: [pendingSession] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  );

  render(
    <TiebreakerBanner currentUserId="user-sheridan" partnerName="Maya" />
  );

  await waitFor(() => {
    expect(screen.getByRole('button', { name: /choose 1/i })).toBeInTheDocument();
  });

  fireEvent.click(screen.getByRole('button', { name: /choose 1/i }));
  expect(screen.getByRole('button', { name: /past lives/i })).toBeInTheDocument();

  act(() => {
    capturedRealtimeHandlers.tiebreaker_sessions?.({
      eventType: 'UPDATE',
      new: {
        id: 'session-live',
        list_id: 'list-watch',
        status: 'cancelled',
        chooser_id: 'user-sheridan',
      },
    });
  });

  expect(
    screen.getByRole('heading', { name: /this tiebreaker was cancelled/i })
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: /past lives/i })
  ).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^close$/i })).toBeInTheDocument();
});

test('ListScreen clears stale activeTiebreakerSession when switching lists and reveals winner on Realtime completion', async () => {
  const watchList: ListRow = {
    id: 'list-watch',
    slug: 'things-to-watch',
    name: 'Things to Watch',
    type: 'watch',
    icon: 'film',
    color: 'sage',
    is_default: true,
    sort_order: 1,
    created_by: 'user-maya',
    created_at: '2026-12-19T12:00:00.000Z',
    updated_at: '2026-12-19T12:00:00.000Z',
  };
  const placeList: ListRow = {
    ...watchList,
    id: 'list-place',
    slug: 'places-to-go',
    name: 'Places to Go',
    type: 'place',
    icon: 'map-pin',
    sort_order: 2,
  };
  const awaitingSession: TiebreakerEnrichedSession = {
    id: 'session-watch',
    list_id: 'list-watch',
    mode: 'pick_three',
    status: 'awaiting_partner',
    candidate_item_ids: ['item-1', 'item-2'],
    winner_item_id: null,
    created_by: 'user-maya',
    chooser_id: 'user-sheridan',
    resolved_at: null,
    created_at: '2026-12-19T18:00:00.000Z',
    updated_at: '2026-12-19T18:00:00.000Z',
    list_name: 'Things to Watch',
    list_type: 'watch',
    creator_name: 'Maya',
    chooser_name: 'Sheridan',
    candidates: [
      {
        id: 'item-1',
        title: 'Past Lives',
        notes: null,
        person_tag: null,
        due_date: null,
        metadata: {},
      },
      {
        id: 'item-2',
        title: 'In the Mood for Love',
        notes: null,
        person_tag: null,
        due_date: null,
        metadata: {},
      },
    ],
    winner: null,
  };

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = typeof input === 'string' ? input : input.toString();
    if (url.includes('list_id=list-watch')) {
      return new Response(JSON.stringify({ sessions: [awaitingSession] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ sessions: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });

  const { rerender } = render(
    <ListScreen
      currentUserId="user-maya"
      profilesById={{ 'user-maya': 'Maya', 'user-sheridan': 'Sheridan' }}
      initialLists={[watchList, placeList]}
      initialItems={ITEMS}
      initialListId={watchList.id}
    />
  );

  // Wait for active tiebreaker dot to appear on Watch list
  await waitFor(() => {
    expect(screen.getByLabelText(/tiebreaker waiting/i)).toBeInTheDocument();
  });

  // Switch offline to Place list — stale Watch session must be cleared immediately
  setNavigatorOnline(false);
  rerender(
    <ListScreen
      currentUserId="user-maya"
      profilesById={{ 'user-maya': 'Maya', 'user-sheridan': 'Sheridan' }}
      initialLists={[watchList, placeList]}
      initialItems={ITEMS}
      initialListId={placeList.id}
    />
  );

  await waitFor(() => {
    expect(
      screen.queryByLabelText(/tiebreaker waiting/i)
    ).not.toBeInTheDocument();
  });

  // Switch back online to Watch list, open waiting modal, and complete via Realtime
  setNavigatorOnline(true);
  rerender(
    <ListScreen
      currentUserId="user-maya"
      profilesById={{ 'user-maya': 'Maya', 'user-sheridan': 'Sheridan' }}
      initialLists={[watchList, placeList]}
      initialItems={ITEMS}
      initialListId={watchList.id}
    />
  );

  await waitFor(() => {
    expect(screen.getByLabelText(/tiebreaker waiting/i)).toBeInTheDocument();
  });

  fireEvent.click(screen.getByRole('button', { name: /tiebreaker/i }));
  fireEvent.click(await screen.findByRole('tab', { name: /pick 3/i }));

  expect(screen.getByText(/waiting for sheridan to pick/i)).toBeInTheDocument();

  act(() => {
    capturedRealtimeHandlers.tiebreaker_sessions?.({
      eventType: 'UPDATE',
      new: {
        id: 'session-watch',
        list_id: 'list-watch',
        status: 'completed',
        winner_item_id: 'item-2',
      },
    });
  });

  expect(screen.getByText(/it's in the mood for love/i)).toBeInTheDocument();
});

test('ListScreen shows Tiebreaker button on watch lists and hides it on grocery lists', () => {
  mockTryCreateBrowserSupabaseClient.mockReturnValue(null);
  const watchList: ListRow = {
    id: 'list-watch',
    slug: 'things-to-watch',
    name: 'Things to Watch',
    type: 'watch',
    icon: 'film',
    color: 'sage',
    is_default: true,
    sort_order: 1,
    created_by: 'user-maya',
    created_at: '2026-12-19T12:00:00.000Z',
    updated_at: '2026-12-19T12:00:00.000Z',
  };
  const groceryList: ListRow = {
    ...watchList,
    id: 'list-grocery',
    slug: 'groceries',
    name: 'Groceries',
    type: 'grocery',
    icon: 'shopping-basket',
    sort_order: 2,
  };

  const { rerender } = render(
    <ListScreen
      currentUserId="user-maya"
      initialLists={[watchList, groceryList]}
      initialItems={ITEMS}
      initialListId={watchList.id}
    />
  );

  expect(
    screen.getByRole('button', { name: /tiebreaker/i })
  ).toBeInTheDocument();

  rerender(
    <ListScreen
      currentUserId="user-maya"
      initialLists={[watchList, groceryList]}
      initialItems={ITEMS}
      initialListId={groceryList.id}
    />
  );

  expect(
    screen.queryByRole('button', { name: /tiebreaker/i })
  ).not.toBeInTheDocument();
});

test('Partner B opening from ListScreen (mode=picker) sees cancellation notice instead of snapping to Random Spin', () => {
  const cancelledSession: TiebreakerEnrichedSession = {
    id: 'session-cancelled-for-b',
    list_id: 'list-watch',
    mode: 'pick_three',
    status: 'cancelled',
    candidate_item_ids: ['item-1', 'item-2'],
    winner_item_id: null,
    created_by: 'user-maya',
    chooser_id: 'partner-b',
    resolved_at: '2026-12-19T18:05:00.000Z',
    created_at: '2026-12-19T18:00:00.000Z',
    updated_at: '2026-12-19T18:05:00.000Z',
    list_name: 'Things to Watch',
    list_type: 'watch',
    creator_name: 'Maya',
    chooser_name: 'Sheridan',
    candidates: [
      {
        id: 'item-1',
        title: 'Past Lives',
        notes: null,
        person_tag: null,
        due_date: null,
        metadata: {},
      },
      {
        id: 'item-2',
        title: 'In the Mood for Love',
        notes: null,
        person_tag: null,
        due_date: null,
        metadata: {},
      },
    ],
    winner: null,
  };

  render(
    <TiebreakerModal
      mode="picker"
      initialTab="random"
      listId="list-watch"
      listName="Things to Watch"
      listType="watch"
      items={ITEMS}
      currentUserId="partner-b"
      partnerName="Maya"
      activeSession={cancelledSession}
      onClose={vi.fn()}
    />
  );

  expect(
    screen.getByRole('heading', { name: /this tiebreaker was cancelled/i })
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('tab', { name: /random spin/i })
  ).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^close$/i })).toBeInTheDocument();
});
