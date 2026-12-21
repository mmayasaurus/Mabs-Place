'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Calculator,
  Camera,
  Check,
  ChefHat,
  CloudSun,
  Image,
  KeyRound,
  NotebookPen,
  Plus,
  Store,
  Timer,
  X,
} from '@/components/icons';
import { useLayoutStyle } from '@/components/layout/authenticated-shell';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import {
  HOME_WIDGET_SIZES,
  HOME_WIDGET_SIZE_LABELS,
  resolveHomeWidgetOrder,
  resolveWidgetSize,
  toggleWidgetInHomeOrder,
  type ToolHomeWidgetId,
} from '@/lib/home/widgets';
import type {
  HomeWidgetSize,
  HomeWidgetSizeMap,
  ListRow,
} from '@/lib/types/domain';

const TOOL_CARDS: ReadonlyArray<{
  widgetId: ToolHomeWidgetId;
  href: string;
  title: string;
  subtitle: string;
  accent: string;
  Icon: typeof Calculator;
}> = [
  {
    widgetId: 'tool:calculator',
    href: '/tools/calculator',
    title: 'Calculator',
    subtitle: 'Math, tips, cooking, wood & yarn',
    accent: 'bg-sage-soft',
    Icon: Calculator,
  },
  {
    widgetId: 'tool:weather',
    href: '/tools/weather',
    title: 'Weather',
    subtitle: 'Swipeable illustrated forecasts',
    accent: 'bg-blush-soft',
    Icon: CloudSun,
  },
  {
    widgetId: 'tool:journal',
    href: '/tools/journal',
    title: 'Shared Journal',
    subtitle: 'Shared word processor & notes',
    accent: 'bg-blush-soft',
    Icon: NotebookPen,
  },
  {
    widgetId: 'tool:albums',
    href: '/tools/albums',
    title: 'Photo Albums',
    subtitle: 'Tagged by people & places',
    accent: 'bg-surface-muted',
    Icon: Image,
  },
  {
    widgetId: 'tool:vault',
    href: '/tools/vault',
    title: 'House Vault',
    subtitle: "Wi-Fi, Mabel's vet & contacts",
    accent: 'bg-sage-soft',
    Icon: KeyRound,
  },
  {
    widgetId: 'tool:timers',
    href: '/tools/timers',
    title: 'Shared Timers',
    subtitle: 'Oven, laundry, tea & dye bath',
    accent: 'bg-surface-muted',
    Icon: Timer,
  },
  {
    widgetId: 'tool:cookbook',
    href: '/tools/cookbook',
    title: 'Recipe Cookbook',
    subtitle: 'Templates & auto-add to groceries',
    accent: 'bg-blush-soft',
    Icon: ChefHat,
  },
  {
    widgetId: 'tool:grocery',
    href: '/tools/grocery-compare',
    title: 'Grocery Compare',
    subtitle: 'Food lookup & store price book',
    accent: 'bg-sage-soft',
    Icon: Store,
  },
  {
    widgetId: 'tool:scrapbook',
    href: '/tools/scrapbook',
    title: 'Scrapbook',
    subtitle: 'Photos & notes from your lists',
    accent: 'bg-blush-soft',
    Icon: Camera,
  },
];

export interface ToolsHubProps {
  currentUserId?: string;
  savedWidgetOrder?: string[] | null;
  savedWidgetSizes?: HomeWidgetSizeMap;
  allLists?: ListRow[];
}

