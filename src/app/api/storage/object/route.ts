import { NextResponse, type NextRequest } from 'next/server';
import {
  createR2StorageProvider,
  isValidHouseholdObjectKey,
  StorageConfigError,
} from '@/lib/storage/r2';
import { requireHouseholdUser } from '@/lib/supabase/server';

export async function DELETE(request: NextRequest) {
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

  let key = new URL(request.url).searchParams.get('key')?.trim() ?? '';
  if (!key) {
    try {
      const body = (await request.json()) as { key?: unknown } | null;
      if (body && typeof body.key === 'string') {
        key = body.key.trim();
      }
    } catch {
      key = '';
    }
  }

  if (!isValidHouseholdObjectKey(key)) {
    return NextResponse.json(
      { error: 'Invalid object key.' },
      { status: 400 }
    );
  }

  try {
    const storage = createR2StorageProvider();
    await storage.deleteObject(key);
    return NextResponse.json({ ok: true, key }, { status: 200 });
  } catch (err) {
    if (err instanceof StorageConfigError) {
      return NextResponse.json(
        { error: 'Media storage is not configured.' },
        { status: 503 }
      );
    }
    console.error('Failed to delete R2 object:', err);
    return NextResponse.json(
      { error: 'Unable to delete media right now.' },
      { status: 500 }
    );
  }
}
