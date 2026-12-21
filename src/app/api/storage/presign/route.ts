import { NextResponse, type NextRequest } from 'next/server';
import {
  buildObjectKey,
  createR2StorageProvider,
  isValidHouseholdObjectKey,
  StorageConfigError,
  validateUploadRequest,
  type UploadKind,
} from '@/lib/storage/r2';
import { requireHouseholdUser } from '@/lib/supabase/server';

interface PresignRequestBody {
  action?: unknown;
  keys?: unknown;
  kind?: unknown;
  fileName?: unknown;
  mimeType?: unknown;
  sizeBytes?: unknown;
}

const MAX_BATCH_PRESIGN_KEYS = 50;

export async function POST(request: NextRequest) {
  let householdUser: Awaited<ReturnType<typeof requireHouseholdUser>>;
  try {
    householdUser = await requireHouseholdUser();
  } catch {
    return NextResponse.json(
      { error: 'Authentication is not configured.' },
      { status: 503 }
    );
  }

  if (!householdUser) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: PresignRequestBody;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json(
        { error: 'Invalid JSON request body.' },
        { status: 400 }
      );
    }
    body = parsed as PresignRequestBody;
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  if (body.action === 'download-batch') {
    if (!Array.isArray(body.keys)) {
      return NextResponse.json(
        { error: 'keys array is required.' },
        { status: 400 }
      );
    }
    if (body.keys.length === 0) {
      return NextResponse.json({ urls: {} }, { status: 200 });
    }
    if (body.keys.length > MAX_BATCH_PRESIGN_KEYS) {
      return NextResponse.json(
        { error: `Maximum ${MAX_BATCH_PRESIGN_KEYS} keys per batch.` },
        { status: 400 }
      );
    }

    const uniqueKeys: string[] = [];
    const seen = new Set<string>();
    for (const rawKey of body.keys) {
      if (typeof rawKey !== 'string' || !isValidHouseholdObjectKey(rawKey)) {
        return NextResponse.json(
          { error: 'Invalid object key.' },
          { status: 400 }
        );
      }
      if (!seen.has(rawKey)) {
        seen.add(rawKey);
        uniqueKeys.push(rawKey);
      }
    }

    try {
      const storage = createR2StorageProvider();
      const entries = await Promise.all(
        uniqueKeys.map(async (key) => ({
          key,
          url: await storage.createPresignedDownload(key),
        }))
      );
      const urls: Record<string, string> = {};
      for (const entry of entries) {
        if (entry.url) urls[entry.key] = entry.url;
      }
      return NextResponse.json({ urls }, { status: 200 });
    } catch (err) {
      if (err instanceof StorageConfigError) {
        return NextResponse.json(
          { error: 'Media storage is not configured.' },
          { status: 503 }
        );
      }
      console.error('Failed to batch presign downloads:', err);
      return NextResponse.json(
        { error: 'Unable to load media right now.' },
        { status: 500 }
      );
    }
  }

  const kind = body.kind as UploadKind;
  const fileName = typeof body.fileName === 'string' ? body.fileName.trim() : '';
  const mimeType = typeof body.mimeType === 'string' ? body.mimeType : '';
  const sizeBytes =
    typeof body.sizeBytes === 'number' ? body.sizeBytes : Number.NaN;

  if (!fileName) {
    return NextResponse.json(
      { error: 'fileName is required.' },
      { status: 400 }
    );
  }

  // Validate MIME type and byte limit strictly before creating a signed URL.
  const validation = validateUploadRequest({ kind, mimeType, sizeBytes });
  if (!validation.ok) {
    return NextResponse.json(
      { error: validation.error },
      { status: validation.status }
    );
  }

  try {
    const storage = createR2StorageProvider();
    const key = buildObjectKey(kind, fileName);
    const presigned = await storage.createPresignedUpload({
      key,
      mimeType: mimeType.trim().toLowerCase(),
      sizeBytes,
    });
    return NextResponse.json(presigned, { status: 200 });
  } catch (err) {
    if (err instanceof StorageConfigError) {
      return NextResponse.json(
        { error: 'Media storage is not configured.' },
        { status: 503 }
      );
    }
    console.error('Failed to presign upload:', err);
    return NextResponse.json(
      { error: 'Unable to prepare upload right now.' },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const redirect = requestUrl.searchParams.get('redirect') === '1';

  let householdUser: Awaited<ReturnType<typeof requireHouseholdUser>>;
  try {
    householdUser = await requireHouseholdUser();
  } catch {
    return NextResponse.json(
      { error: 'Authentication is not configured.' },
      { status: 503 }
    );
  }

  if (!householdUser) {
    if (redirect) {
      const next = encodeURIComponent(requestUrl.pathname + requestUrl.search);
      return NextResponse.redirect(new URL(`/login?next=${next}`, requestUrl.origin));
    }
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const key = requestUrl.searchParams.get('key') ?? '';
  if (!isValidHouseholdObjectKey(key)) {
    return NextResponse.json(
      { error: 'Invalid object key.' },
      { status: 400 }
    );
  }

  try {
    const storage = createR2StorageProvider();
    const url = await storage.createPresignedDownload(key);
    if (redirect) {
      return NextResponse.redirect(url, { status: 302 });
    }
    return NextResponse.json({ url, key }, { status: 200 });
  } catch (err) {
    if (err instanceof StorageConfigError) {
      return NextResponse.json(
        { error: 'Media storage is not configured.' },
        { status: 503 }
      );
    }
    console.error('Failed to presign download:', err);
    return NextResponse.json(
      { error: 'Unable to load media right now.' },
      { status: 500 }
    );
  }
}
