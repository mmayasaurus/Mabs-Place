import type { ListRow } from '@/lib/types/domain';

export const BUILTIN_HOME_WIDGETS = [
  {
    id: 'widget:bulletin',
    label: 'Bulletin Board',
    description: 'Shared sticky notes for the two of you',
  },
  {
    id: 'widget:mabel-care',
    label: 'Mabel Care',
    description: 'Fed, litter & care notes',
  },
  {
    id: 'widget:countdowns',
    label: 'Countdowns',
    description: 'Upcoming milestones & trips',
  },
] as const;

export type BuiltinHomeWidgetId = (typeof BUILTIN_HOME_WIDGETS)[number]['id'];

export const DEFAULT_PINNED_LIST_SLUGS = [
  'groceries',
  'things-to-watch',
  'things-to-do',
] as const;

export type ResolvedHomeWidget =
  | {
      kind: 'builtin';
      id: BuiltinHomeWidgetId;
      label: string;
      description: string;
    }
  | {
      kind: 'list';
      id: string;
      list: ListRow;
    };

const BUILTIN_WIDGET_MAP = new Map<
  string,
  (typeof BUILTIN_HOME_WIDGETS)[number]
>(BUILTIN_HOME_WIDGETS.map((widget) => [widget.id, widget]));

export function isBuiltinHomeWidgetId(id: string): id is BuiltinHomeWidgetId {
  return BUILTIN_WIDGET_MAP.has(id);
}

export function resolveDefaultPinnedLists(allLists: ListRow[]): ListRow[] {
  const defaults: ListRow[] = [];
  for (const slug of DEFAULT_PINNED_LIST_SLUGS) {
    const expectedName = slug.replaceAll('-', ' ');
    const match =
      allLists.find((list) => list.slug === slug) ??
      allLists.find((list) => list.name.trim().toLowerCase() === expectedName);
    if (match) {
      defaults.push(match);
    }
  }
  return defaults;
}

export function getDefaultHomeWidgetOrder(allLists: ListRow[]): string[] {
  const builtinIds = BUILTIN_HOME_WIDGETS.map((widget) => widget.id);
  const defaultListIds = resolveDefaultPinnedLists(allLists).map(
    (list) => list.id
  );
  return [...builtinIds, ...defaultListIds];
}

export function resolveHomeWidgetOrder(
  savedOrder: string[] | null,
  allLists: ListRow[]
): ResolvedHomeWidget[] {
  const listById = new Map(allLists.map((list) => [list.id, list]));

  if (savedOrder && savedOrder.length > 0) {
    const seen = new Set<string>();
    const resolved: ResolvedHomeWidget[] = [];

    for (const id of savedOrder) {
      if (!id || seen.has(id)) continue;

      const builtin = BUILTIN_WIDGET_MAP.get(id);
      if (builtin) {
        seen.add(id);
        resolved.push({
          kind: 'builtin',
          id: builtin.id,
          label: builtin.label,
          description: builtin.description,
        });
        continue;
      }

      const list = listById.get(id);
      if (list) {
        seen.add(id);
        resolved.push({
          kind: 'list',
          id: list.id,
          list,
        });
      }
    }

    if (resolved.length > 0) {
      return resolved;
    }
  }

  const defaults: ResolvedHomeWidget[] = BUILTIN_HOME_WIDGETS.map((widget) => ({
    kind: 'builtin' as const,
    id: widget.id,
    label: widget.label,
    description: widget.description,
  }));

  for (const list of resolveDefaultPinnedLists(allLists)) {
    defaults.push({
      kind: 'list',
      id: list.id,
      list,
    });
  }

  return defaults;
}

export function appendListToHomeWidgetOrder(
  savedOrder: string[] | null,
  allLists: ListRow[],
  newListId: string
): string[] {
  const currentIds = resolveHomeWidgetOrder(savedOrder, allLists).map(
    (widget) => widget.id
  );
  if (currentIds.includes(newListId)) {
    return currentIds;
  }
  return [...currentIds, newListId];
}
