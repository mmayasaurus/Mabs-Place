'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  CalendarCheck2,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Plus,
  ShoppingBasket,
  Sparkles,
  Trash2,
  X,
} from '@/components/icons';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import { normalizeGroceryMetadata } from '@/lib/lists/schemas';
import {
  MEAL_SLOTS,
  buildMealCalendarEventPayload,
  collectWeeklyMissingIngredients,
  getMealSlotMeta,
  getWeekDays,
  shiftDateKey,
  toLocalDateKey,
} from '@/lib/tools/meal-plan';
import type {
  ListItemRow,
  ListRow,
  MealPlanRow,
  MealSlot,
  RecipeIngredientRow,
  RecipeRow,
} from '@/lib/types/domain';

const PLANNING_DATE_FORMATTER = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

function formatPlanningDate(dateKey: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return dateKey;
  return PLANNING_DATE_FORMATTER.format(
    new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  );
}

export interface MealPlannerPanelProps {
  currentUserId: string;
  recipes: RecipeRow[];
  ingredients: RecipeIngredientRow[];
  mealPlans: MealPlanRow[];
  onMealPlansChange: (next: MealPlanRow[]) => void;
  groceryList: ListRow | null;
  groceryItems: ListItemRow[];
  onGroceryItemsChange: (next: ListItemRow[]) => void;
  preselectedRecipeId?: string | null;
  onClearPreselectedRecipe?: () => void;
}

