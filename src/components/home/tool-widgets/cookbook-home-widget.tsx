'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { ArrowRight, ChefHat, Star } from '@/components/icons';
import {
  formatTotalMinutes,
  getRecipeTemplate,
  summarizeRecipePantry,
} from '@/lib/tools/cookbook';
import type {
  HomeWidgetSize,
  RecipeIngredientRow,
  RecipeRow,
} from '@/lib/types/domain';

export interface CookbookHomeWidgetProps {
  size: HomeWidgetSize;
  recipes: RecipeRow[];
  ingredients: RecipeIngredientRow[];
}

export function CookbookHomeWidget({
  size,
  recipes,
  ingredients,
}: CookbookHomeWidgetProps) {
  const ingredientsByRecipe = useMemo(() => {
    const map = new Map<string, RecipeIngredientRow[]>();
    for (const ing of ingredients) {
      const list = map.get(ing.recipe_id) ?? [];
      list.push(ing);
      map.set(ing.recipe_id, list);
    }
    return map;
  }, [ingredients]);

  const sortedRecipes = useMemo(
    () =>
      [...recipes].sort((a, b) => {
        if (a.is_favorite !== b.is_favorite) return a.is_favorite ? -1 : 1;
        return b.updated_at.localeCompare(a.updated_at);
      }),
    [recipes]
  );

  if (size === 'xs') {
    const lead = sortedRecipes[0] ?? null;
    return (
      <Link
        href="/tools/cookbook"
        className="vine-box-sm flex h-full min-h-[92px] min-w-0 flex-col justify-between gap-1.5 rounded-3xl bg-surface p-2.5 shadow-xs transition hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
      >
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-blush-soft text-ink">
              <ChefHat className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="truncate text-xs font-bold text-ink">Cookbook</span>
          </div>
          <span className="shrink-0 rounded-full bg-surface-muted px-1.5 py-0.5 text-[10px] font-bold text-ink">
            {recipes.length}
          </span>
        </div>
        <p className="truncate text-[11px] font-medium text-ink-muted">
          {lead ? lead.title : 'Add a recipe'}
        </p>
      </Link>
    );
  }

  if (size === 'sm') {
    const lead = sortedRecipes[0] ?? null;
    return (
      <Link
        href="/tools/cookbook"
        className="vine-box-sm flex h-full min-h-[172px] min-w-0 flex-col justify-between rounded-3xl bg-surface p-3.5 shadow-xs transition hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
      >
        <div className="flex items-center justify-between gap-1.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blush-soft text-ink">
            <ChefHat className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-bold text-ink">
            {recipes.length}
          </span>
        </div>

        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-ink">Cookbook</p>
          <p className="mt-0.5 truncate text-[11px] text-ink-muted">
            {lead ? lead.title : 'Add your first recipe'}
          </p>
        </div>
      </Link>
    );
  }

  if (size === 'tall') {
    const shownTall = sortedRecipes.slice(0, 4);
    return (
      <article className="vine-box-sm flex h-full min-h-[260px] min-w-0 flex-col gap-2 rounded-3xl bg-surface p-2.5 shadow-xs">
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-blush-soft text-ink">
              <ChefHat className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <h3 className="truncate text-sm font-bold text-ink">Cookbook</h3>
          </div>
          <Link
            href="/tools/cookbook"
            className="shrink-0 text-[11px] font-semibold text-sage-ink hover:underline"
          >
            Open
          </Link>
        </div>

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
    <article className="vine-box flex h-full min-w-0 flex-col gap-3 rounded-3xl bg-surface p-4 shadow-xs sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-blush-soft text-ink">
            <ChefHat className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-base font-bold text-ink">
              Recipe Cookbook
            </h3>
            <p className="text-[11px] font-medium text-ink-muted">
              {recipes.length === 0
                ? 'Start your shared recipe box'
                : `${recipes.length} saved recipe${recipes.length === 1 ? '' : 's'}`}
            </p>
          </div>
        </div>
        <Link
          href="/tools/cookbook"
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-sage-soft px-2.5 py-1 text-xs font-semibold text-sage-ink transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
        >
          Open
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {shown.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border-subtle bg-canvas/70 px-3 py-4 text-center text-xs text-ink-muted">
          No recipes saved yet — tap Open to add one from a template.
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
            return (
              <li key={recipe.id}>
                <Link
                  href="/tools/cookbook"
                  className="flex items-center justify-between gap-2 rounded-2xl bg-canvas/75 px-3 py-2 text-xs transition hover:bg-surface-muted"
                >
                  <div className="min-w-0">
                    <p className="flex items-center gap-1 truncate font-semibold text-ink">
                      {recipe.is_favorite && (
                        <Star
                          className="h-3 w-3 shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <span className="truncate">{recipe.title}</span>
                    </p>
                    <p className="truncate text-[10px] text-ink-muted">
                      {getRecipeTemplate(recipe.template_type).label}
                      {totalTime ? ` · ${totalTime}` : ''}
                    </p>
                  </div>
                  {summary.totalCount > 0 && (
                    <span className="shrink-0 rounded-full bg-sage-soft px-2 py-0.5 text-[10px] font-bold text-sage-ink">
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
