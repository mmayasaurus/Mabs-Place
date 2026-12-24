import type { ListType, PersonTag } from '@/lib/types/domain';

export const LIST_TYPES: readonly ListType[] = [
  'basic',
  'grocery',
  'watch',
  'todo',
  'place',
  'bucket',
] as const;

export interface ListTypeTemplate {
  type: ListType;
  label: string;
  description: string;
  defaultIcon: string;
  defaultColor: 'sage' | 'blush' | 'olive';
  dateLabel: string;
}

export const LIST_TYPE_TEMPLATES: Record<ListType, ListTypeTemplate> = {
  basic: {
    type: 'basic',
    label: 'Basic List',
    description: 'Simple shared checklist for anything',
    defaultIcon: 'list',
    defaultColor: 'sage',
    dateLabel: 'Due date',
  },
  grocery: {
    type: 'grocery',
    label: 'Groceries',
    description: 'Track quantity, aisle, and store',
    defaultIcon: 'shopping-basket',
    defaultColor: 'olive',
    dateLabel: 'Needed by',
  },
  watch: {
    type: 'watch',
    label: 'Things to Watch',
    description: 'Movies & shows with TMDB auto-fill',
    defaultIcon: 'film',
    defaultColor: 'sage',
    dateLabel: 'Watch by',
  },
  todo: {
    type: 'todo',
    label: 'Things to Do',
    description: 'Tasks with priority & Calendar sync',
    defaultIcon: 'check-square',
    defaultColor: 'sage',
    dateLabel: 'Do by',
  },
  place: {
    type: 'place',
    label: 'Places to Go',
    description: 'Spots with map links & visit memories',
    defaultIcon: 'map-pin',
    defaultColor: 'blush',
    dateLabel: 'Visit by',
  },
  bucket: {
    type: 'bucket',
    label: 'Bucket List',
    description: 'Goals with photos & notes',
    defaultIcon: 'sparkles',
    defaultColor: 'blush',
    dateLabel: 'Target date',
  },
};

export interface BasicMetadata {
  category?: string | null;
}

export interface GroceryMetadata {
  quantity: string | null;
  aisle: string | null;
  store: string | null;
  estimatedPrice: string | null;
  brand: string | null;
  barcode: string | null;
  packageSize: string | null;
  imageUrl: string | null;
  productTags: string[];
}

export interface GroceryProductResult {
  code: string;
  name: string;
  brand: string | null;
  packageSize: string | null;
  aisle: string | null;
  imageUrl: string | null;
  tags: string[];
}

export interface WatchMetadata {
  mediaType: 'movie' | 'tv' | null;
  tmdbId: number | null;
  year: string | null;
  overview: string | null;
  runtimeMinutes: number | null;
  posterUrl: string | null;
  trailerUrl: string | null;
  imdbId: string | null;
  imdbUrl: string | null;
  streamingProviders: string[];
  rating: number | null;
  genre: string | null;
}

export interface TodoMetadata {
  priority: 'low' | 'medium' | 'high' | null;
  estimatedMinutes: number | null;
  location: string | null;
  subtaskNote: string | null;
}

export type PlaceVisitStatus = 'idea' | 'planned' | 'visited';

export interface PlaceMetadata {
  address: string | null;
  neighborhood: string | null;
  lat: number | null;
  lon: number | null;
  appleMapsUrl: string | null;
  googleMapsUrl: string | null;
  priceTier: '$' | '$$' | '$$$' | '$$$$' | null;
  category: string | null;
  visitStatus: PlaceVisitStatus;
}

export interface BucketMetadata {
  season: string | null;
  location: string | null;
  estimatedCost: string | null;
  targetYear: number | null;
  completedDate: string | null;
}

export interface MemoryPhoto {
  key: string;
  mimeType?: string;
  caption?: string;
  uploadedAt?: string;
}

export interface TmdbSearchResult {
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  title: string;
  year: string | null;
  overview: string | null;
  runtimeMinutes: number | null;
  posterUrl: string | null;
  imdbId: string | null;
  imdbUrl: string | null;
  trailerUrl: string | null;
  streamingProviders: string[];
  rating: number | null;
  genre: string | null;
}

