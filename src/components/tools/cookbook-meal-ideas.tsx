'use client';

import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import Link from 'next/link';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Image,
  Loader2,
  Plus,
  ShoppingBasket,
  Sparkles,
  X,
} from '@/components/icons';
import { MAX_AI_IMAGES, prepareAiImageData } from '@/lib/ai/client-image';
import type { AiImageInput } from '@/lib/ai/claude';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import { normalizeGroceryMetadata } from '@/lib/lists/schemas';
import { formatTotalMinutes, getRecipeTemplate } from '@/lib/tools/cookbook';
import type {
  ListItemRow,
  ListRow,
  RecipeIngredientRow,
  RecipeRow,
  RecipeTemplateType,
} from '@/lib/types/domain';

interface SuggestedMeal {
  title: string;
  description: string;
  templateType: RecipeTemplateType;
  prepMinutes: number | null;
  cookMinutes: number | null;
  servings: string;
  tags: string[];
  matchedIngredients: string[];
  missingIngredients: Array<{
    name: string;
    quantity: string | null;
    aisle: string | null;
  }>;
  ingredients: Array<{
    name: string;
    quantity: string | null;
    aisle: string | null;
    have: boolean;
  }>;
  steps: string[];
}

const CONSTRAINT_CHIPS = [
  'Under 25 min',
  'Low effort',
  'Gentle on stomach',
  'High protein',
  'One pot',
  'Vegetarian',
] as const;

export interface CookbookMealIdeasProps {
  currentUserId: string;
  recipes: RecipeRow[];
  ingredients: RecipeIngredientRow[];
  groceryList: ListRow | null;
  groceryItems: ListItemRow[];
  onRecipeSaved: (recipe: RecipeRow, newIngredients: RecipeIngredientRow[]) => void;
  onGroceryItemsAdded: (added: ListItemRow[]) => void;
}

