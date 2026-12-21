import { findMatchingUncheckedGroceryItem } from '@/lib/tools/cookbook';
import type {
  ListItemRow,
  MealPlanRow,
  MealSlot,
  RecipeIngredientRow,
  RecipeRow,
} from '@/lib/types/domain';

export interface MealSlotMeta {
  slot: MealSlot;
  label: string;
  startHour: number;
  startMinute: number;
  durationMinutes: number;
  badgeClass: string;
}

export const MEAL_SLOTS: readonly MealSlotMeta[] = [
  {
    slot: 'breakfast',
    label: 'Breakfast',
    startHour: 8,
    startMinute: 30,
    durationMinutes: 45,
    badgeClass: 'bg-[#FDF3D1] text-[#7A5B10] dark:bg-amber-900/40 dark:text-amber-200',
  },
  {
    slot: 'lunch',
    label: 'Lunch',
    startHour: 12,
    startMinute: 30,
    durationMinutes: 45,
    badgeClass: 'bg-sage-soft text-sage-ink',
  },
  {
    slot: 'dinner',
    label: 'Dinner',
    startHour: 18,
    startMinute: 0,
    durationMinutes: 60,
    badgeClass: 'bg-blush-soft text-ink',
  },
  {
    slot: 'snack',
    label: 'Snack',
    startHour: 15,
    startMinute: 30,
    durationMinutes: 30,
    badgeClass: 'bg-surface-muted text-ink-muted',
  },
] as const;

export function getMealSlotMeta(slot: MealSlot): MealSlotMeta {
  return MEAL_SLOTS.find((entry) => entry.slot === slot) ?? MEAL_SLOTS[2];
}

export function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateKey(dateKey: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!match) return new Date();
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0);
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const dt = parseDateKey(dateKey);
  dt.setDate(dt.getDate() + deltaDays);
  return toLocalDateKey(dt);
}

export interface WeekDayInfo {
  dateKey: string;
  weekdayShort: string;
  monthDay: string;
  isToday: boolean;
}

export function getWeekDays(anchorDateKey: string, todayKey?: string): WeekDayInfo[] {
  const anchor = parseDateKey(anchorDateKey);
  const sunday = new Date(anchor);
  sunday.setDate(anchor.getDate() - anchor.getDay());
  const effectiveToday = todayKey ?? toLocalDateKey(new Date());

  const days: WeekDayInfo[] = [];
  for (let i = 0; i < 7; i += 1) {
    const dt = new Date(sunday);
    dt.setDate(sunday.getDate() + i);
    const dateKey = toLocalDateKey(dt);
    days.push({
      dateKey,
      weekdayShort: dt.toLocaleDateString('en-US', { weekday: 'short' }),
      monthDay: dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      isToday: dateKey === effectiveToday,
    });
  }
  return days;
}

export function buildMealCalendarEventPayload(
  plan: { meal_date: string; meal_slot: MealSlot; notes?: string | null },
  mealTitle: string,
  timeZone: string
): {
  title: string;
  description: string | null;
  category: string;
  all_day: false;
  start_at: string;
  end_at: string;
  timezone: string;
  sync_to_google: true;
  reminder_offsets: number[];
} {
  const meta = getMealSlotMeta(plan.meal_slot);
  const base = parseDateKey(plan.meal_date);
  base.setHours(meta.startHour, meta.startMinute, 0, 0);
  const end = new Date(base.getTime() + meta.durationMinutes * 60_000);

  return {
    title: `${meta.label}: ${mealTitle}`,
    description: plan.notes?.trim() || 'Planned in Mab\'s Place Cookbook',
    category: 'Meal',
    all_day: false,
    start_at: base.toISOString(),
    end_at: end.toISOString(),
    timezone: timeZone || 'America/New_York',
    sync_to_google: true,
    reminder_offsets: [60],
  };
}

export interface AggregatedMissingIngredient {
  normalizedKey: string;
  name: string;
  quantity: string | null;
  aisle: string | null;
  brand: string | null;
  productTags: string[];
  recipeTitles: string[];
}

export function collectWeeklyMissingIngredients(
  weekPlans: readonly MealPlanRow[],
  recipesById: ReadonlyMap<string, RecipeRow>,
  ingredientsByRecipeId: ReadonlyMap<string, readonly RecipeIngredientRow[]>,
  existingGroceryItems: readonly ListItemRow[],
  groceryListId: string | null
): AggregatedMissingIngredient[] {
  const map = new Map<string, AggregatedMissingIngredient>();

  for (const plan of weekPlans) {
    if (!plan.recipe_id) continue;
    const recipe = recipesById.get(plan.recipe_id);
    const ingredients = ingredientsByRecipeId.get(plan.recipe_id) ?? [];
    const recipeTitle = recipe?.title ?? plan.custom_title ?? 'Planned meal';

    for (const ing of ingredients) {
      if (ing.have_status !== 'need') continue;
      const cleanName = ing.name.trim();
      if (!cleanName) continue;
      if (
        groceryListId &&
        findMatchingUncheckedGroceryItem(
          [...existingGroceryItems],
          cleanName,
          groceryListId
        )
      ) {
        continue;
      }

      const key = cleanName.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        if (!existing.recipeTitles.includes(recipeTitle)) {
          existing.recipeTitles.push(recipeTitle);
        }
        if (
          ing.quantity &&
          existing.quantity &&
          !existing.quantity.includes(ing.quantity)
        ) {
          existing.quantity = `${existing.quantity} + ${ing.quantity}`;
        } else if (!existing.quantity && ing.quantity) {
          existing.quantity = ing.quantity;
        }
        if (!existing.aisle && ing.aisle) existing.aisle = ing.aisle;
        if (!existing.brand && ing.brand) existing.brand = ing.brand;
        continue;
      }

      map.set(key, {
        normalizedKey: key,
        name: cleanName,
        quantity: ing.quantity,
        aisle: ing.aisle,
        brand: ing.brand,
        productTags: ing.product_tags ?? [],
        recipeTitles: [recipeTitle],
      });
    }
  }

  return Array.from(map.values());
}
