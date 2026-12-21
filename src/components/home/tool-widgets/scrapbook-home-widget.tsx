'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { Camera } from '@/components/icons';
import { WidgetTitle } from '@/components/home/widget-title';
import { useLayoutStyle } from '@/components/layout/authenticated-shell';
import { PrivatePhoto } from '@/components/tools/private-photo';
import { ScrapbookShareMenu } from '@/components/tools/scrapbook-share-menu';
import { formatDueDateChip } from '@/lib/lists/schemas';
import {
  buildScrapbookMemories,
  isScrapbookPopulated,
  summarizeScrapbook,
} from '@/lib/tools/scrapbook';
import type { HomeWidgetSize, ListItemRow, ListRow } from '@/lib/types/domain';

export interface ScrapbookHomeWidgetProps {
  size: HomeWidgetSize;
  lists: ListRow[];
  items: ListItemRow[];
  currentUserId?: string;
}

export function ScrapbookHomeWidget({
  size,
  lists,
  items,
  currentUserId,
}: ScrapbookHomeWidgetProps) {
  const memories = useMemo(
    () => buildScrapbookMemories(lists, items),
    [lists, items]
  );
  const summary = useMemo(() => summarizeScrapbook(memories), [memories]);
  const populated = isScrapbookPopulated(summary);
  const { layoutStyle } = useLayoutStyle();
  const isBento = layoutStyle === 'bento';
  const latest = memories[0] ?? null;

  const isXs = size === 'xs';
  const isTall = size === 'tall';
  const previewMemories = isTall ? memories.slice(0, 2) : latest ? [latest] : [];

  return (
    <section
      className={`flex h-full min-w-0 flex-col rounded-3xl bg-surface shadow-xs ${
        isXs
          ? 'vine-box-sm min-h-[92px] justify-between gap-1.5 p-2.5'
          : isTall
            ? 'vine-box-sm min-h-[260px] gap-2 p-2.5'
            : size === 'sm'
              ? `vine-box-sm gap-2 ${isBento ? 'min-h-[138px] p-2.5' : 'min-h-[172px] p-3.5'}`
              : `vine-box ${isBento ? 'gap-2 p-3' : 'gap-3 p-4'}`
      }`}
    >
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <span
            className={`flex shrink-0 items-center justify-center rounded-xl bg-blush-soft text-ink ${
              isXs ? 'h-6 w-6 rounded-lg' : 'h-8 w-8'
            }`}
          >
            <Camera className={isXs ? 'h-3.5 w-3.5' : 'h-4 w-4'} aria-hidden="true" />
          </span>
          <WidgetTitle as="h2" className={`font-bold text-ink ${isXs ? 'text-xs' : 'text-sm'}`}>
            Scrapbook
          </WidgetTitle>
        </div>
        <Link
          href="/tools/scrapbook"
          className="shrink-0 text-[11px] font-semibold text-sage-ink hover:underline"
        >
          Open
        </Link>
      </div>

      {isXs ? (
        <div className="flex items-baseline justify-between gap-1.5">
          <p className="text-xl font-bold leading-none text-ink">
            {summary.totalMemories}
          </p>
          <p className="truncate text-[10px] text-ink-muted">
            {summary.bucketCompleted} bucket · {summary.placesVisited} places
          </p>
        </div>
      ) : size === 'sm' ? (
        <div className="mt-auto flex items-end justify-between gap-2 min-w-0">
          <div className="min-w-0 flex-1">
            <p className="text-2xl font-bold leading-tight text-ink">
              {summary.totalMemories}
            </p>
            <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-ink-muted">
              {latest
                ? latest.item.title
                : "This will fill in as you add to Mab's Place."}
            </p>
          </div>
          {latest?.photos[0]?.key && (
            <div className="h-8 w-8 shrink-0 overflow-hidden rounded-lg bg-surface-muted">
              <PrivatePhoto
                storageKey={latest.photos[0].key}
                alt={latest.item.title}
                className="h-full w-full object-cover"
              />
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-1 flex-col gap-2">
          {populated ? (
            <div
              className={
                isTall
                  ? 'flex flex-col items-stretch gap-1.5'
                  : 'flex flex-wrap items-center gap-2'
              }
            >
              <Link
                href="/lists"
                className="inline-flex h-8 items-center justify-center rounded-full bg-sage-ink px-3 text-xs font-semibold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas"
              >
                Open Lists
              </Link>
              <ScrapbookShareMenu
                memories={memories}
                summary={summary}
                currentUserId={currentUserId}
              />
            </div>
          ) : (
            <p className="text-xs text-ink-muted">
              This will fill in as you add to Mab&apos;s Place.
            </p>
          )}
          {previewMemories.map((memory) => {
            const firstPhoto = memory.photos[0] ?? null;
            return (
              <Link
                key={memory.item.id}
                href="/tools/scrapbook"
                className="flex items-start justify-between gap-2 rounded-2xl border border-border-subtle bg-canvas p-2.5 transition hover:bg-surface-muted"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-ink">
                    {memory.item.title}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-ink-muted">
                    {memory.listName}
                    {memory.completedDate
                      ? ` · ${formatDueDateChip(memory.completedDate) ?? memory.completedDate}`
                      : ''}
                  </p>
                  {size === 'lg' && memory.item.memory_note && (
                    <p className="mt-1 line-clamp-2 text-xs text-ink">
                      {memory.item.memory_note}
                    </p>
                  )}
                </div>
                {firstPhoto?.key && (
                  <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-surface-muted">
                    <PrivatePhoto
                      storageKey={firstPhoto.key}
                      alt={memory.item.title}
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
