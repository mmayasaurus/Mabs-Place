'use client';

import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calculator,
  Camera,
  ChefHat,
  CloudSun,
  Image,
  KeyRound,
  NotebookPen,
  Sparkles,
  Store,
  Timer,
} from '@/components/icons';
import { WidgetSizeSlider } from '@/components/home/widget-size-slider';
import {
  getHomeWidgetLabel,
  reorderWidgetIds,
  resolveWidgetSize,
  type ResolvedHomeWidget,
  type ToolWidgetKey,
} from '@/lib/home/widgets';
import type {
  HomeWidgetSize,
  HomeWidgetSizeMap,
  LayoutStyle,
  ListRow,
} from '@/lib/types/domain';

const DEFAULT_TOOL_ICON_MAP: Record<ToolWidgetKey, typeof Calculator> = {
  echo: Sparkles,
  weather: CloudSun,
  calculator: Calculator,
  journal: NotebookPen,
  albums: Image,
  vault: KeyRound,
  timers: Timer,
  cookbook: ChefHat,
  grocery: Store,
  scrapbook: Camera,
};

export interface AvailableToolWidgetEntry {
  id: string;
  toolKey: ToolWidgetKey;
  label: string;
  description: string;
}

export interface AvailableBuiltinWidgetEntry {
  id: string;
  label: string;
  description: string;
}

export interface HomeLayoutEditorProps {
  orderedWidgets: ResolvedHomeWidget[];
  availableToolWidgets: readonly AvailableToolWidgetEntry[];
  availableBuiltinWidgets: readonly AvailableBuiltinWidgetEntry[];
  availableListWidgets: readonly ListRow[];
  draftSizes: HomeWidgetSizeMap;
  layoutStyle: LayoutStyle;
  ariaSuffix?: string;
  onToggleWidget: (widgetId: string) => void;
  onMoveWidget: (widgetId: string, direction: -1 | 1) => void;
  onReorderWidgets?: (nextOrder: string[]) => void;
  onChangeSize: (widgetId: string, size: HomeWidgetSize) => void;
}

function getWidgetCategoryLabel(widget: ResolvedHomeWidget): string {
  if (widget.kind === 'tool') return 'Tool';
  if (widget.kind === 'list') return 'List';
  return 'Home';
}

export function HomeLayoutEditor({
  orderedWidgets,
  availableToolWidgets,
  availableBuiltinWidgets,
  availableListWidgets,
  draftSizes,
  layoutStyle,
  ariaSuffix = '',
  onToggleWidget,
  onMoveWidget,
  onReorderWidgets,
  onChangeSize,
}: HomeLayoutEditorProps) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const suffix = ariaSuffix ? ` ${ariaSuffix.trim()}` : '';
  const currentOrder = orderedWidgets.map((w) => w.id);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
          On your Home
        </p>

        {orderedWidgets.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border-subtle bg-canvas px-3 py-4 text-center text-xs text-ink-muted">
            No widgets selected — toggle widgets below or reset to defaults.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {orderedWidgets.map((widget, index) => {
              const label = getHomeWidgetLabel(widget);
              const category = getWidgetCategoryLabel(widget);
              const currentSize = resolveWidgetSize(
                widget.id,
                draftSizes,
                layoutStyle,
                widget.kind === 'list' ? widget.list.slug : null
              );

              return (
                <li
                  key={widget.id}
                  data-draft-widget-id={widget.id}
                  draggable={Boolean(onReorderWidgets)}
                  onDragStart={(event) => {
                    if (!onReorderWidgets) return;
                    event.dataTransfer.setData('text/plain', widget.id);
                    event.dataTransfer.effectAllowed = 'move';
                    setDraggingId(widget.id);
                  }}
                  onDragOver={(event) => {
                    if (!onReorderWidgets || !draggingId) return;
                    event.preventDefault();
                    if (dragOverId !== widget.id) {
                      setDragOverId(widget.id);
                    }
                  }}
                  onDrop={(event) => {
                    if (!onReorderWidgets) return;
                    event.preventDefault();
                    const sourceId =
                      draggingId || event.dataTransfer.getData('text/plain');
                    setDraggingId(null);
                    setDragOverId(null);
                    if (sourceId && sourceId !== widget.id) {
                      onReorderWidgets(
                        reorderWidgetIds(currentOrder, sourceId, widget.id)
                      );
                    }
                  }}
                  onDragEnd={() => {
                    setDraggingId(null);
                    setDragOverId(null);
                  }}
                  className={`flex flex-col gap-2 rounded-2xl border border-sage/35 bg-sage-soft/50 px-3 py-2.5 transition ${
                    draggingId === widget.id ? 'opacity-60' : ''
                  } ${
                    dragOverId === widget.id && draggingId !== widget.id
                      ? 'ring-2 ring-sage'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked
                        onChange={() => onToggleWidget(widget.id)}
                        className="h-4 w-4 shrink-0 rounded accent-sage"
                      />
                      <span className="truncate text-sm font-semibold text-ink">
                        {label}
                      </span>
                      <span className="shrink-0 rounded-full bg-surface/80 px-1.5 py-0.5 text-[10px] font-semibold text-ink-muted">
                        {category}
                      </span>
                    </label>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onMoveWidget(widget.id, -1)}
                        disabled={index === 0}
                        aria-label={`Move ${label} up${suffix}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-surface text-ink transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                      >
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onMoveWidget(widget.id, 1)}
                        disabled={index === orderedWidgets.length - 1}
                        aria-label={`Move ${label} down${suffix}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-surface text-ink transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                      >
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <WidgetSizeSlider
                    label={label}
                    value={currentSize}
                    ariaSuffix={ariaSuffix}
                    onChange={(sz) => onChangeSize(widget.id, sz)}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {(availableToolWidgets.length > 0 ||
        availableBuiltinWidgets.length > 0 ||
        availableListWidgets.length > 0) && (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
            Available widgets &amp; lists
          </p>
          <ul className="flex flex-col gap-2">
            {availableToolWidgets.map((widget) => {
              const ToolIcon = DEFAULT_TOOL_ICON_MAP[widget.toolKey];
              return (
                <li
                  key={widget.id}
                  className="flex items-center gap-2.5 rounded-2xl border border-border-subtle bg-canvas px-3 py-2.5"
                >
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={false}
                      onChange={() => onToggleWidget(widget.id)}
                      className="h-4 w-4 shrink-0 rounded accent-sage"
                    />
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-sage-soft text-sage-ink">
                      <ToolIcon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">
                        {widget.label}
                      </p>
                      <p className="truncate text-[11px] text-ink-muted">
                        {widget.description}
                      </p>
                    </div>
                  </label>
                </li>
              );
            })}
            {availableBuiltinWidgets.map((widget) => (
              <li
                key={widget.id}
                className="flex items-center gap-2.5 rounded-2xl border border-border-subtle bg-canvas px-3 py-2.5"
              >
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={false}
                    onChange={() => onToggleWidget(widget.id)}
                    className="h-4 w-4 rounded accent-sage"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink">
                      {widget.label}
                    </p>
                    <p className="truncate text-[11px] text-ink-muted">
                      {widget.description}
                    </p>
                  </div>
                </label>
              </li>
            ))}
            {availableListWidgets.map((list) => (
              <li
                key={list.id}
                className="flex items-center gap-2.5 rounded-2xl border border-border-subtle bg-canvas px-3 py-2.5"
              >
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={false}
                    onChange={() => onToggleWidget(list.id)}
                    className="h-4 w-4 rounded accent-sage"
                  />
                  <span className="truncate text-sm font-medium text-ink">
                    {list.name}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
