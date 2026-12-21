import 'fake-indexeddb/auto';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { HomeDashboard } from '@/components/home/home-dashboard';
import { AuthenticatedShell } from '@/components/layout/authenticated-shell';
import { ListScreen } from '@/components/lists/list-screen';
import { ToolsHub } from '@/components/tools/tools-hub';
import type { ListItemRow, ListRow } from '@/lib/types/domain';

afterEach(() => {
  cleanup();
});

const WATCH_LIST: ListRow = {
  id: 'list-watch',
  slug: 'things-to-watch',
  name: 'Things to Watch',
  type: 'watch',
  icon: 'film',
  color: 'sage',
  is_default: true,
  sort_order: 1,
  created_by: 'u-1',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

const WATCH_ITEM: ListItemRow = {
  id: 'w-1',
  list_id: 'list-watch',
  title: 'Arrival',
  notes: null,
  url: null,
  is_checked: false,
  checked_at: null,
  checked_by: null,
  due_date: null,
  person_tag: null,
  metadata: {
    mediaType: 'movie',
    year: 2016,
    rating: 8.1,
    posterUrl: 'https://image.tmdb.org/t/p/w342/arrival.jpg',
  },
  add_to_calendar: false,
  linked_event_id: null,
  memory_note: null,
  memory_photos: [],
  sort_order: 1,
  created_by: 'u-1',
  updated_by: 'u-1',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

describe('Bento & Edge-to-Edge layout mode', () => {
  test('HomeDashboard shows quick-jump rail in bento mode and hides it in classic mode', () => {
    const { unmount } = render(
      <HomeDashboard
        currentUserId="u-maya"
        currentUserName="Maya"
        profilesById={{ 'u-maya': 'Maya' }}
        savedWidgetOrder={['widget:mabel-care', 'list-watch']}
        initialNotes={[]}
        initialCountdowns={[]}
        initialCareLogs={[]}
        initialLists={[WATCH_LIST]}
        initialListItems={[WATCH_ITEM]}
      />
    );

    expect(screen.getByRole('navigation', { name: /quick jump/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^reorder$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^customize$/i })).toBeInTheDocument();
    unmount();

    render(
      <AuthenticatedShell
        currentUserId="u-maya"
        partnerContact={{ partnerName: 'Sheridan', phone: null, facetimeHandle: null }}
        initialLayoutStyle="classic"
      >
        <HomeDashboard
          currentUserId="u-maya"
          currentUserName="Maya"
          profilesById={{ 'u-maya': 'Maya' }}
          savedWidgetOrder={['widget:mabel-care', 'list-watch']}
          initialNotes={[]}
          initialCountdowns={[]}
          initialCareLogs={[]}
          initialLists={[WATCH_LIST]}
          initialListItems={[WATCH_ITEM]}
        />
      </AuthenticatedShell>
    );

    expect(screen.queryByRole('navigation', { name: /quick jump/i })).not.toBeInTheDocument();
    expect(screen.getByText('Your personal Home widgets')).toBeInTheDocument();
  });

  test('ListScreen renders Up Next poster rail and flush edge list in bento mode', () => {
    const { container } = render(
      <ListScreen
        initialLists={[WATCH_LIST]}
        initialItems={[WATCH_ITEM]}
        initialListId="list-watch"
        currentUserId="u-maya"
        savedWidgetOrder={null}
      />
    );

    expect(screen.getByRole('region', { name: /up next posters/i })).toBeInTheDocument();
    expect(container.querySelector('.mabs-edge-list')).toBeInTheDocument();
  });

  test('ToolsHub renders compact Bento header and all 9 tools', () => {
    render(<ToolsHub />);
    expect(screen.getByRole('heading', { name: /^tools$/i })).toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(9);
  });
});
