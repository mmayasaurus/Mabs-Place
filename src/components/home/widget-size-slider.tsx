'use client';

import {
  HOME_WIDGET_SIZES,
  HOME_WIDGET_SIZE_LABELS,
} from '@/lib/home/widgets';
import type { HomeWidgetSize } from '@/lib/types/domain';

export interface WidgetSizeSliderProps {
  label: string;
  value: HomeWidgetSize;
  onChange: (size: HomeWidgetSize) => void;
  disabled?: boolean;
  compact?: boolean;
  ariaSuffix?: string;
}

const SHAPE_GLYPH_CLASS: Record<HomeWidgetSize, string> = {
  xs: 'h-1.5 w-2.5 rounded-[2px]',
  sm: 'h-2.5 w-2.5 rounded-[2px]',
  tall: 'h-3.5 w-2 rounded-[2px]',
  md: 'h-2 w-3.5 rounded-[2px]',
  lg: 'h-3.5 w-3.5 rounded-[2px]',
};

export function WidgetSizeSlider({
  label,
  value,
  onChange,
  disabled = false,
  compact = false,
  ariaSuffix = '',
}: WidgetSizeSliderProps) {
  const suffix = ariaSuffix ? ` ${ariaSuffix.trim()}` : '';
  const activeIndex = Math.max(0, HOME_WIDGET_SIZES.indexOf(value));
  const activeMeta = HOME_WIDGET_SIZE_LABELS[value];

  return (
    <div
      data-size-slider="true"
      className={`flex w-full min-w-0 flex-col ${compact ? 'gap-1' : 'gap-1.5'}`}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div
        role="group"
        aria-label={`${label} size${suffix}`}
        className={`grid grid-cols-5 items-stretch rounded-xl bg-surface p-0.5 shadow-2xs ${
          compact ? 'gap-0.5' : 'gap-1'
        }`}
      >
        {HOME_WIDGET_SIZES.map((sz) => {
          const meta = HOME_WIDGET_SIZE_LABELS[sz];
          const active = value === sz;
          return (
            <button
              key={sz}
              type="button"
              disabled={disabled}
              aria-pressed={active}
              aria-label={`${label} size ${meta.label}${suffix}`}
              title={`${meta.label} (${meta.dimensions})`}
              onClick={() => onChange(sz)}
              className={`flex min-w-0 items-center justify-center rounded-lg font-bold transition disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                compact
                  ? 'min-h-11 flex-col gap-0.5 px-0.5 py-1 text-[9px] leading-none'
                  : 'min-h-11 gap-1 px-1.5 py-1 text-[10px] leading-none'
              } ${
                active
                  ? 'bg-sage-ink text-white dark:bg-sage dark:text-canvas'
                  : 'text-ink-muted hover:bg-surface-muted hover:text-ink'
              }`}
            >
              <span
                aria-hidden="true"
                className="flex h-3.5 w-4 shrink-0 items-center justify-center"
              >
                <span
                  className={`${SHAPE_GLYPH_CLASS[sz]} border ${
                    active
                      ? 'border-white bg-white/30 dark:border-canvas dark:bg-canvas/30'
                      : 'border-current bg-current/15'
                  }`}
                />
              </span>
              <span className="truncate">{meta.short}</span>
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-2 px-0.5">
        <input
          type="range"
          min={0}
          max={HOME_WIDGET_SIZES.length - 1}
          step={1}
          value={activeIndex}
          disabled={disabled}
          aria-label={`${label} size slider${suffix}`}
          aria-valuetext={`${activeMeta.label} ${activeMeta.dimensions}`}
          onChange={(event) => {
            const idx = Number(event.target.value);
            const nextSize = HOME_WIDGET_SIZES[idx];
            if (nextSize && nextSize !== value) {
              onChange(nextSize);
            }
          }}
          className="h-1.5 w-full min-w-0 flex-1 cursor-pointer accent-sage disabled:cursor-not-allowed disabled:opacity-45"
        />
        {!compact && (
          <span className="w-12 shrink-0 text-right text-[10px] font-semibold tabular-nums text-ink-muted">
            {activeMeta.dimensions}
          </span>
        )}
      </div>
    </div>
  );
}
