import { NextResponse, type NextRequest } from 'next/server';
import {
  CLAUDE_FAST_MODEL,
  callClaudeJson,
  claudeErrorStatus,
} from '@/lib/ai/claude';
import { enforceAiQuota, releaseAiConcurrency } from '@/lib/ai/rate-limit';
import { readJsonBodyWithLimit } from '@/lib/http/read-json-body';
import { requireHouseholdUser } from '@/lib/supabase/server';

interface MergeInputItem {
  name: string;
  quantity?: string | null;
  aisle?: string | null;
  recipeTitles?: string[];
}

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
    ingredients?: unknown;
  }>(request, 256_000);
  if (!parsedBody.ok) {
    return NextResponse.json(
      { error: parsedBody.error },
      { status: parsedBody.status }
    );
  }
  const body = parsedBody.data;

  const ingredients = Array.isArray(body?.ingredients)
    ? (body.ingredients as MergeInputItem[])
        .filter((item) => item && typeof item.name === 'string' && item.name.trim())
        .map((item) => ({
          name: item.name.trim().slice(0, 120),
          quantity:
            typeof item.quantity === 'string' ? item.quantity.trim().slice(0, 50) : null,
          aisle:
            typeof item.aisle === 'string' ? item.aisle.trim().slice(0, 40) : null,
          recipeTitles: Array.isArray(item.recipeTitles)
            ? item.recipeTitles.filter((t): t is string => typeof t === 'string')
            : [],
        }))
        .slice(0, 120)
    : [];

  if (ingredients.length === 0) {
    return NextResponse.json(
      { error: 'No ingredients provided to merge.' },
      { status: 400 }
    );
  }

  const quota = await enforceAiQuota(auth.supabase, auth.user.id);
  if (!quota.ok) {
    return NextResponse.json({ error: quota.error }, { status: quota.status });
  }

  try {
    const raw = await callClaudeJson<{
      merged?: Array<{
        name?: unknown;
        quantity?: unknown;
        aisle?: unknown;
        recipeTitles?: unknown;
      }>;
    }>({
      model: CLAUDE_FAST_MODEL,
      system: `Deduplicate and combine overlapping grocery ingredients across recipes. Combine compatible quantities cleanly (e.g., "2 tbsp" + "4 tbsp" -> "6 tbsp"). Sort logically by supermarket aisle. Return ONLY valid JSON:
{
  "merged": [
    {
      "name": "string",
      "quantity": "string or null",
      "aisle": "Produce|Dairy|Meat|Pantry|Frozen|Bakery|Spices|Other",
      "recipeTitles": ["string"]
    }
  ]
}`,
      userText: JSON.stringify({ ingredients }),
      maxTokens: 1600,
    });

    const merged = Array.isArray(raw?.merged)
      ? raw.merged
          .map((item) => {
            const name =
              typeof item?.name === 'string' ? item.name.trim().slice(0, 120) : '';
            if (!name) return null;
            return {
              name,
              quantity:
                typeof item.quantity === 'string' && item.quantity.trim()
                  ? item.quantity.trim().slice(0, 50)
                  : null,
              aisle:
                typeof item.aisle === 'string' && item.aisle.trim()
                  ? item.aisle.trim().slice(0, 40)
                  : null,
              recipeTitles: Array.isArray(item.recipeTitles)
                ? item.recipeTitles
                    .filter((t): t is string => typeof t === 'string')
                    .map((t) => t.trim())
                    .filter(Boolean)
                : [],
            };
          })
          .filter(
            (
              x
            ): x is {
              name: string;
              quantity: string | null;
              aisle: string | null;
              recipeTitles: string[];
            } => Boolean(x)
          )
      : [];

    return NextResponse.json({ merged });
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
