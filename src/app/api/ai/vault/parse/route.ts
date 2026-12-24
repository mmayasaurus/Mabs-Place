import { NextResponse, type NextRequest } from 'next/server';
import {
  CLAUDE_DEFAULT_MODEL,
  callClaudeJson,
  claudeErrorStatus,
  sanitizeAiImages,
} from '@/lib/ai/claude';
import { enforceAiQuota, releaseAiConcurrency } from '@/lib/ai/rate-limit';
import { readJsonBodyWithLimit } from '@/lib/http/read-json-body';
import { requireHouseholdUser } from '@/lib/supabase/server';
import type { VaultCategory } from '@/lib/types/domain';

const ALLOWED_CATEGORIES = new Set<VaultCategory>([
  'home',
  'mabel',
  'contacts',
  'misc',
]);

export async function POST(request: NextRequest) {
  let auth: Awaited<ReturnType<typeof requireHouseholdUser>>;
  try {
    auth = await requireHouseholdUser();
  } catch {
    return NextResponse.json(
      { error: 'Authentication is not configured.' },
      { status: 503 }
    );
  }
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const parsedBody = await readJsonBodyWithLimit<{
    text?: unknown;
    images?: unknown;
  }>(request, 6_500_000);
  if (!parsedBody.ok) {
    return NextResponse.json(
      { error: parsedBody.error },
      { status: parsedBody.status }
    );
  }
  const body = parsedBody.data;

  const text =
    typeof body?.text === 'string' ? body.text.trim().slice(0, 4000) : '';
  const images = sanitizeAiImages(body?.images, 2);

  if (!text && images.length === 0) {
    return NextResponse.json(
      { error: 'Attach a label photo or paste text first.' },
      { status: 400 }
    );
  }

  const quota = await enforceAiQuota(auth.supabase, auth.user.id);
  if (!quota.ok) {
    return NextResponse.json({ error: quota.error }, { status: quota.status });
  }

  try {
    const raw = await callClaudeJson<{
      category?: unknown;
      label?: unknown;
      value?: unknown;
      notes?: unknown;
    }>({
      model: CLAUDE_DEFAULT_MODEL,
      system: `Extract a single clean key/value card from a photo of a label/sticker/card (e.g. Wi-Fi router sticker, vet card, appliance serial, paint can, warranty) or pasted text. Return ONLY valid JSON:
{
  "category": "home" | "mabel" | "contacts" | "misc",
  "label": "short descriptive label",
  "value": "primary copyable value (password, phone, serial, ID, hex)",
  "notes": "secondary info like network name, hours, or address, or null"
}`,
      userText:
        text || 'Extract the main label, copyable value, and notes from this label photo.',
      images,
      maxTokens: 600,
    });

    const rawCat =
      typeof raw?.category === 'string'
        ? (raw.category.trim().toLowerCase() as VaultCategory)
        : 'home';

    return NextResponse.json({
      entry: {
        category: ALLOWED_CATEGORIES.has(rawCat) ? rawCat : 'home',
        label:
          typeof raw?.label === 'string' ? raw.label.trim().slice(0, 100) : '',
        value:
          typeof raw?.value === 'string' ? raw.value.trim().slice(0, 240) : '',
        notes:
          typeof raw?.notes === 'string' && raw.notes.trim()
            ? raw.notes.trim().slice(0, 400)
            : null,
      },
    });
  } catch (error) {
    const mapped = claudeErrorStatus(error);
    return NextResponse.json(
      { error: mapped.message, code: mapped.code },
      { status: mapped.status }
    );
  } finally {
    releaseAiConcurrency(auth.user.id);
  }
}
