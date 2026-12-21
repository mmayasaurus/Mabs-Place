'use client';

import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Camera, Sparkles, Trash2, WifiOff, X } from '@/components/icons';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';
import { PrivatePhoto } from '@/components/tools/private-photo';
import {
  normalizeMemoryPhotos,
  type MemoryPhoto,
} from '@/lib/lists/schemas';
import type { ListItemRow, ListType } from '@/lib/types/domain';

export interface BucketCelebrationModalProps {
  item: ListItemRow;
  listType: ListType;
  onSave: (payload: {
    memoryNote: string | null;
    memoryPhotos: MemoryPhoto[];
  }) => Promise<void> | void;
  onClose: () => void;
}

const MAX_PHOTO_DIMENSION = 1600;
const PHOTO_QUALITY = 0.85;

interface CompressedImage {
  blob: Blob;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

async function compressImageFile(file: File): Promise<CompressedImage> {
  const normalizedType = (file.type || '').toLowerCase();
  const lowerName = (file.name || '').toLowerCase();
  if (
    typeof document === 'undefined' ||
    typeof Image === 'undefined' ||
    normalizedType === 'image/gif' ||
    normalizedType === 'image/heic' ||
    normalizedType === 'image/heif' ||
    /\.(gif|heic|heif)$/i.test(lowerName)
  ) {
    return {
      blob: file,
      fileName: file.name || 'memory.jpg',
      mimeType: file.type || 'image/jpeg',
      sizeBytes: file.size,
    };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('Could not read selected image.'));
      element.src = objectUrl;
    });

    const naturalWidth = img.naturalWidth || img.width || 1;
    const naturalHeight = img.naturalHeight || img.height || 1;
    const longestSide = Math.max(naturalWidth, naturalHeight);
    const scale =
      longestSide > MAX_PHOTO_DIMENSION
        ? MAX_PHOTO_DIMENSION / longestSide
        : 1;

    const targetWidth = Math.max(1, Math.round(naturalWidth * scale));
    const targetHeight = Math.max(1, Math.round(naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas compression unavailable.');
    }
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) {
            resolve(result);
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
    const baseName = (file.name || 'memory').replace(/\.[^.]+$/, '');
    return {
      blob,
      fileName: `${baseName}.${ext}`,
      mimeType,
      sizeBytes: blob.size,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function BucketCelebrationModal({
  item,
  listType,
  onSave,
  onClose,
}: BucketCelebrationModalProps) {
  const [memoryNote, setMemoryNote] = useState(item.memory_note ?? '');
  const [photos, setPhotos] = useState<MemoryPhoto[]>(() =>
    normalizeMemoryPhotos(item.memory_photos)
  );
  const [previewsByKey, setPreviewsByKey] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const objectUrlsRef = useRef<string[]>([]);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  useEffect(() => {
    return () => {
      for (const url of objectUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
      objectUrlsRef.current = [];
    };
  }, []);

  async function handlePhotoSelected(event: ChangeEvent<HTMLInputElement>) {
    const fileList = event.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    event.target.value = '';
    setUploadNotice(null);

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setUploadNotice(
        'Waiting for connection — you can still save your memory note now and attach photos later.'
      );
      return;
    }

    setUploading(true);
    try {
      for (const file of files) {
        if (!file.type.startsWith('image/')) {
          setUploadNotice('Only image files can be attached as memory photos.');
          continue;
        }

        const compressed = await compressImageFile(file);
        const presignRes = await fetch('/api/storage/presign', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: 'image',
            fileName: compressed.fileName,
            mimeType: compressed.mimeType,
            sizeBytes: compressed.sizeBytes,
          }),
        });

        if (!presignRes.ok) {
          const errBody = (await presignRes.json().catch(() => null)) as {
            error?: string;
          } | null;
          setUploadNotice(
            errBody?.error ??
              'Could not upload photo right now. You can still save your memory note.'
          );
          continue;
        }

        const presigned = (await presignRes.json()) as {
          url: string;
          key: string;
          headers: { 'Content-Type': string };
        };

        // Must send exact signed Content-Type header required by R2 presigned PUT.
        const putRes = await fetch(presigned.url, {
          method: 'PUT',
          headers: {
            'Content-Type': presigned.headers['Content-Type'],
          },
          body: compressed.blob,
        });

        if (!putRes.ok) {
          setUploadNotice(
            'Photo upload did not complete. Please try again when connected.'
          );
          continue;
        }

        const previewUrl = URL.createObjectURL(compressed.blob);
        objectUrlsRef.current.push(previewUrl);

        setPhotos((prev) => [
          ...prev,
          {
            key: presigned.key,
            mimeType: presigned.headers['Content-Type'],
            uploadedAt: new Date().toISOString(),
          },
        ]);
        setPreviewsByKey((prev) => ({
          ...prev,
          [presigned.key]: previewUrl,
        }));
      }
    } catch {
      setUploadNotice(
        'Waiting for connection — photo upload failed. Your note can still be saved offline.'
      );
    } finally {
      setUploading(false);
    }
  }

  function handleRemovePhoto(key: string) {
    setPhotos((prev) => prev.filter((photo) => photo.key !== key));
  }

  async function handleSubmit() {
    setSaveError(null);
    setIsSaving(true);
    try {
      await onSave({
        memoryNote: memoryNote.trim() || null,
        memoryPhotos: photos,
      });
      onClose();
    } catch {
      setSaveError("Couldn't save your memory right now. Please try again.");
    } finally {
      setIsSaving(false);
    }
  }

  const subtitle =
    listType === 'place'
      ? `You visited "${item.title}"! Save a quick note or photo from the outing.`
      : `You checked off "${item.title}"! Capture the moment with a note or photo.`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="celebration-modal-title"
        className="max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl border border-border-subtle bg-surface p-6 shadow-xl sm:max-w-md sm:rounded-3xl"
      >
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close celebration modal"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-surface-muted text-ink transition hover:bg-sage-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-col items-center text-center">
          <MabelIllustration
            mood="celebrating"
            size={132}
            label="Mabel celebrating with confetti"
          />
          <h2
            id="celebration-modal-title"
            className="mt-2 flex items-center gap-1.5 text-xl font-bold tracking-tight text-ink"
          >
            <Sparkles className="h-5 w-5 text-blush" aria-hidden="true" />
            You did it!
          </h2>
          <p className="mt-1 text-sm text-ink-muted">{subtitle}</p>
        </div>

        <div className="mt-5 flex flex-col gap-4">
          {saveError && (
            <div
              role="alert"
              className="rounded-2xl border border-blush/50 bg-blush-soft px-3.5 py-2 text-xs font-medium text-ink"
            >
              {saveError}
            </div>
          )}

          <div>
            <label
              htmlFor="bucket-memory-note"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-ink-muted"
            >
              Memory note
            </label>
            <textarea
              id="bucket-memory-note"
              rows={3}
              value={memoryNote}
              onChange={(event) => setMemoryNote(event.target.value)}
              placeholder="What made this moment special?"
              className="w-full rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
            />
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Memory photos
            </span>
            <label className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-sage/60 bg-sage-soft/40 px-4 py-2.5 text-xs font-semibold text-sage-ink transition hover:bg-sage-soft">
              <Camera className="h-4 w-4" aria-hidden="true" />
              <span>{uploading ? 'Uploading photo…' : 'Attach photos'}</span>
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={(event) => void handlePhotoSelected(event)}
                disabled={uploading}
                className="sr-only"
              />
            </label>

            {uploadNotice && (
              <p
                role="status"
                className="mt-2 flex items-start gap-1.5 rounded-xl bg-blush-soft/70 px-3 py-2 text-xs text-ink"
              >
                <WifiOff className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{uploadNotice}</span>
              </p>
            )}

            {photos.length > 0 && (
              <div className="mt-3 grid grid-cols-3 gap-2">
                {photos.map((photo) => (
                  <div key={photo.key} className="relative">
                    {previewsByKey[photo.key] ? (
                      <img
                        src={previewsByKey[photo.key]}
                        alt="Attached memory photo preview"
                        className="aspect-square w-full rounded-xl border border-border-subtle object-cover"
                      />
                    ) : (
                      <PrivatePhoto
                        storageKey={photo.key}
                        alt={photo.caption ?? 'Saved memory photo'}
                        className="aspect-square w-full rounded-xl border border-border-subtle object-cover"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemovePhoto(photo.key)}
                      aria-label="Remove memory photo"
                      className="absolute top-1 right-1 inline-flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-white transition hover:bg-black/85"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full border border-border-subtle bg-canvas px-4 text-sm font-semibold text-ink transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
            >
              Skip for now
            </button>
            <button
              type="button"
              onClick={() => void handleSubmit()}
              disabled={isSaving || uploading}
              className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full bg-sage-ink px-4 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas"
            >
              {isSaving ? 'Saving…' : 'Save memory'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