export function MealPlannerPanel({
  currentUserId,
  recipes,
  ingredients,
  mealPlans,
  onMealPlansChange,
  groceryList,
  groceryItems,
  onGroceryItemsChange,
  preselectedRecipeId = null,
  onClearPreselectedRecipe,
}: MealPlannerPanelProps) {
  const [todayKey, setTodayKey] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [weekAnchor, setWeekAnchor] = useState(todayKey);
  useEffect(() => {
    const localKey = toLocalDateKey(new Date());
    setTodayKey(localKey);
    setWeekAnchor((prev) => (prev === todayKey ? localKey : prev));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [planningDate, setPlanningDate] = useState<string | null>(
    preselectedRecipeId ? todayKey : null
  );
  const [selectedRecipeId, setSelectedRecipeId] = useState<string>(
    preselectedRecipeId ?? ''
  );
  const [customTitle, setCustomTitle] = useState('');
  const [mealSlot, setMealSlot] = useState<MealSlot>('dinner');
  const [addToCalendar, setAddToCalendar] = useState(true);
  const [saving, setSaving] = useState(false);
  const [batchAdding, setBatchAdding] = useState(false);
  const [smartMerging, setSmartMerging] = useState(false);
  const [pendingDeletePlan, setPendingDeletePlan] =
    useState<MealPlanRow | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const weekDays = useMemo(
    () => getWeekDays(weekAnchor, todayKey),
    [weekAnchor, todayKey]
  );
  const weekDateSet = useMemo(
    () => new Set(weekDays.map((d) => d.dateKey)),
    [weekDays]
  );
  const recipesById = useMemo(
    () => new Map(recipes.map((r) => [r.id, r])),
    [recipes]
  );
  const ingredientsByRecipeId = useMemo(() => {
    const map = new Map<string, RecipeIngredientRow[]>();
    for (const ing of ingredients) {
      const arr = map.get(ing.recipe_id) ?? [];
      arr.push(ing);
      map.set(ing.recipe_id, arr);
    }
    return map;
  }, [ingredients]);

  const weekPlans = useMemo(
    () => mealPlans.filter((p) => weekDateSet.has(p.meal_date)),
    [mealPlans, weekDateSet]
  );

  const missingIngredients = useMemo(
    () =>
      collectWeeklyMissingIngredients(
        weekPlans,
        recipesById,
        ingredientsByRecipeId,
        groceryItems,
        groceryList?.id ?? null
      ),
    [weekPlans, recipesById, ingredientsByRecipeId, groceryItems, groceryList]
  );

  const effectivePlanningDate =
    planningDate ?? (preselectedRecipeId ? todayKey : null);
  const effectiveRecipeId = preselectedRecipeId ?? selectedRecipeId;

  function openPlanForm(dateKey: string) {
    setPlanningDate(dateKey);
    setCustomTitle('');
    setMealSlot('dinner');
    setAddToCalendar(true);
    setErrorMsg(null);
  }

  function closePlanForm() {
    setPlanningDate(null);
    setSelectedRecipeId('');
    setCustomTitle('');
    onClearPreselectedRecipe?.();
  }

  async function handleSaveMeal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!effectivePlanningDate) return;
    const pickedRecipe = effectiveRecipeId
      ? recipesById.get(effectiveRecipeId) ?? null
      : null;
    const mealTitle = pickedRecipe?.title ?? customTitle.trim();
    if (!mealTitle) {
      setErrorMsg('Pick a recipe or enter a meal name.');
      return;
    }

    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setErrorMsg('Reconnect to save meal plans.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      let calendarEventId: string | null = null;
      if (addToCalendar) {
        const tz =
          Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York';
        const payload = buildMealCalendarEventPayload(
          { meal_date: effectivePlanningDate, meal_slot: mealSlot },
          mealTitle,
          tz
        );
        try {
          const calRes = await fetch('/api/calendar/events', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          if (calRes.ok) {
            const calBody = (await calRes.json().catch(() => null)) as {
              event?: { id?: string };
              id?: string;
            } | null;
            calendarEventId = calBody?.event?.id ?? calBody?.id ?? null;
          }
        } catch {
          // Proceed saving the meal plan even if calendar sync fails.
        }
      }

      const { data, error } = await supabase
        .from('meal_plans')
        .insert({
          meal_date: effectivePlanningDate,
          meal_slot: mealSlot,
          recipe_id: pickedRecipe?.id ?? null,
          custom_title: pickedRecipe ? null : mealTitle,
          calendar_event_id: calendarEventId,
          created_by: currentUserId || null,
        })
        .select('*')
        .single();

      if (error || !data) {
        setErrorMsg("Couldn't save that meal plan right now.");
        return;
      }

      const created = data as MealPlanRow;
      onMealPlansChange(
        mealPlans.some((entry) => entry.id === created.id)
          ? mealPlans
          : [...mealPlans, created]
      );
      setStatusMsg(
        calendarEventId
          ? `Planned "${mealTitle}" and added it to your Calendar!`
          : `Planned "${mealTitle}"!`
      );
      closePlanForm();
    } finally {
      setSaving(false);
    }
  }

  async function handleRemovePlan(plan: MealPlanRow) {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setErrorMsg('Reconnect to remove meal plans.');
      return;
    }
    const { error } = await supabase.from('meal_plans').delete().eq('id', plan.id);
    if (error) {
      setErrorMsg("Couldn't remove that meal plan.");
      return;
    }
    onMealPlansChange(mealPlans.filter((entry) => entry.id !== plan.id));
    if (plan.calendar_event_id) {
      void fetch(`/api/calendar/events?id=${encodeURIComponent(plan.calendar_event_id)}`, {
        method: 'DELETE',
      }).catch(() => {});
    }
  }

  async function handleBatchAddToGroceries() {
    if (!groceryList || missingIngredients.length === 0) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setErrorMsg('Reconnect to add ingredients to Groceries.');
      return;
    }

    setBatchAdding(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const maxSort = groceryItems.reduce(
        (max, item) => (item.sort_order > max ? item.sort_order : max),
        0
      );
      const rows = missingIngredients.map((ing, idx) => ({
        list_id: groceryList.id,
        title: ing.name,
        notes: `Meal plan: ${ing.recipeTitles.join(', ')}`,
        is_checked: false,
        metadata: normalizeGroceryMetadata({
          quantity: ing.quantity,
          aisle: ing.aisle,
          brand: ing.brand,
          productTags: ing.productTags,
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
        setErrorMsg("Couldn't add missing ingredients to Groceries.");
        return;
      }

      onGroceryItemsChange([...groceryItems, ...(data as ListItemRow[])]);
      setStatusMsg(
        `Added ${data.length} ingredient${data.length === 1 ? '' : 's'} to Groceries!`
      );
    } finally {
      setBatchAdding(false);
    }
  }

  async function handleSmartMergeToGroceries() {
    if (!groceryList || missingIngredients.length === 0) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setErrorMsg('Reconnect to merge ingredients.');
      return;
    }

    setSmartMerging(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      let mergedRows: Array<{
        name: string;
        quantity: string | null;
        aisle: string | null;
        recipeTitles: string[];
      }> = missingIngredients.map((ing) => ({
        name: ing.name,
        quantity: ing.quantity,
        aisle: ing.aisle,
        recipeTitles: ing.recipeTitles,
      }));

      let didAiMerge = false;
      try {
        const aiRes = await fetch('/api/ai/cookbook/merge-groceries', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ ingredients: mergedRows }),
        });
        const aiData = (await aiRes.json().catch(() => null)) as {
          merged?: typeof mergedRows;
        } | null;
        if (aiRes.ok && Array.isArray(aiData?.merged) && aiData.merged.length > 0) {
          mergedRows = aiData.merged;
          didAiMerge = true;
        }
      } catch {
        // Fall back gracefully to unmerged list.
      }

      const maxSort = groceryItems.reduce(
        (max, item) => (item.sort_order > max ? item.sort_order : max),
        0
      );
      const rows = mergedRows.map((ing, idx) => ({
        list_id: groceryList.id,
        title: ing.name,
        notes:
          ing.recipeTitles.length > 0
            ? `Meal plan: ${ing.recipeTitles.join(', ')}`
            : 'Meal plan',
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
        setErrorMsg("Couldn't add merged ingredients to Groceries.");
        return;
      }

      onGroceryItemsChange([...groceryItems, ...(data as ListItemRow[])]);
      setStatusMsg(
        didAiMerge
          ? `Smart-merged into ${data.length} Groceries item${data.length === 1 ? '' : 's'}.`
          : `Added ${data.length} Groceries item${data.length === 1 ? '' : 's'} (AI merge unavailable).`
      );
    } finally {
      setSmartMerging(false);
    }
  }

  const weekLabel = `${weekDays[0]?.monthDay ?? ''} – ${weekDays[6]?.monthDay ?? ''}`;

  return (
    <div className="flex flex-col gap-4">
      {/* Week Header & Batch Grocery Button */}
      <div className="vine-box flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-surface p-4 shadow-xs">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setWeekAnchor((prev) => shiftDateKey(prev, -7))}
            aria-label="Previous week"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border-subtle bg-canvas text-ink hover:bg-surface-muted"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <div className="text-center">
            <p className="text-sm font-bold text-ink">{weekLabel}</p>
            <button
              type="button"
              onClick={() => setWeekAnchor(todayKey)}
              className="text-[11px] font-semibold text-sage-ink hover:underline"
            >
              This week
            </button>
          </div>
          <button
            type="button"
            onClick={() => setWeekAnchor((prev) => shiftDateKey(prev, 7))}
            aria-label="Next week"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border-subtle bg-canvas text-ink hover:bg-surface-muted"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {missingIngredients.length >= 2 && (
            <button
              type="button"
              disabled={!groceryList || smartMerging || batchAdding}
              onClick={() => void handleSmartMergeToGroceries()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-sage/40 bg-sage-soft px-3.5 text-xs font-semibold text-sage-ink transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {smartMerging ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {smartMerging ? 'Merging…' : 'Smart Merge to Groceries'}
            </button>
          )}
          <button
            type="button"
            disabled={!groceryList || missingIngredients.length === 0 || batchAdding || smartMerging}
            onClick={() => void handleBatchAddToGroceries()}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-sage-ink px-4 text-xs font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-sage dark:text-canvas"
          >
            <ShoppingBasket className="h-4 w-4" aria-hidden="true" />
            {batchAdding
              ? 'Adding…'
              : `Add ${missingIngredients.length} missing ingredient${
                  missingIngredients.length === 1 ? '' : 's'
                } to Groceries`}
          </button>
        </div>
      </div>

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

      {/* Inline Plan Form */}
      {effectivePlanningDate && (
        <form
          onSubmit={(e) => void handleSaveMeal(e)}
          className="vine-box flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-ink">
              Plan a meal for {formatPlanningDate(effectivePlanningDate)}
            </h3>
            <button
              type="button"
              onClick={closePlanForm}
              aria-label="Close meal plan form"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-surface-muted text-ink"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink-muted">
              Meal slot
              <select
                value={mealSlot}
                onChange={(e) => setMealSlot(e.target.value as MealSlot)}
                className="rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink"
              >
                {MEAL_SLOTS.map((entry) => (
                  <option key={entry.slot} value={entry.slot}>
                    {entry.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs font-semibold text-ink-muted sm:col-span-2">
              Pick a recipe
              <select
                value={effectiveRecipeId}
                onChange={(e) => {
                  onClearPreselectedRecipe?.();
                  setSelectedRecipeId(e.target.value);
                }}
                className="rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink"
              >
                <option value="">Custom meal…</option>
                {recipes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {!effectiveRecipeId && (
            <input
              type="text"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder="e.g. Leftovers, Taco night, Takeout…"
              aria-label="Custom meal name"
              className="rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
            />
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-ink">
              <input
                type="checkbox"
                checked={addToCalendar}
                onChange={(e) => setAddToCalendar(e.target.checked)}
                className="h-4 w-4 rounded accent-sage"
              />
              Also add to shared Calendar
            </label>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-sage-ink px-4 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 dark:bg-sage dark:text-canvas"
            >
              <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
              {saving ? 'Saving…' : 'Save Meal'}
            </button>
          </div>
        </form>
      )}

      {/* 7-Day Grid */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-7">
        {weekDays.map((day) => {
          const dayPlans = weekPlans.filter((p) => p.meal_date === day.dateKey);
          return (
            <div
              key={day.dateKey}
              className={`vine-box-sm flex min-h-36 flex-col gap-2 rounded-3xl bg-surface p-3 ${
                day.isToday ? 'ring-2 ring-sage/60' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <div>
                  <p className="text-xs font-bold text-ink">
                    {day.weekdayShort}
                    {day.isToday ? ' · Today' : ''}
                  </p>
                  <p className="text-[11px] text-ink-muted">{day.monthDay}</p>
                </div>
                <button
                  type="button"
                  onClick={() => openPlanForm(day.dateKey)}
                  aria-label={`Plan meal for ${day.weekdayShort} ${day.monthDay}`}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-sage-soft text-sage-ink hover:opacity-90"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              {dayPlans.length === 0 ? (
                <p className="my-auto text-center text-[11px] text-ink-muted/80">
                  Nothing planned
                </p>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {dayPlans.map((plan) => {
                    const slotMeta = getMealSlotMeta(plan.meal_slot);
                    const recipe = plan.recipe_id
                      ? recipesById.get(plan.recipe_id)
                      : null;
                    const label = recipe?.title ?? plan.custom_title ?? 'Meal';
                    return (
                      <li
                        key={plan.id}
                        className="flex flex-col gap-1 rounded-2xl border border-border-subtle bg-canvas p-2"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${slotMeta.badgeClass}`}
                          >
                            {slotMeta.label}
                          </span>
                          <button
                            type="button"
                            onClick={() => setPendingDeletePlan(plan)}
                            aria-label={`Remove ${label}`}
                            className="inline-flex h-6 w-6 items-center justify-center rounded-full text-ink-muted hover:bg-blush-soft hover:text-ink"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                        <p className="line-clamp-2 text-xs font-semibold text-ink">
                          {label}
                        </p>
                        {plan.calendar_event_id && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-sage-ink">
                            <CalendarCheck2
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                            On Calendar
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </div>

      <ConfirmDialog
        open={Boolean(pendingDeletePlan)}
        title="Remove this planned meal?"
        description="This deletes the meal from your week plan and removes its linked calendar event if present."
        confirmLabel="Remove"
        tone="danger"
        onConfirm={() => {
          const target = pendingDeletePlan;
          setPendingDeletePlan(null);
          if (target) void handleRemovePlan(target);
        }}
        onCancel={() => setPendingDeletePlan(null)}
      />
    </div>
  );
}
