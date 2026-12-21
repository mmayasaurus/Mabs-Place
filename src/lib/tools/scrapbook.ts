import {
  normalizeBucketMetadata,
  normalizeMemoryPhotos,
  normalizePlaceMetadata,
  type MemoryPhoto,
} from '@/lib/lists/schemas';
import type { ListItemRow, ListRow } from '@/lib/types/domain';

export type ScrapbookSeason = 'Spring' | 'Summer' | 'Fall' | 'Winter';

export interface ScrapbookMemory {
  item: ListItemRow;
  listId: string;
  listName: string;
  listType: 'bucket' | 'place';
  completedDate: string | null;
  year: string | null;
  season: ScrapbookSeason | null;
  locationLabel: string | null;
  photos: MemoryPhoto[];
  sortTimestamp: number;
}

export interface ScrapbookSummary {
  totalMemories: number;
  bucketCompleted: number;
  placesVisited: number;
  totalPhotos: number;
  years: string[];
  seasons: ScrapbookSeason[];
}

export const SCRAPBOOK_POPULATED_THRESHOLD = 3;

export function isScrapbookPopulated(summary: ScrapbookSummary): boolean {
  return summary.totalMemories >= SCRAPBOOK_POPULATED_THRESHOLD;
}

export function buildScrapbookShareText(
  memories: readonly ScrapbookMemory[],
  summary: ScrapbookSummary,
  appUrl?: string
): string {
  const lines: string[] = [
    "Mab's Place — Scrapbook",
    `${summary.totalMemories} saved ${summary.totalMemories === 1 ? 'entry' : 'entries'} (${summary.bucketCompleted} Bucket List, ${summary.placesVisited} Places)`,
  ];

  const recent = memories.slice(0, 5);
  if (recent.length > 0) {
    lines.push('');
    for (const memory of recent) {
      const datePart = memory.completedDate ? ` (${memory.completedDate})` : '';
      lines.push(`• ${memory.item.title}${datePart}`);
    }
  }

  const trimmedUrl = appUrl?.trim().replace(/\/$/, '');
  if (trimmedUrl) {
    lines.push('');
    lines.push(`${trimmedUrl}/tools/scrapbook`);
  }

  return lines.join('\n');
}

const SEASON_ORDER: readonly ScrapbookSeason[] = [
  'Spring',
  'Summer',
  'Fall',
  'Winter',
];

export function deriveSeasonFromDate(dateStr: string | null): ScrapbookSeason | null {
  if (!dateStr) return null;
  const match = /^(\d{4})-(\d{2})/.exec(dateStr.trim());
  if (!match) return null;
  const month = Number(match[2]);
  if (month >= 3 && month <= 5) return 'Spring';
  if (month >= 6 && month <= 8) return 'Summer';
  if (month >= 9 && month <= 11) return 'Fall';
  if (month === 12 || month === 1 || month === 2) return 'Winter';
  return null;
}

export function normalizeSeason(raw: string | null | undefined): ScrapbookSeason | null {
  if (!raw) return null;
  const lower = raw.trim().toLowerCase();
  if (lower.includes('spring')) return 'Spring';
  if (lower.includes('summer')) return 'Summer';
  if (lower.includes('fall') || lower.includes('autumn')) return 'Fall';
  if (lower.includes('winter')) return 'Winter';
  return null;
}

function extractYear(dateStr: string | null, targetYear: number | null): string | null {
  if (dateStr) {
    const match = /^(\d{4})/.exec(dateStr.trim());
    if (match) return match[1];
  }
  if (targetYear && Number.isFinite(targetYear)) {
    return String(targetYear);
  }
  return null;
}

export function buildScrapbookMemories(
  lists: readonly ListRow[],
  items: readonly ListItemRow[]
): ScrapbookMemory[] {
  const listById = new Map<string, ListRow>();
  for (const list of lists) {
    if (list.type === 'bucket' || list.type === 'place') {
      listById.set(list.id, list);
    }
  }

  const memories: ScrapbookMemory[] = [];
  for (const item of items) {
    const list = listById.get(item.list_id);
    if (!list) continue;
    const photos = normalizeMemoryPhotos(item.memory_photos);
    const hasMemory =
      item.is_checked ||
      Boolean(item.memory_note && item.memory_note.trim().length > 0) ||
      photos.length > 0;
    if (!hasMemory) continue;

    const listType = list.type === 'bucket' ? 'bucket' : 'place';
    const bucketMeta =
      listType === 'bucket' ? normalizeBucketMetadata(item.metadata) : null;
    const placeMeta =
      listType === 'place' ? normalizePlaceMetadata(item.metadata) : null;

    const rawDate =
      bucketMeta?.completedDate ??
      (item.checked_at ? item.checked_at.slice(0, 10) : null) ??
      item.due_date ??
      item.updated_at.slice(0, 10);
    const year = extractYear(rawDate, bucketMeta?.targetYear ?? null);
    const season =
      normalizeSeason(bucketMeta?.season) ?? deriveSeasonFromDate(rawDate);
    const locationLabel =
      listType === 'place'
        ? placeMeta?.neighborhood ?? placeMeta?.address ?? null
        : bucketMeta?.location ?? null;

    const tsSource =
      (bucketMeta?.completedDate
        ? `${bucketMeta.completedDate}T12:00:00Z`
        : null) ??
      item.checked_at ??
      item.updated_at ??
      item.created_at;
    const parsedTs = Date.parse(tsSource);

    memories.push({
      item,
      listId: list.id,
      listName: list.name,
      listType,
      completedDate: rawDate,
      year,
      season,
      locationLabel,
      photos,
      sortTimestamp: Number.isFinite(parsedTs) ? parsedTs : 0,
    });
  }

  return memories.sort((a, b) => b.sortTimestamp - a.sortTimestamp);
}

export function filterScrapbookMemories(
  memories: readonly ScrapbookMemory[],
  filters: {
    typeFilter?: 'all' | 'bucket' | 'place';
    yearFilter?: string;
    seasonFilter?: 'all' | ScrapbookSeason;
  }
): ScrapbookMemory[] {
  const typeFilter = filters.typeFilter ?? 'all';
  const yearFilter = filters.yearFilter ?? 'all';
  const seasonFilter = filters.seasonFilter ?? 'all';

  return memories.filter((memory) => {
    if (typeFilter !== 'all' && memory.listType !== typeFilter) return false;
    if (yearFilter !== 'all' && memory.year !== yearFilter) return false;
    if (seasonFilter !== 'all' && memory.season !== seasonFilter) return false;
    return true;
  });
}

export function summarizeScrapbook(
  memories: readonly ScrapbookMemory[]
): ScrapbookSummary {
  const yearsSet = new Set<string>();
  const seasonsSet = new Set<ScrapbookSeason>();
  let bucketCompleted = 0;
  let placesVisited = 0;
  let totalPhotos = 0;

  for (const memory of memories) {
    if (memory.listType === 'bucket' && memory.item.is_checked) {
      bucketCompleted += 1;
    }
    if (memory.listType === 'place' && memory.item.is_checked) {
      placesVisited += 1;
    }
    totalPhotos += memory.photos.length;
    if (memory.year) yearsSet.add(memory.year);
    if (memory.season) seasonsSet.add(memory.season);
  }

  return {
    totalMemories: memories.length,
    bucketCompleted,
    placesVisited,
    totalPhotos,
    years: Array.from(yearsSet).sort((a, b) => b.localeCompare(a)),
    seasons: SEASON_ORDER.filter((s) => seasonsSet.has(s)),
  };
}
