'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { Camera } from '@/components/icons';
import { useLayoutStyle } from '@/components/layout/authenticated-shell';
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

  return (
    <section
      className={`vine-box flex h-full flex-col rounded-3xl bg-surface shadow-xs ${
        isBento ? 'gap-2 p-3' : 'gap-3 p-4'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blush-soft text-ink">
            <Camera className="h-4 w-4" aria-hidden="true" />
          </span>
          <h2 className="truncate text-sm font-bold text-ink">
            Scrapbook
          </h2>
        </div>
        <Link
          href="/tools/scrapbook"
          className="shrink-0 text-[11px] font-semibold text-sage-ink hover:underline"
        >
          Open
        </Link>
      </div>

      {size === 'sm' ? (
        <div className="mt-auto">
          <p className="text-2xl font-bold text-ink">{summary.totalMemories}</p>
          <p className="text-[11px] text-ink-muted">
            {summary.bucketCompleted} bucket · {summary.placesVisited} places
          </p>
        </div>
      ) : (
        <div className="flex flex-1 flex-col gap-2">
          {populated ? (
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/lists"
                className="inline-flex h-8 items-center rounded-full bg-sage-ink px-3 text-xs font-semibold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas"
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
          {latest ? (
            <Link
              href="/tools/scrapbook"
              className="rounded-2xl border border-border-subtle bg-canvas p-3 transition hover:bg-surface-muted"
            >
              <p className="truncate text-xs font-bold text-ink">
                {latest.item.title}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                {latest.listName}
                {latest.completedDate
                  ? ` · ${formatDueDateChip(latest.completedDate) ?? latest.completedDate}`
                  : ''}
              </p>
              {size === 'lg' && latest.item.memory_note && (
                <p className="mt-1 line-clamp-2 text-xs text-ink">
                  {latest.item.memory_note}
                </p>
              )}
            </Link>
          ) : null}
        </div>
      )}
    </section>
  );
}
