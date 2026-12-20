import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export type UploadKind = 'image' | 'video' | 'file';

export interface PresignUploadInput {
  key: string;
  mimeType: string;
  sizeBytes: number;
  expiresInSeconds?: number;
}

export interface PresignedUpload {
  url: string;
  key: string;
  expiresAt: string;
  method: 'PUT';
  headers: {
    'Content-Type': string;
  };
}

export interface StorageProvider {
  createPresignedUpload(input: PresignUploadInput): Promise<PresignedUpload>;
  createPresignedDownload(key: string): Promise<string>;
  deleteObject(key: string): Promise<void>;
}

export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
}

export class StorageConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StorageConfigError';
  }
}

export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
export const MAX_IMAGE_OR_FILE_BYTES = 15 * 1024 * 1024;

export const ALLOWED_MIME_TYPES: Record<UploadKind, readonly string[]> = {
  image: [
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/heic',
    'image/heif',
  ],
  video: ['video/mp4', 'video/quicktime', 'video/webm'],
  file: ['application/pdf', 'text/plain', 'text/csv'],
};

const VALID_KINDS = new Set<UploadKind>(['image', 'video', 'file']);
const DEFAULT_UPLOAD_EXPIRY_SECONDS = 300;
const DEFAULT_DOWNLOAD_EXPIRY_SECONDS = 900;
const MAX_KEY_LENGTH = 512;
const HOUSEHOLD_KEY_REGEX = /^household\/(image|video|file)\/[a-zA-Z0-9._-]+$/;

export function validateUploadRequest(input: {
  mimeType: string;
  sizeBytes: number;
  kind: UploadKind;
}): { ok: true } | { ok: false; status: 400 | 413; error: string } {
  if (!VALID_KINDS.has(input.kind)) {
    return {
      ok: false,
      status: 400,
      error: 'Unsupported upload kind.',
    };
  }

  const normalizedMime =
    typeof input.mimeType === 'string'
      ? input.mimeType.trim().toLowerCase()
      : '';
  const allowedForKind = ALLOWED_MIME_TYPES[input.kind];

  if (!normalizedMime || !allowedForKind.includes(normalizedMime)) {
    return {
      ok: false,
      status: 400,
      error: `MIME type "${normalizedMime || 'unknown'}" is not allowed for ${input.kind} uploads.`,
    };
  }

  if (
    typeof input.sizeBytes !== 'number' ||
    !Number.isFinite(input.sizeBytes) ||
    !Number.isInteger(input.sizeBytes) ||
    input.sizeBytes <= 0
  ) {
    return {
      ok: false,
      status: 400,
      error: 'File size must be a positive integer number of bytes.',
    };
  }

  const maxBytes =
    input.kind === 'video' ? MAX_VIDEO_BYTES : MAX_IMAGE_OR_FILE_BYTES;
  if (input.sizeBytes > maxBytes) {
    const limitMb = Math.round(maxBytes / (1024 * 1024));
    return {
      ok: false,
      status: 413,
      error: `${input.kind === 'video' ? 'Videos' : 'Files'} must be ${limitMb} MB or smaller.`,
    };
  }

  return { ok: true };
}

export function sanitizeFilename(fileName: string): string {
  const baseName = fileName.split(/[\\/]/).pop() ?? '';
  const trimmed = baseName.trim().toLowerCase();

  const lastDot = trimmed.lastIndexOf('.');
  const rawStem = lastDot > 0 ? trimmed.slice(0, lastDot) : trimmed;
  const rawExt = lastDot > 0 ? trimmed.slice(lastDot + 1) : '';

  const stem = rawStem
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

  const ext = rawExt.replace(/[^a-z0-9]/g, '').slice(0, 10);

  if (!stem && !ext) return 'upload';
  if (!ext) return stem;
  return `${stem || 'upload'}.${ext}`;
}

export function buildObjectKey(
  kind: UploadKind,
  fileName: string,
  id: string = crypto.randomUUID()
): string {
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId) {
    throw new Error('Object key identifier must not be empty.');
  }
  const safeName = sanitizeFilename(fileName);
  return `household/${kind}/${safeId}-${safeName}`;
}

export function isValidHouseholdObjectKey(key: string): boolean {
  if (!key || typeof key !== 'string' || key.length > MAX_KEY_LENGTH) {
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

function assertValidKey(key: string): void {
  if (!isValidHouseholdObjectKey(key)) {
    throw new Error('Invalid household storage object key.');
  }
}

function readR2ConfigFromEnv(): R2Config {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucketName = process.env.R2_BUCKET_NAME;

  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName) {
    throw new StorageConfigError(
      'Missing R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, or R2_BUCKET_NAME.'
    );
  }

  return { accountId, accessKeyId, secretAccessKey, bucketName };
}

const s3ClientCache = new Map<string, S3Client>();

function getOrCreateS3Client(resolved: R2Config): S3Client {
  const cacheKey = `${resolved.accountId}:${resolved.accessKeyId}:${resolved.bucketName}`;
  const existing = s3ClientCache.get(cacheKey);
  if (existing) return existing;
  const created = new S3Client({
    region: 'auto',
    endpoint: `https://${resolved.accountId}.r2.cloudflarestorage.com`,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    credentials: {
      accessKeyId: resolved.accessKeyId,
      secretAccessKey: resolved.secretAccessKey,
    },
  });
  s3ClientCache.set(cacheKey, created);
  return created;
}

export function createR2StorageProvider(config?: R2Config): StorageProvider {
  const resolved = config ?? readR2ConfigFromEnv();
  const client = getOrCreateS3Client(resolved);

  return {
    async createPresignedUpload(
      input: PresignUploadInput
    ): Promise<PresignedUpload> {
      assertValidKey(input.key);
      const expiresIn = input.expiresInSeconds ?? DEFAULT_UPLOAD_EXPIRY_SECONDS;
      const contentType = input.mimeType.trim().toLowerCase();

      const command = new PutObjectCommand({
        Bucket: resolved.bucketName,
        Key: input.key,
        ContentType: contentType,
        ContentLength: input.sizeBytes,
      });

      const url = await getSignedUrl(client, command, {
        expiresIn,
        signableHeaders: new Set(['content-type', 'content-length']),
      });
      return {
        url,
        key: input.key,
        expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
        method: 'PUT',
        headers: {
          'Content-Type': contentType,
        },
      };
    },

    async createPresignedDownload(key: string): Promise<string> {
      assertValidKey(key);
      const command = new GetObjectCommand({
        Bucket: resolved.bucketName,
        Key: key,
      });
      return getSignedUrl(client, command, {
        expiresIn: DEFAULT_DOWNLOAD_EXPIRY_SECONDS,
      });
    },

    async deleteObject(key: string): Promise<void> {
      assertValidKey(key);
      await client.send(
        new DeleteObjectCommand({
          Bucket: resolved.bucketName,
          Key: key,
        })
      );
    },
  };
}
