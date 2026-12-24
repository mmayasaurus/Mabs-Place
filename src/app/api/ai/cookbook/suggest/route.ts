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

interface RawSuggestedIngredient {
  name?: unknown;
  quantity?: unknown;
  aisle?: unknown;
  have?: unknown;
}

interface RawSuggestedMeal {
  title?: unknown;
  description?: unknown;
  templateType?: unknown;
  prepMinutes?: unknown;
  cookMinutes?: unknown;
  servings?: unknown;
  tags?: unknown;
  matchedIngredients?: unknown;
  missingIngredients?: unknown;
  ingredients?: unknown;
  steps?: unknown;
}

export interface SuggestedMeal {
  title: string;
  description: string;
  templateType: RecipeTemplateType;
  prepMinutes: number | null;
  cookMinutes: number | null;
  servings: string;
  tags: string[];
  matchedIngredients: string[];
  missingIngredients: Array<{ name: string; quantity: string | null; aisle: string | null }>;
  ingredients: Array<{ name: string; quantity: string | null; aisle: string | null; have: boolean }>;
  steps: string[];
}

function toStringOrNull(value: unknown, maxLen = 120): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLen) : null;
}

function toMinutesOrNull(value: unknown): number | null {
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
    ingredients?: unknown;
    constraints?: unknown;
    extraNotes?: unknown;
    images?: unknown;
  }>(request, 6_500_000);
  if (!parsedBody.ok) {
    return NextResponse.json(
      { error: parsedBody.error },
      { status: parsedBody.status }
    );
  }
  const body = parsedBody.data;

  const ingredients = Array.isArray(body?.ingredients)
    ? body.ingredients
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 60)
    : [];

  const constraints = Array.isArray(body?.constraints)
    ? body.constraints
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 12)
    : [];

  const extraNotes =
    typeof body?.extraNotes === 'string' ? body.extraNotes.trim().slice(0, 600) : '';
  const images = sanitizeAiImages(body?.images, 3);

  if (ingredients.length === 0 && !extraNotes && images.length === 0) {
    return NextResponse.json(
      { error: 'Add ingredients, a note, or a fridge/pantry photo first.' },
      { status: 400 }
    );
  }

  const promptParts = [
    ingredients.length > 0
      ? `Ingredients on hand: ${ingredients.join(', ')}`
      : 'No typed ingredient list — detect food items from the attached fridge/pantry photos.',
    constraints.length > 0 ? `Constraints: ${constraints.join(', ')}` : '',
    extraNotes ? `Additional preferences: ${extraNotes}` : '',
    'Suggest 3 or 4 practical, realistic meals using what is on hand and minimizing missing ingredients.',
    'Do NOT identify or comment on any people if present.',
  ].filter(Boolean);

  const quota = await enforceAiQuota(auth.supabase, auth.user.id);
  if (!quota.ok) {
    return NextResponse.json({ error: quota.error }, { status: quota.status });
  }

  try {
    const raw = await callClaudeJson<{
      detectedIngredients?: unknown;
      suggestions?: RawSuggestedMeal[];
    }>({
      model: CLAUDE_DEFAULT_MODEL,
      system: `You are a practical home cooking assistant. Return valid JSON with exact shape:
{
  "detectedIngredients": ["string"],
  "suggestions": [
    {
      "title": "string",
      "description": "1 concise sentence",
      "templateType": "weeknight" | "soup_stew" | "baking" | "slow_cooker" | "breakfast" | "cocktail_drink" | "custom",
      "prepMinutes": number,
      "cookMinutes": number,
      "servings": "2-4",
      "tags": ["string"],
      "matchedIngredients": ["string"],
      "missingIngredients": [{ "name": "string", "quantity": "string or null", "aisle": "Produce|Dairy|Meat|Pantry|Frozen|Bakery|Spices|Other" }],
      "ingredients": [{ "name": "string", "quantity": "string or null", "aisle": "string", "have": boolean }],
      "steps": ["concise step string"]
    }
  ]
}
Keep descriptions direct and practical. No filler or cutesy phrasing.`,
      userText: promptParts.join('\n'),
      images,
      maxTokens: 2800,
    });

    const detectedIngredients = Array.isArray(raw?.detectedIngredients)
      ? raw.detectedIngredients
          .filter((item): item is string => typeof item === 'string')
          .map((item) => item.trim())
          .filter(Boolean)
          .slice(0, 40)
      : [];

    const suggestions: SuggestedMeal[] = Array.isArray(raw?.suggestions)
      ? raw.suggestions
          .map((meal): SuggestedMeal | null => {
            const title = toStringOrNull(meal.title, 120);
            if (!title) return null;
            const rawTpl =
              typeof meal.templateType === 'string'
                ? (meal.templateType.trim() as RecipeTemplateType)
                : 'weeknight';
            const templateType: RecipeTemplateType = VALID_TEMPLATES.has(rawTpl)
              ? rawTpl
              : 'weeknight';

            const mappedIngredients = Array.isArray(meal.ingredients)
              ? (meal.ingredients as RawSuggestedIngredient[])
                  .map((ing) => {
                    const name = toStringOrNull(ing.name, 100);
                    if (!name) return null;
                    return {
                      name,
                      quantity: toStringOrNull(ing.quantity, 40),
                      aisle: toStringOrNull(ing.aisle, 40),
                      have: Boolean(ing.have),
                    };
                  })
                  .filter(
                    (
                      x
                    ): x is {
                      name: string;
                      quantity: string | null;
                      aisle: string | null;
                      have: boolean;
                    } => Boolean(x)
                  )
              : [];

            const missingIngredients = Array.isArray(meal.missingIngredients)
              ? (meal.missingIngredients as RawSuggestedIngredient[])
                  .map((ing) => {
                    const name = toStringOrNull(ing.name, 100);
                    if (!name) return null;
                    return {
                      name,
                      quantity: toStringOrNull(ing.quantity, 40),
                      aisle: toStringOrNull(ing.aisle, 40),
                    };
                  })
                  .filter(
                    (
                      x
                    ): x is {
                      name: string;
                      quantity: string | null;
                      aisle: string | null;
                    } => Boolean(x)
                  )
              : mappedIngredients
                  .filter((ing) => !ing.have)
                  .map(({ name, quantity, aisle }) => ({
                    name,
                    quantity,
                    aisle,
                  }));

            const matchedIngredients = Array.isArray(meal.matchedIngredients)
              ? meal.matchedIngredients
                  .filter((item): item is string => typeof item === 'string')
                  .map((item) => item.trim())
                  .filter(Boolean)
              : mappedIngredients
                  .filter((ing) => ing.have)
                  .map((ing) => ing.name);

            const steps = Array.isArray(meal.steps)
              ? meal.steps
                  .filter((s): s is string => typeof s === 'string')
                  .map((s) => s.trim())
                  .filter(Boolean)
                  .slice(0, 20)
              : [];

            const tags = Array.isArray(meal.tags)
              ? meal.tags
                  .filter((t): t is string => typeof t === 'string')
                  .map((t) => t.trim())
                  .filter(Boolean)
                  .slice(0, 6)
              : [];

            return {
              title,
              description: toStringOrNull(meal.description, 260) ?? '',
              templateType,
              prepMinutes: toMinutesOrNull(meal.prepMinutes),
              cookMinutes: toMinutesOrNull(meal.cookMinutes),
              servings: toStringOrNull(meal.servings, 30) ?? '2-4',
              tags,
              matchedIngredients,
              missingIngredients,
              ingredients: mappedIngredients,
              steps,
            };
          })
          .filter((meal): meal is SuggestedMeal => Boolean(meal))
          .slice(0, 4)
      : [];

    return NextResponse.json({ detectedIngredients, suggestions });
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
