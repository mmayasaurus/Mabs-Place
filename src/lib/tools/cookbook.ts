import type {
  ListItemRow,
  RecipeIngredientRow,
  RecipeTemplateType,
} from '@/lib/types/domain';
import { normalizeGroceryItemKey } from '@/lib/tools/grocery-compare';

export interface RecipeTemplate {
  type: RecipeTemplateType;
  label: string;
  description: string;
  defaultServings: string;
  defaultPrepMinutes: number;
  defaultCookMinutes: number;
  defaultTags: string[];
  starterIngredients: Array<{ name: string; quantity: string; aisle: string }>;
  starterSteps: string[];
}

export const RECIPE_TEMPLATES: readonly RecipeTemplate[] = [
  {
    type: 'weeknight',
    label: 'Weeknight Dinner',
    description: 'Fast skillet, pasta, or sheet-pan favorites',
    defaultServings: '4',
    defaultPrepMinutes: 15,
    defaultCookMinutes: 25,
    defaultTags: ['Dinner', 'Quick'],
    starterIngredients: [
      { name: 'Olive oil', quantity: '2 tbsp', aisle: 'Pantry' },
      { name: 'Garlic cloves', quantity: '3', aisle: 'Produce' },
    ],
    starterSteps: [
      'Prep and chop all ingredients before heating the pan.',
      'Cook aromatics gently until fragrant.',
      'Combine main ingredients, season to taste, and serve warm.',
    ],
  },
  {
    type: 'soup_stew',
    label: 'Cozy Soup & Stew',
    description: 'Simmered bowls perfect for chilly nights',
    defaultServings: '6',
    defaultPrepMinutes: 20,
    defaultCookMinutes: 45,
    defaultTags: ['Soup', 'Cozy'],
    starterIngredients: [
      { name: 'Yellow onion', quantity: '1', aisle: 'Produce' },
      { name: 'Broth', quantity: '4 cups', aisle: 'Pantry' },
    ],
    starterSteps: [
      'Sauté onion, carrots, and celery in olive oil or butter until soft.',
      'Add garlic, herbs, and spices, then pour in broth.',
      'Simmer gently until flavors meld; adjust salt and serve with bread.',
    ],
  },
  {
    type: 'baking',
    label: 'Baking & Sweets',
    description: 'Cookies, loaves, pies, and weekend treats',
    defaultServings: '12',
    defaultPrepMinutes: 20,
    defaultCookMinutes: 30,
    defaultTags: ['Baking', 'Sweet'],
    starterIngredients: [
      { name: 'All-purpose flour', quantity: '2 cups', aisle: 'Baking' },
      { name: 'Unsalted butter', quantity: '1/2 cup', aisle: 'Dairy & Eggs' },
    ],
    starterSteps: [
      'Preheat oven and line or grease baking pan.',
      'Whisk dry ingredients in one bowl and cream wet ingredients in another.',
      'Fold together gently, bake until golden, and cool on a wire rack.',
    ],
  },
  {
    type: 'slow_cooker',
    label: 'Slow Cooker',
    description: 'Set-it-and-forget-it comforting meals',
    defaultServings: '6',
    defaultPrepMinutes: 15,
    defaultCookMinutes: 240,
    defaultTags: ['Slow Cooker', 'Make Ahead'],
    starterIngredients: [
      { name: 'Seasoning blend', quantity: '2 tsp', aisle: 'Pantry' },
    ],
    starterSteps: [
      'Add base aromatics and protein to the slow cooker.',
      'Pour in sauce or broth and stir evenly.',
      'Cook on Low 6–8 hours or High 3–4 hours until tender.',
    ],
  },
  {
    type: 'breakfast',
    label: 'Breakfast & Brunch',
    description: 'Lazy weekend pancakes, eggs, and oats',
    defaultServings: '2',
    defaultPrepMinutes: 10,
    defaultCookMinutes: 15,
    defaultTags: ['Breakfast', 'Brunch'],
    starterIngredients: [
      { name: 'Eggs', quantity: '2', aisle: 'Dairy & Eggs' },
    ],
    starterSteps: [
      'Warm skillet or griddle over medium-low heat.',
      'Mix batter or whisk eggs with a pinch of salt.',
      'Cook until set and plate with your favorite toppings.',
    ],
  },
  {
    type: 'cocktail_drink',
    label: 'Drink / Snack',
    description: 'Tea blends, mocktails, dips, and movie snacks',
    defaultServings: '2',
    defaultPrepMinutes: 5,
    defaultCookMinutes: 0,
    defaultTags: ['Snack', 'Drink'],
    starterIngredients: [],
    starterSteps: [
      'Chill glasses or prep serving bowl.',
      'Combine ingredients, taste for balance, and garnish.',
    ],
  },
  {
    type: 'custom',
    label: 'Blank Recipe',
    description: 'Start from scratch with your own format',
    defaultServings: '2',
    defaultPrepMinutes: 10,
    defaultCookMinutes: 20,
    defaultTags: [],
    starterIngredients: [],
    starterSteps: [],
  },
] as const;

export function getRecipeTemplate(type: RecipeTemplateType): RecipeTemplate {
  return (
    RECIPE_TEMPLATES.find((tpl) => tpl.type === type) ?? RECIPE_TEMPLATES[6]
  );
}

export function normalizeIngredientTitle(name: string): string {
  return normalizeGroceryItemKey(name);
}

export function findMatchingUncheckedGroceryItem(
  items: ListItemRow[],
  ingredientName: string,
  groceryListId?: string | null
): ListItemRow | null {
  const targetKey = normalizeIngredientTitle(ingredientName);
  if (!targetKey) return null;
  return (
    items.find(
      (item) =>
        !item.is_checked &&
        (!groceryListId || item.list_id === groceryListId) &&
        normalizeIngredientTitle(item.title) === targetKey
    ) ?? null
  );
}

export function formatIngredientLine(
  ingredient: Pick<RecipeIngredientRow, 'name' | 'quantity' | 'brand'>
): string {
  const parts: string[] = [];
  if (ingredient.quantity?.trim()) {
    parts.push(ingredient.quantity.trim());
  }
  const label = ingredient.brand?.trim()
    ? `${ingredient.name.trim()} (${ingredient.brand.trim()})`
    : ingredient.name.trim();
  parts.push(label);
  return parts.join(' · ');
}

export function summarizeRecipePantry(
  ingredients: Array<Pick<RecipeIngredientRow, 'have_status'>>
): { haveCount: number; needCount: number; totalCount: number } {
  let haveCount = 0;
  let needCount = 0;
  for (const ing of ingredients) {
    if (ing.have_status === 'have') {
      haveCount += 1;
    } else {
      needCount += 1;
    }
  }
  return { haveCount, needCount, totalCount: haveCount + needCount };
}

export function formatTotalMinutes(
  prepMinutes: number | null,
  cookMinutes: number | null
): string | null {
  const total = (prepMinutes ?? 0) + (cookMinutes ?? 0);
  if (total <= 0) return null;
  if (total < 60) return `${total}m`;
  const hrs = Math.floor(total / 60);
  const mins = total % 60;
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}
