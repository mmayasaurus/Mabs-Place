import 'fake-indexeddb/auto';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ListScreen } from '@/components/lists/list-screen';
import { MABS_DB_NAME, closeMabsDb } from '@/lib/offline/db';
import { getPendingMutations } from '@/lib/offline/sync-engine';
import type { ListItemRow, ListRow } from '@/lib/types/domain';

function makeList(
  overrides: Partial<ListRow> & Pick<ListRow, 'id' | 'name' | 'type'>
): ListRow {
  return {
    slug: null,
    icon: 'list',
    color: 'sage',
    is_default: false,
    sort_order: 0,
    created_by: 'user-maya',
    created_at: '2026-12-19T12:00:00.000Z',
    updated_at: '2026-12-19T12:00:00.000Z',
    ...overrides,
  };
}

function makeItem(
  overrides: Partial<ListItemRow> & Pick<ListItemRow, 'id' | 'list_id' | 'title'>
): ListItemRow {
  return {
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
    ...overrides,
  };
}

const WATCH_LIST = makeList({
  id: 'list-watch',
  slug: 'things-to-watch',
  name: 'Things to Watch',
  type: 'watch',
  icon: 'film',
  is_default: true,
  sort_order: 1,
});

const BUCKET_LIST = makeList({
  id: 'list-bucket',
  slug: 'bucket-list',
  name: 'Bucket List',
  type: 'bucket',
  icon: 'sparkles',
  color: 'blush',
  is_default: true,
  sort_order: 2,
});

async function resetDatabase(): Promise<void> {
  await closeMabsDb();
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(MABS_DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => resolve();
  });
}

beforeEach(async () => {
  await resetDatabase();
});

afterEach(async () => {
  cleanup();
  await resetDatabase();
  vi.restoreAllMocks();
});

test('renders clean uncluttered rows by default and reveals detail panel with Edit button on item select', async () => {
  const movie = makeItem({
    id: 'item-past-lives',
    list_id: WATCH_LIST.id,
    title: 'Past Lives',
    notes: 'Save for a rainy Friday night',
    person_tag: 'both',
    due_date: '2026-12-26',
    metadata: {
      overview: 'Nora and Hae Sung reunite in New York.',
      streamingProviders: ['Paramount+'],
      imdbUrl: 'https://www.imdb.com/title/tt13238346',
      trailerUrl: 'https://www.youtube.com/watch?v=kA244xewjcI',
      runtimeMinutes: 106,
    },
  });

  render(
    <ListScreen
      currentUserId="user-maya"
      initialLists={[WATCH_LIST, BUCKET_LIST]}
      initialItems={[movie]}
      initialListId={WATCH_LIST.id}
    />
  );

  // Default row stays clean: title + compact person/date badges, no synopsis or links
  expect(screen.getByText('Past Lives')).toBeInTheDocument();
  expect(screen.getByText('Both')).toBeInTheDocument();
  expect(screen.queryByText('Nora and Hae Sung reunite in New York.')).not.toBeInTheDocument();
  expect(screen.queryByText('Paramount+')).not.toBeInTheDocument();

  // Select the item to reveal detail panel with Edit button
  fireEvent.click(screen.getByRole('button', { name: /past lives/i }));

  await waitFor(() => {
    expect(screen.getByText('Nora and Hae Sung reunite in New York.')).toBeInTheDocument();
  });
  expect(screen.getByText('Paramount+')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^edit$/i })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /imdb/i })).toHaveAttribute(
    'href',
    'https://www.imdb.com/title/tt13238346'
  );
});

test('double-clicking or right-clicking an item opens the type-specific Edit form', async () => {
  const movie = makeItem({
    id: 'item-matrix',
    list_id: WATCH_LIST.id,
    title: 'The Matrix',
  });

  render(
    <ListScreen
      currentUserId="user-maya"
      initialLists={[WATCH_LIST]}
      initialItems={[movie]}
      initialListId={WATCH_LIST.id}
    />
  );

  const rowButton = screen.getByRole('button', { name: /the matrix/i });

  // Double-click opens Watch-specific Edit form (with TMDB lookup and "Watch by" date label)
  fireEvent.doubleClick(rowButton);
  await waitFor(() => {
    expect(screen.getByRole('dialog', { name: /edit item/i })).toBeInTheDocument();
  });
  expect(screen.getByLabelText(/watch by/i)).toBeInTheDocument();
  expect(screen.getByLabelText(/search tmdb/i)).toBeInTheDocument();
  expect(screen.getByLabelText(/also add to calendar/i)).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
  await waitFor(() => {
    expect(screen.queryByRole('dialog', { name: /edit item/i })).not.toBeInTheDocument();
  });

  // Right-click also opens the type-specific Edit form
  fireEvent.contextMenu(rowButton);
  await waitFor(() => {
    expect(screen.getByRole('dialog', { name: /edit item/i })).toBeInTheDocument();
  });
  expect(screen.getByLabelText(/watch by/i)).toBeInTheDocument();
});

