import type {
  HomeWidgetSize,
  HomeWidgetSizeMap,
  LayoutStyle,
  ListRow,
} from '@/lib/types/domain';

export const BUILTIN_HOME_WIDGETS = [
  {
    id: 'widget:today',
    label: 'Today & Waiting',
    description: 'Due items, next event & Mabel handoff',
  },
  {
    id: 'widget:bulletin',
    label: 'Bulletin Board',
    description: 'Shared household notes',
  },
  {
    id: 'widget:calendar',
    label: 'Calendar',
    description: 'Today & upcoming schedule',
  },
  {
    id: 'widget:countdowns',
    label: 'Countdowns',
    description: 'Upcoming milestones & trips',
  },
  {
    id: 'widget:mabel-care',
    label: 'Mabel Care',
    description: 'Fed, litter & care notes',
  },
  {
    id: 'widget:chat',
    label: 'Partner Chat',
    description: 'Recent messages & quick reply',
  },
] as const;

export const DEFAULT_BUILTIN_HOME_WIDGET_IDS: readonly BuiltinHomeWidgetId[] = [
  'widget:bulletin',
  'widget:calendar',
  'widget:countdowns',
  'widget:mabel-care',
  'widget:chat',
];

export type BuiltinHomeWidgetId = (typeof BUILTIN_HOME_WIDGETS)[number]['id'];

export const TOOL_HOME_WIDGETS = [
  {
    id: 'tool:echo',
    toolKey: 'echo',
    label: 'Echo',
    description: 'AI assistant for quick questions & web answers',
    href: '/tools/echo',
    defaultSize: 'md' as HomeWidgetSize,
  },
  {
    id: 'tool:weather',
    toolKey: 'weather',
    label: 'Weather',
    description: 'Illustrated forecast & saved cities',
    href: '/tools/weather',
    defaultSize: 'md' as HomeWidgetSize,
  },
  {
    id: 'tool:calculator',
    toolKey: 'calculator',
    label: 'Calculator',
    description: 'Math, tips, cooking, wood & yarn',
    href: '/tools/calculator',
    defaultSize: 'md' as HomeWidgetSize,
  },
  {
    id: 'tool:journal',
    toolKey: 'journal',
    label: 'Shared Journal',
    description: 'Shared word processor & notes',
    href: '/tools/journal',
    defaultSize: 'md' as HomeWidgetSize,
  },
  {
    id: 'tool:albums',
    toolKey: 'albums',
    label: 'Photo Albums',
    description: 'Shared photo albums & tags',
    href: '/tools/albums',
    defaultSize: 'sm' as HomeWidgetSize,
  },
  {
    id: 'tool:vault',
    toolKey: 'vault',
    label: 'House Vault',
    description: 'Pinned Wi-Fi, vet & quick copy',
    href: '/tools/vault',
    defaultSize: 'md' as HomeWidgetSize,
  },
  {
    id: 'tool:timers',
    toolKey: 'timers',
    label: 'Shared Timers',
    description: 'Live synced countdowns & presets',
    href: '/tools/timers',
    defaultSize: 'md' as HomeWidgetSize,
  },
  {
    id: 'tool:cookbook',
    toolKey: 'cookbook',
    label: 'Recipe Cookbook',
    description: 'Templates, pantry check & auto-groceries',
    href: '/tools/cookbook',
    defaultSize: 'md' as HomeWidgetSize,
  },
  {
    id: 'tool:grocery',
    toolKey: 'grocery',
    label: 'Grocery Compare',
    description: 'Food tags & supermarket price tracker',
    href: '/tools/grocery-compare',
    defaultSize: 'md' as HomeWidgetSize,
  },
  {
    id: 'tool:scrapbook',
    toolKey: 'scrapbook',
    label: 'Scrapbook',
    description: 'Photos & notes from your lists',
    href: '/tools/scrapbook',
    defaultSize: 'md' as HomeWidgetSize,
  },
] as const;

export type ToolHomeWidgetId = (typeof TOOL_HOME_WIDGETS)[number]['id'];
export type ToolWidgetKey = (typeof TOOL_HOME_WIDGETS)[number]['toolKey'];

export const HOME_WIDGET_SIZES: readonly HomeWidgetSize[] = [
  'xs',
  'sm',
  'tall',
  'md',
  'lg',
];

export const HOME_WIDGET_SIZE_LABELS: Record<
  HomeWidgetSize,
  { short: string; label: string; dimensions: string }
> = {
  xs: { short: 'XS', label: 'Mini', dimensions: '1×½' },
  sm: { short: 'S', label: 'Small', dimensions: '1×1' },
  tall: { short: 'T', label: 'Tall', dimensions: '1×2' },
  md: { short: 'M', label: 'Medium', dimensions: '2×1' },
  lg: { short: 'L', label: 'Large', dimensions: '2×2' },
};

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
      kind: 'tool';
      id: ToolHomeWidgetId;
      toolKey: ToolWidgetKey;
      label: string;
      description: string;
      href: string;
      defaultSize: HomeWidgetSize;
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

