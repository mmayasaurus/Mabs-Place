import 'fake-indexeddb/auto';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { BucketCelebrationModal } from '@/components/lists/bucket-celebration-modal';
import { ItemEditForm } from '@/components/lists/item-edit-form';
import {
  ListScreen,
  resetPersistedSwitcherScrollForTests,
} from '@/components/lists/list-screen';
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
  resetPersistedSwitcherScrollForTests();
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
      screen.getByRole('dialog', { name: /saved to scrapbook/i })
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

test('MemoryPhotoGallery does not loop on rejected fetch and shows error fallback on non-OK response', async () => {
  const fetchSpy = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('fail-reject')) {
        throw new TypeError('network down');
      }
      return new Response(JSON.stringify({ error: 'Unavailable' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      });
    });

  const bucketItem = makeItem({
    id: 'item-photo-errors',
    list_id: BUCKET_LIST.id,
    title: 'Visit Kyoto',
    is_checked: true,
    memory_note: 'Best trip ever',
    memory_photos: [
      { key: 'household/image/fail-reject.webp' },
      { key: 'household/image/fail-503.webp' },
    ],
  });

  render(
    <ListScreen
      currentUserId="user-maya"
      initialLists={[BUCKET_LIST]}
      initialItems={[bucketItem]}
      initialListId={BUCKET_LIST.id}
      initialSelectedItemId={bucketItem.id}
    />
  );

  await waitFor(() => {
    expect(screen.getAllByText(/couldn't load photo/i)).toHaveLength(2);
  });
  expect(screen.queryByText(/loading photo/i)).not.toBeInTheDocument();
  // Each photo key should only be fetched once (no infinite retry loop).
  expect(fetchSpy).toHaveBeenCalledTimes(2);
  expect(screen.getAllByRole('button', { name: /retry/i })).toHaveLength(2);
});

test('BucketCelebrationModal does not revoke preview blob URLs when parent re-renders with a new onClose', async () => {
  const origCreateObjectURL = URL.createObjectURL;
  const origRevokeObjectURL = URL.revokeObjectURL;
  const origImage = globalThis.Image;
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  const origToBlob = HTMLCanvasElement.prototype.toBlob;

  const createdUrls: string[] = [];
  const createSpy = vi.fn(() => {
    const url = `blob:test-preview-${createdUrls.length + 1}`;
    createdUrls.push(url);
    return url;
  });
  const revokeSpy = vi.fn();

  URL.createObjectURL = createSpy;
  URL.revokeObjectURL = revokeSpy;

  class MockImage {
    naturalWidth = 800;
    naturalHeight = 600;
    width = 800;
    height = 600;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(_value: string) {
      queueMicrotask(() => this.onload?.());
    }
  }
  globalThis.Image = MockImage as unknown as typeof Image;

  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
    drawImage: vi.fn(),
  })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.toBlob = vi.fn((callback: BlobCallback) => {
    callback(new Blob(['img-bytes'], { type: 'image/webp' }));
  }) as unknown as typeof HTMLCanvasElement.prototype.toBlob;

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = typeof input === 'string' ? input : input.toString();
    if (url.includes('/api/storage/presign')) {
      return new Response(
        JSON.stringify({
          url: 'https://r2.example.test/put-url',
          key: 'household/image/abc-memory.webp',
          headers: { 'Content-Type': 'image/webp' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(null, { status: 200 });
  });

  try {
    const bucketItem = makeItem({
      id: 'item-celebrate-blob',
      list_id: BUCKET_LIST.id,
      title: 'Hot Air Balloon',
      is_checked: true,
    });

    const { rerender, unmount } = render(
      <BucketCelebrationModal
        item={bucketItem}
        listType="bucket"
        onSave={vi.fn()}
        onClose={() => {}}
      />
    );

    const fileInput = document.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement;
    const file = new File(['raw-img'], 'balloon.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(
        screen.getByAltText(/attached memory photo preview/i)
      ).toHaveAttribute('src', 'blob:test-preview-2');
    });

    // Clear calls from the compression temporary object URL revocation.
    revokeSpy.mockClear();

    // Parent re-render with a brand-new onClose function identity must NOT revoke active preview URLs.
    rerender(
      <BucketCelebrationModal
        item={bucketItem}
        listType="bucket"
        onSave={vi.fn()}
        onClose={() => {}}
      />
    );

    expect(revokeSpy).not.toHaveBeenCalledWith('blob:test-preview-2');

    // Unmounting DOES revoke the active preview URL cleanly.
    unmount();
    expect(revokeSpy).toHaveBeenCalledWith('blob:test-preview-2');
  } finally {
    URL.createObjectURL = origCreateObjectURL;
    URL.revokeObjectURL = origRevokeObjectURL;
    globalThis.Image = origImage;
    HTMLCanvasElement.prototype.getContext = origGetContext;
    HTMLCanvasElement.prototype.toBlob = origToBlob;
  }
});

