import { sanitizeExternalUrl } from '@/lib/lists/schemas';

export interface GiphyGifResult {
  id: string;
  title: string;
  previewUrl: string;
  url: string;
  width: number | null;
  height: number | null;
}

interface RawGiphyRendition {
  url?: unknown;
  width?: unknown;
  height?: unknown;
}

interface RawGiphyItem {
  id?: unknown;
  title?: unknown;
  images?: {
    fixed_width_small?: RawGiphyRendition;
    fixed_width?: RawGiphyRendition;
    preview_gif?: RawGiphyRendition;
    downsized_small?: RawGiphyRendition;
    downsized?: RawGiphyRendition;
    fixed_height?: RawGiphyRendition;
    original?: RawGiphyRendition;
  };
}

function sanitizeGiphyUrl(value: unknown): string | null {
  const safe = sanitizeExternalUrl(value);
  if (!safe) return null;
  try {
    const parsed = new URL(safe);
    // Strip any accidental api_key query parameter before returning URLs to clients.
    parsed.searchParams.delete('api_key');
    return parsed.toString();
  } catch {
    return null;
  }
}

function parsePositiveDimension(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.round(value);
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

function pickRendition(
  candidates: Array<RawGiphyRendition | undefined>
): { url: string; width: number | null; height: number | null } | null {
  for (const candidate of candidates) {
    if (!candidate) continue;
    const url = sanitizeGiphyUrl(candidate.url);
    if (!url) continue;
    return {
      url,
      width: parsePositiveDimension(candidate.width),
      height: parsePositiveDimension(candidate.height),
    };
  }
  return null;
}

export function normalizeGiphyResults(payload: unknown): GiphyGifResult[] {
  if (!payload || typeof payload !== 'object') return [];
  const data = (payload as { data?: unknown }).data;
  if (!Array.isArray(data)) return [];

  const results: GiphyGifResult[] = [];
  for (const entry of data) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as RawGiphyItem;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    if (!id) continue;

    const images = item.images;
    if (!images || typeof images !== 'object') continue;

    const preview = pickRendition([
      images.fixed_width_small,
      images.fixed_width,
      images.preview_gif,
      images.downsized_small,
      images.downsized,
      images.original,
    ]);
    const full = pickRendition([
      images.downsized,
      images.fixed_height,
      images.original,
      images.fixed_width,
      images.fixed_width_small,
    ]);

    if (!preview || !full) continue;

    const title =
      typeof item.title === 'string' && item.title.trim().length > 0
        ? item.title.trim()
        : 'GIF';

    results.push({
      id,
      title,
      previewUrl: preview.url,
      url: full.url,
      width: full.width,
      height: full.height,
    });
  }

  return results;
}
