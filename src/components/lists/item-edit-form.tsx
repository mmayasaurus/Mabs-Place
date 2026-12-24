'use client';

import { useRef, useState, type FormEvent } from 'react';
import {
  CalendarPlus,
  Film,
  MapPin,
  Search,
  Trash2,
  WifiOff,
  X,
} from '@/components/icons';
import {
  getDateLabelForListType,
  normalizeBucketMetadata,
  normalizeGroceryMetadata,
  normalizePlaceMetadata,
  normalizeTodoMetadata,
  normalizeWatchMetadata,
  sanitizeExternalUrl,
  type GroceryProductResult,
  type PlaceSearchResult,
  type PlaceVisitStatus,
  type TmdbSearchResult,
} from '@/lib/lists/schemas';
import { GROCERY_TAG_PRESETS } from '@/lib/tools/grocery-compare';
import { useDialogA11y } from '@/hooks/use-dialog-a11y';
import type { ListItemRow, ListRow, PersonTag } from '@/lib/types/domain';

export interface ItemEditFormValues {
  title: string;
  notes: string | null;
  url: string | null;
  person_tag: PersonTag | null;
  due_date: string | null;
  add_to_calendar: boolean;
  metadata: Record<string, unknown>;
}

export interface ItemEditFormProps {
  list: ListRow;
  item: ListItemRow;
  onSave: (values: ItemEditFormValues) => Promise<void> | void;
  onDelete: (item: ListItemRow) => Promise<void> | void;
  onToggleCheck: (item: ListItemRow) => Promise<void> | void;
  onClose: () => void;
  nearCoords?: { lat: number; lon: number } | null;
}

const PERSON_TAG_OPTIONS: Array<{ value: PersonTag | null; label: string }> = [
  { value: null, label: 'Unassigned' },
  { value: 'maya', label: 'Maya' },
  { value: 'sheridan', label: 'Sheridan' },
  { value: 'both', label: 'Both' },
];