test('clearing IMDb URL after TMDB auto-fill saves imdbUrl null instead of resurrecting the old URL', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
    new Response(
      JSON.stringify({
        results: [
          {
            tmdbId: 666277,
            mediaType: 'movie',
            title: 'Past Lives',
            year: '2023',
            overview: 'Reunion in New York.',
            runtimeMinutes: 106,
            posterUrl: null,
            imdbId: 'tt13238346',
            imdbUrl: 'https://www.imdb.com/title/tt13238346',
            trailerUrl: null,
            streamingProviders: [],
            rating: 7.9,
            genre: 'Drama',
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )
  );

  const onSave = vi.fn();
  const movie = makeItem({
    id: 'item-clear-imdb',
    list_id: WATCH_LIST.id,
    title: 'Past Lives',
  });

  render(
    <ItemEditForm
      list={WATCH_LIST}
      item={movie}
      onSave={onSave}
      onDelete={vi.fn()}
      onToggleCheck={vi.fn()}
      onClose={vi.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /lookup tmdb/i }));
  await waitFor(() => {
    expect(screen.getByText(/past lives \(2023\)/i)).toBeInTheDocument();
  });
  fireEvent.click(screen.getByRole('button', { name: /past lives \(2023\)/i }));

  const imdbInput = screen.getByLabelText(/imdb url/i) as HTMLInputElement;
  expect(imdbInput.value).toBe('https://www.imdb.com/title/tt13238346');

  fireEvent.change(imdbInput, { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: /^save$/i }));

  await waitFor(() => {
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  expect(onSave.mock.calls[0][0].metadata).toMatchObject({
    imdbId: null,
    imdbUrl: null,
  });
});

test('MemoryPhotoGallery mounted offline automatically fetches and renders photos on reconnect', async () => {
  const originalOnline = Object.getOwnPropertyDescriptor(
    window.navigator,
    'onLine'
  );
  Object.defineProperty(window.navigator, 'onLine', {
    configurable: true,
    value: false,
  });

  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
    new Response(
      JSON.stringify({ url: 'https://r2.example.test/signed-kyoto.webp' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )
  );

  try {
    const bucketItem = makeItem({
      id: 'item-offline-photo-reconnect',
      list_id: BUCKET_LIST.id,
      title: 'Kyoto Sunset',
      is_checked: true,
      memory_note: 'Golden hour by the river',
      memory_photos: [
        {
          key: 'household/image/kyoto-sunset.webp',
          caption: 'Kyoto sunset photo',
        },
      ],
    });

    render(
      <ListScreen
        currentUserId="user-maya"
        initialLists={[BUCKET_LIST]}
        initialItems={[bucketItem]}
        initialListId={BUCKET_LIST.id}
        initialSelectedItemId={bucketItem.id}
      />
    );

    await waitFor(() => {
      expect(screen.getByText(/waiting for connection/i)).toBeInTheDocument();
    });
    expect(fetchSpy).not.toHaveBeenCalled();

    Object.defineProperty(window.navigator, 'onLine', {
      configurable: true,
      value: true,
    });
    window.dispatchEvent(new Event('online'));

    await waitFor(() => {
      expect(screen.getByAltText('Kyoto sunset photo')).toHaveAttribute(
        'src',
        'https://r2.example.test/signed-kyoto.webp'
      );
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/storage/presign?key=household%2Fimage%2Fkyoto-sunset.webp'
    );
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

test('sends list_tag Web Push when editing a non-calendar list item to set or change person_tag', async () => {
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(JSON.stringify({ sent: 1, pruned: 0 }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  );

  const item = makeItem({
    id: 'item-tag-push',
    list_id: WATCH_LIST.id,
    title: 'In the Mood for Love',
    person_tag: null,
    add_to_calendar: false,
  });

  render(
    <ListScreen
      currentUserId="user-maya"
      initialLists={[WATCH_LIST]}
      initialItems={[item]}
      initialListId={WATCH_LIST.id}
      initialSelectedItemId={item.id}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /edit/i }));
  fireEvent.click(screen.getByRole('button', { name: 'Sheridan' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  await waitFor(() => {
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/push/send',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          category: 'list_tag',
          personTag: 'sheridan',
          title: 'Tagged on "In the Mood for Love"',
          body: 'Updated in Things to Watch',
          url: `/lists/${WATCH_LIST.id}?item=${item.id}`,
          tag: `list-tag:${item.id}`,
        }),
      })
    );
  });
});

test('preserves horizontal Lists switcher scrollLeft across route remounts', () => {
  const manyLists = [
    WATCH_LIST,
    BUCKET_LIST,
    makeList({ id: 'list-groceries', name: 'Groceries', type: 'grocery', sort_order: 3 }),
    makeList({ id: 'list-places', name: 'Places to Go', type: 'place', sort_order: 4 }),
    makeList({ id: 'list-projects', name: 'Home Projects', type: 'todo', sort_order: 5 }),
  ];

  const { unmount } = render(
    <ListScreen
      currentUserId="user-maya"
      initialLists={manyLists}
      initialItems={[]}
      initialListId={WATCH_LIST.id}
    />
  );

  const nav = screen.getByRole('navigation', { name: /lists switcher/i });
  nav.scrollLeft = 240;
  fireEvent.scroll(nav);
  fireEvent.click(screen.getByRole('link', { name: /home projects/i }));
  unmount();

  render(
    <ListScreen
      currentUserId="user-maya"
      initialLists={manyLists}
      initialItems={[]}
      initialListId="list-projects"
    />
  );

  const remountedNav = screen.getByRole('navigation', { name: /lists switcher/i });
  expect(remountedNav.scrollLeft).toBe(240);
});

test('scrolls an off-screen active list tab horizontally into view on mount', () => {
  const manyLists = [
    WATCH_LIST,
    BUCKET_LIST,
    makeList({ id: 'list-projects', name: 'Home Projects', type: 'todo', sort_order: 3 }),
  ];

  const originalGetRect = Element.prototype.getBoundingClientRect;
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: Element
  ) {
    if (this.tagName === 'NAV' && this.getAttribute('aria-label') === 'Lists switcher') {
      return {
        left: 0,
        right: 320,
        top: 0,
        bottom: 48,
        width: 320,
        height: 48,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      } as DOMRect;
    }
    if (this.tagName === 'A' && this.textContent?.includes('Home Projects')) {
      return {
        left: 420,
        right: 540,
        top: 0,
        bottom: 40,
        width: 120,
        height: 40,
        x: 420,
        y: 0,
        toJSON: () => ({}),
      } as DOMRect;
    }
    return originalGetRect.call(this);
  });

  render(
    <ListScreen
      currentUserId="user-maya"
      initialLists={manyLists}
      initialItems={[]}
      initialListId="list-projects"
    />
  );

  const nav = screen.getByRole('navigation', { name: /lists switcher/i });
  expect(nav.scrollLeft).toBe(320);
});

test('paginates unchecked list items at 10 per page with Prev/Next navigation', () => {
  const items = Array.from({ length: 14 }, (_, idx) =>
    makeItem({
      id: `item-${idx + 1}`,
      list_id: WATCH_LIST.id,
      title: `Movie ${String(idx + 1).padStart(2, '0')}`,
      sort_order: idx + 1,
    })
  );

  render(
    <ListScreen
      currentUserId="user-maya"
      initialLists={[WATCH_LIST]}
      initialItems={items}
      initialListId={WATCH_LIST.id}
    />
  );

  const nav = screen.getByRole('navigation', { name: /^list pagination$/i });
  expect(nav).toHaveTextContent('Showing 1–10 of 14');
  expect(nav).toHaveTextContent('Page 1 of 2');
  expect(screen.getByText('Movie 01')).toBeInTheDocument();
  expect(screen.getByText('Movie 10')).toBeInTheDocument();
  expect(screen.queryByText('Movie 11')).not.toBeInTheDocument();

  const prevBtn = screen.getByRole('button', { name: /^previous page$/i });
  const nextBtn = screen.getByRole('button', { name: /^next page$/i });
  expect(prevBtn).toBeDisabled();
  expect(nextBtn).not.toBeDisabled();

  fireEvent.click(nextBtn);
  expect(nav).toHaveTextContent('Showing 11–14 of 14');
  expect(nav).toHaveTextContent('Page 2 of 2');
  expect(screen.queryByText('Movie 10')).not.toBeInTheDocument();
  expect(screen.getByText('Movie 11')).toBeInTheDocument();
  expect(screen.getByText('Movie 14')).toBeInTheDocument();
  expect(nextBtn).toBeDisabled();

  fireEvent.click(prevBtn);
  expect(screen.getByText('Movie 01')).toBeInTheDocument();
  expect(screen.queryByText('Movie 11')).not.toBeInTheDocument();
});

test('quick-adding an 11th item automatically jumps to page 2 so it is immediately visible', async () => {
  const items = Array.from({ length: 10 }, (_, idx) =>
    makeItem({
      id: `item-${idx + 1}`,
      list_id: WATCH_LIST.id,
      title: `Film ${idx + 1}`,
      sort_order: idx + 1,
    })
  );

  render(
    <ListScreen
      currentUserId="user-maya"
      initialLists={[WATCH_LIST]}
      initialItems={items}
      initialListId={WATCH_LIST.id}
    />
  );

  expect(
    screen.queryByRole('navigation', { name: /^list pagination$/i })
  ).not.toBeInTheDocument();

  const input = screen.getByLabelText(/add item to things to watch/i);
  fireEvent.change(input, { target: { value: 'Eleventh Pick' } });
  fireEvent.submit(input.closest('form')!);

  await waitFor(() => {
    expect(screen.getByText('Eleventh Pick')).toBeInTheDocument();
  });
  expect(
    screen.getByRole('navigation', { name: /^list pagination$/i })
  ).toHaveTextContent('Page 2 of 2');
  expect(screen.queryByText('Film 1')).not.toBeInTheDocument();
});

test('preserves each list page independently and jumps to initialSelectedItemId page', async () => {
  const watchItems = Array.from({ length: 12 }, (_, idx) =>
    makeItem({
      id: `watch-${idx + 1}`,
      list_id: WATCH_LIST.id,
      title: `Watch Item ${idx + 1}`,
      sort_order: idx + 1,
    })
  );
  const bucketItems = Array.from({ length: 12 }, (_, idx) =>
    makeItem({
      id: `bucket-${idx + 1}`,
      list_id: BUCKET_LIST.id,
      title: `Bucket Goal ${idx + 1}`,
      sort_order: idx + 1,
    })
  );

  const { unmount } = render(
    <ListScreen
      currentUserId="user-maya"
      initialLists={[WATCH_LIST, BUCKET_LIST]}
      initialItems={[...watchItems, ...bucketItems]}
      initialListId={WATCH_LIST.id}
      initialSelectedItemId="watch-12"
    />
  );

  await waitFor(() => {
    expect(screen.getByRole('button', { name: /watch item 12/i })).toBeInTheDocument();
  });
  expect(
    screen.getByRole('navigation', { name: /^list pagination$/i })
  ).toHaveTextContent('Page 2 of 2');

  // Switch to Bucket List (starts on Page 1), then switch back to Watch (stays on Page 2)
  fireEvent.click(screen.getByRole('link', { name: /bucket list/i }));
  expect(screen.getByText('Bucket Goal 1')).toBeInTheDocument();
  expect(
    screen.getByRole('navigation', { name: /^list pagination$/i })
  ).toHaveTextContent('Page 1 of 2');

  fireEvent.click(screen.getByRole('link', { name: /things to watch/i }));
  expect(
    screen.getByRole('navigation', { name: /^list pagination$/i })
  ).toHaveTextContent('Page 2 of 2');
  expect(screen.getByText('Watch Item 12')).toBeInTheDocument();

  unmount();
});

test('checking off the only item on page 2 snaps back to page 1 and completed items paginate at 10 per page', async () => {
  const unchecked = Array.from({ length: 11 }, (_, idx) =>
    makeItem({
      id: `u-${idx + 1}`,
      list_id: WATCH_LIST.id,
      title: `Todo ${idx + 1}`,
      sort_order: idx + 1,
    })
  );
  const done = Array.from({ length: 12 }, (_, idx) =>
    makeItem({
      id: `d-${idx + 1}`,
      list_id: WATCH_LIST.id,
      title: `Finished ${idx + 1}`,
      is_checked: true,
      sort_order: idx + 1,
    })
  );

  render(
    <ListScreen
      currentUserId="user-maya"
      initialLists={[WATCH_LIST]}
      initialItems={[...unchecked, ...done]}
      initialListId={WATCH_LIST.id}
    />
  );

  // Completed items paginate at 10 per page
  const doneNav = screen.getByRole('navigation', {
    name: /^completed items pagination$/i,
  });
  expect(doneNav).toHaveTextContent('Page 1 of 2');
  expect(screen.getByText('Finished 1')).toBeInTheDocument();
  expect(screen.queryByText('Finished 11')).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /^next completed page$/i }));
  expect(doneNav).toHaveTextContent('Page 2 of 2');
  expect(screen.getByText('Finished 11')).toBeInTheDocument();
  expect(screen.getByText('Finished 12')).toBeInTheDocument();

  // Go to unchecked page 2 and check off Todo 11 — should snap cleanly back to page 1
  fireEvent.click(screen.getByRole('button', { name: /^next page$/i }));
  expect(screen.getByText('Todo 11')).toBeInTheDocument();
  fireEvent.click(
    screen.getByRole('checkbox', { name: /mark todo 11 as done/i })
  );

  await waitFor(() => {
    expect(screen.getByText('Todo 1')).toBeInTheDocument();
  });
  expect(
    screen.queryByRole('navigation', { name: /^list pagination$/i })
  ).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /done \(13\)/i })).toBeInTheDocument();
});
