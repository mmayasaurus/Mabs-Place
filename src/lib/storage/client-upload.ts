'use client';

const MAX_PHOTO_DIMENSION = 1600;
const PHOTO_QUALITY = 0.85;
const PRESIGN_CACHE_TTL_MS = 10 * 60 * 1000;

const presignCache = new Map<string, { url: string; expiresAt: number }>();

export interface UploadedHouseholdImage {
  key: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

const NON_COMPRESSIBLE_IMAGE_TYPES = new Set([
  'image/gif',
  'image/heic',
  'image/heif',
]);

function isNonCompressibleImage(file: File): boolean {
  const mime = (file.type || '').trim().toLowerCase();
  if (NON_COMPRESSIBLE_IMAGE_TYPES.has(mime)) return true;
  return /\.(gif|heic|heif)$/i.test(file.name || '');
}

async function compressImageIfPossible(file: File): Promise<{
  blob: Blob;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}> {
  if (
    typeof document === 'undefined' ||
    typeof Image === 'undefined' ||
    isNonCompressibleImage(file)
  ) {
    return {
      blob: file,
      fileName: file.name || 'photo.jpg',
      mimeType: file.type || 'image/jpeg',
      sizeBytes: file.size,
    };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () =>
        reject(new Error('Could not read the selected image.'));
      element.src = objectUrl;
    });

    const w = img.naturalWidth || img.width || 1;
    const h = img.naturalHeight || img.height || 1;
    const longest = Math.max(w, h);
    const scale = longest > MAX_PHOTO_DIMENSION ? MAX_PHOTO_DIMENSION / longest : 1;

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (res) => {
          if (res) {
            resolve(res);
            return;
          }
          canvas.toBlob(
            (fallback) => {
              if (fallback) resolve(fallback);
              else reject(new Error('Could not compress image.'));
            },
            'image/jpeg',
            PHOTO_QUALITY
          );
        },
        'image/webp',
        PHOTO_QUALITY
      );
    });

    const mimeType = blob.type || 'image/jpeg';
    const ext = mimeType === 'image/webp' ? 'webp' : 'jpg';
    const stem = (file.name || 'photo').replace(/\.[^.]+$/, '');
    return {
      blob,
      fileName: `${stem}.${ext}`,
      mimeType,
      sizeBytes: blob.size,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function uploadHouseholdImage(
  file: File
): Promise<UploadedHouseholdImage> {
  const prepared = await compressImageIfPossible(file);
  const presignRes = await fetch('/api/storage/presign', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      kind: 'image',
      fileName: prepared.fileName,
      mimeType: prepared.mimeType,
      sizeBytes: prepared.sizeBytes,
    }),
  });
  const presignData = (await presignRes.json().catch(() => null)) as {
    url?: string;
    key?: string;
    error?: string;
  } | null;

  if (!presignRes.ok || !presignData?.url || !presignData?.key) {
    throw new Error(presignData?.error || 'Could not prepare upload.');
  }

  const putRes = await fetch(presignData.url, {
    method: 'PUT',
    headers: { 'Content-Type': prepared.mimeType },
    body: prepared.blob,
  });

  if (!putRes.ok) {
    throw new Error('Could not upload photo right now.');
  }

  return {
    key: presignData.key,
    fileName: prepared.fileName,
    mimeType: prepared.mimeType,
    sizeBytes: prepared.sizeBytes,
  };
}

export function getCachedPresignedUrl(key: string): string | null {
  if (!key) return null;
  const cached = presignCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.url;
  }
  return null;
}

export function seedPresignedUrlCache(urls: Record<string, string>): void {
  const expiresAt = Date.now() + PRESIGN_CACHE_TTL_MS;
  for (const [key, url] of Object.entries(urls)) {
    if (key && url) {
      presignCache.set(key, { url, expiresAt });
    }
  }
}

export async function fetchPresignedUrl(
  key: string,
  options: { forceRefresh?: boolean } = {}
): Promise<string | null> {
  if (!key) return null;
  if (options.forceRefresh) {
    presignCache.delete(key);
  } else {
    const cached = getCachedPresignedUrl(key);
    if (cached) return cached;
  }

  try {
    const res = await fetch(
      `/api/storage/presign?key=${encodeURIComponent(key)}`
    );
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as { url?: string } | null;
    if (!data?.url) return null;
    presignCache.set(key, {
      url: data.url,
      expiresAt: Date.now() + PRESIGN_CACHE_TTL_MS,
    });
    return data.url;
  } catch {
    return null;
  }
}

export async function fetchPresignedUrlsBatch(
  keys: readonly string[]
): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  const missing: string[] = [];
  const seen = new Set<string>();

  for (const raw of keys) {
    const key = raw.trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const cached = getCachedPresignedUrl(key);
    if (cached) {
      result[key] = cached;
    } else {
      missing.push(key);
    }
  }

  if (missing.length === 0) return result;

  const CHUNK_SIZE = 50;
  for (let i = 0; i < missing.length; i += CHUNK_SIZE) {
    const chunk = missing.slice(i, i + CHUNK_SIZE);
    try {
      const res = await fetch('/api/storage/presign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'download-batch', keys: chunk }),
      });
      if (!res.ok) continue;
      const data = (await res.json().catch(() => null)) as {
        urls?: Record<string, string>;
      } | null;
      if (data?.urls && typeof data.urls === 'object') {
        seedPresignedUrlCache(data.urls);
        Object.assign(result, data.urls);
      }
    } catch {
      // Best-effort batch pre-warming; individual PrivatePhoto instances can retry.
    }
  }

  return result;
}

export async function deleteStorageObject(key: string): Promise<boolean> {
  if (!key) return false;
  presignCache.delete(key);
  try {
    const res = await fetch(
      `/api/storage/object?key=${encodeURIComponent(key)}`,
      { method: 'DELETE' }
    );
    return res.ok;
  } catch {
    return false;
  }
}