export function ToolsHub({
  currentUserId,
  savedWidgetOrder = null,
  savedWidgetSizes = {},
  allLists = [],
}: ToolsHubProps) {
  const { layoutStyle } = useLayoutStyle();
  const isBento = layoutStyle === 'bento';
  const [widgetOrder, setWidgetOrder] = useState<string[] | null>(
    savedWidgetOrder
  );
  const [widgetSizes, setWidgetSizes] =
    useState<HomeWidgetSizeMap>(savedWidgetSizes);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const pinnedIds = useMemo(
    () =>
      new Set(
        resolveHomeWidgetOrder(widgetOrder, allLists).map((widget) => widget.id)
      ),
    [widgetOrder, allLists]
  );

  async function persistProfileLayout(
    widgetId: string,
    patch: { order?: string[]; sizes?: HomeWidgetSizeMap },
    errorText: string
  ): Promise<boolean> {
    if (!currentUserId) return false;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setNotice("Couldn't update Home while offline — try again when connected.");
      return false;
    }

    setSavingId(widgetId);
    setNotice(null);

    const payload: Record<string, unknown> = {};
    if (patch.order !== undefined) payload.dashboard_widget_order = patch.order;
    if (patch.sizes !== undefined) payload.dashboard_widget_sizes = patch.sizes;

    try {
      const { error } = await supabase
        .from('profiles')
        .update(payload)
        .eq('id', currentUserId);
      if (error) throw error;
      return true;
    } catch {
      setNotice(errorText);
      return false;
    } finally {
      setSavingId(null);
    }
  }

  async function handleTogglePin(widgetId: ToolHomeWidgetId, title: string) {
    const nextOrder = toggleWidgetInHomeOrder(widgetOrder, allLists, widgetId);
    if (nextOrder.length === 0) {
      setNotice('Keep at least one widget on Home.');
      return;
    }
    const previousOrder = widgetOrder;
    setWidgetOrder(nextOrder);
    const ok = await persistProfileLayout(
      widgetId,
      { order: nextOrder },
      `Couldn't update ${title} on Home right now.`
    );
    if (!ok) {
      setWidgetOrder(previousOrder);
    }
  }

  async function handleResize(
    widgetId: ToolHomeWidgetId,
    title: string,
    nextSize: HomeWidgetSize
  ) {
    const previousSizes = widgetSizes;
    const nextSizes: HomeWidgetSizeMap = {
      ...widgetSizes,
      [widgetId]: nextSize,
    };
    setWidgetSizes(nextSizes);
    const ok = await persistProfileLayout(
      widgetId,
      { sizes: nextSizes },
      `Couldn't resize ${title} right now.`
    );
    if (!ok) {
      setWidgetSizes(previousSizes);
    }
  }

  return (
    <div className={`flex min-w-0 flex-col ${isBento ? 'gap-3' : 'gap-5'}`}>
      {isBento ? (
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="min-w-0">
            <h1 className="text-lg font-bold tracking-tight text-ink sm:text-xl">
              Tools
            </h1>
            <p className="text-xs text-ink-muted">
              {currentUserId
                ? 'Open a tool or pin to Home in S, M, or L'
                : 'Shared utilities & tools'}
            </p>
          </div>
          <MabelIllustration
            mood="happy"
            size={38}
            className="shrink-0"
            label="Mabel ready to help with tools"
          />
        </div>
      ) : (
        <section className="vine-box flex flex-col-reverse items-center justify-between gap-4 rounded-3xl bg-surface px-5 py-4 shadow-xs sm:flex-row sm:px-6 sm:py-5">
          <div className="text-center sm:text-left">
            <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              Handy Tools
            </h1>
            <p className="mt-1 text-sm text-ink-muted">
              {currentUserId
                ? 'Open any tool or pin it to Home in S, M, or L'
                : 'Shared utilities & tools'}
            </p>
          </div>
          <MabelIllustration
            mood="happy"
            size={84}
            className="shrink-0"
            label="Mabel ready to help with tools"
          />
        </section>
      )}

      {notice && (
        <div
          role="alert"
          className="rounded-2xl border border-blush/50 bg-blush-soft px-4 py-2.5 text-xs font-medium text-ink"
        >
          {notice}
        </div>
      )}

      <div
        className={`grid grid-cols-2 ${
          isBento
            ? 'gap-2.5 sm:grid-cols-3 lg:grid-cols-4'
            : 'gap-3.5 sm:grid-cols-3 sm:gap-5'
        }`}
      >
        {TOOL_CARDS.map(({ widgetId, href, title, subtitle, accent, Icon }) => {
          const isPinned = pinnedIds.has(widgetId);
          const currentSize = resolveWidgetSize(widgetId, widgetSizes);
          const isBusy = savingId === widgetId;

          if (!currentUserId) {
            return (
              <Link
                key={href}
                href={href}
                className={`vine-box-sm flex min-w-0 flex-col items-center justify-center rounded-3xl bg-surface text-center shadow-xs transition hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                  isBento
                    ? 'gap-2 p-2.5'
                    : 'aspect-square gap-2.5 p-3.5 sm:gap-3 sm:p-5'
                }`}
              >
                <span
                  className={`flex items-center justify-center rounded-2xl shadow-2xs ${
                    isBento ? 'h-10 w-10 sm:h-11 sm:w-11' : 'h-14 w-14 sm:h-16 sm:w-16'
                  } ${accent}`}
                >
                  <Icon
                    className={isBento ? 'h-5 w-5 sm:h-6 sm:w-6' : 'h-8 w-8 sm:h-9 sm:w-9'}
                    aria-hidden="true"
                  />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold leading-tight text-ink">
                    {title}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-ink-muted">
                    {subtitle}
                  </p>
                </div>
              </Link>
            );
          }

          return (
            <div
              key={href}
              className={`vine-box-sm flex min-w-0 flex-col justify-between gap-2 rounded-3xl bg-surface text-center shadow-xs transition hover:-translate-y-0.5 hover:shadow-sm ${
                isBento ? 'p-2.5' : 'p-3 sm:p-4'
              }`}
            >
              <Link
                href={href}
                className={`flex flex-1 flex-col items-center justify-center rounded-2xl px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                  isBento ? 'gap-1.5 py-1.5' : 'gap-2 py-2 sm:gap-2.5'
                }`}
              >
                <span
                  className={`flex items-center justify-center rounded-2xl shadow-2xs ${
                    isBento ? 'h-10 w-10 sm:h-11 sm:w-11' : 'h-12 w-12 sm:h-14 sm:w-14'
                  } ${accent}`}
                >
                  <Icon
                    className={isBento ? 'h-5 w-5 sm:h-6 sm:w-6' : 'h-7 w-7 sm:h-8 sm:w-8'}
                    aria-hidden="true"
                  />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold leading-tight text-ink">
                    {title}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-ink-muted">
                    {subtitle}
                  </p>
                </div>
              </Link>

              <div className="border-t border-border-subtle/70 pt-2">
                {isPinned ? (
                  <div className="flex flex-wrap items-center justify-center gap-1">
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-sage-ink">
                      <Check className="h-3 w-3" aria-hidden="true" />
                      Home
                    </span>
                    <div
                      role="group"
                      aria-label={`${title} Home widget size`}
                      className="inline-flex items-center rounded-full bg-canvas p-0.5"
                    >
                      {HOME_WIDGET_SIZES.map((sz) => {
                        const meta = HOME_WIDGET_SIZE_LABELS[sz];
                        const active = currentSize === sz;
                        return (
                          <button
                            key={sz}
                            type="button"
                            disabled={isBusy}
                            aria-pressed={active}
                            aria-label={`${title} size ${meta.label}`}
                            onClick={() => void handleResize(widgetId, title, sz)}
                            className={`h-6 w-6 rounded-full text-[10px] font-bold transition disabled:opacity-50 ${
                              active
                                ? 'bg-sage-ink text-white dark:bg-sage dark:text-canvas'
                                : 'text-ink-muted hover:text-ink'
                            }`}
                          >
                            {meta.short}
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      disabled={isBusy}
                      aria-label={`Remove ${title} from Home`}
                      onClick={() => void handleTogglePin(widgetId, title)}
                      className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-canvas text-ink-muted transition hover:bg-blush-soft hover:text-ink disabled:opacity-50"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleTogglePin(widgetId, title)}
                    className="inline-flex min-h-8 w-full items-center justify-center gap-1 rounded-full bg-sage-soft px-2.5 py-1 text-[11px] font-semibold text-sage-ink transition hover:opacity-90 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                    Add to Home
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