const TOOL_WIDGET_MAP = new Map<string, (typeof TOOL_HOME_WIDGETS)[number]>(
  TOOL_HOME_WIDGETS.map((widget) => [widget.id, widget])
);

export function isBuiltinHomeWidgetId(id: string): id is BuiltinHomeWidgetId {
  return BUILTIN_WIDGET_MAP.has(id);
}

export function isToolHomeWidgetId(id: string): id is ToolHomeWidgetId {
  return TOOL_WIDGET_MAP.has(id);
}

export function isHomeWidgetSize(value: unknown): value is HomeWidgetSize {
  return (
    value === 'xs' ||
    value === 'sm' ||
    value === 'tall' ||
    value === 'md' ||
    value === 'lg'
  );
}

export function parseWidgetSizes(value: unknown): HomeWidgetSizeMap {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  const result: HomeWidgetSizeMap = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (key.length > 0 && isHomeWidgetSize(entry)) {
      result[key] = entry;
    }
  }
  return result;
}

export function getDefaultWidgetSize(
  widgetId: string,
  layoutStyle: LayoutStyle = 'classic',
  listSlug?: string | null
): HomeWidgetSize {
  if (layoutStyle === 'bento') {
    if (widgetId === 'widget:today') return 'md';
    if (widgetId === 'widget:bulletin') return 'md';
    if (widgetId === 'widget:calendar') return 'sm';
    if (widgetId === 'widget:mabel-care') return 'sm';
    if (widgetId === 'widget:countdowns') return 'sm';
    if (widgetId === 'widget:chat') return 'sm';
    if (widgetId === 'tool:journal' || widgetId === 'tool:echo') return 'md';
    if (TOOL_WIDGET_MAP.has(widgetId)) return 'sm';
    return listSlug === 'groceries' ? 'md' : 'sm';
  }
  if (widgetId === 'widget:bulletin') return 'lg';
  if (widgetId === 'widget:today') return 'md';
  const tool = TOOL_WIDGET_MAP.get(widgetId);
  if (tool) return tool.defaultSize;
  return 'md';
}

export function resolveWidgetSize(
  widgetId: string,
  savedSizes?: HomeWidgetSizeMap | null,
  layoutStyle: LayoutStyle = 'classic',
  listSlug?: string | null
): HomeWidgetSize {
  const saved = savedSizes?.[widgetId];
  if (isHomeWidgetSize(saved)) return saved;
  return getDefaultWidgetSize(widgetId, layoutStyle, listSlug);
}

export function getWidgetGridSpanClass(
  widgetId: string,
  size: HomeWidgetSize
): string {
  if (size === 'xs' || size === 'sm') return 'col-span-1 row-span-1';
  if (size === 'tall') return 'col-span-1 row-span-2';
  if (size === 'md') return 'col-span-2 row-span-1';
  return widgetId === 'widget:bulletin'
    ? 'col-span-2 lg:col-span-4 row-span-2'
    : 'col-span-2 row-span-2';
}

export function getHomeWidgetLabel(widget: ResolvedHomeWidget): string {
  return widget.kind === 'list' ? widget.list.name : widget.label;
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
  const defaultListIds = resolveDefaultPinnedLists(allLists).map(
    (list) => list.id
  );
  return [...DEFAULT_BUILTIN_HOME_WIDGET_IDS, ...defaultListIds];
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

      const tool = TOOL_WIDGET_MAP.get(id);
      if (tool) {
        seen.add(id);
        resolved.push({
          kind: 'tool',
          id: tool.id,
          toolKey: tool.toolKey,
          label: tool.label,
          description: tool.description,
          href: tool.href,
          defaultSize: tool.defaultSize,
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

  const defaultBuiltins = DEFAULT_BUILTIN_HOME_WIDGET_IDS.map((id) =>
    BUILTIN_WIDGET_MAP.get(id)
  ).filter((w): w is (typeof BUILTIN_HOME_WIDGETS)[number] => Boolean(w));

  const defaults: ResolvedHomeWidget[] = defaultBuiltins.map((widget) => ({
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

export function toggleWidgetInHomeOrder(
  savedOrder: string[] | null,
  allLists: ListRow[],
  widgetId: string
): string[] {
  const currentIds = resolveHomeWidgetOrder(savedOrder, allLists).map(
    (widget) => widget.id
  );
  if (currentIds.includes(widgetId)) {
    return currentIds.filter((id) => id !== widgetId);
  }
  return [...currentIds, widgetId];
}

export function reorderWidgetIds(
  order: readonly string[],
  sourceId: string,
  targetId: string
): string[] {
  if (sourceId === targetId) return [...order];
  const fromIndex = order.indexOf(sourceId);
  const toIndex = order.indexOf(targetId);
  if (fromIndex === -1 || toIndex === -1) return [...order];
  const next = [...order];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}