const IMDB_TITLE_URL_ID_REGEX = /\/title\/(tt\d{5,12})(?:\/|$|\?|#)/i;

export function ItemEditForm({
  list,
  item,
  onSave,
  onDelete,
  onToggleCheck,
  onClose,
  nearCoords,
}: ItemEditFormProps) {
  const [title, setTitle] = useState(item.title);
  const [notes, setNotes] = useState(item.notes ?? '');
  const [url, setUrl] = useState(item.url ?? '');
  const [personTag, setPersonTag] = useState<PersonTag | null>(item.person_tag);
  const [dueDate, setDueDate] = useState(item.due_date ?? '');
  const [addToCalendar, setAddToCalendar] = useState(item.add_to_calendar);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Watch metadata state
  const initialWatch = normalizeWatchMetadata(item.metadata);
  const [watchMediaType, setWatchMediaType] = useState<'movie' | 'tv' | null>(
    initialWatch.mediaType
  );
  const [watchTmdbId, setWatchTmdbId] = useState<number | null>(
    initialWatch.tmdbId
  );
  const [watchYear, setWatchYear] = useState(initialWatch.year ?? '');
  const [watchOverview, setWatchOverview] = useState(initialWatch.overview ?? '');
  const [watchRuntime, setWatchRuntime] = useState(
    initialWatch.runtimeMinutes ? String(initialWatch.runtimeMinutes) : ''
  );
  const [watchPosterUrl, setWatchPosterUrl] = useState(
    initialWatch.posterUrl ?? ''
  );
  const [watchTrailerUrl, setWatchTrailerUrl] = useState(
    initialWatch.trailerUrl ?? ''
  );
  const [watchImdbId, setWatchImdbId] = useState(initialWatch.imdbId ?? '');
  const [watchImdbUrl, setWatchImdbUrl] = useState(initialWatch.imdbUrl ?? '');
  const [watchProviders, setWatchProviders] = useState(
    initialWatch.streamingProviders.join(', ')
  );
  const [watchRating, setWatchRating] = useState<number | null>(
    initialWatch.rating
  );
  const [watchGenre, setWatchGenre] = useState(initialWatch.genre ?? '');
  const [tmdbQuery, setTmdbQuery] = useState(item.title);
  const [tmdbResults, setTmdbResults] = useState<TmdbSearchResult[]>([]);
  const [tmdbSearching, setTmdbSearching] = useState(false);
  const [tmdbNotice, setTmdbNotice] = useState<string | null>(null);

  // Place metadata state
  const initialPlace = normalizePlaceMetadata(item.metadata);
  const [placeAddress, setPlaceAddress] = useState(initialPlace.address ?? '');
  const [placeNeighborhood, setPlaceNeighborhood] = useState(
    initialPlace.neighborhood ?? ''
  );
  const [placeLat, setPlaceLat] = useState<number | null>(initialPlace.lat);
  const [placeLon, setPlaceLon] = useState<number | null>(initialPlace.lon);
  const [placeAppleMapsUrl, setPlaceAppleMapsUrl] = useState(
    initialPlace.appleMapsUrl ?? ''
  );
  const [placeGoogleMapsUrl, setPlaceGoogleMapsUrl] = useState(
    initialPlace.googleMapsUrl ?? ''
  );
  const [placePriceTier, setPlacePriceTier] = useState<
    '$' | '$$' | '$$$' | '$$$$' | ''
  >(initialPlace.priceTier ?? '');
  const [placeCategory, setPlaceCategory] = useState(
    initialPlace.category ?? ''
  );
  const [placeVisitStatus, setPlaceVisitStatus] = useState<PlaceVisitStatus>(
    initialPlace.visitStatus
  );
  const [placeQuery, setPlaceQuery] = useState(item.title);
  const [placeResults, setPlaceResults] = useState<PlaceSearchResult[]>([]);
  const [placeSearching, setPlaceSearching] = useState(false);
  const [placeNotice, setPlaceNotice] = useState<string | null>(null);

  // Grocery metadata state
  const initialGrocery = normalizeGroceryMetadata(item.metadata);
  const [groceryQuantity, setGroceryQuantity] = useState(
    initialGrocery.quantity ?? ''
  );
  const [groceryAisle, setGroceryAisle] = useState(initialGrocery.aisle ?? '');
  const [groceryStore, setGroceryStore] = useState(initialGrocery.store ?? '');
  const [groceryPrice, setGroceryPrice] = useState(
    initialGrocery.estimatedPrice ?? ''
  );
  const [groceryBrand, setGroceryBrand] = useState(initialGrocery.brand ?? '');
  const [groceryBarcode, setGroceryBarcode] = useState(
    initialGrocery.barcode ?? ''
  );
  const [groceryPackageSize, setGroceryPackageSize] = useState(
    initialGrocery.packageSize ?? ''
  );
  const [groceryImageUrl, setGroceryImageUrl] = useState(
    initialGrocery.imageUrl ?? ''
  );
  const [groceryTags, setGroceryTags] = useState<string[]>(
    initialGrocery.productTags
  );
  const [groceryCustomTag, setGroceryCustomTag] = useState('');
  const [groceryLookupQuery, setGroceryLookupQuery] = useState(item.title);
  const [groceryResults, setGroceryResults] = useState<GroceryProductResult[]>([]);
  const [grocerySearching, setGrocerySearching] = useState(false);
  const [groceryNotice, setGroceryNotice] = useState<string | null>(null);

  // Todo metadata state
  const initialTodo = normalizeTodoMetadata(item.metadata);
  const [todoPriority, setTodoPriority] = useState<
    'low' | 'medium' | 'high' | ''
  >(initialTodo.priority ?? '');
  const [todoMinutes, setTodoMinutes] = useState(
    initialTodo.estimatedMinutes ? String(initialTodo.estimatedMinutes) : ''
  );
  const [todoLocation, setTodoLocation] = useState(initialTodo.location ?? '');
  const [todoSubtaskNote, setTodoSubtaskNote] = useState(
    initialTodo.subtaskNote ?? ''
  );

  // Bucket metadata state
  const initialBucket = normalizeBucketMetadata(item.metadata);
  const [bucketSeason, setBucketSeason] = useState(initialBucket.season ?? '');
  const [bucketLocation, setBucketLocation] = useState(
    initialBucket.location ?? ''
  );
  const [bucketCost, setBucketCost] = useState(
    initialBucket.estimatedCost ?? ''
  );
  const [bucketYear, setBucketYear] = useState(
    initialBucket.targetYear ? String(initialBucket.targetYear) : ''
  );

  const dateLabel = getDateLabelForListType(list.type);
  const dialogRef = useRef<HTMLDivElement>(null);

  useDialogA11y({ open: true, onClose, containerRef: dialogRef });

  async function handleTmdbSearch() {
    const q = tmdbQuery.trim();
    if (q.length < 2) {
      setTmdbNotice('Enter at least 2 characters to search TMDB.');
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setTmdbResults([]);
      setTmdbNotice('Waiting for connection — TMDB lookup needs internet.');
      return;
    }

    setTmdbSearching(true);
    setTmdbNotice(null);
    try {
      const res = await fetch(`/api/tmdb/search?q=${encodeURIComponent(q)}`);
      const body = (await res.json().catch(() => null)) as {
        results?: TmdbSearchResult[];
        error?: string;
        code?: string;
        offline?: boolean;
      } | null;

      if (!res.ok) {
        if (body?.code === 'NOT_CONFIGURED') {
          setTmdbNotice(
            'TMDB is not configured yet — you can still enter details manually.'
          );
        } else if (body?.offline) {
          setTmdbNotice('Waiting for connection — unable to reach TMDB right now.');
        } else {
          setTmdbNotice(body?.error ?? 'TMDB search failed. Try again shortly.');
        }
        setTmdbResults([]);
        return;
      }

      const found = body?.results ?? [];
      setTmdbResults(found);
      if (found.length === 0) {
        setTmdbNotice('No TMDB matches found for that title.');
      }
    } catch {
      setTmdbResults([]);
      setTmdbNotice('Waiting for connection — unable to reach TMDB right now.');
    } finally {
      setTmdbSearching(false);
    }
  }

  function applyTmdbResult(result: TmdbSearchResult) {
    setTitle(result.title);
    setWatchMediaType(result.mediaType);
    setWatchTmdbId(result.tmdbId);
    setWatchYear(result.year ?? '');
    setWatchOverview(result.overview ?? '');
    setWatchRuntime(
      result.runtimeMinutes ? String(result.runtimeMinutes) : ''
    );
    setWatchPosterUrl(result.posterUrl ?? '');
    setWatchTrailerUrl(result.trailerUrl ?? '');
    setWatchImdbId(result.imdbId ?? '');
    setWatchImdbUrl(result.imdbUrl ?? '');
    setWatchProviders(result.streamingProviders.join(', '));
    setWatchRating(result.rating);
    setWatchGenre(result.genre ?? '');
    if (!url.trim() && result.imdbUrl) {
      setUrl(result.imdbUrl);
    }
    setTmdbResults([]);
    setTmdbNotice(`Filled details from TMDB for "${result.title}".`);
  }

  async function handlePlaceSearch() {
    const q = placeQuery.trim();
    if (q.length < 2) {
      setPlaceNotice('Enter at least 2 characters to search places.');
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setPlaceResults([]);
      setPlaceNotice('Waiting for connection — place lookup needs internet.');
      return;
    }

    setPlaceSearching(true);
    setPlaceNotice(null);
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
        offline?: boolean;
      } | null;

      if (!res.ok) {
        if (body?.offline) {
          setPlaceNotice(
            'Waiting for connection — unable to reach map search right now.'
          );
        } else {
          setPlaceNotice(body?.error ?? 'Place search failed. Try again shortly.');
        }
        setPlaceResults([]);
        return;
      }

      const found = body?.results ?? [];
      setPlaceResults(found);
      if (found.length === 0) {
        setPlaceNotice('No matching places found.');
      }
    } catch {
      setPlaceResults([]);
      setPlaceNotice(
        'Waiting for connection — unable to reach map search right now.'
      );
    } finally {
      setPlaceSearching(false);
    }
  }

  function applyPlaceResult(result: PlaceSearchResult) {
    setTitle(result.name);
    setPlaceAddress(result.address ?? result.displayName);
    setPlaceNeighborhood(result.neighborhood ?? '');
    setPlaceLat(result.lat);
    setPlaceLon(result.lon);
    setPlaceAppleMapsUrl(result.appleMapsUrl ?? '');
    setPlaceGoogleMapsUrl(result.googleMapsUrl ?? '');
    setPlaceCategory(result.category ?? '');
    if (!url.trim() && (result.website || result.googleMapsUrl)) {
      setUrl(result.website ?? result.googleMapsUrl ?? '');
    }
    setPlaceResults([]);
    setPlaceNotice(`Filled location for "${result.name}".`);
  }

  async function handleGrocerySearch() {
    const q = groceryLookupQuery.trim();
    if (q.length < 2) {
      setGroceryNotice('Enter at least 2 characters to search foods.');
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setGroceryNotice('Food lookup needs internet.');
      return;
    }
    setGrocerySearching(true);
    setGroceryNotice(null);
    try {
      const res = await fetch(`/api/grocery/search?q=${encodeURIComponent(q)}`);
      const body = (await res.json().catch(() => null)) as {
        results?: GroceryProductResult[];
        error?: string;
      } | null;
      if (!res.ok) {
        setGroceryNotice(body?.error ?? 'Food lookup failed.');
        setGroceryResults([]);
        return;
      }
      const found = body?.results ?? [];
      setGroceryResults(found);
      if (found.length === 0) {
        setGroceryNotice('No matching products found.');
      }
    } catch {
      setGroceryNotice('Unable to reach food lookup right now.');
      setGroceryResults([]);
    } finally {
      setGrocerySearching(false);
    }
  }

  function applyGroceryResult(product: GroceryProductResult) {
    setTitle(product.brand ? `${product.brand} ${product.name}` : product.name);
    setGroceryBrand(product.brand ?? '');
    setGroceryBarcode(product.code);
    setGroceryPackageSize(product.packageSize ?? '');
    if (product.aisle) setGroceryAisle(product.aisle);
    setGroceryImageUrl(product.imageUrl ?? '');
    if (product.tags.length > 0) {
      setGroceryTags((prev) =>
        Array.from(new Set([...prev, ...product.tags]))
      );
    }
    setGroceryResults([]);
    setGroceryNotice(`Tagged "${product.name}".`);
  }

  function toggleGroceryTag(tag: string) {
    setGroceryTags((prev) =>
      prev.some((t) => t.toLowerCase() === tag.toLowerCase())
        ? prev.filter((t) => t.toLowerCase() !== tag.toLowerCase())
        : [...prev, tag]
    );
  }

  function buildMetadata(): Record<string, unknown> {
    switch (list.type) {
      case 'watch':
        return {
          ...normalizeWatchMetadata({
            mediaType: watchMediaType,
            tmdbId: watchTmdbId,
            year: watchYear,
            overview: watchOverview,
            runtimeMinutes: watchRuntime,
            posterUrl: watchPosterUrl,
            trailerUrl: watchTrailerUrl,
            imdbId: watchImdbUrl.trim() ? watchImdbId || null : null,
            imdbUrl: watchImdbUrl.trim() || null,
            streamingProviders: watchProviders
              .split(',')
              .map((entry) => entry.trim())
              .filter(Boolean),
            rating: watchRating,
            genre: watchGenre,
          }),
        };
      case 'place':
        return {
          ...normalizePlaceMetadata({
            name: title,
            address: placeAddress,
            neighborhood: placeNeighborhood,
            lat: placeLat,
            lon: placeLon,
            appleMapsUrl: placeAppleMapsUrl,
            googleMapsUrl: placeGoogleMapsUrl,
            priceTier: placePriceTier || null,
            category: placeCategory,
            visitStatus: placeVisitStatus,
          }),
        };
      case 'grocery':
        return {
          ...normalizeGroceryMetadata({
            quantity: groceryQuantity,
            aisle: groceryAisle,
            store: groceryStore,
            estimatedPrice: groceryPrice,
            brand: groceryBrand,
            barcode: groceryBarcode,
            packageSize: groceryPackageSize,
            imageUrl: groceryImageUrl,
            productTags: groceryTags,
          }),
        };
      case 'todo':
        return {
          ...normalizeTodoMetadata({
            priority: todoPriority || null,
            estimatedMinutes: todoMinutes,
            location: todoLocation,
            subtaskNote: todoSubtaskNote,
          }),
        };
      case 'bucket':
        return {
          ...normalizeBucketMetadata({
            season: bucketSeason,
            location: bucketLocation,
            estimatedCost: bucketCost,
            targetYear: bucketYear,
            completedDate: initialBucket.completedDate,
          }),
        };
      default:
        return { ...item.metadata };
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setFormError('Title is required.');
      return;
    }

    const trimmedUrl = url.trim();
    let safeUrl: string | null = null;
    if (trimmedUrl) {
      safeUrl = sanitizeExternalUrl(trimmedUrl);
      if (!safeUrl) {
        setFormError('Link URL must start with http:// or https://.');
        return;
      }
    }

    if (list.type === 'watch') {
      if (watchTrailerUrl.trim() && !sanitizeExternalUrl(watchTrailerUrl.trim())) {
        setFormError('Trailer URL must start with http:// or https://.');
        return;
      }
      if (watchImdbUrl.trim() && !sanitizeExternalUrl(watchImdbUrl.trim())) {
        setFormError('IMDb URL must start with http:// or https://.');
        return;
      }
    }

    setFormError(null);
    setIsSaving(true);
    try {
      await onSave({
        title: cleanTitle,
        notes: notes.trim() || null,
        url: safeUrl,
        person_tag: personTag,
        due_date: dueDate.trim() || null,
        add_to_calendar: addToCalendar,
        metadata: buildMetadata(),
      });
      onClose();
    } catch (error) {
      setFormError(
        error instanceof Error && error.message
          ? error.message
          : "Couldn't save changes right now. Please try again."
      );
    } finally {
      setIsSaving(false);
    }
  }

  const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 md:backdrop-blur-[2px] sm:items-center sm:justify-end"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-item-dialog-title"
        className="flex max-h-[92dvh] w-full flex-col rounded-t-3xl border border-border-subtle bg-surface shadow-xl sm:h-full sm:max-h-dvh sm:max-w-lg sm:rounded-t-none sm:rounded-l-3xl"
      >
        <div className="flex items-center justify-between border-b border-border-subtle px-5 py-4">
          <div>
            <h2
              id="edit-item-dialog-title"
              className="text-base font-bold text-ink"
            >
              Edit item
            </h2>
            <p className="text-xs text-ink-muted">{list.name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit form"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-surface-muted text-ink transition hover:bg-sage-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form
          onSubmit={(event) => void handleSubmit(event)}
          className="flex flex-1 flex-col overflow-hidden"
        >
          <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
            {formError && (
              <div
                role="alert"
                className="rounded-2xl border border-blush/50 bg-blush-soft px-3.5 py-2 text-xs font-medium text-ink"
              >
                {formError}
              </div>
            )}

            {/* Title */}
            <div>
              <label
                htmlFor="item-edit-title"
                className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-muted"
              >
                Title
              </label>
              <input
                id="item-edit-title"
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                required
                className="w-full rounded-2xl border border-border-control bg-canvas px-3.5 py-2.5 text-sm font-medium text-ink focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
              />
            </div>

            {/* Universal Person Tag */}
            <fieldset>
              <legend className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Tagged for
              </legend>
              <div className="grid grid-cols-4 gap-1.5">
                {PERSON_TAG_OPTIONS.map((option) => {
                  const active = personTag === option.value;
                  return (
                    <button
                      key={option.label}
                      type="button"
                      onClick={() => setPersonTag(option.value)}
                      aria-pressed={active}
                      className={`min-h-9 rounded-full border px-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                        active
                          ? 'border-sage bg-sage-soft text-sage-ink'
                          : 'border-border-subtle bg-canvas text-ink-muted hover:text-ink'
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* Universal Contextual Date + Also Add to Calendar */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="item-edit-due-date"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-muted"
                >
                  {dateLabel}
                </label>
                <input
                  id="item-edit-due-date"
                  type="date"
                  value={dueDate}
                  onChange={(event) => setDueDate(event.target.value)}
                  className="w-full rounded-2xl border border-border-control bg-canvas px-3.5 py-2 text-sm text-ink focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 self-end rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-xs font-semibold text-ink transition hover:bg-surface-muted">
                <input
                  type="checkbox"
                  checked={addToCalendar}
                  onChange={(event) => setAddToCalendar(event.target.checked)}
                  className="h-4 w-4 rounded accent-sage"
                />
                <CalendarPlus className="h-4 w-4 text-sage-ink" aria-hidden="true" />
                <span>Also add to Calendar</span>
              </label>
            </div>
            {addToCalendar && !dueDate && (
              <p className="text-[11px] text-ink-muted">
                Pick a date above so this item appears on your shared Calendar.
              </p>
            )}
            {addToCalendar && dueDate && isOfflineNow && (
              <p className="flex items-center gap-1.5 text-[11px] text-ink-muted">
                <WifiOff className="h-3 w-3 shrink-0" aria-hidden="true" />
                Saved offline — open and re-save when connected to sync to Calendar.
              </p>
            )}

            {/* Watch Type Section (TMDB Auto-Fill) */}
            {list.type === 'watch' && (
              <section className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-canvas/70 p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-ink">
                  <Film className="h-4 w-4 text-sage-ink" aria-hidden="true" />
                  TMDB Auto-Fill
                </div>
                <div className="flex gap-2">
                  <input
                    type="search"
                    value={tmdbQuery}
                    onChange={(event) => setTmdbQuery(event.target.value)}
                    aria-label="Search TMDB"
                    placeholder="Movie or TV show title…"
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        void handleTmdbSearch();
                      }
                    }}
                    className="min-w-0 flex-1 rounded-full border border-border-subtle bg-surface px-3.5 py-2 text-xs text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
                  />
                  <button
                    type="button"
                    onClick={() => void handleTmdbSearch()}
                    disabled={tmdbSearching}
                    aria-label="Lookup TMDB"
                    className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-sage-ink px-3.5 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas"
                  >
                    <Search className="h-3.5 w-3.5" aria-hidden="true" />
                    {tmdbSearching ? 'Searching…' : 'Lookup'}
                  </button>
                </div>

                {tmdbNotice && (
                  <p role="status" className="text-xs text-ink-muted">
                    {tmdbNotice}
                  </p>
                )}

                {tmdbResults.length > 0 && (
                  <ul className="flex max-h-56 flex-col gap-1.5 overflow-y-auto">
                    {tmdbResults.map((result) => (
                      <li key={`${result.mediaType}-${result.tmdbId}`}>
                        <button
                          type="button"
                          onClick={() => applyTmdbResult(result)}
                          className="flex w-full items-center gap-2.5 rounded-xl border border-border-subtle bg-surface p-2 text-left transition hover:bg-sage-soft/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                        >
                          {result.posterUrl ? (
                            <img
                              src={result.posterUrl}
                              alt=""
                              className="h-12 w-8 shrink-0 rounded-md object-cover"
                            />
                          ) : (
                            <div className="flex h-12 w-8 shrink-0 items-center justify-center rounded-md bg-surface-muted text-ink-muted">
                              <Film className="h-3.5 w-3.5" aria-hidden="true" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-bold text-ink">
                              {result.title}
                              {result.year ? ` (${result.year})` : ''}
                            </p>
                            <p className="truncate text-[11px] text-ink-muted">
                              {result.mediaType === 'tv' ? 'TV' : 'Movie'}
                              {result.runtimeMinutes
                                ? ` · ${result.runtimeMinutes}m`
                                : ''}
                              {result.streamingProviders.length > 0
                                ? ` · ${result.streamingProviders.slice(0, 2).join(', ')}`
                                : ''}
                            </p>
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="watch-providers"
                      className="mb-1 block text-[11px] font-semibold text-ink-muted"
                    >
                      Streaming (comma-separated)
                    </label>
                    <input
                      id="watch-providers"
                      type="text"
                      value={watchProviders}
                      onChange={(event) => setWatchProviders(event.target.value)}
                      placeholder="Max, Hulu, Criterion"
                      className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="watch-runtime"
                      className="mb-1 block text-[11px] font-semibold text-ink-muted"
                    >
                      Runtime (minutes)
                    </label>
                    <input
                      id="watch-runtime"
                      type="number"
                      min={1}
                      value={watchRuntime}
                      onChange={(event) => setWatchRuntime(event.target.value)}
                      className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="watch-overview"
                    className="mb-1 block text-[11px] font-semibold text-ink-muted"
                  >
                    Overview
                  </label>
                  <textarea
                    id="watch-overview"
                    rows={2}
                    value={watchOverview}
                    onChange={(event) => setWatchOverview(event.target.value)}
                    className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
                  />
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="watch-imdb"
                      className="mb-1 block text-[11px] font-semibold text-ink-muted"
                    >
                      IMDb URL
                    </label>
                    <input
                      id="watch-imdb"
                      type="url"
                      value={watchImdbUrl}
                      onChange={(event) => {
                        const nextUrl = event.target.value;
                        setWatchImdbUrl(nextUrl);
                        const match = IMDB_TITLE_URL_ID_REGEX.exec(
                          nextUrl.trim()
                        );
                        setWatchImdbId(match ? match[1] : '');
                      }}
                      placeholder="https://www.imdb.com/title/..."
                      className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="watch-trailer"
                      className="mb-1 block text-[11px] font-semibold text-ink-muted"
                    >
                      Trailer URL
                    </label>
                    <input
                      id="watch-trailer"
                      type="url"
                      value={watchTrailerUrl}
                      onChange={(event) => setWatchTrailerUrl(event.target.value)}
                      placeholder="https://www.youtube.com/watch?v=..."
                      className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
                    />
                  </div>
                </div>
              </section>
            )}

            {/* Place Type Section (Nominatim Auto-Fill) */}
            {list.type === 'place' && (
              <section className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-canvas/70 p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-ink">
                  <MapPin className="h-4 w-4 text-sage-ink" aria-hidden="true" />
                  Place Lookup (OpenStreetMap)
                </div>
                <div className="flex gap-2">
                  <input
                    type="search"
                    value={placeQuery}
                    onChange={(event) => setPlaceQuery(event.target.value)}
                    aria-label="Search places"
                    placeholder="Cafe, park, neighborhood…"
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        void handlePlaceSearch();
                      }
                    }}
                    className="min-w-0 flex-1 rounded-full border border-border-subtle bg-surface px-3.5 py-2 text-xs text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
                  />
                  <button
                    type="button"
                    onClick={() => void handlePlaceSearch()}
                    disabled={placeSearching}
                    aria-label="Lookup places"
                    className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-sage-ink px-3.5 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas"
                  >
                    <Search className="h-3.5 w-3.5" aria-hidden="true" />
                    {placeSearching ? 'Searching…' : 'Lookup'}
                  </button>
                </div>

                {placeNotice && (
                  <p role="status" className="text-xs text-ink-muted">
                    {placeNotice}
                  </p>
                )}

                {placeResults.length > 0 && (
                  <ul className="flex max-h-48 flex-col gap-1.5 overflow-y-auto">
                    {placeResults.map((result) => (
                      <li key={result.id}>
                        <button
                          type="button"
                          onClick={() => applyPlaceResult(result)}
                          className="flex w-full flex-col rounded-xl border border-border-subtle bg-surface px-3 py-2 text-left transition hover:bg-sage-soft/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                        >
                          <span className="flex items-center gap-1.5 truncate text-xs font-bold text-ink">
                            <span className="truncate">{result.name}</span>
                            {result.category && (
                              <span className="shrink-0 rounded-full bg-surface-muted px-1.5 py-0.5 text-[10px] font-semibold text-ink-muted">
                                {result.category}
                              </span>
                            )}
                          </span>
                          <span className="truncate text-[11px] text-ink-muted">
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
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                <div>
                  <label
                    htmlFor="place-address"
                    className="mb-1 block text-[11px] font-semibold text-ink-muted"
                  >
                    Address
                  </label>
                  <input
                    id="place-address"
                    type="text"
                    value={placeAddress}
                    onChange={(event) => {
                      setPlaceAddress(event.target.value);
                      setPlaceLat(null);
                      setPlaceLon(null);
                      setPlaceAppleMapsUrl('');
                      setPlaceGoogleMapsUrl('');
                    }}
                    className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
                  />
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="place-neighborhood"
                      className="mb-1 block text-[11px] font-semibold text-ink-muted"
                    >
                      Neighborhood
                    </label>
                    <input
                      id="place-neighborhood"
                      type="text"
                      value={placeNeighborhood}
                      onChange={(event) => setPlaceNeighborhood(event.target.value)}
                      className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="place-category"
                      className="mb-1 block text-[11px] font-semibold text-ink-muted"
                    >
                      Category
                    </label>
                    <input
                      id="place-category"
                      type="text"
                      value={placeCategory}
                      onChange={(event) => setPlaceCategory(event.target.value)}
                      placeholder="Bakery, Park…"
                      className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="place-price-tier"
                      className="mb-1 block text-[11px] font-semibold text-ink-muted"
                    >
                      Price
                    </label>
                    <select
                      id="place-price-tier"
                      value={placePriceTier}
                      onChange={(event) =>
                        setPlacePriceTier(
                          event.target.value as '$' | '$$' | '$$$' | '$$$$' | ''
                        )
                      }
                      className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
                    >
                      <option value="">Any</option>
                      <option value="$">$</option>
                      <option value="$$">$$</option>
                      <option value="$$$">$$$</option>
                      <option value="$$$$">$$$$</option>
                    </select>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <label
                      htmlFor="place-visit-status"
                      className="mb-1 block text-[11px] font-semibold text-ink-muted"
                    >
                      Status
                    </label>
                    <select
                      id="place-visit-status"
                      value={placeVisitStatus}
                      onChange={(event) =>
                        setPlaceVisitStatus(
                          event.target.value as PlaceVisitStatus
                        )
                      }
                      className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
                    >
                      <option value="idea">Idea</option>
                      <option value="planned">Planned</option>
                      <option value="visited">Visited</option>
                    </select>
                  </div>
                </div>
              </section>
            )}

            {/* Grocery Type Section */}
            {list.type === 'grocery' && (
              <section className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-canvas/70 p-3.5">
                <div className="flex gap-2">
                  <input
                    type="search"
                    value={groceryLookupQuery}
                    onChange={(e) => setGroceryLookupQuery(e.target.value)}
                    aria-label="Look up food product"
                    placeholder="Look up real food item & brand…"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleGrocerySearch();
                      }
                    }}
                    className="min-w-0 flex-1 rounded-full border border-border-subtle bg-surface px-3.5 py-2 text-xs text-ink"
                  />
                  <button
                    type="button"
                    disabled={grocerySearching}
                    onClick={() => void handleGrocerySearch()}
                    className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full bg-sage-ink px-3.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-sage dark:text-canvas"
                  >
                    <Search className="h-3.5 w-3.5" aria-hidden="true" />
                    {grocerySearching ? '…' : 'Lookup'}
                  </button>
                </div>

                {groceryNotice && (
                  <p role="status" className="text-xs text-ink-muted">
                    {groceryNotice}
                  </p>
                )}

                {groceryResults.length > 0 && (
                  <ul className="flex max-h-48 flex-col gap-1.5 overflow-y-auto">
                    {groceryResults.map((product) => (
                      <li key={product.code}>
                        <button
                          type="button"
                          onClick={() => applyGroceryResult(product)}
                          className="flex w-full items-center gap-2 rounded-xl border border-border-subtle bg-surface p-2 text-left text-xs hover:bg-sage-soft/50"
                        >
                          {product.imageUrl && (
                            <img
                              src={product.imageUrl}
                              alt=""
                              loading="lazy"
                              decoding="async"
                              className="h-9 w-9 shrink-0 rounded-lg bg-white object-contain"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-bold text-ink">
                              {product.brand ? `${product.brand} · ` : ''}
                              {product.name}
                            </p>
                            <p className="truncate text-[10px] text-ink-muted">
                              {[product.packageSize, product.aisle]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="grocery-brand"
                      className="mb-1 block text-[11px] font-semibold text-ink-muted"
                    >
                      Brand
                    </label>
                    <input
                      id="grocery-brand"
                      type="text"
                      value={groceryBrand}
                      onChange={(e) => setGroceryBrand(e.target.value)}
                      placeholder="Chobani"
                      className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="grocery-size"
                      className="mb-1 block text-[11px] font-semibold text-ink-muted"
                    >
                      Package Size
                    </label>
                    <input
                      id="grocery-size"
                      type="text"
                      value={groceryPackageSize}
                      onChange={(e) => setGroceryPackageSize(e.target.value)}
                      placeholder="32 oz"
                      className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="grocery-quantity"
                      className="mb-1 block text-[11px] font-semibold text-ink-muted"
                    >
                      Quantity
                    </label>
                    <input
                      id="grocery-quantity"
                      type="text"
                      value={groceryQuantity}
                      onChange={(event) => setGroceryQuantity(event.target.value)}
                      placeholder="2 cartons"
                      className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="grocery-aisle"
                      className="mb-1 block text-[11px] font-semibold text-ink-muted"
                    >
                      Aisle
                    </label>
                    <input
                      id="grocery-aisle"
                      type="text"
                      value={groceryAisle}
                      onChange={(event) => setGroceryAisle(event.target.value)}
                      placeholder="Dairy"
                      className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="grocery-store"
                      className="mb-1 block text-[11px] font-semibold text-ink-muted"
                    >
                      Store
                    </label>
                    <input
                      id="grocery-store"
                      type="text"
                      value={groceryStore}
                      onChange={(event) => setGroceryStore(event.target.value)}
                      placeholder="Trader Joe's"
                      className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="grocery-price"
                      className="mb-1 block text-[11px] font-semibold text-ink-muted"
                    >
                      Est. Price
                    </label>
                    <input
                      id="grocery-price"
                      type="text"
                      value={groceryPrice}
                      onChange={(event) => setGroceryPrice(event.target.value)}
                      placeholder="$6.50"
                      className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
                    />
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 text-[11px] font-semibold text-ink-muted">
                    Food Tags
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {GROCERY_TAG_PRESETS.map((preset) => {
                      const active = groceryTags.some(
                        (t) => t.toLowerCase() === preset.toLowerCase()
                      );
                      return (
                        <button
                          key={preset}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleGroceryTag(preset)}
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
                            active
                              ? 'bg-sage-soft text-sage-ink'
                              : 'bg-surface text-ink-muted hover:text-ink'
                          }`}
                        >
                          {preset}
                        </button>
                      );
                    })}
                    {groceryTags
                      .filter(
                        (t) =>
                          !GROCERY_TAG_PRESETS.some(
                            (p) => p.toLowerCase() === t.toLowerCase()
                          )
                      )
                      .map((custom) => (
                        <button
                          key={custom}
                          type="button"
                          onClick={() => toggleGroceryTag(custom)}
                          className="rounded-full bg-blush-soft px-2.5 py-0.5 text-[11px] font-semibold text-ink"
                        >
                          {custom} ×
                        </button>
                      ))}
                  </div>
                  <div className="mt-2 flex gap-1.5">
                    <input
                      type="text"
                      value={groceryCustomTag}
                      onChange={(e) => setGroceryCustomTag(e.target.value)}
                      aria-label="Add custom food tag"
                      placeholder="Add custom tag…"
                      className="min-w-0 flex-1 rounded-full border border-border-subtle bg-surface px-3 py-1 text-xs text-ink"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const clean = groceryCustomTag.trim();
                        if (!clean) return;
                        toggleGroceryTag(clean);
                        setGroceryCustomTag('');
                      }}
                      className="rounded-full border border-border-subtle bg-surface px-3 py-1 text-[11px] font-semibold text-ink"
                    >
                      Add
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* Todo Type Section */}
            {list.type === 'todo' && (
              <section className="flex flex-col gap-2.5 rounded-2xl border border-border-subtle bg-canvas/70 p-3.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="todo-priority"
                      className="mb-1 block text-[11px] font-semibold text-ink-muted"
                    >
                      Priority
                    </label>
                    <select
                      id="todo-priority"
                      value={todoPriority}
                      onChange={(event) =>
                        setTodoPriority(
                          event.target.value as 'low' | 'medium' | 'high' | ''
                        )
                      }
                      className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
                    >
                      <option value="">Normal</option>
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="todo-minutes"
                      className="mb-1 block text-[11px] font-semibold text-ink-muted"
                    >
                      Est. minutes
                    </label>
                    <input
                      id="todo-minutes"
                      type="number"
                      min={1}
                      value={todoMinutes}
                      onChange={(event) => setTodoMinutes(event.target.value)}
                      placeholder="30"
                      className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
                    />
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="todo-location"
                    className="mb-1 block text-[11px] font-semibold text-ink-muted"
                  >
                    Location
                  </label>
                  <input
                    id="todo-location"
                    type="text"
                    value={todoLocation}
                    onChange={(event) => setTodoLocation(event.target.value)}
                    placeholder="Kitchen, Post office…"
                    className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
                  />
                </div>
                <div>
                  <label
                    htmlFor="todo-subtask"
                    className="mb-1 block text-[11px] font-semibold text-ink-muted"
                  >
                    Subtasks / checklist note
                  </label>
                  <textarea
                    id="todo-subtask"
                    rows={2}
                    value={todoSubtaskNote}
                    onChange={(event) => setTodoSubtaskNote(event.target.value)}
                    className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
                  />
                </div>
              </section>
            )}

            {/* Bucket Type Section */}
            {list.type === 'bucket' && (
              <section className="grid grid-cols-2 gap-2.5 rounded-2xl border border-border-subtle bg-canvas/70 p-3.5">
                <div>
                  <label
                    htmlFor="bucket-season"
                    className="mb-1 block text-[11px] font-semibold text-ink-muted"
                  >
                    Best season
                  </label>
                  <input
                    id="bucket-season"
                    type="text"
                    value={bucketSeason}
                    onChange={(event) => setBucketSeason(event.target.value)}
                    placeholder="Winter, Autumn…"
                    className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
                  />
                </div>
                <div>
                  <label
                    htmlFor="bucket-year"
                    className="mb-1 block text-[11px] font-semibold text-ink-muted"
                  >
                    Target year
                  </label>
                  <input
                    id="bucket-year"
                    type="number"
                    min={2000}
                    max={2200}
                    value={bucketYear}
                    onChange={(event) => setBucketYear(event.target.value)}
                    placeholder="2027"
                    className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
                  />
                </div>
                <div>
                  <label
                    htmlFor="bucket-location"
                    className="mb-1 block text-[11px] font-semibold text-ink-muted"
                  >
                    Location
                  </label>
                  <input
                    id="bucket-location"
                    type="text"
                    value={bucketLocation}
                    onChange={(event) => setBucketLocation(event.target.value)}
                    placeholder="Iceland, Kyoto…"
                    className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
                  />
                </div>
                <div>
                  <label
                    htmlFor="bucket-cost"
                    className="mb-1 block text-[11px] font-semibold text-ink-muted"
                  >
                    Est. budget
                  </label>
                  <input
                    id="bucket-cost"
                    type="text"
                    value={bucketCost}
                    onChange={(event) => setBucketCost(event.target.value)}
                    placeholder="Save up"
                    className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
                  />
                </div>
              </section>
            )}

            {/* URL */}
            <div>
              <label
                htmlFor="item-edit-url"
                className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-muted"
              >
                Link URL
              </label>
              <input
                id="item-edit-url"
                type="url"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="https://…"
                className="w-full rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
              />
            </div>

            {/* Notes */}
            <div>
              <label
                htmlFor="item-edit-notes"
                className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-muted"
              >
                Notes
              </label>
              <textarea
                id="item-edit-notes"
                rows={3}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Add any extra context…"
                className="w-full rounded-2xl border border-border-control bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
              />
            </div>

            {/* Quick status / delete controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-3">
              <button
                type="button"
                onClick={() => {
                  void onToggleCheck(item);
                  onClose();
                }}
                className="inline-flex min-h-9 items-center rounded-full border border-border-subtle bg-canvas px-3.5 text-xs font-semibold text-ink transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
              >
                {item.is_checked ? 'Mark not done' : 'Mark done'}
              </button>

              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-ink-muted transition hover:bg-blush-soft hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Delete
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-ink-muted">Remove item?</span>
                  <button
                    type="button"
                    onClick={() => {
                      void onDelete(item);
                      onClose();
                    }}
                    className="inline-flex min-h-8 items-center rounded-full bg-blush-soft px-3 text-xs font-bold text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                  >
                    Confirm delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="inline-flex min-h-8 items-center rounded-full px-2 text-xs text-ink-muted hover:text-ink"
                  >
                    Keep
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="flex gap-2 border-t border-border-subtle px-5 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full border border-border-subtle bg-canvas px-4 text-sm font-semibold text-ink transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full bg-sage-ink px-4 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas"
            >
              {isSaving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
