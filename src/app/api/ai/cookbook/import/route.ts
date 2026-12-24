import { NextResponse, type NextRequest } from 'next/server';
import {
  CLAUDE_DEFAULT_MODEL,
  callClaudeJson,
  claudeErrorStatus,
  sanitizeAiImages,
} from '@/lib/ai/claude';
import { fetchSafeRecipeText } from '@/lib/ai/fetch-recipe-url';
import { enforceAiQuota, releaseAiConcurrency } from '@/lib/ai/rate-limit';
import { readJsonBodyWithLimit } from '@/lib/http/read-json-body';
import { requireHouseholdUser } from '@/lib/supabase/server';
import type { RecipeTemplateType } from '@/lib/types/domain';

const VALID_TEMPLATES = new Set<RecipeTemplateType>([
  'weeknight',
  'soup_stew',
  'baking',
  'slow_cooker',
  'breakfast',
  'cocktail_drink',
  'custom',
]);

function toStr(value: unknown, maxLen = 200): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLen) : null;
}

function toMins(value: unknown): number | null {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.min(1440, Math.round(num));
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
    url?: unknown;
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

  const rawUrl = typeof body?.url === 'string' ? body.url.trim() : '';
  const rawText =
    typeof body?.text === 'string' ? body.text.trim().slice(0, 12_000) : '';
  const images = sanitizeAiImages(body?.images, 3);

  if (!rawUrl && !rawText && images.length === 0) {
    return NextResponse.json(
      { error: 'Paste a recipe URL, copied recipe text, or attach a recipe photo.' },
      { status: 400 }
    );
  }

  let sourceUrl: string | null = null;
  let fetchedText = '';
  if (rawUrl) {
    try {
      const fetched = await fetchSafeRecipeText(rawUrl);
      sourceUrl = fetched.url;
      fetchedText = fetched.text;
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Could not fetch recipe URL.';
      return NextResponse.json({ error: msg }, { status: 400 });
    }
  }

  const combinedText = [
    fetchedText ? `Recipe webpage content:\n${fetchedText}` : '',
    rawText ? `Pasted recipe text:\n${rawText}` : '',
    !fetchedText && !rawText
      ? 'Extract the complete recipe from the attached recipe card or cookbook page photo(s).'
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const quota = await enforceAiQuota(auth.supabase, auth.user.id);
  if (!quota.ok) {
    return NextResponse.json({ error: quota.error }, { status: quota.status });
  }

  try {
    const parsed = await callClaudeJson<{
      title?: unknown;
      templateType?: unknown;
      description?: unknown;
      servings?: unknown;
      prepMinutes?: unknown;
      cookMinutes?: unknown;
      tags?: unknown;
      sourceUrl?: unknown;
      notes?: unknown;
      ingredients?: Array<{ name?: unknown; quantity?: unknown; aisle?: unknown }>;
      steps?: unknown;
    }>({
      model: CLAUDE_DEFAULT_MODEL,
      system: `Extract a clean, structured recipe. Strip blog stories, ads, and fluff. Return ONLY valid JSON with shape:
{
  "title": "string",
  "templateType": "weeknight" | "soup_stew" | "baking" | "slow_cooker" | "breakfast" | "cocktail_drink" | "custom",
  "description": "1 concise sentence or null",
  "servings": "string or null",
  "prepMinutes": number | null,
  "cookMinutes": number | null,
  "tags": ["string"],
  "sourceUrl": "string or null",
  "notes": "string or null",
  "ingredients": [{ "name": "string", "quantity": "string or null", "aisle": "Produce|Dairy|Meat|Pantry|Frozen|Bakery|Spices|Other" }],
  "steps": ["string"]
}`,
      userText: combinedText,
      images,
      maxTokens: 2400,
    });

    const title = toStr(parsed?.title, 160);
    if (!title) {
      return NextResponse.json(
        { error: 'Could not extract a recipe title from that input.' },
        { status: 422 }
      );
    }

    const rawTpl =
      typeof parsed.templateType === 'string'
        ? (parsed.templateType.trim() as RecipeTemplateType)
        : 'weeknight';

    const ingredients = Array.isArray(parsed.ingredients)
      ? parsed.ingredients
          .map((ing) => {
            const name = toStr(ing?.name, 120);
            if (!name) return null;
            return {
              name,
              quantity: toStr(ing?.quantity, 50),
              aisle: toStr(ing?.aisle, 40),
            };
          })
          .filter(
            (
              x
            ): x is { name: string; quantity: string | null; aisle: string | null } =>
              Boolean(x)
          )
      : [];

    const steps = Array.isArray(parsed.steps)
      ? parsed.steps
          .filter((s): s is string => typeof s === 'string')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 40)
      : [];

    const tags = Array.isArray(parsed.tags)
      ? parsed.tags
          .filter((t): t is string => typeof t === 'string')
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 10)
      : [];

    return NextResponse.json({
      recipe: {
        title,
        templateType: VALID_TEMPLATES.has(rawTpl) ? rawTpl : 'weeknight',
        description: toStr(parsed.description, 400),
        servings: toStr(parsed.servings, 40),
        prepMinutes: toMins(parsed.prepMinutes),
        cookMinutes: toMins(parsed.cookMinutes),
        tags,
        sourceUrl: sourceUrl ?? toStr(parsed.sourceUrl, 500),
        notes: toStr(parsed.notes, 600),
        ingredients,
        steps,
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
