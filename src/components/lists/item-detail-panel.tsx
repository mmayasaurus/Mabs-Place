'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  CalendarCheck2,
  Camera,
  Clock,
  ExternalLink,
  Film,
  MapPin,
  Pencil,
  Play,
  Search,
  Sparkles,
  Star,
  Store,
  Tag,
  X,
} from '@/components/icons';
import {
  buildMapSearchLinks,
  formatDueDateChip,
  formatPersonTag,
  getDateLabelForListType,
  isCelebrationListType,
  normalizeBucketMetadata,
  normalizeGroceryMetadata,
  normalizeMemoryPhotos,
  normalizePlaceMetadata,
  normalizeTodoMetadata,
  normalizeWatchMetadata,
  sanitizeExternalUrl,
  type MemoryPhoto,
  type PlaceSearchResult,
  type PlaceVisitStatus,
  type TmdbSearchResult,
} from '@/lib/lists/schemas';
import {
  buildInstacartSearchUrl,
  buildTraderJoesSearchUrl,
  buildUberEatsSearchUrl,
} from '@/lib/tools/grocery-compare';
import type { ListItemRow, ListRow } from '@/lib/types/domain';

export interface ItemDetailContentProps {
  list: ListRow;
  item: ListItemRow;
  onClose: () => void;
  onEdit: () => void;
  onToggleCheck: (item: ListItemRow) => void;
  onOpenMemory?: () => void;
  onQuickEnrichWatch?: (
    item: ListItemRow,
    result: TmdbSearchResult
  ) => Promise<void> | void;
  onQuickEnrichPlace?: (
    item: ListItemRow,
    result: PlaceSearchResult
  ) => Promise<void> | void;
  onUpdatePlaceVisitStatus?: (
    item: ListItemRow,
    status: PlaceVisitStatus
  ) => Promise<void> | void;
  nearCoords?: { lat: number; lon: number } | null;
}