export function CookbookMealIdeas({
  currentUserId,
  ingredients,
  groceryList,
  groceryItems,
  onRecipeSaved,
  onGroceryItemsAdded,
}: CookbookMealIdeasProps) {
  const [ingredientText, setIngredientText] = useState('');
  const [selectedConstraints, setSelectedConstraints] = useState<string[]>([]);
  const [extraNotes, setExtraNotes] = useState('');
  const [photos, setPhotos] = useState<
    Array<{ id: string; name: string; input: AiImageInput }>
  >([]);
  const [loading, setLoading] = useState(false);
  const [detectedIngredients, setDetectedIngredients] = useState<string[]>([]);
  const [suggestions, setSuggestions] = useState<SuggestedMeal[]>([]);
  const [expandedIdx, setExpandedIdx] = useState<number | null>(0);
  const [savedTitles, setSavedTitles] = useState<Set<string>>(new Set());
  const [pushedMissingTitles, setPushedMissingTitles] = useState<Set<string>>(
    new Set()
  );
  const [savingTitle, setSavingTitle] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const pantryHaveNames = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const ing of ingredients) {
      if (ing.have_status !== 'have') continue;
      const clean = ing.name.trim();
      const key = clean.toLowerCase();
      if (clean && !seen.has(key)) {
        seen.add(key);
        list.push(clean);
      }
    }
    return list;
  }, [ingredients]);

  const uncheckedGroceryNames = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const item of groceryItems) {
      if (item.is_checked) continue;
      const clean = item.title.trim();
      const key = clean.toLowerCase();
      if (clean && !seen.has(key)) {
        seen.add(key);
        list.push(clean);
      }
    }
    return list;
  }, [groceryItems]);

  function appendIngredients(values: string[]) {
    if (values.length === 0) return;
    const existing = ingredientText
      .split(/[,\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const seen = new Set(existing.map((s) => s.toLowerCase()));
    const merged = [...existing];
    for (const val of values) {
      const key = val.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(val);
      }
    }
    setIngredientText(merged.join(', '));
  }

  function toggleConstraint(label: string) {
    setSelectedConstraints((prev) =>
      prev.includes(label)
        ? prev.filter((item) => item !== label)
        : [...prev, label]
    );
  }

  async function handlePhotoUpload(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;

    setErrorMsg(null);
    const remaining = MAX_AI_IMAGES - photos.length;
    try {
      const prepared = await Promise.all(
        files.slice(0, Math.max(0, remaining)).map(async (file) => ({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: file.name || 'photo',
          input: await prepareAiImageData(file),
        }))
      );
      setPhotos((prev) => [...prev, ...prepared].slice(0, MAX_AI_IMAGES));
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : 'Could not read photo.'
      );
    }
  }

  async function handleSuggestMeals() {
    const parsedIngredients = ingredientText
      .split(/[,\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (
      parsedIngredients.length === 0 &&
      !extraNotes.trim() &&
      photos.length === 0
    ) {
      setErrorMsg(
        'Enter ingredients on hand, add a note, or upload a fridge/pantry photo.'
      );
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const response = await fetch('/api/ai/cookbook/suggest', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          ingredients: parsedIngredients,
          constraints: selectedConstraints,
          extraNotes: extraNotes.trim(),
          images: photos.map((p) => p.input),
        }),
      });
      const data = (await response.json().catch(() => null)) as {
        detectedIngredients?: string[];
        suggestions?: SuggestedMeal[];
        error?: string;
      } | null;

      if (!response.ok || !Array.isArray(data?.suggestions)) {
        setErrorMsg(data?.error || 'Could not generate meal ideas right now.');
        return;
      }

      setDetectedIngredients(data.detectedIngredients ?? []);
      setSuggestions(data.suggestions);
      setExpandedIdx(0);
    } catch {
      setErrorMsg('Network error generating meal ideas.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveSuggestion(meal: SuggestedMeal) {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setErrorMsg('Reconnect to save recipes to your Cookbook.');
      return;
    }

    setSavingTitle(meal.title);
    setErrorMsg(null);
    try {
      const recipeRes = await supabase
        .from('recipes')
        .insert({
          title: meal.title,
          template_type: meal.templateType,
          description: meal.description || null,
          servings: meal.servings || null,
          prep_minutes: meal.prepMinutes,
          cook_minutes: meal.cookMinutes,
          tags: meal.tags,
          source_url: null,
          photo_key: null,
          steps: meal.steps,
          notes: null,
          is_favorite: false,
          created_by: currentUserId || null,
          updated_by: currentUserId || null,
        })
        .select('*')
        .single();

      if (recipeRes.error || !recipeRes.data) {
        setErrorMsg("Couldn't save that recipe right now.");
        return;
      }

      const createdRecipe = recipeRes.data as RecipeRow;
      let createdIngs: RecipeIngredientRow[] = [];

      if (meal.ingredients.length > 0) {
        const ingRes = await supabase
          .from('recipe_ingredients')
          .insert(
            meal.ingredients.map((ing, idx) => ({
              recipe_id: createdRecipe.id,
              name: ing.name,
              quantity: ing.quantity,
              aisle: ing.aisle,
              brand: null,
              product_tags: [],
              have_status: ing.have ? 'have' : 'need',
              grocery_item_id: null,
              sort_order: idx,
            }))
          )
          .select('*');
        if (!ingRes.error && Array.isArray(ingRes.data)) {
          createdIngs = ingRes.data as RecipeIngredientRow[];
        }
      }

      onRecipeSaved(createdRecipe, createdIngs);
      setSavedTitles((prev) => new Set(prev).add(meal.title));
      setStatusMsg(`Saved "${meal.title}" to Cookbook.`);
    } finally {
      setSavingTitle(null);
    }
  }

  async function handleAddMissingToGroceries(meal: SuggestedMeal) {
    if (!groceryList || meal.missingIngredients.length === 0) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setErrorMsg('Reconnect to add items to Groceries.');
      return;
    }

    setErrorMsg(null);
    const maxSort = groceryItems.reduce(
      (max, item) => (item.sort_order > max ? item.sort_order : max),
      0
    );
    const rows = meal.missingIngredients.map((ing, idx) => ({
      list_id: groceryList.id,
      title: ing.name,
      notes: `For ${meal.title}`,
      is_checked: false,
      metadata: normalizeGroceryMetadata({
        quantity: ing.quantity,
        aisle: ing.aisle,
      }),
      sort_order: maxSort + idx + 1,
      created_by: currentUserId || null,
      updated_by: currentUserId || null,
    }));

    const { data, error } = await supabase
      .from('list_items')
      .insert(rows)
      .select('*');

    if (error || !Array.isArray(data)) {
      setErrorMsg("Couldn't add missing items to Groceries.");
      return;
    }

    onGroceryItemsAdded(data as ListItemRow[]);
    setPushedMissingTitles((prev) => new Set(prev).add(meal.title));
    setStatusMsg(
      `Added ${data.length} missing ingredient${data.length === 1 ? '' : 's'} to Groceries.`
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <section className="vine-box flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-xs sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-ink">
              What can we make with what we have?
            </h2>
            <p className="text-xs text-ink-muted">
              Type ingredients or upload fridge/pantry photos (food only).
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {uncheckedGroceryNames.length > 0 && (
              <button
                type="button"
                onClick={() => appendIngredients(uncheckedGroceryNames)}
                className="rounded-full border border-border-subtle bg-canvas px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-surface-muted"
              >
                Use Groceries list ({uncheckedGroceryNames.length})
              </button>
            )}
            {pantryHaveNames.length > 0 && (
              <button
                type="button"
                onClick={() => appendIngredients(pantryHaveNames)}
                className="rounded-full border border-border-subtle bg-canvas px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-surface-muted"
              >
                Use Pantry Have ({pantryHaveNames.length})
              </button>
            )}
          </div>
        </div>

        <textarea
          rows={3}
          value={ingredientText}
          onChange={(e) => setIngredientText(e.target.value)}
          aria-label="Ingredients on hand"
          placeholder="chicken thighs, spinach, rice, garlic, lemon, soy sauce…"
          className="w-full rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
        />

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={(e) => void handlePhotoUpload(e)}
            className="hidden"
          />
          <button
            type="button"
            disabled={photos.length >= MAX_AI_IMAGES}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border-subtle bg-canvas px-3 text-xs font-semibold text-ink hover:bg-surface-muted disabled:opacity-45"
          >
            <Image className="h-3.5 w-3.5" aria-hidden="true" />
            Add fridge/pantry photos (optional)
          </button>
          {photos.map((photo) => (
            <span
              key={photo.id}
              className="inline-flex items-center gap-1 rounded-full bg-sage-soft px-2.5 py-1 text-[11px] font-semibold text-sage-ink"
            >
              <span className="max-w-[130px] truncate">{photo.name}</span>
              <button
                type="button"
                aria-label={`Remove ${photo.name}`}
                onClick={() =>
                  setPhotos((prev) => prev.filter((p) => p.id !== photo.id))
                }
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {CONSTRAINT_CHIPS.map((chip) => {
            const active = selectedConstraints.includes(chip);
            return (
              <button
                key={chip}
                type="button"
                aria-pressed={active}
                onClick={() => toggleConstraint(chip)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  active
                    ? 'border-sage bg-sage-soft text-sage-ink'
                    : 'border-border-subtle bg-canvas text-ink-muted hover:text-ink'
                }`}
              >
                {chip}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={extraNotes}
            onChange={(e) => setExtraNotes(e.target.value)}
            aria-label="Extra meal preferences"
            placeholder="craving soup, no dairy, use leftover rice…"
            className="min-w-0 flex-1 rounded-full border border-border-subtle bg-canvas px-3.5 py-2 text-xs text-ink placeholder:text-ink-muted/70"
          />
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleSuggestMeals()}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full bg-sage-ink px-5 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-50 dark:bg-sage dark:text-canvas"
          >
            {loading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Thinking…
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Suggest Meals
              </>
            )}
          </button>
        </div>
      </section>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-blush/50 bg-blush-soft px-4 py-2.5 text-xs font-medium text-ink"
        >
          {errorMsg}
        </div>
      )}

      {statusMsg && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sage/35 bg-sage-soft/60 px-4 py-2.5 text-xs font-medium text-ink"
        >
          <span>{statusMsg}</span>
          {groceryList && statusMsg.includes('Groceries') && (
            <Link
              href={`/lists/${groceryList.id}`}
              className="font-bold text-sage-ink underline"
            >
              Open Groceries
            </Link>
          )}
        </div>
      )}

      {detectedIngredients.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-border-subtle bg-surface px-3.5 py-2.5 text-xs">
          <span className="font-bold text-ink">Detected:</span>
          {detectedIngredients.map((item) => (
            <span
              key={item}
              className="rounded-full bg-canvas px-2 py-0.5 text-[11px] font-medium text-ink-muted"
            >
              {item}
            </span>
          ))}
        </div>
      )}

      {suggestions.length > 0 && (
        <div className="grid grid-cols-1 gap-3.5">
          {suggestions.map((meal, idx) => {
            const totalTime = formatTotalMinutes(
              meal.prepMinutes,
              meal.cookMinutes
            );
            const isExpanded = expandedIdx === idx;
            const isSaved = savedTitles.has(meal.title);
            const isPushed = pushedMissingTitles.has(meal.title);

            return (
              <article
                key={`${meal.title}-${idx}`}
                className="vine-box-sm flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-base font-bold text-ink">{meal.title}</h3>
                    {meal.description && (
                      <p className="mt-0.5 text-xs text-ink-muted">
                        {meal.description}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="rounded-full bg-surface-muted px-2 py-0.5 font-medium text-ink">
                        {getRecipeTemplate(meal.templateType).label}
                      </span>
                      {totalTime && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2 py-0.5 font-medium text-ink">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          {totalTime}
                        </span>
                      )}
                      <span className="rounded-full bg-sage-soft px-2 py-0.5 font-semibold text-sage-ink">
                        Have {meal.matchedIngredients.length}
                      </span>
                      <span className="rounded-full bg-blush-soft px-2 py-0.5 font-semibold text-ink">
                        Need {meal.missingIngredients.length}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setExpandedIdx(isExpanded ? null : idx)}
                    aria-expanded={isExpanded}
                    className="inline-flex h-8 items-center gap-1 rounded-full border border-border-subtle bg-canvas px-3 text-[11px] font-semibold text-ink hover:bg-surface-muted"
                  >
                    {isExpanded ? (
                      <>
                        Hide
                        <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </>
                    ) : (
                      <>
                        Steps
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </>
                    )}
                  </button>
                </div>

                {isExpanded && (
                  <div className="grid grid-cols-1 gap-3 border-t border-border-subtle/70 pt-3 sm:grid-cols-2">
                    <div>
                      <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                        Ingredients
                      </p>
                      <ul className="space-y-1 text-xs">
                        {meal.ingredients.map((ing, i) => (
                          <li key={i} className="flex items-center gap-1.5">
                            <span
                              className={`h-2 w-2 shrink-0 rounded-full ${
                                ing.have ? 'bg-sage' : 'bg-blush'
                              }`}
                            />
                            <span className="text-ink">
                              {ing.quantity ? `${ing.quantity} ` : ''}
                              {ing.name}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                        Steps
                      </p>
                      <ol className="space-y-1 text-xs text-ink">
                        {meal.steps.map((step, i) => (
                          <li key={i} className="flex gap-1.5">
                            <span className="shrink-0 font-bold text-sage-ink">
                              {i + 1}.
                            </span>
                            <span>{step}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={isSaved || savingTitle === meal.title}
                    onClick={() => void handleSaveSuggestion(meal)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-sage-ink px-4 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-60 dark:bg-sage dark:text-canvas"
                  >
                    {isSaved ? (
                      <>
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Saved
                      </>
                    ) : savingTitle === meal.title ? (
                      'Saving…'
                    ) : (
                      <>
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        Save to Cookbook
                      </>
                    )}
                  </button>

                  {groceryList && meal.missingIngredients.length > 0 && (
                    <button
                      type="button"
                      disabled={isPushed}
                      onClick={() => void handleAddMissingToGroceries(meal)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border-subtle bg-canvas px-4 text-xs font-semibold text-ink transition hover:bg-surface-muted disabled:opacity-60"
                    >
                      <ShoppingBasket className="h-3.5 w-3.5" aria-hidden="true" />
                      {isPushed
                        ? 'Added missing'
                        : `Add ${meal.missingIngredients.length} missing to Groceries`}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
