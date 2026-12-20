import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { MABS_DB_NAME, closeMabsDb } from '@/lib/offline/db';
import {
  enqueueMutation,
  getPendingMutations,
  readCache,
  writeCache,
} from '@/lib/offline/sync-engine';
import {
  PinnedListWidgets,
  resolveUserWidgetOrder,
} from '@/components/home/pinned-list-widgets';
import type { ListRow } from '@/lib/types/domain';

const mockEnqueueState = vi.hoisted(() => ({
  shouldFailOnce: false,
}));

vi.mock('@/lib/offline/sync-engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/offline/sync-engine')>();
  return {
    ...actual,
    enqueueMutation: vi.fn(async (...args: Parameters<typeof actual.enqueueMutation>) => {
      if (mockEnqueueState.shouldFailOnce) {
        mockEnqueueState.shouldFailOnce = false;
        throw new Error('QuotaExceededError');
      }
      return actual.enqueueMutation(...args);
    }),
  };
});

function makeList(overrides: Partial<ListRow> & Pick<ListRow, 'id' | 'name' | 'type'>): ListRow {
  return {
    slug: null,
    icon: 'list',
    color: 'sage',
    is_default: false,
    sort_order: 0,
    created_by: null,
    created_at: '2026-12-19T12:00:00.000Z',
    updated_at: '2026-12-19T12:00:00.000Z',
    ...overrides,
  };
}

const GROCERIES = makeList({
  id: 'list-groceries',
  slug: 'groceries',
  name: 'Groceries',
  type: 'grocery',
  is_default: true,
  sort_order: 1,
});

const THINGS_TO_WATCH = makeList({
  id: 'list-watch',
  slug: 'things-to-watch',
  name: 'Things to Watch',
  type: 'watch',
  is_default: true,
  sort_order: 2,
});

const THINGS_TO_DO = makeList({
  id: 'list-todo',
  slug: 'things-to-do',
  name: 'Things to Do',
  type: 'todo',
  is_default: true,
  sort_order: 3,
});

const PLACES_TO_GO = makeList({
  id: 'list-places',
  slug: 'places-to-go',
  name: 'Places to Go',
  type: 'place',
  is_default: true,
  sort_order: 4,
});

const BUCKET_LIST = makeList({
  id: 'list-bucket',
  slug: 'bucket-list',
  name: 'Bucket List',
  type: 'bucket',
  is_default: true,
  sort_order: 5,
});

const CUSTOM_LIST = makeList({
  id: 'list-custom-cozy',
  slug: null,
  name: 'Apartment Projects',
  type: 'basic',
  sort_order: 6,
});

const ALL_LISTS = [
  BUCKET_LIST,
  PLACES_TO_GO,
  THINGS_TO_DO,
  CUSTOM_LIST,
  THINGS_TO_WATCH,
  GROCERIES,
];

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
  mockEnqueueState.shouldFailOnce = false;
  await resetDatabase();
});

afterEach(async () => {
  cleanup();
  await resetDatabase();
  vi.restoreAllMocks();
});

test('resolveUserWidgetOrder defaults to Groceries, Things to Watch, and Things to Do when user has no saved pins', () => {
  const fromNull = resolveUserWidgetOrder(null, ALL_LISTS);
  expect(fromNull.map((list) => list.slug)).toEqual([
    'groceries',
    'things-to-watch',
    'things-to-do',
  ]);

  const fromEmpty = resolveUserWidgetOrder([], ALL_LISTS);
  expect(fromEmpty.map((list) => list.slug)).toEqual([
    'groceries',
    'things-to-watch',
    'things-to-do',
  ]);
});

test('resolveUserWidgetOrder honors per-user custom pin order including Bucket List or custom lists', () => {
  const resolved = resolveUserWidgetOrder(
    [CUSTOM_LIST.id, BUCKET_LIST.id, 'missing-list-id', BUCKET_LIST.id],
    ALL_LISTS
  );

  expect(resolved.map((list) => list.id)).toEqual([
    CUSTOM_LIST.id,
    BUCKET_LIST.id,
  ]);
});

