import { expect, test } from 'vitest';
import {
  BUILTIN_HOME_WIDGETS,
  TOOL_HOME_WIDGETS,
  appendListToHomeWidgetOrder,
  getDefaultHomeWidgetOrder,
  getWidgetGridSpanClass,
  parseWidgetSizes,
  reorderWidgetIds,
  resolveHomeWidgetOrder,
  resolveWidgetSize,
  toggleWidgetInHomeOrder,
} from '@/lib/home/widgets';
import type { ListRow } from '@/lib/types/domain';

function makeList(
  overrides: Partial<ListRow> & Pick<ListRow, 'id' | 'name' | 'type'>
): ListRow {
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
});
const WATCH = makeList({
  id: 'list-watch',
  slug: 'things-to-watch',
  name: 'Things to Watch',
  type: 'watch',
  is_default: true,
});
const TODO = makeList({
  id: 'list-todo',
  slug: 'things-to-do',
  name: 'Things to Do',
  type: 'todo',
  is_default: true,
});
const BUCKET = makeList({
  id: 'list-bucket',
  slug: 'bucket-list',
  name: 'Bucket List',
  type: 'bucket',
  is_default: true,
});

const ALL_LISTS = [BUCKET, TODO, WATCH, GROCERIES];

test('getDefaultHomeWidgetOrder includes all built-in widgets followed by default pinned lists', () => {
  expect(getDefaultHomeWidgetOrder(ALL_LISTS)).toEqual([
    'widget:bulletin',
    'widget:calendar',
    'widget:countdowns',
    'widget:mabel-care',
    'widget:chat',
    'list-groceries',
    'list-watch',
    'list-todo',
  ]);
});

test('resolveHomeWidgetOrder allows reordering built-in widgets after lists and hiding built-ins', () => {
  const resolved = resolveHomeWidgetOrder(
    ['list-bucket', 'widget:mabel-care', 'list-groceries', 'widget:mabel-care', 'missing'],
    ALL_LISTS
  );

  expect(resolved.map((widget) => widget.id)).toEqual([
    'list-bucket',
    'widget:mabel-care',
    'list-groceries',
  ]);
  expect(resolved[1]).toMatchObject({
    kind: 'builtin',
    id: 'widget:mabel-care',
    label: 'Mabel Care',
  });
});

test('resolveHomeWidgetOrder falls back to defaults when saved IDs are empty or invalid', () => {
  const fallback = resolveHomeWidgetOrder(['deleted-1', 'deleted-2'], ALL_LISTS);
  expect(fallback.map((w) => w.id)).toEqual(getDefaultHomeWidgetOrder(ALL_LISTS));
  expect(BUILTIN_HOME_WIDGETS).toHaveLength(6);
  expect(TOOL_HOME_WIDGETS).toHaveLength(10);
});

test('resolveHomeWidgetOrder resolves tool:* IDs alongside built-ins and lists', () => {
  const resolved = resolveHomeWidgetOrder(
    ['tool:weather', 'widget:mabel-care', 'tool:albums', 'list-groceries'],
    ALL_LISTS
  );
  expect(resolved.map((widget) => [widget.kind, widget.id])).toEqual([
    ['tool', 'tool:weather'],
    ['builtin', 'widget:mabel-care'],
    ['tool', 'tool:albums'],
    ['list', 'list-groceries'],
  ]);
  expect(resolved[0]).toMatchObject({
    kind: 'tool',
    toolKey: 'weather',
    label: 'Weather',
    href: '/tools/weather',
    defaultSize: 'md',
  });
});

test('parseWidgetSizes validates plain objects and drops invalid entries', () => {
  expect(parseWidgetSizes(null)).toEqual({});
  expect(parseWidgetSizes(['sm'])).toEqual({});
  expect(
    parseWidgetSizes({
      'tool:weather': 'lg',
      'tool:albums': 'sm',
      'widget:countdowns': 'xs',
      'tool:timers': 'tall',
      'tool:bad': 'xl',
      'tool:num': 42,
      '': 'sm',
    })
  ).toEqual({
    'tool:weather': 'lg',
    'tool:albums': 'sm',
    'widget:countdowns': 'xs',
    'tool:timers': 'tall',
  });
});