export interface PlaceSearchResult {
  id: string;
  name: string;
  displayName: string;
  address: string | null;
  neighborhood: string | null;
  lat: number | null;
  lon: number | null;
  category: string | null;
  appleMapsUrl: string | null;
  googleMapsUrl: string | null;
  website?: string | null;
}

const HOUSEHOLD_KEY_REGEX = /^household\/(image|video|file)\/[a-zA-Z0-9._-]+$/;
const IMDB_ID_REGEX = /^tt\d{5,12}$/;
const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function asFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function asPositiveInt(value: unknown): number | null {
  const num = asFiniteNumber(value);
  if (num === null) return null;
  const rounded = Math.round(num);
  return rounded > 0 ? rounded : null;
}

/**
 * Only allows http: and https: absolute URLs so untrusted metadata can never
 * inject javascript:, data:, or other dangerous schemes into links or images.
 */
export function sanitizeExternalUrl(value: unknown): string | null {
  const raw = asNonEmptyString(value);
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isSafeMemoryPhotoKey(key: unknown): key is string {
  if (typeof key !== 'string' || key.length === 0 || key.length > 512) {
    return false;
  }
  if (
    key.includes('..') ||
    key.includes('%') ||
    key.includes('\\') ||
    key.includes('\0')
  ) {
    return false;
  }
  return HOUSEHOLD_KEY_REGEX.test(key);
}

export function getDateLabelForListType(type: ListType): string {
  return LIST_TYPE_TEMPLATES[type]?.dateLabel ?? 'Due date';
}

export function getListTypeTemplate(type: ListType): ListTypeTemplate {
  return LIST_TYPE_TEMPLATES[type] ?? LIST_TYPE_TEMPLATES.basic;
}

export function isCelebrationListType(type: ListType): boolean {
  return type === 'bucket' || type === 'place';
}

export function normalizeBasicMetadata(raw: unknown): BasicMetadata {
  if (!isRecord(raw)) return {};
  const category = asNonEmptyString(raw.category);
  return category ? { category } : {};
}

function normalizeStringTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const clean = entry.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

export function normalizeGroceryMetadata(raw: unknown): GroceryMetadata {
  if (!isRecord(raw)) {
    return {
      quantity: null,
      aisle: null,
      store: null,
      estimatedPrice: null,
      brand: null,
      barcode: null,
      packageSize: null,
      imageUrl: null,
      productTags: [],
    };
  }
  return {
    quantity: asNonEmptyString(raw.quantity),
    aisle: asNonEmptyString(raw.aisle),
    store: asNonEmptyString(raw.store),
    estimatedPrice: asNonEmptyString(raw.estimatedPrice ?? raw.estimated_price),
    brand: asNonEmptyString(raw.brand),
    barcode: asNonEmptyString(raw.barcode ?? raw.code),
    packageSize: asNonEmptyString(raw.packageSize ?? raw.package_size),
    imageUrl: sanitizeExternalUrl(raw.imageUrl ?? raw.image_url),
    productTags: normalizeStringTags(raw.productTags ?? raw.product_tags ?? raw.tags),
  };
}

function normalizeStreamingProviders(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const providers: string[] = [];

  for (const entry of raw) {
    let candidate: string | null = null;
    if (typeof entry === 'string') {
      candidate = asNonEmptyString(entry);
    } else if (isRecord(entry)) {
      candidate = asNonEmptyString(entry.provider_name ?? entry.name);
    }
    if (!candidate) continue;
    const key = candidate.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    providers.push(candidate);
  }

  return providers;
}

export function normalizeWatchMetadata(raw: unknown): WatchMetadata {
  if (!isRecord(raw)) {
    return {
      mediaType: null,
      tmdbId: null,
      year: null,
      overview: null,
      runtimeMinutes: null,
      posterUrl: null,
      trailerUrl: null,
      imdbId: null,
      imdbUrl: null,
      streamingProviders: [],
      rating: null,
      genre: null,
    };
  }

  const rawMediaType = raw.mediaType ?? raw.media_type;
  const mediaType =
    rawMediaType === 'movie' || rawMediaType === 'tv' ? rawMediaType : null;

  const rawImdbId = asNonEmptyString(raw.imdbId ?? raw.imdb_id);
  const imdbId = rawImdbId && IMDB_ID_REGEX.test(rawImdbId) ? rawImdbId : null;

  const sanitizedImdbUrl = sanitizeExternalUrl(raw.imdbUrl ?? raw.imdb_url);
  const imdbUrl =
    sanitizedImdbUrl ?? (imdbId ? `https://www.imdb.com/title/${imdbId}` : null);

  const rawRating = asFiniteNumber(raw.rating);
  const rating =
    rawRating !== null && rawRating > 0
      ? Math.round(rawRating * 10) / 10
      : null;

  const rawYear = asNonEmptyString(raw.year);
  const year = rawYear ? rawYear.slice(0, 4) : null;

  return {
    mediaType,
    tmdbId: asPositiveInt(raw.tmdbId ?? raw.tmdb_id),
    year: year && /^\d{4}$/.test(year) ? year : null,
    overview: asNonEmptyString(raw.overview),
    runtimeMinutes: asPositiveInt(raw.runtimeMinutes ?? raw.runtime_minutes),
    posterUrl: sanitizeExternalUrl(raw.posterUrl ?? raw.poster_url),
    trailerUrl: sanitizeExternalUrl(raw.trailerUrl ?? raw.trailer_url),
    imdbId,
    imdbUrl,
    streamingProviders: normalizeStreamingProviders(
      raw.streamingProviders ?? raw.streaming_providers
    ),
    rating,
    genre: asNonEmptyString(raw.genre),
  };
}

export function normalizeTodoMetadata(raw: unknown): TodoMetadata {
  if (!isRecord(raw)) {
    return {
      priority: null,
      estimatedMinutes: null,
      location: null,
      subtaskNote: null,
    };
  }

  const rawPriority = raw.priority;
  const priority =
    rawPriority === 'low' || rawPriority === 'medium' || rawPriority === 'high'
      ? rawPriority
      : null;

  return {
    priority,
    estimatedMinutes: asPositiveInt(
      raw.estimatedMinutes ?? raw.estimated_minutes
    ),
    location: asNonEmptyString(raw.location),
    subtaskNote: asNonEmptyString(raw.subtaskNote ?? raw.subtask_note),
  };
}

export function buildMapSearchLinks(query: string): {
  appleMapsUrl: string | null;
  googleMapsUrl: string | null;
} {
  const trimmed = query.trim();
  if (!trimmed) {
    return { appleMapsUrl: null, googleMapsUrl: null };
  }
  const encoded = encodeURIComponent(trimmed);
  return {
    appleMapsUrl: `https://maps.apple.com/?q=${encoded}`,
    googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${encoded}`,
  };
}

export function buildMapLinks(
  lat: number | null,
  lon: number | null,
  label?: string | null
): { appleMapsUrl: string | null; googleMapsUrl: string | null } {
  if (lat === null || lon === null || !Number.isFinite(lat) || !Number.isFinite(lon)) {
    return { appleMapsUrl: null, googleMapsUrl: null };
  }
  const queryLabel = label?.trim();
  const appleMapsUrl = queryLabel
    ? `https://maps.apple.com/?ll=${lat},${lon}&q=${encodeURIComponent(queryLabel)}`
    : `https://maps.apple.com/?ll=${lat},${lon}`;
  const googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`;
  return { appleMapsUrl, googleMapsUrl };
}

export function normalizePlaceMetadata(raw: unknown): PlaceMetadata {
  if (!isRecord(raw)) {
    return {
      address: null,
      neighborhood: null,
      lat: null,
      lon: null,
      appleMapsUrl: null,
      googleMapsUrl: null,
      priceTier: null,
      category: null,
      visitStatus: 'idea',
    };
  }

  const address = asNonEmptyString(raw.address);
  const lat = asFiniteNumber(raw.lat);
  const lon = asFiniteNumber(raw.lon);
  const validLat = lat !== null && lat >= -90 && lat <= 90 ? lat : null;
  const validLon = lon !== null && lon >= -180 && lon <= 180 ? lon : null;

  const coordMaps = buildMapLinks(
    validLat,
    validLon,
    asNonEmptyString(raw.name) ?? address
  );
  const fallbackMaps =
    coordMaps.appleMapsUrl || !address
      ? coordMaps
      : buildMapSearchLinks(address);

  const rawPriceTier = raw.priceTier ?? raw.price_tier;
  const priceTier =
    rawPriceTier === '$' ||
    rawPriceTier === '$$' ||
    rawPriceTier === '$$$' ||
    rawPriceTier === '$$$$'
      ? rawPriceTier
      : null;

  const rawVisitStatus = raw.visitStatus ?? raw.visit_status;
  const visitStatus: PlaceVisitStatus =
    rawVisitStatus === 'planned' || rawVisitStatus === 'visited'
      ? rawVisitStatus
      : 'idea';

  return {
    address,
    neighborhood: asNonEmptyString(raw.neighborhood),
    lat: validLat,
    lon: validLon,
    appleMapsUrl:
      sanitizeExternalUrl(raw.appleMapsUrl ?? raw.apple_maps_url) ??
      fallbackMaps.appleMapsUrl,
    googleMapsUrl:
      sanitizeExternalUrl(raw.googleMapsUrl ?? raw.google_maps_url) ??
      fallbackMaps.googleMapsUrl,
    priceTier,
    category: asNonEmptyString(raw.category),
    visitStatus,
  };
}

export function normalizeBucketMetadata(raw: unknown): BucketMetadata {
  if (!isRecord(raw)) {
    return {
      season: null,
      location: null,
      estimatedCost: null,
      targetYear: null,
      completedDate: null,
    };
  }

  const rawTargetYear = asPositiveInt(raw.targetYear ?? raw.target_year);
  const targetYear =
    rawTargetYear !== null && rawTargetYear >= 2000 && rawTargetYear <= 2200
      ? rawTargetYear
      : null;

  const rawCompleted = asNonEmptyString(raw.completedDate ?? raw.completed_date);
  const completedDate =
    rawCompleted && DATE_ONLY_REGEX.test(rawCompleted) ? rawCompleted : null;

  return {
    season: asNonEmptyString(raw.season),
    location: asNonEmptyString(raw.location),
    estimatedCost: asNonEmptyString(raw.estimatedCost ?? raw.estimated_cost),
    targetYear,
    completedDate,
  };
}

export function normalizeMetadataForListType(
  type: ListType,
  raw: unknown
): Record<string, unknown> {
  switch (type) {
    case 'grocery':
      return { ...normalizeGroceryMetadata(raw) };
    case 'watch':
      return { ...normalizeWatchMetadata(raw) };
    case 'todo':
      return { ...normalizeTodoMetadata(raw) };
    case 'place':
      return { ...normalizePlaceMetadata(raw) };
    case 'bucket':
      return { ...normalizeBucketMetadata(raw) };
    default:
      return { ...normalizeBasicMetadata(raw) };
  }
}

export function normalizeMemoryPhotos(raw: unknown): MemoryPhoto[] {
  if (!Array.isArray(raw)) return [];
  const photos: MemoryPhoto[] = [];
  const seen = new Set<string>();

  for (const entry of raw) {
    if (typeof entry === 'string') {
      if (!isSafeMemoryPhotoKey(entry) || seen.has(entry)) continue;
      seen.add(entry);
      photos.push({ key: entry });
      continue;
    }
    if (isRecord(entry) && isSafeMemoryPhotoKey(entry.key) && !seen.has(entry.key)) {
      seen.add(entry.key);
      photos.push({
        key: entry.key,
        ...(asNonEmptyString(entry.mimeType)
          ? { mimeType: asNonEmptyString(entry.mimeType) ?? undefined }
          : {}),
        ...(asNonEmptyString(entry.caption)
          ? { caption: asNonEmptyString(entry.caption) ?? undefined }
          : {}),
        ...(asNonEmptyString(entry.uploadedAt)
          ? { uploadedAt: asNonEmptyString(entry.uploadedAt) ?? undefined }
          : {}),
      });
    }
  }

  return photos;
}

export function formatPersonTag(tag: PersonTag | null): string | null {
  if (tag === 'maya') return 'Maya';
  if (tag === 'sheridan') return 'Sheridan';
  if (tag === 'both') return 'Both';
  return null;
}

export function formatDueDateChip(dueDate: string | null): string | null {
  if (!dueDate) return null;
  const match = DATE_ONLY_REGEX.exec(dueDate);
  if (!match) return dueDate;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (Number.isNaN(date.getTime())) return dueDate;
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}
