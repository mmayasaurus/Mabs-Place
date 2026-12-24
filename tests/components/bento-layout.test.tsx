import 'fake-indexeddb/auto';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { CountdownsWidget } from '@/components/home/countdowns-widget';
import { HomeDashboard } from '@/components/home/home-dashboard';
import { MabelCareWidget } from '@/components/home/mabel-care-widget';
import { ListWidgetCard } from '@/components/home/pinned-list-widgets';
import { ScrapbookHomeWidget } from '@/components/home/tool-widgets/scrapbook-home-widget';
import { WeatherHomeWidget } from '@/components/home/tool-widgets/weather-home-widget';
import { AuthenticatedShell } from '@/components/layout/authenticated-shell';
import { ListScreen } from '@/components/lists/list-screen';
import { ToolsHub } from '@/components/tools/tools-hub';
import type { CountdownRow, ListItemRow, ListRow } from '@/lib/types/domain';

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

  test('ToolsHub renders compact Bento header and all 10 tools', () => {
    render(<ToolsHub />);
    expect(screen.getByRole('heading', { name: /^tools$/i })).toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(10);
  });

  test('Bento Home grid packs side-by-side squares with explicit row spans and no grid-flow-dense', () => {
    const todoList: ListRow = {
      ...WATCH_LIST,
      id: 'list-todo',
      slug: 'things-to-do',
      name: 'Things to Do',
      type: 'todo',
    };
    const groceriesList: ListRow = {
      ...WATCH_LIST,
      id: 'list-groceries',
      slug: 'groceries',
      name: 'Groceries',
      type: 'grocery',
    };

    const { container } = render(
      <HomeDashboard
        currentUserId="u-maya"
        currentUserName="Maya"
        profilesById={{ 'u-maya': 'Maya' }}
        savedWidgetOrder={[
          'widget:mabel-care',
          'widget:countdowns',
          'list-watch',
          'list-todo',
          'list-groceries',
        ]}
        initialNotes={[]}
        initialCountdowns={[]}
        initialCareLogs={[]}
        initialLists={[WATCH_LIST, todoList, groceriesList]}
        initialListItems={[WATCH_ITEM]}
      />
    );

    expect(container.querySelector('.grid-flow-dense')).toBeNull();
    expect(container.querySelector('.grid.grid-cols-2')).toBeInTheDocument();
    expect(
      container.querySelector('[data-widget-id="widget:mabel-care"]')
    ).toHaveClass('row-span-1');
    expect(
      container.querySelector('[data-widget-id="widget:mabel-care"]')
    ).toHaveAttribute('data-widget-size', 'sm');
    expect(
      container.querySelector('[data-widget-id="widget:countdowns"]')
    ).toHaveAttribute('data-widget-size', 'sm');
    expect(
      container.querySelector('[data-widget-id="list-watch"]')
    ).toHaveAttribute('data-widget-size', 'sm');
    expect(
      container.querySelector('[data-widget-id="list-todo"]')
    ).toHaveAttribute('data-widget-size', 'sm');
    expect(
      container.querySelector('[data-widget-id="list-groceries"]')
    ).toHaveAttribute('data-widget-size', 'md');
  });

  test('Core and tool widgets render xs and tall layouts cleanly', () => {
    const countdown: CountdownRow = {
      id: 'cd-1',
      title: 'Trip',
      target_date: '2027-02-01',
      color: 'sage',
      icon: 'plane',
      notes: null,
      created_by: 'u-maya',
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    };

    render(
      <>
        <CountdownsWidget
          initialCountdowns={[countdown]}
          currentUserId="u-maya"
          size="xs"
        />
        <CountdownsWidget
          initialCountdowns={[countdown]}
          currentUserId="u-maya"
          size="tall"
        />
        <MabelCareWidget
          initialLogs={[]}
          currentUserId="u-maya"
          currentUserName="Maya"
          profilesById={{ 'u-maya': 'Maya' }}
          size="xs"
        />
        <MabelCareWidget
          initialLogs={[]}
          currentUserId="u-maya"
          currentUserName="Maya"
          profilesById={{ 'u-maya': 'Maya' }}
          size="tall"
        />
        <ListWidgetCard
          list={WATCH_LIST}
          listItems={[WATCH_ITEM]}
          inputValue=""
          onInputChange={() => {}}
          onQuickAdd={(e) => e.preventDefault()}
          onToggleCheck={() => {}}
          size="xs"
        />
        <ListWidgetCard
          list={WATCH_LIST}
          listItems={[WATCH_ITEM]}
          inputValue=""
          onInputChange={() => {}}
          onQuickAdd={(e) => e.preventDefault()}
          onToggleCheck={() => {}}
          size="tall"
        />
        <WeatherHomeWidget size="xs" initialLocations={[]} />
        <WeatherHomeWidget size="tall" initialLocations={[]} />
        <ScrapbookHomeWidget
          size="xs"
          lists={[]}
          items={[]}
          currentUserId="u-maya"
        />
        <ScrapbookHomeWidget
          size="tall"
          lists={[]}
          items={[]}
          currentUserId="u-maya"
        />
      </>
    );

    expect(screen.getAllByText('Trip').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole('button', { name: /add countdown/i })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^fed\b/i }).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('Arrival').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('Weather').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('Scrapbook').length).toBeGreaterThanOrEqual(2);
  });
});
