import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import {
  buildObjectKey,
  isValidHouseholdObjectKey,
  MAX_IMAGE_OR_FILE_BYTES,
  MAX_VIDEO_BYTES,
  validateUploadRequest,
} from '@/lib/storage/r2';

const mockRequireHouseholdUser = vi.fn();
const mockCreatePresignedUpload = vi.fn();
const mockCreatePresignedDownload = vi.fn();
const mockCreateR2StorageProvider = vi.fn(() => ({
  createPresignedUpload: mockCreatePresignedUpload,
  createPresignedDownload: mockCreatePresignedDownload,
  deleteObject: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  requireHouseholdUser: () => mockRequireHouseholdUser(),
}));

vi.mock('@/lib/storage/r2', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/storage/r2')>();
  return {
    ...actual,
    createR2StorageProvider: () => mockCreateR2StorageProvider(),
  };
});

import { GET, POST } from '@/app/api/storage/presign/route';

describe('R2 storage validation', () => {
  test('validateUploadRequest rejects videos over 50 MB with 413', () => {
    const result = validateUploadRequest({
      mimeType: 'video/mp4',
      sizeBytes: MAX_VIDEO_BYTES + 1,
      kind: 'video',
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(413);
    }
  });

  test('validateUploadRequest rejects images and files over 15 MB with 413', () => {
    const imageResult = validateUploadRequest({
      mimeType: 'image/webp',
      sizeBytes: MAX_IMAGE_OR_FILE_BYTES + 1,
      kind: 'image',
    });
    const fileResult = validateUploadRequest({
      mimeType: 'application/pdf',
      sizeBytes: MAX_IMAGE_OR_FILE_BYTES + 1,
      kind: 'file',
    });

    expect(imageResult).toMatchObject({ ok: false, status: 413 });
    expect(fileResult).toMatchObject({ ok: false, status: 413 });
  });

  test('validateUploadRequest rejects disallowed MIME types with 400', () => {
    const result = validateUploadRequest({
      mimeType: 'application/x-msdownload',
      sizeBytes: 1024,
      kind: 'file',
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(400);
    }
  });

  test('validateUploadRequest rejects non-positive sizes and kind/MIME mismatches with 400', () => {
    expect(
      validateUploadRequest({
        mimeType: 'image/webp',
        sizeBytes: 0,
        kind: 'image',
      })
    ).toMatchObject({ ok: false, status: 400 });

    expect(
      validateUploadRequest({
        mimeType: 'video/mp4',
        sizeBytes: 1024,
        kind: 'image',
      })
    ).toMatchObject({ ok: false, status: 400 });
  });

  test('validateUploadRequest accepts valid image/webp, video/mp4, video/quicktime, and application/pdf', () => {
    expect(
      validateUploadRequest({
        mimeType: 'image/webp',
        sizeBytes: 512_000,
        kind: 'image',
      })
    ).toEqual({ ok: true });

    expect(
      validateUploadRequest({
        mimeType: 'video/mp4',
        sizeBytes: MAX_VIDEO_BYTES,
        kind: 'video',
      })
    ).toEqual({ ok: true });

    expect(
      validateUploadRequest({
        mimeType: 'video/quicktime',
        sizeBytes: 10_000_000,
        kind: 'video',
      })
    ).toEqual({ ok: true });

    expect(
      validateUploadRequest({
        mimeType: 'application/pdf',
        sizeBytes: 2_000_000,
        kind: 'file',
      })
    ).toEqual({ ok: true });
  });

  test('buildObjectKey sanitizes filenames and enforces household prefix', () => {
    const key = buildObjectKey('image', '../../Mabel Photo (1).WEBP', '1234-uuid');
    expect(key).toBe('household/image/1234-uuid-mabel-photo-1.webp');
    expect(isValidHouseholdObjectKey(key)).toBe(true);
    expect(isValidHouseholdObjectKey('../secret.txt')).toBe(false);
    expect(isValidHouseholdObjectKey('household/image/../secret.txt')).toBe(false);
    expect(isValidHouseholdObjectKey('household/image/foo%2fbar.png')).toBe(false);
    expect(isValidHouseholdObjectKey('other/image/file.png')).toBe(false);
  });

  test('createR2StorageProvider signs content-type without empty-body CRC32 checksum params', async () => {
    const actualR2 = await vi.importActual<typeof import('@/lib/storage/r2')>(
      '@/lib/storage/r2'
    );
    const provider = actualR2.createR2StorageProvider({
      accountId: 'test-account',
      accessKeyId: 'test-access-key',
      secretAccessKey: 'test-secret-key',
      bucketName: 'test-bucket',
    });

    const presigned = await provider.createPresignedUpload({
      key: 'household/video/1234-uuid-mabel.mp4',
      mimeType: 'video/mp4',
      sizeBytes: 2_000_000,
    });

    const parsed = new URL(presigned.url);
    expect(parsed.searchParams.has('x-amz-checksum-crc32')).toBe(false);
    expect(parsed.searchParams.has('x-amz-sdk-checksum-algorithm')).toBe(false);

    const signedHeaders = (parsed.searchParams.get('X-Amz-SignedHeaders') ?? '')
      .toLowerCase()
      .split(';');
    expect(signedHeaders).toContain('content-type');
  });
});

describe('/api/storage/presign route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('returns 401 when unauthenticated', async () => {
    mockRequireHouseholdUser.mockResolvedValueOnce(null);

    const req = new NextRequest('http://localhost/api/storage/presign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'image',
        fileName: 'mabel.webp',
        mimeType: 'image/webp',
        sizeBytes: 1024,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(mockCreateR2StorageProvider).not.toHaveBeenCalled();
  });

  test('rejects >50 MB video with 413 and disallowed MIME with 400 before signing', async () => {
    mockRequireHouseholdUser.mockResolvedValue({
      user: { id: 'user-1', email: 'maya@example.com' },
    });

    const oversizedReq = new NextRequest('http://localhost/api/storage/presign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'video',
        fileName: 'clip.mp4',
        mimeType: 'video/mp4',
        sizeBytes: MAX_VIDEO_BYTES + 1,
      }),
    });
    const oversizedRes = await POST(oversizedReq);
    expect(oversizedRes.status).toBe(413);
    expect(mockCreateR2StorageProvider).not.toHaveBeenCalled();

    const badMimeReq = new NextRequest('http://localhost/api/storage/presign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'file',
        fileName: 'malware.exe',
        mimeType: 'application/x-msdownload',
        sizeBytes: 512,
      }),
    });
    const badMimeRes = await POST(badMimeReq);
    expect(badMimeRes.status).toBe(400);
    expect(mockCreateR2StorageProvider).not.toHaveBeenCalled();
  });

  test('GET rejects path traversal keys with 400 and signs valid household keys', async () => {
    mockRequireHouseholdUser.mockResolvedValue({
      user: { id: 'user-1', email: 'maya@example.com' },
    });

    const badReq = new NextRequest(
      'http://localhost/api/storage/presign?key=household/image/../secret.txt'
    );
    const badRes = await GET(badReq);
    expect(badRes.status).toBe(400);
    expect(mockCreateR2StorageProvider).not.toHaveBeenCalled();

    mockCreatePresignedDownload.mockResolvedValueOnce(
      'https://example-r2.test/signed-get'
    );
    const okReq = new NextRequest(
      'http://localhost/api/storage/presign?key=household/image/1234-mabel.webp'
    );
    const okRes = await GET(okReq);
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({
      url: 'https://example-r2.test/signed-get',
      key: 'household/image/1234-mabel.webp',
    });
  });

  test('POST signs valid upload under household prefix', async () => {
    mockRequireHouseholdUser.mockResolvedValueOnce({
      user: { id: 'user-1', email: 'maya@example.com' },
    });
    mockCreatePresignedUpload.mockResolvedValueOnce({
      url: 'https://example-r2.test/signed-put',
      key: 'household/video/test-clip.mp4',
      expiresAt: '2026-12-19T19:00:00.000Z',
      method: 'PUT',
      headers: { 'Content-Type': 'video/mp4' },
    });

    const req = new NextRequest('http://localhost/api/storage/presign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'video',
        fileName: 'Mabel Zoomies.mp4',
        mimeType: 'video/mp4',
        sizeBytes: 2_000_000,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockCreatePresignedUpload).toHaveBeenCalledWith(
      expect.objectContaining({
        key: expect.stringMatching(/^household\/video\/[a-f0-9-]+-mabel-zoomies\.mp4$/),
        mimeType: 'video/mp4',
        sizeBytes: 2_000_000,
      })
    );
  });

  test('POST rejects null or array JSON bodies with 400', async () => {
    mockRequireHouseholdUser.mockResolvedValue({
      user: { id: 'user-1', email: 'maya@example.com' },
    });

    const nullRes = await POST(
      new NextRequest('http://localhost/api/storage/presign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: 'null',
      })
    );
    expect(nullRes.status).toBe(400);

    const arrayRes = await POST(
      new NextRequest('http://localhost/api/storage/presign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '[]',
      })
    );
    expect(arrayRes.status).toBe(400);
  });
});
