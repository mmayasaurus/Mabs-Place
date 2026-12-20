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

async function compressImageIfPossible(file: File): Promise<{
  blob: Blob;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}> {
  if (
    typeof document === 'undefined' ||
    typeof Image === 'undefined' ||
    file.type === 'image/gif'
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

export async function fetchPresignedUrl(key: string): Promise<string | null> {
  if (!key) return null;
  const cached = presignCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.url;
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
