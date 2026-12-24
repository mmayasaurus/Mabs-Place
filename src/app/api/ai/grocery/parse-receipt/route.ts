import { NextResponse, type NextRequest } from 'next/server';
import {
  CLAUDE_DEFAULT_MODEL,
  CLAUDE_FAST_MODEL,
  callClaudeJson,
  claudeErrorStatus,
  sanitizeAiImages,
} from '@/lib/ai/claude';
import { enforceAiQuota, releaseAiConcurrency } from '@/lib/ai/rate-limit';
import { readJsonBodyWithLimit } from '@/lib/http/read-json-body';
import { requireHouseholdUser } from '@/lib/supabase/server';
import type { GroceryPricePlatform } from '@/lib/types/domain';

const ALLOWED_PLATFORMS = new Set<GroceryPricePlatform>([
  'instacart',
  'ubereats',
  'in_store',
  'other',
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
    typeof body?.text === 'string' ? body.text.trim().slice(0, 12_000) : '';
  const images = sanitizeAiImages(body?.images, 3);

  if (!text && images.length === 0) {
    return NextResponse.json(
      { error: 'Paste receipt/cart text or attach a receipt photo first.' },
      { status: 400 }
    );
  }

  const quota = await enforceAiQuota(auth.supabase, auth.user.id);
  if (!quota.ok) {
    return NextResponse.json({ error: quota.error }, { status: quota.status });
  }

  try {
    const raw = await callClaudeJson<{
      storeName?: unknown;
      platform?: unknown;
      items?: Array<{
        itemLabel?: unknown;
        brand?: unknown;
        packageSize?: unknown;
        priceCents?: unknown;
        unitNote?: unknown;
      }>;
    }>({
      model: images.length > 0 ? CLAUDE_DEFAULT_MODEL : CLAUDE_FAST_MODEL,
      system: `Extract grocery line items and prices from a store receipt, Instacart/Uber Eats cart screenshot, or pasted order summary. Skip tax, tip, bag fees, and subtotals. Return ONLY valid JSON:
{
  "storeName": "string (e.g. Trader Joe's, Market Basket, Stop & Shop, Wegmans)",
  "platform": "instacart" | "ubereats" | "in_store" | "other",
  "items": [
    {
      "itemLabel": "readable product name",
      "brand": "string or null",
      "packageSize": "string or null",
      "priceCents": integer cents (e.g. 499 for $4.99),
      "unitNote": "string or null"
    }
  ]
}`,
      userText:
        text ||
        'Extract the store name, platform, and purchased food items with prices from the attached receipt/cart image(s).',
      images,
      maxTokens: 2000,
    });

    const storeName =
      typeof raw?.storeName === 'string' && raw.storeName.trim()
        ? raw.storeName.trim().slice(0, 80)
        : "Trader Joe's";

    const rawPlatform =
      typeof raw?.platform === 'string'
        ? (raw.platform.trim() as GroceryPricePlatform)
        : 'in_store';
    const platform: GroceryPricePlatform = ALLOWED_PLATFORMS.has(rawPlatform)
      ? rawPlatform
      : storeName.toLowerCase().includes('trader joe')
        ? 'in_store'
        : 'other';

    const items = Array.isArray(raw?.items)
      ? raw.items
          .map((item) => {
            const itemLabel =
              typeof item?.itemLabel === 'string'
                ? item.itemLabel.trim().slice(0, 120)
                : '';
            const priceCents = Math.round(Number(item?.priceCents));
            if (!itemLabel || !Number.isFinite(priceCents) || priceCents <= 0) {
              return null;
            }
            return {
              itemLabel,
              brand:
                typeof item.brand === 'string' && item.brand.trim()
                  ? item.brand.trim().slice(0, 60)
                  : null,
              packageSize:
                typeof item.packageSize === 'string' && item.packageSize.trim()
                  ? item.packageSize.trim().slice(0, 50)
                  : null,
              priceCents,
              unitNote:
                typeof item.unitNote === 'string' && item.unitNote.trim()
                  ? item.unitNote.trim().slice(0, 50)
                  : null,
            };
          })
          .filter(
            (
              x
            ): x is {
              itemLabel: string;
              brand: string | null;
              packageSize: string | null;
              priceCents: number;
              unitNote: string | null;
            } => Boolean(x)
          )
          .slice(0, 60)
      : [];

    return NextResponse.json({ storeName, platform, items });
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
