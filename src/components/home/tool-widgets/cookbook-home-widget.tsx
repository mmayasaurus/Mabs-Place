'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Check,
  ChefHat,
  Loader2,
  Plus,
  Sparkles,
  Star,
} from '@/components/icons';
import { WidgetTitle } from '@/components/home/widget-title';
import { useLayoutStyle } from '@/components/layout/authenticated-shell';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import { normalizeGroceryMetadata } from '@/lib/lists/schemas';
import {
  formatTotalMinutes,
  getRecipeTemplate,
  summarizeRecipePantry,
} from '@/lib/tools/cookbook';
import type {
  HomeWidgetSize,
  MealPlanRow,
  RecipeIngredientRow,
  RecipeRow,
} from '@/lib/types/domain';

export interface CookbookHomeWidgetProps {
  size: HomeWidgetSize;
  recipes: RecipeRow[];
  ingredients: RecipeIngredientRow[];
  mealPlans?: MealPlanRow[];
  groceryListId?: string | null;
  currentUserId?: string;
  serverLoaded?: boolean;
}

function getLocalDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const EMPTY_MEAL_PLANS: MealPlanRow[] = [];

export function CookbookHomeWidget({
  size,
  recipes: initialRecipes,
  ingredients: initialIngredients,
  mealPlans: initialMealPlans = EMPTY_MEAL_PLANS,
  groceryListId = null,
  currentUserId = '',
  serverLoaded = true,
}: CookbookHomeWidgetProps) {
  const { layoutStyle } = useLayoutStyle();
  const isBento = layoutStyle === 'bento';
  const [recipes, setRecipes] = useState<RecipeRow[]>(initialRecipes);
  const [ingredients, setIngredients] =
    useState<RecipeIngredientRow[]>(initialIngredients);
  const [mealPlans, setMealPlans] = useState<MealPlanRow[]>(initialMealPlans);
  const [pushingRecipeId, setPushingRecipeId] = useState<string | null>(null);
  const [pushedLabelByRecipe, setPushedLabelByRecipe] = useState<
    Record<string, string>
  >({});
  const [pushError, setPushError] = useState<string | null>(null);
  const [todayKey, setTodayKey] = useState<string | null>(null);

  useEffect(() => {
    setTodayKey(getLocalDayKey(new Date()));
  }, []);

  useEffect(() => {
    if (serverLoaded) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    let cancelled = false;
    void (async () => {
      try {
        const [recRes, mpRes] = await Promise.all([
          supabase
            .from('recipes')
            .select('*, recipe_ingredients(*)')
            .order('is_favorite', { ascending: false })
            .order('updated_at', { ascending: false })
            .limit(12),
          supabase
            .from('meal_plans')
            .select('*')
            .order('meal_date', { ascending: true })
            .limit(20),
        ]);
        if (cancelled) return;
        if (!recRes.error && Array.isArray(recRes.data)) {
          const rows = recRes.data as Array<
            RecipeRow & { recipe_ingredients?: RecipeIngredientRow[] }
          >;
          const loadedRecipes: RecipeRow[] = [];
          const loadedIngs: RecipeIngredientRow[] = [];
          for (const row of rows) {
            const { recipe_ingredients, ...rec } = row;
            loadedRecipes.push(rec as RecipeRow);
            if (Array.isArray(recipe_ingredients)) {
              loadedIngs.push(...recipe_ingredients);
            }
          }
          setRecipes(loadedRecipes);
          setIngredients(loadedIngs);
        }
        if (!mpRes.error && Array.isArray(mpRes.data)) {
          setMealPlans(mpRes.data as MealPlanRow[]);
        }
      } catch {
        // Ignore transient offline error.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [serverLoaded]);

  const ingredientsByRecipe = useMemo(() => {
    const map = new Map<string, RecipeIngredientRow[]>();
    for (const ing of ingredients) {
      const list = map.get(ing.recipe_id) ?? [];
      list.push(ing);
      map.set(ing.recipe_id, list);
    }
    return map;
  }, [ingredients]);

  const recipesById = useMemo(
    () => new Map(recipes.map((recipe) => [recipe.id, recipe])),
    [recipes]
  );

  const sortedRecipes = useMemo(
    () =>
      [...recipes].sort((a, b) => {
        if (a.is_favorite !== b.is_favorite) return a.is_favorite ? -1 : 1;
        return b.updated_at.localeCompare(a.updated_at);
      }),
    [recipes]
  );

  const nextMeal = useMemo(() => {
    if (!todayKey || mealPlans.length === 0) return null;
    const upcoming = mealPlans
      .filter((plan) => plan.meal_date >= todayKey)
      .sort((a, b) => {
        if (a.meal_date !== b.meal_date) {
          return a.meal_date.localeCompare(b.meal_date);
        }
        const rank: Record<string, number> = {
          dinner: 0,
          lunch: 1,
          breakfast: 2,
          snack: 3,
        };
        return (rank[a.meal_slot] ?? 4) - (rank[b.meal_slot] ?? 4);
      });
    const tonightDinner =
      upcoming.find(
        (plan) => plan.meal_date === todayKey && plan.meal_slot === 'dinner'
      ) ?? upcoming[0];
    if (!tonightDinner) return null;
    const recipeTitle = tonightDinner.recipe_id
      ? recipesById.get(tonightDinner.recipe_id)?.title ?? null
      : null;
    const title = recipeTitle || tonightDinner.custom_title?.trim() || null;
    if (!title) return null;
    const isToday = tonightDinner.meal_date === todayKey;
    return {
      title,
      label: isToday
        ? tonightDinner.meal_slot === 'dinner'
          ? 'Tonight'
          : `Today · ${tonightDinner.meal_slot}`
        : `${tonightDinner.meal_date} · ${tonightDinner.meal_slot}`,
    };
  }, [mealPlans, recipesById, todayKey]);

  async function handlePushMissing(recipe: RecipeRow) {
    if (!groceryListId || pushingRecipeId) return;
    const missing = (ingredientsByRecipe.get(recipe.id) ?? []).filter(
      (ing) => ing.have_status === 'need'
    );
    if (missing.length === 0) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setPushError('Reconnect to add items to Groceries.');
      return;
    }

    setPushingRecipeId(recipe.id);
    setPushError(null);
    try {
      const { data: existingRows } = await supabase
        .from('list_items')
        .select('id, title')
        .eq('list_id', groceryListId)
        .eq('is_checked', false);
      const existingByTitle = new Map<string, string>();
      if (Array.isArray(existingRows)) {
        for (const row of existingRows as Array<{ id: string; title: string }>) {
          const norm = row.title.trim().toLowerCase();
          if (norm && !existingByTitle.has(norm)) {
            existingByTitle.set(norm, row.id);
          }
        }
      }

      let addedCount = 0;
      let linkedCount = 0;
      for (let idx = 0; idx < missing.length; idx += 1) {
        const ing = missing[idx];
        const norm = ing.name.trim().toLowerCase();
        const existingId = existingByTitle.get(norm);
        if (existingId) {
          if (ing.grocery_item_id !== existingId) {
            await supabase
              .from('recipe_ingredients')
              .update({ grocery_item_id: existingId })
              .eq('id', ing.id);
          }
          linkedCount += 1;
          continue;
        }
        const { data: inserted, error: insertErr } = await supabase
          .from('list_items')
          .insert({
            list_id: groceryListId,
            title: ing.name.trim(),
            notes: `For recipe: ${recipe.title}`,
            is_checked: false,
            metadata: normalizeGroceryMetadata({
              quantity: ing.quantity,
              aisle: ing.aisle,
              brand: ing.brand,
              productTags: ing.product_tags,
            }),
            sort_order: 1000 + idx,
            created_by: currentUserId || null,
            updated_by: currentUserId || null,
          })
          .select('id')
          .single();
        if (insertErr || !inserted) {
          setPushError("Couldn't add all ingredients right now.");
          continue;
        }
        const newId = (inserted as { id: string }).id;
        existingByTitle.set(norm, newId);
        await supabase
          .from('recipe_ingredients')
          .update({ grocery_item_id: newId })
          .eq('id', ing.id);
        addedCount += 1;
      }

      if (addedCount > 0 || linkedCount > 0) {
        setPushedLabelByRecipe((prev) => ({
          ...prev,
          [recipe.id]:
            addedCount > 0
              ? `Added ${addedCount}`
              : `Already on list (${linkedCount})`,
        }));
      }
    } catch {
      setPushError("Couldn't add ingredients right now.");
    } finally {
      setPushingRecipeId(null);
    }
  }

  if (size === 'xs') {
    const lead = sortedRecipes[0] ?? null;
    return (
      <Link
        href="/tools/cookbook"
        className="vine-box-sm flex h-full min-h-[92px] min-w-0 flex-col justify-between gap-1.5 rounded-3xl bg-surface p-2.5 shadow-xs transition hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
      >
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-blush-soft text-ink">
              <ChefHat className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <WidgetTitle as="span" className="text-xs font-bold text-ink">
              Cookbook
            </WidgetTitle>
          </div>
          <span className="shrink-0 rounded-full bg-surface-muted px-1.5 py-0.5 text-[10px] font-bold text-ink">
            {recipes.length}
          </span>
        </div>
        <p className="truncate text-[11px] font-medium text-ink-muted">
          {nextMeal ? nextMeal.title : lead ? lead.title : 'Add a recipe'}
        </p>
      </Link>
    );
  }

  if (size === 'sm') {
    const lead = sortedRecipes[0] ?? null;
    return (
      <article
        className={`vine-box-sm flex h-full min-w-0 flex-col justify-between gap-1.5 rounded-3xl bg-surface shadow-xs ${
          isBento ? 'min-h-[138px] p-2.5' : 'min-h-[172px] p-3.5'
        }`}
      >
        <div className="flex items-center justify-between gap-1.5">
          <Link
            href="/tools/cookbook"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-blush-soft text-ink hover:opacity-90"
            aria-label="Open Cookbook"
          >
            <ChefHat className="h-4 w-4" aria-hidden="true" />
          </Link>
          <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-bold text-ink">
            {recipes.length}
          </span>
        </div>

        <Link href="/tools/cookbook" className="min-w-0 hover:opacity-80">
          <WidgetTitle as="p" className="text-sm font-bold text-ink">
            Cookbook
          </WidgetTitle>
          <p className="mt-0.5 truncate text-[11px] text-ink-muted">
            {nextMeal
              ? `${nextMeal.label}: ${nextMeal.title}`
              : lead
                ? lead.title
                : 'Add your first recipe'}
          </p>
        </Link>

        <Link
          href="/tools/cookbook?tab=meal-ideas"
          className="inline-flex h-7 items-center justify-center gap-1 rounded-full bg-sage-soft px-2 text-[11px] font-semibold text-sage-ink transition hover:opacity-90"
        >
          <Sparkles className="h-3 w-3" aria-hidden="true" />
          Meal Ideas
        </Link>
      </article>
    );
  }

  if (size === 'tall') {
    const shownTall = sortedRecipes.slice(0, 4);
    return (
      <article className="vine-box-sm flex h-full min-h-[260px] min-w-0 flex-col gap-2 rounded-3xl bg-surface p-2.5 shadow-xs">
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-blush-soft text-ink">
              <ChefHat className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <WidgetTitle as="h3" className="text-sm font-bold text-ink">
              Cookbook
            </WidgetTitle>
          </div>
          <Link
            href="/tools/cookbook?tab=meal-ideas"
            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-sage-soft px-2 py-0.5 text-[10px] font-semibold text-sage-ink hover:opacity-90"
          >
            <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
            Ideas
          </Link>
        </div>

        {pushError && (
        <p
          role="alert"
          className="rounded-xl bg-blush-soft px-2.5 py-1.5 text-[11px] font-medium text-ink"
        >
          {pushError}
        </p>
      )}

      {nextMeal && (
          <div className="rounded-xl bg-canvas px-2 py-1.5 text-[11px]">
            <p className="text-[9px] font-bold uppercase tracking-wide text-sage-ink">
              {nextMeal.label}
            </p>
            <p className="truncate font-semibold text-ink">{nextMeal.title}</p>
          </div>
        )}

        {shownTall.length === 0 ? (
          <div className="flex flex-1 items-center justify-center rounded-2xl border border-dashed border-border-subtle bg-canvas/70 px-2 py-4 text-center text-[11px] text-ink-muted">
            No recipes yet
          </div>
        ) : (
          <ul className="flex flex-1 flex-col divide-y divide-border-subtle/60">
            {shownTall.map((recipe) => {
              const summary = summarizeRecipePantry(
                ingredientsByRecipe.get(recipe.id) ?? []
              );
              return (
                <li key={recipe.id} className="min-w-0 py-1.5">
                  <Link
                    href="/tools/cookbook"
                    className="flex items-center justify-between gap-1.5 text-xs transition hover:opacity-80"
                  >
                    <span className="min-w-0 truncate font-semibold text-ink">
                      {recipe.title}
                    </span>
                    {summary.totalCount > 0 && (
                      <span className="shrink-0 rounded-full bg-sage-soft px-1.5 py-0.5 text-[10px] font-bold text-sage-ink">
                        {summary.needCount > 0
                          ? `Need ${summary.needCount}`
                          : 'Ready'}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </article>
    );
  }

  const shown = sortedRecipes.slice(0, size === 'lg' ? 5 : 3);

  return (
    <article
      className={`vine-box flex h-full min-w-0 flex-col rounded-3xl bg-surface shadow-xs ${
        isBento ? 'gap-2 p-3' : 'gap-3 p-4 sm:p-5'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span
            className={`flex shrink-0 items-center justify-center bg-blush-soft text-ink ${
              isBento ? 'h-8 w-8 rounded-xl' : 'h-9 w-9 rounded-2xl'
            }`}
          >
            <ChefHat className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <WidgetTitle
              as="h3"
              className={`font-bold text-ink ${
                isBento ? 'text-sm' : 'text-base'
              }`}
            >
              Recipe Cookbook
            </WidgetTitle>
            {!isBento && (
              <p className="text-[11px] font-medium text-ink-muted">
                {recipes.length === 0
                  ? 'Add recipes or plan meals'
                  : `${recipes.length} saved recipe${recipes.length === 1 ? '' : 's'}`}
              </p>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Link
            href="/tools/cookbook?tab=meal-ideas"
            className="inline-flex h-7 items-center gap-1 rounded-full border border-border-subtle bg-canvas px-2.5 text-[11px] font-semibold text-ink transition hover:bg-sage-soft hover:text-sage-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            Meal Ideas
          </Link>
          <Link
            href="/tools/cookbook"
            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-sage-soft px-2.5 py-1 text-xs font-semibold text-sage-ink transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            Open
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {pushError && (
        <p
          role="alert"
          className="rounded-xl bg-blush-soft px-2.5 py-1.5 text-[11px] font-medium text-ink"
        >
          {pushError}
        </p>
      )}

      {nextMeal && (
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-sage-soft/55 px-3 py-1.5 text-xs">
          <span className="shrink-0 text-[10px] font-bold uppercase tracking-wide text-sage-ink">
            {nextMeal.label}
          </span>
          <span className="min-w-0 truncate font-semibold text-ink">
            {nextMeal.title}
          </span>
        </div>
      )}

      {shown.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border-subtle bg-canvas/70 px-3 py-3 text-center text-xs text-ink-muted">
          No recipes saved yet — open Cookbook or try Meal Ideas.
        </p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {shown.map((recipe) => {
            const summary = summarizeRecipePantry(
              ingredientsByRecipe.get(recipe.id) ?? []
            );
            const totalTime = formatTotalMinutes(
              recipe.prep_minutes,
              recipe.cook_minutes
            );
            const pushedLabel = pushedLabelByRecipe[recipe.id];
            const isPushing = pushingRecipeId === recipe.id;

            return (
              <li
                key={recipe.id}
                className={`flex items-center justify-between gap-2 rounded-2xl bg-canvas/75 text-xs ${
                  isBento ? 'px-2.5 py-1.5' : 'px-3 py-2'
                }`}
              >
                <Link
                  href="/tools/cookbook"
                  className="min-w-0 flex-1 transition hover:opacity-80"
                >
                  <p className="flex items-center gap-1 truncate font-semibold text-ink">
                    {recipe.is_favorite && (
                      <Star className="h-3 w-3 shrink-0" aria-hidden="true" />
                    )}
                    <span className="truncate">{recipe.title}</span>
                  </p>
                  <p className="truncate text-[10px] text-ink-muted">
                    {getRecipeTemplate(recipe.template_type).label}
                    {totalTime ? ` · ${totalTime}` : ''}
                  </p>
                </Link>
                <div className="flex shrink-0 items-center gap-1">
                  {summary.needCount > 0 && groceryListId ? (
                    <button
                      type="button"
                      disabled={isPushing || Boolean(pushedLabel)}
                      onClick={() => void handlePushMissing(recipe)}
                      className="inline-flex h-6 items-center gap-1 rounded-full bg-sage-soft px-2 text-[10px] font-bold text-sage-ink transition hover:opacity-90 disabled:opacity-60"
                    >
                      {isPushing ? (
                        <Loader2
                          className="h-2.5 w-2.5 animate-spin"
                          aria-hidden="true"
                        />
                      ) : pushedLabel ? (
                        <Check className="h-2.5 w-2.5" aria-hidden="true" />
                      ) : (
                        <Plus className="h-2.5 w-2.5" aria-hidden="true" />
                      )}
                      {pushedLabel || 'Groceries'}
                    </button>
                  ) : summary.totalCount > 0 ? (
                    <span className="shrink-0 rounded-full bg-sage-soft px-2 py-0.5 text-[10px] font-bold text-sage-ink">
                      {summary.needCount > 0
                        ? `Need ${summary.needCount}`
                        : 'Ready'}
                    </span>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </article>
  );
}
