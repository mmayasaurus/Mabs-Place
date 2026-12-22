'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  CalendarDays,
  Camera,
  ChevronLeft,
  MapPin,
  X,
} from '@/components/icons';
import { useLayoutStyle } from '@/components/layout/authenticated-shell';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';
import { PrivatePhoto } from '@/components/tools/private-photo';
import { ScrapbookShareMenu } from '@/components/tools/scrapbook-share-menu';
import { useDialogA11y } from '@/hooks/use-dialog-a11y';
import { formatDueDateChip } from '@/lib/lists/schemas';
import { seedPresignedUrlCache } from '@/lib/storage/client-upload';
import {
  buildScrapbookMemories,
  filterScrapbookMemories,
  isScrapbookPopulated,
  summarizeScrapbook,
  type ScrapbookSeason,
} from '@/lib/tools/scrapbook';
import type { ListItemRow, ListRow } from '@/lib/types/domain';

export interface ScrapbookToolProps {
  initialLists: ListRow[];
  initialItems: ListItemRow[];
  initialPhotoUrls?: Record<string, string>;
  currentUserId?: string;
}

export function ScrapbookTool({
  initialLists,
  initialItems,
  initialPhotoUrls = {},
  currentUserId,
}: ScrapbookToolProps) {
  const { layoutStyle } = useLayoutStyle();
  const isBento = layoutStyle === 'bento';
  const [typeFilter, setTypeFilter] = useState<'all' | 'bucket' | 'place'>('all');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [seasonFilter, setSeasonFilter] = useState<'all' | ScrapbookSeason>('all');
  const [lightbox, setLightbox] = useState<{
    storageKey: string;
    initialUrl?: string;
    alt: string;
  } | null>(null);
  const lightboxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (Object.keys(initialPhotoUrls).length > 0) {
      seedPresignedUrlCache(initialPhotoUrls);
    }
  }, [initialPhotoUrls]);

  useDialogA11y({
    open: Boolean(lightbox),
    onClose: () => setLightbox(null),
    containerRef: lightboxRef,
  });

  const allMemories = useMemo(
    () => buildScrapbookMemories(initialLists, initialItems),
    [initialLists, initialItems]
  );

  const summary = useMemo(() => summarizeScrapbook(allMemories), [allMemories]);
  const populated = isScrapbookPopulated(summary);

  const filtered = useMemo(
    () =>
      filterScrapbookMemories(allMemories, {
        typeFilter,
        yearFilter,
        seasonFilter,
      }),
    [allMemories, typeFilter, yearFilter, seasonFilter]
  );

  return (
    <div className={`flex min-w-0 flex-col ${isBento ? 'gap-3' : 'gap-5'}`}>
      <header
        className={`vine-box flex flex-col rounded-3xl bg-surface shadow-xs ${
          isBento ? 'gap-2 p-3' : 'gap-2.5 p-4 sm:p-5'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <Link
            href="/tools"
            className="inline-flex w-fit items-center gap-1 rounded-full border border-border-subtle bg-canvas px-2.5 py-1 text-xs font-semibold text-ink-muted transition hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Tools
          </Link>
          {!populated && (
            <Link
              href="/lists"
              className="text-xs font-semibold text-sage-ink hover:underline"
            >
              Open Lists
            </Link>
          )}
        </div>
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-sage-soft text-sage-ink">
            <Camera className="h-6 w-6" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-xl font-bold tracking-tight text-ink sm:text-2xl">
              Scrapbook
            </h1>
            {populated ? (
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <Link
                  href="/lists"
                  className="inline-flex h-8 items-center rounded-full bg-sage-ink px-3 text-xs font-semibold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas"
                >
                  Open Lists
                </Link>
                <ScrapbookShareMenu
                  memories={allMemories}
                  summary={summary}
                  currentUserId={currentUserId}
                />
              </div>
            ) : (
              <p className="text-xs text-ink-muted">
                This will fill in as you add to Mab&apos;s Place.
              </p>
            )}
          </div>
        </div>
      </header>

      {/* Stats Strip */}
      <section
        className={`vine-box rounded-3xl bg-surface shadow-xs ${
          isBento
            ? 'grid grid-cols-4 gap-1.5 p-2'
            : 'grid grid-cols-2 gap-3 p-4 sm:grid-cols-4 sm:p-5'
        }`}
      >
        <div className={`rounded-2xl bg-blush-soft/70 text-center ${isBento ? 'px-1 py-2' : 'p-3'}`}>
          <p className={`font-bold text-ink ${isBento ? 'text-lg leading-tight' : 'text-2xl'}`}>
            {summary.totalMemories}
          </p>
          <p className={`font-semibold text-ink-muted ${isBento ? 'text-[10px]' : 'text-[11px]'}`}>
            Entries
          </p>
        </div>
        <div className={`rounded-2xl bg-sage-soft/70 text-center ${isBento ? 'px-1 py-2' : 'p-3'}`}>
          <p className={`font-bold text-sage-ink ${isBento ? 'text-lg leading-tight' : 'text-2xl'}`}>
            {summary.bucketCompleted}
          </p>
          <p className={`font-semibold text-ink-muted ${isBento ? 'text-[10px]' : 'text-[11px]'}`}>
            {isBento ? 'Bucket' : 'Bucket List Done'}
          </p>
        </div>
        <div className={`rounded-2xl bg-surface-muted text-center ${isBento ? 'px-1 py-2' : 'p-3'}`}>
          <p className={`font-bold text-ink ${isBento ? 'text-lg leading-tight' : 'text-2xl'}`}>
            {summary.placesVisited}
          </p>
          <p className={`font-semibold text-ink-muted ${isBento ? 'text-[10px]' : 'text-[11px]'}`}>
            {isBento ? 'Places' : 'Places Visited'}
          </p>
        </div>
        <div className={`rounded-2xl bg-[#FDF3D1]/80 text-center dark:bg-amber-900/35 ${isBento ? 'px-1 py-2' : 'p-3'}`}>
          <p className={`font-bold text-[#7A5B10] dark:text-amber-200 ${isBento ? 'text-lg leading-tight' : 'text-2xl'}`}>
            {summary.totalPhotos}
          </p>
          <p className={`font-semibold text-ink-muted ${isBento ? 'text-[10px]' : 'text-[11px]'}`}>
            Photos
          </p>
        </div>
      </section>

      {/* Filters */}
      <div
        className={
          isBento
            ? 'mabs-rail -mx-2.5 gap-1.5 px-2.5 pb-0.5 md:mx-0 md:px-0'
            : 'flex flex-wrap items-center gap-2'
        }
      >
        {(['all', 'bucket', 'place'] as const).map((val) => {
          const active = typeFilter === val;
          const label =
            val === 'all'
              ? 'All memories'
              : val === 'bucket'
                ? 'Bucket List'
                : 'Places to Go';
          return (
            <button
              key={val}
              type="button"
              aria-pressed={active}
              onClick={() => setTypeFilter(val)}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                active
                  ? 'border-sage bg-sage-soft text-sage-ink'
                  : 'border-border-subtle bg-surface text-ink-muted hover:text-ink'
              }`}
            >
              {label}
            </button>
          );
        })}

        {summary.years.length > 0 && (
          <select
            aria-label="Filter memories by year"
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="rounded-full border border-border-subtle bg-surface px-3 py-1.5 text-xs font-semibold text-ink"
          >
            <option value="all">All years</option>
            {summary.years.map((yr) => (
              <option key={yr} value={yr}>
                {yr}
              </option>
            ))}
          </select>
        )}

        {summary.seasons.length > 0 && (
          <select
            aria-label="Filter memories by season"
            value={seasonFilter}
            onChange={(e) =>
              setSeasonFilter(e.target.value as 'all' | ScrapbookSeason)
            }
            className="rounded-full border border-border-subtle bg-surface px-3 py-1.5 text-xs font-semibold text-ink"
          >
            <option value="all">All seasons</option>
            {summary.seasons.map((season) => (
              <option key={season} value={season}>
                {season}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Scrapbook Timeline */}
      {filtered.length === 0 ? (
        <div className="vine-box flex flex-col items-center rounded-3xl bg-surface px-6 py-12 text-center">
          <MabelIllustration
            mood="loaf"
            size={112}
            label="Mabel illustration"
          />
          <p className="mt-3 text-base font-bold text-ink">
            {allMemories.length === 0
              ? 'No scrapbook entries yet'
              : 'No matching entries'}
          </p>
          <p className="mt-1 max-w-sm text-xs text-ink-muted">
            {allMemories.length === 0
              ? "This will fill in as you add to Mab's Place."
              : 'Try adjusting your type, year, or season filters.'}
          </p>
          {(typeFilter !== 'all' || yearFilter !== 'all' || seasonFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setTypeFilter('all');
                setYearFilter('all');
                setSeasonFilter('all');
              }}
              className="mt-3 rounded-full border border-border-subtle bg-canvas px-4 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <ol className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {filtered.map((memory) => {
            const visiblePhotos = memory.photos.slice(0, 4);

            return (
              <li
                key={memory.item.id}
                className="vine-box flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-xs sm:p-5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                        memory.listType === 'bucket'
                          ? 'bg-blush-soft text-ink'
                          : 'bg-sage-soft text-sage-ink'
                      }`}
                    >
                      {memory.listType === 'bucket' ? (
                        <Camera className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <MapPin className="h-3 w-3" aria-hidden="true" />
                      )}
                      {memory.listName}
                    </span>
                    <h2 className="mt-1.5 text-lg font-bold leading-snug text-ink">
                      {memory.item.title}
                    </h2>
                  </div>
                  <Link
                    href={`/lists/${memory.listId}?item=${memory.item.id}`}
                    className="shrink-0 rounded-full border border-border-subtle bg-canvas px-3 py-1 text-[11px] font-semibold text-ink hover:bg-surface-muted"
                  >
                    Edit memory
                  </Link>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                  {memory.completedDate && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2.5 py-0.5 font-medium text-ink">
                      <CalendarDays className="h-3 w-3" aria-hidden="true" />
                      {formatDueDateChip(memory.completedDate) ??
                        memory.completedDate}
                    </span>
                  )}
                  {memory.season && (
                    <span className="rounded-full bg-surface-muted px-2.5 py-0.5 font-medium">
                      {memory.season}
                    </span>
                  )}
                  {memory.locationLabel && (
                    <span className="inline-flex items-center gap-1 truncate rounded-full bg-surface-muted px-2.5 py-0.5 font-medium">
                      <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">{memory.locationLabel}</span>
                    </span>
                  )}
                </div>

                {visiblePhotos.length > 0 && (
                  <div
                    className={`grid gap-2 ${
                      visiblePhotos.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
                    }`}
                  >
                    {visiblePhotos.map((photo) => (
                      <button
                        key={photo.key}
                        type="button"
                        onClick={() =>
                          setLightbox({
                            storageKey: photo.key,
                            initialUrl: initialPhotoUrls[photo.key],
                            alt: photo.caption || memory.item.title,
                          })
                        }
                        className={`w-full overflow-hidden rounded-2xl border border-border-subtle bg-canvas transition hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                          visiblePhotos.length === 1 ? 'h-48' : 'h-32'
                        }`}
                      >
                        <PrivatePhoto
                          storageKey={photo.key}
                          initialUrl={initialPhotoUrls[photo.key]}
                          alt={photo.caption || memory.item.title}
                          className="h-full w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}

                {memory.item.memory_note && (
                  <p className="rounded-2xl border border-border-subtle bg-canvas/70 px-3.5 py-2.5 text-sm leading-relaxed text-ink">
                    {memory.item.memory_note}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {lightbox && (
        <div
          ref={lightboxRef}
          role="dialog"
          aria-modal="true"
          aria-label="Scrapbook photo viewer"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLightbox(null);
          }}
        >
          <button
            type="button"
            onClick={() => setLightbox(null)}
            aria-label="Close photo viewer"
            className="absolute top-[calc(1rem+env(safe-area-inset-top))] right-4 inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white hover:bg-white/25"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
          <PrivatePhoto
            storageKey={lightbox.storageKey}
            initialUrl={lightbox.initialUrl}
            alt={lightbox.alt}
            className="max-h-[88dvh] max-w-[92vw] rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
