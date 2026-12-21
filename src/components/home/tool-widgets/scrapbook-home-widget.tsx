'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { Sparkles } from '@/components/icons';
import { formatDueDateChip } from '@/lib/lists/schemas';
import { buildScrapbookMemories, summarizeScrapbook } from '@/lib/tools/scrapbook';
import type { HomeWidgetSize, ListItemRow, ListRow } from '@/lib/types/domain';

export interface ScrapbookHomeWidgetProps {
  size: HomeWidgetSize;
  lists: ListRow[];
  items: ListItemRow[];
}

export function ScrapbookHomeWidget({
  size,
  lists,
  items,
}: ScrapbookHomeWidgetProps) {
  const memories = useMemo(
    () => buildScrapbookMemories(lists, items),
    [lists, items]
  );
  const summary = useMemo(() => summarizeScrapbook(memories), [memories]);
  const latest = memories[0] ?? null;

  return (
    <section className="vine-box flex h-full flex-col gap-3 rounded-3xl bg-surface p-4 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blush-soft text-ink">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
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
          <p className="text-xs text-ink-muted">
            {summary.totalMemories} saved memor
            {summary.totalMemories === 1 ? 'y' : 'ies'} · {summary.totalPhotos}{' '}
            photo{summary.totalPhotos === 1 ? '' : 's'}
          </p>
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
          ) : (
            <p className="rounded-2xl border border-dashed border-border-subtle bg-canvas p-3 text-xs text-ink-muted">
              Check off a Bucket List dream or place to save your first memory.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