test('resolveWidgetSize and getWidgetGridSpanClass return 5-shape responsive spans and Bento defaults', () => {
  // Classic defaults (backwards compatible)
  expect(resolveWidgetSize('widget:bulletin', {})).toBe('lg');
  expect(resolveWidgetSize('tool:albums', {})).toBe('sm');
  expect(resolveWidgetSize('tool:weather', {})).toBe('md');
  expect(resolveWidgetSize('tool:weather', { 'tool:weather': 'sm' })).toBe('sm');

  // Bento defaults pack squares side-by-side
  expect(resolveWidgetSize('widget:bulletin', {}, 'bento')).toBe('md');
  expect(resolveWidgetSize('widget:calendar', {}, 'bento')).toBe('sm');
  expect(resolveWidgetSize('widget:mabel-care', {}, 'bento')).toBe('sm');
  expect(resolveWidgetSize('widget:countdowns', {}, 'bento')).toBe('sm');
  expect(resolveWidgetSize('widget:chat', {}, 'bento')).toBe('sm');
  expect(resolveWidgetSize('tool:journal', {}, 'bento')).toBe('md');
  expect(resolveWidgetSize('tool:echo', {}, 'bento')).toBe('md');
  expect(resolveWidgetSize('tool:weather', {}, 'bento')).toBe('sm');
  expect(resolveWidgetSize('list-groceries', {}, 'bento', 'groceries')).toBe('md');
  expect(resolveWidgetSize('list-watch', {}, 'bento', 'things-to-watch')).toBe('sm');
  expect(
    resolveWidgetSize('widget:countdowns', { 'widget:countdowns': 'xs' }, 'bento')
  ).toBe('xs');
  expect(
    resolveWidgetSize('list-watch', { 'list-watch': 'tall' }, 'bento', 'things-to-watch')
  ).toBe('tall');

  // Grid span classes
  expect(getWidgetGridSpanClass('widget:countdowns', 'xs')).toBe('col-span-1 row-span-1');
  expect(getWidgetGridSpanClass('tool:weather', 'sm')).toBe('col-span-1 row-span-1');
  expect(getWidgetGridSpanClass('list-watch', 'tall')).toBe('col-span-1 row-span-2');
  expect(getWidgetGridSpanClass('tool:weather', 'md')).toBe('col-span-2 row-span-1');
  expect(getWidgetGridSpanClass('tool:weather', 'lg')).toBe('col-span-2 row-span-2');
  expect(getWidgetGridSpanClass('widget:bulletin', 'lg')).toBe(
    'col-span-2 lg:col-span-4 row-span-2'
  );
});

test('appendListToHomeWidgetOrder keeps built-in widgets intact when pinning a new list', () => {
  const next = appendListToHomeWidgetOrder(null, ALL_LISTS, 'list-bucket');
  expect(next).toEqual([
    'widget:bulletin',
    'widget:calendar',
    'widget:countdowns',
    'widget:mabel-care',
    'widget:chat',
    'list-groceries',
    'list-watch',
    'list-todo',
    'list-bucket',
  ]);

  expect(appendListToHomeWidgetOrder(next, ALL_LISTS, 'list-bucket')).toEqual(
    next
  );
});

test('toggleWidgetInHomeOrder adds and removes tool widgets cleanly', () => {
  const added = toggleWidgetInHomeOrder(null, ALL_LISTS, 'tool:calculator');
  expect(added).toContain('tool:calculator');
  expect(added[added.length - 1]).toBe('tool:calculator');

  const removed = toggleWidgetInHomeOrder(added, ALL_LISTS, 'tool:calculator');
  expect(removed).not.toContain('tool:calculator');
  expect(removed).toEqual(getDefaultHomeWidgetOrder(ALL_LISTS));
});

test('reorderWidgetIds moves source widget to target slot without mutating input', () => {
  const start = ['a', 'b', 'c', 'd'];
  expect(reorderWidgetIds(start, 'd', 'b')).toEqual(['a', 'd', 'b', 'c']);
  expect(reorderWidgetIds(start, 'a', 'c')).toEqual(['b', 'c', 'a', 'd']);
  expect(reorderWidgetIds(start, 'b', 'b')).toEqual(['a', 'b', 'c', 'd']);
  expect(reorderWidgetIds(start, 'missing', 'b')).toEqual(['a', 'b', 'c', 'd']);
  expect(start).toEqual(['a', 'b', 'c', 'd']);
});