test('checking off a Bucket List item triggers the Mabel celebration modal for memory note & photo', async () => {
  const bucketItem = makeItem({
    id: 'item-northern-lights',
    list_id: BUCKET_LIST.id,
    title: 'See the Northern Lights',
  });

  render(
    <ListScreen
      currentUserId="user-maya"
      initialLists={[WATCH_LIST, BUCKET_LIST]}
      initialItems={[bucketItem]}
      initialListId={BUCKET_LIST.id}
    />
  );

  const checkbox = screen.getByRole('checkbox', {
    name: /mark see the northern lights as done/i,
  });
  fireEvent.click(checkbox);

  await waitFor(() => {
    expect(
      screen.getByRole('dialog', { name: /you did it/i })
    ).toBeInTheDocument();
  });
  expect(
    screen.getByRole('img', { name: /mabel celebrating/i })
  ).toBeInTheDocument();

  const noteInput = screen.getByLabelText(/memory note/i);
  fireEvent.change(noteInput, {
    target: { value: 'So magical under the green sky!' },
  });
  fireEvent.click(screen.getByRole('button', { name: /save memory/i }));

  await waitFor(async () => {
    const pending = await getPendingMutations();
    expect(pending.some((m) =>
      m.entity === 'list_items' &&
      m.recordId === 'item-northern-lights' &&
      m.payload.is_checked === true &&
      m.payload.memory_note === 'So magical under the green sky!'
    )).toBe(true);
  });
});

test('TMDB search shows Waiting for connection cleanly when offline', async () => {
  const originalOnline = Object.getOwnPropertyDescriptor(
    window.navigator,
    'onLine'
  );
  Object.defineProperty(window.navigator, 'onLine', {
    configurable: true,
    value: false,
  });

  try {
    const movie = makeItem({
      id: 'item-offline-watch',
      list_id: WATCH_LIST.id,
      title: 'Spirited Away',
    });

    render(
      <ListScreen
        currentUserId="user-maya"
        initialLists={[WATCH_LIST]}
        initialItems={[movie]}
        initialListId={WATCH_LIST.id}
      />
    );

    fireEvent.doubleClick(screen.getByRole('button', { name: /spirited away/i }));
    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: /edit item/i })).toBeInTheDocument();
    });

    const tmdbInput = screen.getByLabelText(/search tmdb/i);
    fireEvent.change(tmdbInput, { target: { value: 'Spirited Away' } });
    fireEvent.click(screen.getByRole('button', { name: /lookup tmdb/i }));

    await waitFor(() => {
      expect(screen.getByText(/waiting for connection/i)).toBeInTheDocument();
    });
  } finally {
    if (originalOnline) {
      Object.defineProperty(window.navigator, 'onLine', originalOnline);
    } else {
      Object.defineProperty(window.navigator, 'onLine', {
        configurable: true,
        value: true,
      });
    }
  }
});

test('initialSelectedItemId opens that item detail panel automatically for ?item=<id> links', async () => {
  const movie = makeItem({
    id: 'item-deep-link',
    list_id: WATCH_LIST.id,
    title: 'In the Mood for Love',
    metadata: {
      overview: 'Hong Kong, 1962.',
    },
  });

  render(
    <ListScreen
      currentUserId="user-maya"
      initialLists={[WATCH_LIST]}
      initialItems={[movie]}
      initialListId={WATCH_LIST.id}
      initialSelectedItemId={movie.id}
    />
  );

  await waitFor(() => {
    expect(screen.getByText('Hong Kong, 1962.')).toBeInTheDocument();
  });
  expect(screen.getByRole('button', { name: /^edit$/i })).toBeInTheDocument();
});
