'use client';

import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Paperclip, WifiOff, X } from '@/components/icons';
import { sanitizeExternalUrl } from '@/lib/lists/schemas';
import {
  ALLOWED_MIME_TYPES,
  MAX_IMAGE_OR_FILE_BYTES,
  MAX_VIDEO_BYTES,
  type UploadKind,
} from '@/lib/storage/r2';

export interface UploadedMediaPayload {
  kind: UploadKind;
  mediaKey: string;
  mediaMime: string;
  mediaSize: number;
  fileName: string;
  previewBlob?: Blob;
}

export interface MediaUploaderProps {
  onUploaded: (payload: UploadedMediaPayload) => Promise<void> | void;
  disabled?: boolean;
  isOffline?: boolean;
}

const MAX_PHOTO_DIMENSION = 1600;
const PHOTO_QUALITY = 0.85;

const EXTENSION_MIME_MAP: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  heic: 'image/heic',
  heif: 'image/heif',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  pdf: 'application/pdf',
  txt: 'text/plain',
  csv: 'text/csv',
};

const ACCEPT_ATTR = [
  ...ALLOWED_MIME_TYPES.image,
  ...ALLOWED_MIME_TYPES.video,
  ...ALLOWED_MIME_TYPES.file,
].join(',');

function inferMimeType(file: File): string {
  const raw = file.type.trim().toLowerCase();
  if (raw) return raw;
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return EXTENSION_MIME_MAP[ext] ?? '';
}

function resolveUploadKind(mimeType: string): UploadKind | null {
  if (ALLOWED_MIME_TYPES.image.includes(mimeType)) return 'image';
  if (ALLOWED_MIME_TYPES.video.includes(mimeType)) return 'video';
  if (ALLOWED_MIME_TYPES.file.includes(mimeType)) return 'file';
  return null;
}