function MemoryPhotoGallery({ photos }: { photos: MemoryPhoto[] }) {
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const signedUrlsRef = useRef<Record<string, string>>({});
  signedUrlsRef.current = signedUrls;
  const [failedKeys, setFailedKeys] = useState<Record<string, 'offline' | 'error'>>({});
  const [isOffline, setIsOffline] = useState(false);
  const [retryVersion, setRetryVersion] = useState(0);
  const attemptedRef = useRef<Set<string>>(new Set());
  const retriedRef = useRef<Set<string>>(new Set());
  const failedKeysRef = useRef<Record<string, 'offline' | 'error'>>({});
  failedKeysRef.current = failedKeys;

  const photoKeysSig = photos.map((photo) => photo.key).join('|');

  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      const keysToRetry = Object.keys(failedKeysRef.current);
      if (keysToRetry.length > 0) {
        for (const key of keysToRetry) {
          attemptedRef.current.delete(key);
        }
        setFailedKeys({});
      }
      setRetryVersion((prev) => prev + 1);
    };

    const handleOffline = () => {
      setIsOffline(true);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!photoKeysSig) return;
    const keys = photoKeysSig.split('|');

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setIsOffline(true);
      return;
    }

    setIsOffline(false);
    let active = true;

    for (const key of keys) {
      if (attemptedRef.current.has(key)) continue;
      attemptedRef.current.add(key);

      fetch(`/api/storage/presign?key=${encodeURIComponent(key)}`)
        .then(async (res) => {
          if (!res.ok) {
            if (active) {
              setFailedKeys((prev) => ({ ...prev, [key]: 'error' }));
            }
            return;
          }
          const data = (await res.json().catch(() => null)) as {
            url?: string;
          } | null;
          const url =
            typeof data?.url === 'string'
              ? sanitizeExternalUrl(data.url)
              : null;
          if (!active) return;
          if (url) {
            setSignedUrls((prev) => ({ ...prev, [key]: url }));
          } else {
            setFailedKeys((prev) => ({ ...prev, [key]: 'error' }));
          }
        })
        .catch(() => {
          if (!active) return;
          const reason =
            typeof navigator !== 'undefined' && !navigator.onLine
              ? 'offline'
              : 'error';
          if (reason === 'offline') {
            setIsOffline(true);
          }
          setFailedKeys((prev) => ({ ...prev, [key]: reason }));
        });
    }

    return () => {
      active = false;
      for (const key of keys) {
        if (!signedUrlsRef.current[key]) {
          attemptedRef.current.delete(key);
        }
      }
    };
  }, [photoKeysSig, retryVersion]);

  function retryPhoto(key: string) {
    attemptedRef.current.delete(key);
    retriedRef.current.delete(key);
    setFailedKeys((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setRetryVersion((prev) => prev + 1);
  }

  function handleImgError(key: string) {
    if (retriedRef.current.has(key)) {
      setFailedKeys((prev) => ({ ...prev, [key]: 'error' }));
      setSignedUrls((prev) => {
        if (!(key in prev)) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
      return;
    }
    retriedRef.current.add(key);
    attemptedRef.current.delete(key);
    setSignedUrls((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setRetryVersion((prev) => prev + 1);
  }

  if (photos.length === 0) return null;

  return (
    <div className="mt-3 grid grid-cols-2 gap-2">
      {photos.map((photo) => {
        const src = signedUrls[photo.key];
        if (!src) {
          const failure = failedKeys[photo.key];
          const offlineFallback = failure === 'offline' || isOffline;
          return (
            <div
              key={photo.key}
              className="flex aspect-square flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-border-subtle bg-canvas p-3 text-center text-[11px] text-ink-muted"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              <span>
                {offlineFallback
                  ? 'Waiting for connection'
                  : failure === 'error'
                    ? "Couldn't load photo"
                    : 'Loading photo…'}
              </span>
              {failure && !offlineFallback && (
                <button
                  type="button"
                  onClick={() => retryPhoto(photo.key)}
                  className="rounded-full border border-border-subtle bg-surface px-2.5 py-0.5 text-[10px] font-semibold text-ink transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                >
                  Retry
                </button>
              )}
            </div>
          );
        }
        return (
          <img
            key={photo.key}
            src={src}
            alt={photo.caption ?? 'Saved memory photo'}
            className="aspect-square w-full rounded-2xl border border-border-subtle object-cover"
            onError={() => handleImgError(photo.key)}
          />
        );
      })}
    </div>
  );
}

export function ItemDetailContent({
  list,
  item,
  onClose,
  onEdit,
  onToggleCheck,
  onOpenMemory,
  onQuickEnrichWatch,
  onQuickEnrichPlace,
  onUpdatePlaceVisitStatus,
  nearCoords,
}: ItemDetailContentProps) {
  const [quickTmdbResults, setQuickTmdbResults] = useState<TmdbSearchResult[]>([]);
  const [quickTmdbLoading, setQuickTmdbLoading] = useState(false);
  const [quickTmdbNotice, setQuickTmdbNotice] = useState<string | null>(null);

  const [quickPlaceResults, setQuickPlaceResults] = useState<PlaceSearchResult[]>([]);
  const [quickPlaceLoading, setQuickPlaceLoading] = useState(false);
  const [quickPlaceNotice, setQuickPlaceNotice] = useState<string | null>(null);

  useEffect(() => {
    setQuickTmdbResults([]);
    setQuickTmdbNotice(null);
    setQuickPlaceResults([]);
    setQuickPlaceNotice(null);
  }, [item.id]);

  async function handleQuickPlaceLookup() {
    const q = item.title.trim();
    if (q.length < 2) {
      setQuickPlaceNotice('Enter at least 2 characters in the title to search Maps.');
      return;
    }
    setQuickPlaceLoading(true);
    setQuickPlaceNotice(null);
    try {
      const params = new URLSearchParams({ q });
      if (
        nearCoords &&
        Number.isFinite(nearCoords.lat) &&
        Number.isFinite(nearCoords.lon)
      ) {
        params.set('lat', String(nearCoords.lat));
        params.set('lon', String(nearCoords.lon));
      }
      const res = await fetch(`/api/places/search?${params.toString()}`);
      const body = (await res.json().catch(() => null)) as {
        results?: PlaceSearchResult[];
        error?: string;
      } | null;
      if (!res.ok) {
        setQuickPlaceNotice(body?.error ?? 'Map search failed.');
        setQuickPlaceResults([]);
        return;
      }
      const found = body?.results ?? [];
      setQuickPlaceResults(found);
      if (found.length === 0) {
        setQuickPlaceNotice(
          'No map matches found — tap Edit to search another name or address.'
        );
      }
    } catch {
      setQuickPlaceNotice('Unable to reach map search right now.');
      setQuickPlaceResults([]);
    } finally {
      setQuickPlaceLoading(false);
    }
  }

  async function handleQuickTmdbLookup() {
    const q = item.title.trim();
    if (q.length < 2) {
      setQuickTmdbNotice('Enter at least 2 characters in the title to search TMDB.');
      return;
    }
    setQuickTmdbLoading(true);
    setQuickTmdbNotice(null);
    try {
      const res = await fetch(`/api/tmdb/search?q=${encodeURIComponent(q)}`);
      const body = (await res.json().catch(() => null)) as {
        results?: TmdbSearchResult[];
        error?: string;
      } | null;
      if (!res.ok) {
        setQuickTmdbNotice(body?.error ?? 'TMDB search failed.');
        setQuickTmdbResults([]);
        return;
      }
      const found = body?.results ?? [];
      setQuickTmdbResults(found);
      if (found.length === 0) {
        setQuickTmdbNotice('No TMDB matches found — tap Edit to search another title.');
      }
    } catch {
      setQuickTmdbNotice('Unable to reach TMDB right now.');
      setQuickTmdbResults([]);
    } finally {
      setQuickTmdbLoading(false);
    }
  }
  const personLabel = formatPersonTag(item.person_tag);
  const dateLabel = formatDueDateChip(item.due_date);
  const contextualDateLabel = getDateLabelForListType(list.type);
  const safeItemUrl = sanitizeExternalUrl(item.url);
  const memoryPhotos = normalizeMemoryPhotos(item.memory_photos);

  const watchMeta =
    list.type === 'watch' ? normalizeWatchMetadata(item.metadata) : null;
  const placeMeta =
    list.type === 'place' ? normalizePlaceMetadata(item.metadata) : null;
  const groceryMeta =
    list.type === 'grocery' ? normalizeGroceryMetadata(item.metadata) : null;
  const todoMeta =
    list.type === 'todo' ? normalizeTodoMetadata(item.metadata) : null;
  const bucketMeta =
    list.type === 'bucket' ? normalizeBucketMetadata(item.metadata) : null;

  const canAttachMemory = isCelebrationListType(list.type) && item.is_checked;

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <input
            type="checkbox"
            checked={item.is_checked}
            onChange={() => onToggleCheck(item)}
            aria-label={
              item.is_checked
                ? `Mark ${item.title} as not done`
                : `Mark ${item.title} as done`
            }
            className="mt-1 h-5 w-5 shrink-0 cursor-pointer rounded-md accent-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          />
          <div className="min-w-0">
            <h2
              className={`text-lg font-bold leading-snug tracking-tight ${
                item.is_checked ? 'text-ink-muted line-through' : 'text-ink'
              }`}
            >
              {item.title}
            </h2>
            <p className="text-xs text-ink-muted">{list.name}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close details"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-muted text-ink transition hover:bg-sage-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Primary Actions */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onEdit}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-sage-ink px-4 py-1.5 text-xs font-semibold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas"
        >
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          Edit
        </button>

        {canAttachMemory && onOpenMemory && (
          <button
            type="button"
            onClick={onOpenMemory}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border-subtle bg-blush-soft px-3.5 py-1.5 text-xs font-semibold text-ink transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {item.memory_note || memoryPhotos.length > 0
              ? 'Edit memory'
              : 'Add memory'}
          </button>
        )}

        {safeItemUrl && (
          <a
            href={safeItemUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border-subtle bg-canvas px-3.5 py-1.5 text-xs font-semibold text-ink transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            Open link
          </a>
        )}
      </div>

      {/* Universal Metadata Chips */}
      {(personLabel || dateLabel || (item.add_to_calendar && item.due_date)) && (
        <div className="flex flex-wrap gap-2">
          {personLabel && (
            <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2.5 py-1 text-xs font-semibold text-ink">
              <Tag className="h-3 w-3" aria-hidden="true" />
              {personLabel}
            </span>
          )}
          {dateLabel && (
            <span className="inline-flex items-center gap-1 rounded-full bg-sage-soft px-2.5 py-1 text-xs font-semibold text-sage-ink">
              {contextualDateLabel}: {dateLabel}
            </span>
          )}
          {item.add_to_calendar && item.due_date && (
            <span className="inline-flex items-center gap-1 rounded-full border border-sage/35 bg-canvas px-2.5 py-1 text-xs font-medium text-ink">
              <CalendarCheck2 className="h-3 w-3 text-sage-ink" aria-hidden="true" />
              On Calendar
            </span>
          )}
        </div>
      )}

      {/* Watch Metadata */}
      {watchMeta && (
        <div className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-canvas/70 p-3.5">
          <div className="flex gap-3">
            {watchMeta.posterUrl && (
              <img
                src={watchMeta.posterUrl}
                alt={`${item.title} poster`}
                className="h-28 w-20 shrink-0 rounded-xl border border-border-subtle object-cover"
              />
            )}
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                {watchMeta.mediaType && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2 py-0.5 font-semibold uppercase text-ink">
                    <Film className="h-3 w-3" aria-hidden="true" />
                    {watchMeta.mediaType === 'tv' ? 'TV' : 'Movie'}
                  </span>
                )}
                {watchMeta.year && <span>{watchMeta.year}</span>}
                {watchMeta.runtimeMinutes && (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    {watchMeta.runtimeMinutes}m
                  </span>
                )}
                {watchMeta.rating && (
                  <span className="inline-flex items-center gap-1">
                    <Star className="h-3 w-3" aria-hidden="true" />
                    {watchMeta.rating.toFixed(1)}
                  </span>
                )}
                {watchMeta.genre && <span>{watchMeta.genre}</span>}
              </div>

              {watchMeta.streamingProviders.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {watchMeta.streamingProviders.map((provider) => (
                    <span
                      key={provider}
                      className="rounded-full bg-sage-soft px-2.5 py-0.5 text-[11px] font-semibold text-sage-ink"
                    >
                      {provider}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {watchMeta.overview && (
            <p className="text-sm leading-relaxed text-ink">{watchMeta.overview}</p>
          )}

          {(watchMeta.imdbUrl || watchMeta.trailerUrl) && (
            <div className="flex flex-wrap gap-2">
              {watchMeta.imdbUrl && (
                <a
                  href={watchMeta.imdbUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  IMDb
                </a>
              )}
              {watchMeta.trailerUrl && (
                <a
                  href={watchMeta.trailerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Trailer
                </a>
              )}
            </div>
          )}

          {onQuickEnrichWatch && !watchMeta.tmdbId && !watchMeta.overview && (
            <div className="flex flex-col gap-2 border-t border-border-subtle/70 pt-2.5">
              <button
                type="button"
                disabled={quickTmdbLoading}
                onClick={() => void handleQuickTmdbLookup()}
                className="inline-flex w-fit items-center gap-1.5 rounded-full bg-sage-soft px-3 py-1.5 text-xs font-semibold text-sage-ink transition hover:opacity-90 disabled:opacity-60"
              >
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                {quickTmdbLoading ? 'Searching TMDB…' : 'Auto-fill from TMDB'}
              </button>
              {quickTmdbNotice && (
                <p role="status" className="text-[11px] text-ink-muted">
                  {quickTmdbNotice}
                </p>
              )}
              {quickTmdbResults.length > 0 && (
                <ul className="flex flex-col gap-1.5">
                  {quickTmdbResults.slice(0, 4).map((result) => (
                    <li key={`${result.mediaType}-${result.tmdbId}`}>
                      <button
                        type="button"
                        onClick={() => {
                          void onQuickEnrichWatch(item, result);
                          setQuickTmdbResults([]);
                          setQuickTmdbNotice(null);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl border border-border-subtle bg-surface p-2 text-left transition hover:bg-sage-soft/50"
                      >
                        {result.posterUrl ? (
                          <img
                            src={result.posterUrl}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            className="h-11 w-7 shrink-0 rounded object-cover"
                          />
                        ) : (
                          <span className="flex h-11 w-7 shrink-0 items-center justify-center rounded bg-surface-muted text-ink-muted">
                            <Film className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold text-ink">
                            {result.title}
                            {result.year ? ` (${result.year})` : ''}
                          </p>
                          <p className="truncate text-[10px] text-ink-muted">
                            {result.mediaType === 'tv' ? 'TV' : 'Movie'}
                            {result.rating ? ` · ★ ${result.rating.toFixed(1)}` : ''}
                            {result.runtimeMinutes ? ` · ${result.runtimeMinutes}m` : ''}
                          </p>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {/* Place Metadata */}
      {placeMeta &&
        (() => {
          const fallbackSearchQuery = placeMeta.address
            ? `${item.title} ${placeMeta.address}`
            : item.title;
          const fallbackLinks = buildMapSearchLinks(fallbackSearchQuery);
          const appleMapsUrl =
            placeMeta.appleMapsUrl ?? fallbackLinks.appleMapsUrl;
          const googleMapsUrl =
            placeMeta.googleMapsUrl ?? fallbackLinks.googleMapsUrl;
          const usingFallbackLinks =
            !placeMeta.appleMapsUrl && !placeMeta.googleMapsUrl;
          const canQuickLookupPlace =
            !placeMeta.address &&
            placeMeta.lat === null &&
            Boolean(onQuickEnrichPlace);

          return (
            <div className="flex flex-col gap-2.5 rounded-2xl border border-border-subtle bg-canvas/70 p-3.5">
              {onUpdatePlaceVisitStatus && (
                <div
                  role="group"
                  aria-label="Place visit status"
                  className="grid grid-cols-3 gap-1 rounded-full border border-border-subtle bg-surface p-0.5"
                >
                  {(
                    [
                      { value: 'idea', label: 'Idea' },
                      { value: 'planned', label: 'Planned' },
                      { value: 'visited', label: 'Visited' },
                    ] as const
                  ).map((step) => {
                    const effectiveStatus: PlaceVisitStatus = item.is_checked
                      ? 'visited'
                      : placeMeta.visitStatus;
                    const active = effectiveStatus === step.value;
                    return (
                      <button
                        key={step.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => void onUpdatePlaceVisitStatus(item, step.value)}
                        className={`min-h-9 rounded-full px-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                          active
                            ? 'bg-sage-ink text-white dark:bg-sage dark:text-canvas'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        {step.label}
                      </button>
                    );
                  })}
                </div>
              )}
              {(placeMeta.category ||
                placeMeta.priceTier ||
                placeMeta.neighborhood) && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                  {placeMeta.category && (
                    <span className="rounded-full bg-surface-muted px-2.5 py-0.5 font-semibold text-ink">
                      {placeMeta.category}
                    </span>
                  )}
                  {placeMeta.priceTier && (
                    <span className="rounded-full bg-blush-soft px-2 py-0.5 font-semibold text-ink">
                      {placeMeta.priceTier}
                    </span>
                  )}
                  {placeMeta.neighborhood && (
                    <span className="font-medium text-ink">
                      {placeMeta.neighborhood}
                    </span>
                  )}
                </div>
              )}
              {placeMeta.address && (
                <p className="flex items-start gap-1.5 text-sm text-ink">
                  <MapPin
                    className="mt-0.5 h-4 w-4 shrink-0 text-sage-ink"
                    aria-hidden="true"
                  />
                  <span>{placeMeta.address}</span>
                </p>
              )}
              {(appleMapsUrl || googleMapsUrl) && (
                <div className="flex flex-wrap gap-2">
                  {appleMapsUrl && (
                    <a
                      href={appleMapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                    >
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      {usingFallbackLinks ? 'Search Apple Maps' : 'Apple Maps'}
                    </a>
                  )}
                  {googleMapsUrl && (
                    <a
                      href={googleMapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                    >
                      <ExternalLink
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                      {usingFallbackLinks
                        ? 'Search Google Maps'
                        : 'Google Maps'}
                    </a>
                  )}
                </div>
              )}

              {canQuickLookupPlace && onQuickEnrichPlace && (
                <div className="flex flex-col gap-2 border-t border-border-subtle/70 pt-2.5">
                  <button
                    type="button"
                    disabled={quickPlaceLoading}
                    onClick={() => void handleQuickPlaceLookup()}
                    className="inline-flex w-fit items-center gap-1.5 rounded-full bg-sage-ink px-3 py-1.5 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-50 dark:bg-sage dark:text-canvas"
                  >
                    <Search className="h-3.5 w-3.5" aria-hidden="true" />
                    {quickPlaceLoading
                      ? 'Searching Maps…'
                      : 'Find on Maps'}
                  </button>
                  {quickPlaceNotice && (
                    <p role="status" className="text-[11px] text-ink-muted">
                      {quickPlaceNotice}
                    </p>
                  )}
                  {quickPlaceResults.length > 0 && (
                    <ul className="flex flex-col gap-1.5">
                      {quickPlaceResults.slice(0, 5).map((result) => (
                        <li key={result.id}>
                          <button
                            type="button"
                            onClick={async () => {
                              await onQuickEnrichPlace(item, result);
                              setQuickPlaceResults([]);
                              setQuickPlaceNotice(null);
                            }}
                            className="flex w-full items-start gap-2 rounded-xl border border-border-subtle bg-surface p-2 text-left transition hover:bg-sage-soft/50"
                          >
                            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-sage-ink">
                              <MapPin
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="truncate text-xs font-bold text-ink">
                                  {result.name}
                                </p>
                                {result.category && (
                                  <span className="shrink-0 rounded-full bg-surface-muted px-1.5 py-0.5 text-[10px] font-semibold text-ink-muted">
                                    {result.category}
                                  </span>
                                )}
                              </div>
                              <p className="truncate text-[11px] text-ink-muted">
                                {[result.address ?? result.displayName, result.neighborhood]
                                  .filter(
                                    (part, idx, arr): part is string =>
                                      Boolean(part) &&
                                      (idx === 0 ||
                                        !String(arr[0])
                                          .toLowerCase()
                                          .includes(String(part).toLowerCase()))
                                  )
                                  .join(' · ')}
                              </p>
                            </div>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          );
        })()}

      {/* Grocery Metadata & Store Compare */}
      {groceryMeta && (
        <div className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-canvas/70 p-3.5 text-xs">
          {(groceryMeta.imageUrl ||
            groceryMeta.brand ||
            groceryMeta.packageSize ||
            groceryMeta.quantity ||
            groceryMeta.aisle ||
            groceryMeta.store ||
            groceryMeta.estimatedPrice) && (
            <div className="flex gap-3">
              {groceryMeta.imageUrl && (
                <img
                  src={groceryMeta.imageUrl}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="h-14 w-14 shrink-0 rounded-xl border border-border-subtle bg-white object-contain"
                />
              )}
              <dl className="grid min-w-0 flex-1 grid-cols-2 gap-2">
                {groceryMeta.brand && (
                  <div>
                    <dt className="text-ink-muted">Brand</dt>
                    <dd className="truncate font-semibold text-ink">{groceryMeta.brand}</dd>
                  </div>
                )}
                {groceryMeta.packageSize && (
                  <div>
                    <dt className="text-ink-muted">Size</dt>
                    <dd className="font-semibold text-ink">{groceryMeta.packageSize}</dd>
                  </div>
                )}
                {groceryMeta.quantity && (
                  <div>
                    <dt className="text-ink-muted">Quantity</dt>
                    <dd className="font-semibold text-ink">{groceryMeta.quantity}</dd>
                  </div>
                )}
                {groceryMeta.aisle && (
                  <div>
                    <dt className="text-ink-muted">Aisle</dt>
                    <dd className="font-semibold text-ink">{groceryMeta.aisle}</dd>
                  </div>
                )}
                {groceryMeta.store && (
                  <div>
                    <dt className="text-ink-muted">Store</dt>
                    <dd className="font-semibold text-ink">{groceryMeta.store}</dd>
                  </div>
                )}
                {groceryMeta.estimatedPrice && (
                  <div>
                    <dt className="text-ink-muted">Est. Price</dt>
                    <dd className="font-semibold text-ink">
                      {groceryMeta.estimatedPrice}
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          )}

          {groceryMeta.productTags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {groceryMeta.productTags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-semibold text-ink"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            <a
              href={buildInstacartSearchUrl(item.title)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-surface-muted"
            >
              Instacart
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
            <a
              href={buildUberEatsSearchUrl(item.title)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-surface-muted"
            >
              Uber Eats
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
            <a
              href={buildTraderJoesSearchUrl(item.title)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-surface-muted"
            >
              Trader Joe&apos;s
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
            <Link
              href="/tools/grocery-compare"
              className="inline-flex items-center gap-1 rounded-full bg-sage-soft px-2.5 py-1 text-[11px] font-semibold text-sage-ink hover:opacity-90"
            >
              <Store className="h-3 w-3" aria-hidden="true" />
              Price Compare
            </Link>
          </div>
        </div>
      )}

      {/* Todo Metadata */}
      {todoMeta &&
        (todoMeta.priority ||
          todoMeta.estimatedMinutes ||
          todoMeta.location ||
          todoMeta.subtaskNote) && (
          <div className="flex flex-col gap-2 rounded-2xl border border-border-subtle bg-canvas/70 p-3.5 text-xs">
            <div className="flex flex-wrap gap-2">
              {todoMeta.priority && (
                <span className="rounded-full bg-blush-soft px-2.5 py-0.5 font-semibold capitalize text-ink">
                  {todoMeta.priority} priority
                </span>
              )}
              {todoMeta.estimatedMinutes && (
                <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2.5 py-0.5 font-semibold text-ink">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  {todoMeta.estimatedMinutes} min
                </span>
              )}
            </div>
            {todoMeta.location && (
              <p className="flex items-center gap-1.5 text-sm text-ink">
                <MapPin className="h-3.5 w-3.5 text-sage-ink" aria-hidden="true" />
                {todoMeta.location}
              </p>
            )}
            {todoMeta.subtaskNote && (
              <p className="whitespace-pre-wrap text-sm text-ink">
                {todoMeta.subtaskNote}
              </p>
            )}
          </div>
        )}

      {/* Bucket Metadata */}
      {bucketMeta &&
        (bucketMeta.season ||
          bucketMeta.location ||
          bucketMeta.estimatedCost ||
          bucketMeta.targetYear) && (
          <dl className="grid grid-cols-2 gap-2 rounded-2xl border border-border-subtle bg-canvas/70 p-3.5 text-xs">
            {bucketMeta.season && (
              <div>
                <dt className="text-ink-muted">Season</dt>
                <dd className="font-semibold text-ink">{bucketMeta.season}</dd>
              </div>
            )}
            {bucketMeta.targetYear && (
              <div>
                <dt className="text-ink-muted">Target Year</dt>
                <dd className="font-semibold text-ink">{bucketMeta.targetYear}</dd>
              </div>
            )}
            {bucketMeta.location && (
              <div>
                <dt className="text-ink-muted">Location</dt>
                <dd className="font-semibold text-ink">{bucketMeta.location}</dd>
              </div>
            )}
            {bucketMeta.estimatedCost && (
              <div>
                <dt className="text-ink-muted">Est. Cost</dt>
                <dd className="font-semibold text-ink">
                  {bucketMeta.estimatedCost}
                </dd>
              </div>
            )}
          </dl>
        )}

      {/* Notes */}
      {item.notes && (
        <div>
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">
            Notes
          </h3>
          <p className="whitespace-pre-wrap rounded-2xl border border-border-subtle bg-canvas/60 px-3.5 py-2.5 text-sm leading-relaxed text-ink">
            {item.notes}
          </p>
        </div>
      )}

      {/* Memory Section */}
      {(item.memory_note || memoryPhotos.length > 0) && (
        <div className="rounded-2xl border border-blush/40 bg-blush-soft/45 p-3.5">
          <h3 className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Memory
          </h3>
          {item.memory_note && (
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink">
              {item.memory_note}
            </p>
          )}
          <MemoryPhotoGallery photos={memoryPhotos} />
        </div>
      )}
    </div>
  );
}

export function ItemDetailPanel(props: ItemDetailContentProps) {
  return (
    <aside
      aria-label={`${props.item.title} details`}
      className="vine-box sticky top-[calc(4.5rem+env(safe-area-inset-top))] max-h-[calc(100dvh-6rem)] overflow-y-auto rounded-3xl bg-surface p-4 shadow-xs sm:p-5"
    >
      <ItemDetailContent {...props} />
    </aside>
  );
}