test('PinnedListWidgets allows quick-add and check-off offline via IndexedDB queue', async () => {
  render(
    <PinnedListWidgets
      allLists={[GROCERIES, THINGS_TO_WATCH, THINGS_TO_DO, BUCKET_LIST]}
      initialItems={[]}
      savedWidgetOrder={null}
      currentUserId="user-maya"
    />
  );

  expect(screen.getByRole('heading', { name: 'Groceries' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Things to Watch' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Things to Do' })).toBeInTheDocument();

  const input = screen.getByLabelText(/add item to groceries/i);
  fireEvent.change(input, { target: { value: 'Oat milk' } });
  fireEvent.submit(input.closest('form')!);

  await waitFor(() => {
    expect(screen.getByText('Oat milk')).toBeInTheDocument();
  });

  const checkbox = screen.getByRole('checkbox', { name: /mark oat milk as done/i });
  fireEvent.click(checkbox);

  await waitFor(() => {
    expect(checkbox).toBeChecked();
  });

  await waitFor(async () => {
    const pending = await getPendingMutations();
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({
      entity: 'list_items',
      op: 'upsert',
      payload: expect.objectContaining({
        list_id: GROCERIES.id,
        title: 'Oat milk',
        is_checked: true,
        metadata: {},
        add_to_calendar: false,
        memory_photos: [],
        sort_order: expect.any(Number),
        created_at: expect.any(String),
        updated_at: expect.any(String),
      }),
    });

    const cached = await readCache<{ title: string; is_checked: boolean }>('list_items');
    expect(cached).toEqual([expect.objectContaining({ title: 'Oat milk', is_checked: true })]);
  });
});

test('authoritative server fetch does not resurrect deleted list items while preserving pending offline upsert', async () => {
  const deletedItem = {
    id: 'item-deleted',
    list_id: GROCERIES.id,
    title: 'Stale deleted item',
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
    created_at: '2026-12-18T12:00:00.000Z',
    updated_at: '2026-12-18T12:00:00.000Z',
  };
  const pendingItem = {
    ...deletedItem,
    id: 'item-pending',
    title: 'Offline added item',
    sort_order: 2,
    created_at: '2026-12-19T12:00:00.000Z',
    updated_at: '2026-12-19T12:00:00.000Z',
  };

  await writeCache('list_items', [deletedItem, pendingItem]);
  await enqueueMutation({
    id: 'mut-pending-item',
    entity: 'list_items',
    op: 'upsert',
    recordId: pendingItem.id,
    payload: pendingItem,
    clientUpdatedAt: pendingItem.updated_at,
  });

  render(
    <PinnedListWidgets
      allLists={[GROCERIES]}
      initialItems={[]}
      savedWidgetOrder={[GROCERIES.id]}
      listsServerLoaded
      itemsServerLoaded
      currentUserId="user-maya"
    />
  );

  await waitFor(() => {
    expect(screen.getByText('Offline added item')).toBeInTheDocument();
  });
  expect(screen.queryByText('Stale deleted item')).not.toBeInTheDocument();

  const cached = await readCache<{ id: string }>('list_items');
  expect(cached.map((entry) => entry.id)).toEqual(['item-pending']);
});

test('enqueueMutation failure rolls back quick-add item and shows alert', async () => {
  mockEnqueueState.shouldFailOnce = true;

  render(
    <PinnedListWidgets
      allLists={[GROCERIES]}
      initialItems={[]}
      savedWidgetOrder={[GROCERIES.id]}
      listsServerLoaded
      itemsServerLoaded
      currentUserId="user-maya"
    />
  );

  const input = screen.getByLabelText(/add item to groceries/i);
  fireEvent.change(input, { target: { value: 'Matcha' } });
  fireEvent.submit(input.closest('form')!);

  await waitFor(() => {
    expect(screen.getByRole('alert')).toHaveTextContent(/couldn't save/i);
  });

  expect(screen.queryByText('Matcha')).not.toBeInTheDocument();
  const cached = await readCache('list_items');
  expect(cached).toHaveLength(0);
});

test('ListWidgetCard paginates items at 10 per page', () => {
  const items = Array.from({ length: 12 }, (_, idx) => ({
    id: `w-item-${idx + 1}`,
    list_id: GROCERIES.id,
    title: `Grocery ${idx + 1}`,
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
    sort_order: idx + 1,
    created_by: 'user-maya',
    updated_by: 'user-maya',
    created_at: '2026-12-19T12:00:00.000Z',
    updated_at: '2026-12-19T12:00:00.000Z',
  }));

  render(
    <PinnedListWidgets
      allLists={[GROCERIES]}
      initialItems={items}
      savedWidgetOrder={[GROCERIES.id]}
      listsServerLoaded
      itemsServerLoaded
      currentUserId="user-maya"
    />
  );

  const nav = screen.getByRole('navigation', { name: /groceries pagination/i });
  expect(nav).toHaveTextContent('Page 1 / 2');
  expect(screen.getByText('Grocery 1')).toBeInTheDocument();
  expect(screen.getByText('Grocery 10')).toBeInTheDocument();
  expect(screen.queryByText('Grocery 11')).not.toBeInTheDocument();

  fireEvent.click(
    screen.getByRole('button', { name: /next page for groceries/i })
  );
  expect(nav).toHaveTextContent('Page 2 / 2');
  expect(screen.queryByText('Grocery 10')).not.toBeInTheDocument();
  expect(screen.getByText('Grocery 11')).toBeInTheDocument();
  expect(screen.getByText('Grocery 12')).toBeInTheDocument();
});