interface PreparedUpload {
  blob: Blob;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

async function compressImageIfSupported(
  file: File,
  mimeType: string
): Promise<PreparedUpload> {
  if (
    mimeType === 'image/gif' ||
    mimeType === 'image/heic' ||
    mimeType === 'image/heif' ||
    typeof document === 'undefined' ||
    typeof Image === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return {
      blob: file,
      fileName: file.name || 'photo.jpg',
      mimeType,
      sizeBytes: file.size,
    };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('Could not read image.'));
      element.src = objectUrl;
    });

    const naturalWidth = img.naturalWidth || img.width || 1;
    const naturalHeight = img.naturalHeight || img.height || 1;
    const longestSide = Math.max(naturalWidth, naturalHeight);
    const scale =
      longestSide > MAX_PHOTO_DIMENSION
        ? MAX_PHOTO_DIMENSION / longestSide
        : 1;

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        blob: file,
        fileName: file.name || 'photo.jpg',
        mimeType,
        sizeBytes: file.size,
      };
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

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

    const outputMime =
      blob.type === 'image/webp' || blob.type === 'image/jpeg'
        ? blob.type
        : 'image/jpeg';
    const ext = outputMime === 'image/webp' ? 'webp' : 'jpg';
    const baseName = (file.name || 'photo').replace(/\.[^.]+$/, '');
    return {
      blob,
      fileName: `${baseName}.${ext}`,
      mimeType: outputMime,
      sizeBytes: blob.size,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function MediaUploader({
  onUploaded,
  disabled = false,
  isOffline = false,
}: MediaUploaderProps) {
  const [statusMessage, setStatusMessage] = useState<{
    tone: 'error' | 'offline';
    text: string;
  } | null>(null);
  const [uploadingLabel, setUploadingLabel] = useState<string | null>(null);
  const [progressPercent, setProgressPercent] = useState<number | null>(null);

  const xhrRef = useRef<XMLHttpRequest | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const uploadSeqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      uploadSeqRef.current += 1;
      uploadAbortRef.current?.abort();
      uploadAbortRef.current = null;
      xhrRef.current?.abort();
      xhrRef.current = null;
    };
  }, []);

  function cancelUpload() {
    uploadSeqRef.current += 1;
    uploadAbortRef.current?.abort();
    uploadAbortRef.current = null;
    xhrRef.current?.abort();
    xhrRef.current = null;
    if (mountedRef.current) {
      setUploadingLabel(null);
      setProgressPercent(null);
    }
  }

  function uploadWithProgress(
    url: string,
    contentType: string,
    body: Blob
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhrRef.current = xhr;
      xhr.open('PUT', url);
      // Presigned R2 PUT signs content-type and content-length; send exact Content-Type.
      xhr.setRequestHeader('Content-Type', contentType);

      xhr.upload.onprogress = (event: ProgressEvent) => {
        if (!mountedRef.current || !event.lengthComputable || event.total <= 0) {
          return;
        }
        const percent = Math.min(
          100,
          Math.max(0, Math.round((event.loaded / event.total) * 100))
        );
        setProgressPercent(percent);
      };

      xhr.onload = () => {
        if (xhrRef.current === xhr) {
          xhrRef.current = null;
        }
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve();
        } else {
          reject(new Error('Upload failed.'));
        }
      };

      xhr.onerror = () => {
        if (xhrRef.current === xhr) {
          xhrRef.current = null;
        }
        reject(new Error('Network error during upload.'));
      };

      xhr.onabort = () => {
        if (xhrRef.current === xhr) {
          xhrRef.current = null;
        }
        reject(new DOMException('Upload cancelled.', 'AbortError'));
      };

      xhr.send(body);
    });
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setStatusMessage(null);

    if (
      isOffline ||
      (typeof navigator !== 'undefined' && navigator.onLine === false)
    ) {
      setStatusMessage({
        tone: 'offline',
        text: 'Waiting for connection — media uploads need internet.',
      });
      return;
    }

    const rawMime = inferMimeType(file);
    const kind = resolveUploadKind(rawMime);
    if (!kind) {
      setStatusMessage({
        tone: 'error',
        text: 'Unsupported file type. Try a photo, MP4/MOV/WebM video, PDF, TXT, or CSV.',
      });
      return;
    }

    // Strict client-side size check BEFORE calling /api/storage/presign.
    if (kind === 'video' && file.size > MAX_VIDEO_BYTES) {
      setStatusMessage({
        tone: 'error',
        text: 'Videos must be 50 MB or smaller. Try trimming the clip and sending again.',
      });
      return;
    }

    if (kind === 'file' && file.size > MAX_IMAGE_OR_FILE_BYTES) {
      setStatusMessage({
        tone: 'error',
        text: 'Files must be 15 MB or smaller.',
      });
      return;
    }

    if (
      kind === 'image' &&
      (rawMime === 'image/gif' ||
        rawMime === 'image/heic' ||
        rawMime === 'image/heif') &&
      file.size > MAX_IMAGE_OR_FILE_BYTES
    ) {
      setStatusMessage({
        tone: 'error',
        text: 'Photos must be 15 MB or smaller.',
      });
      return;
    }

    const uploadId = uploadSeqRef.current + 1;
    uploadSeqRef.current = uploadId;
    const controller = new AbortController();
    uploadAbortRef.current = controller;
    const isCancelled = () =>
      !mountedRef.current ||
      controller.signal.aborted ||
      uploadSeqRef.current !== uploadId;

    setUploadingLabel(
      kind === 'video'
        ? `Uploading ${file.name}…`
        : kind === 'image'
          ? 'Preparing photo…'
          : `Uploading ${file.name}…`
    );
    setProgressPercent(kind === 'video' ? 0 : null);

    try {
      const prepared =
        kind === 'image'
          ? await compressImageIfSupported(file, rawMime)
          : {
              blob: file,
              fileName: file.name || `${kind}-upload`,
              mimeType: rawMime,
              sizeBytes: file.size,
            };

      if (isCancelled()) return;

      if (kind !== 'video' && prepared.sizeBytes > MAX_IMAGE_OR_FILE_BYTES) {
        setStatusMessage({
          tone: 'error',
          text:
            kind === 'image'
              ? 'Photos must be 15 MB or smaller.'
              : 'Files must be 15 MB or smaller.',
        });
        return;
      }

      if (kind === 'image') {
        setUploadingLabel('Uploading photo…');
        setProgressPercent(0);
      }

      const presignRes = await fetch('/api/storage/presign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          kind,
          fileName: prepared.fileName,
          mimeType: prepared.mimeType,
          sizeBytes: prepared.sizeBytes,
        }),
      });

      if (isCancelled()) return;

      if (!presignRes.ok) {
        const errBody = (await presignRes.json().catch(() => null)) as {
          error?: string;
        } | null;
        if (isCancelled()) return;
        setStatusMessage({
          tone: 'error',
          text:
            errBody?.error ?? "Couldn't prepare this upload right now. Please try again.",
        });
        return;
      }

      const presigned = (await presignRes.json()) as {
        url?: string;
        key?: string;
        headers?: { 'Content-Type'?: string };
      };
      if (isCancelled()) return;

      const safeUploadUrl = sanitizeExternalUrl(presigned.url);
      const signedContentType = presigned.headers?.['Content-Type']?.trim() ?? '';

      if (!safeUploadUrl || !presigned.key || !signedContentType) {
        setStatusMessage({
          tone: 'error',
          text: "Couldn't prepare this upload right now. Please try again.",
        });
        return;
      }

      await uploadWithProgress(safeUploadUrl, signedContentType, prepared.blob);

      if (isCancelled()) return;
      setProgressPercent(100);

      await onUploaded({
        kind,
        mediaKey: presigned.key,
        mediaMime: signedContentType,
        mediaSize: prepared.sizeBytes,
        fileName: prepared.fileName,
        previewBlob: kind === 'image' || kind === 'video' ? prepared.blob : undefined,
      });
    } catch (err) {
      if (isCancelled()) return;
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setStatusMessage({
          tone: 'offline',
          text: 'Waiting for connection — media uploads need internet.',
        });
      } else {
        setStatusMessage({
          tone: 'error',
          text: "Couldn't finish uploading that file. Please try again.",
        });
      }
    } finally {
      if (uploadSeqRef.current === uploadId) {
        uploadAbortRef.current = null;
        if (mountedRef.current) {
          setUploadingLabel(null);
          setProgressPercent(null);
        }
      }
    }
  }

  return (
    <div className="contents">
      <label
        className={`inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border-subtle bg-surface-muted text-ink transition hover:bg-sage-soft hover:text-sage-ink focus-within:ring-2 focus-within:ring-sage ${
          disabled || Boolean(uploadingLabel) ? 'cursor-not-allowed opacity-55' : ''
        }`}
        title="Attach photo, video (up to 50 MB), or file"
      >
        <Paperclip className="h-4 w-4" aria-hidden="true" />
        <input
          type="file"
          accept={ACCEPT_ATTR}
          aria-label="Attach photo, video, or file"
          disabled={disabled || Boolean(uploadingLabel)}
          onChange={(event) => void handleFileChange(event)}
          className="sr-only"
        />
      </label>

      {uploadingLabel && (
        <div
          role="status"
          aria-live="polite"
          className="order-first w-full rounded-2xl border border-border-subtle bg-canvas px-3 py-2"
        >
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-ink">
            <span className="truncate">{uploadingLabel}</span>
            <div className="flex shrink-0 items-center gap-2">
              {progressPercent !== null && (
                <span className="tabular-nums text-ink-muted">
                  {progressPercent}%
                </span>
              )}
              <button
                type="button"
                onClick={cancelUpload}
                aria-label="Cancel upload"
                className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-surface-muted text-ink hover:bg-blush-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          </div>
          <div
            role="progressbar"
            aria-label="Upload progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPercent ?? 0}
            className="mt-1.5 h-2 w-full overflow-hidden rounded-full border border-border-subtle bg-surface-muted"
          >
            <div
              className="h-full rounded-full bg-sage-ink transition-[width] duration-150 dark:bg-sage"
              style={{ width: `${progressPercent ?? 15}%` }}
            />
          </div>
        </div>
      )}

      {statusMessage && (
        <div
          role={statusMessage.tone === 'offline' ? 'status' : 'alert'}
          className="order-first flex w-full items-start justify-between gap-2 rounded-2xl border border-blush/50 bg-blush-soft px-3 py-2 text-xs font-medium text-ink"
        >
          <span className="flex items-start gap-1.5">
            {statusMessage.tone === 'offline' && (
              <WifiOff className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{statusMessage.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            aria-label="Dismiss upload notice"
            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-ink hover:bg-black/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
