import { redirect } from 'next/navigation';
import { CookbookTool } from '@/components/tools/cookbook-tool';
import { presignKeysSafe } from '@/lib/storage/server-presign';
import { requireHouseholdUser } from '@/lib/supabase/server';
import type {
  ListItemRow,
  ListRow,
  MealPlanRow,
  RecipeIngredientRow,
  RecipeRow,
} from '@/lib/types/domain';

export const dynamic = 'force-dynamic';

export default async function CookbookPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const auth = await requireHouseholdUser();
  if (!auth) {
    redirect('/login');
  }
  const resolvedSearchParams = await searchParams;
  const rawTab =
    typeof resolvedSearchParams.tab === 'string'
      ? resolvedSearchParams.tab
      : '';
  const initialTab =
    rawTab === 'meal-ideas' || rawTab === 'meal-plan' ? rawTab : 'recipes';

  const [recipesRes, listsRes, mealPlansRes] = await Promise.all([
    auth.supabase
      .from('recipes')
      .select('*, recipe_ingredients(*)')
      .order('is_favorite', { ascending: false })
      .order('updated_at', { ascending: false }),
    auth.supabase
      .from('lists')
      .select('*, list_items(*)')
      .or('slug.eq.groceries,type.eq.grocery')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    auth.supabase
      .from('meal_plans')
      .select('*')
      .order('meal_date', { ascending: true }),
  ]);

  const rawLists = (
    !listsRes.error && Array.isArray(listsRes.data) ? listsRes.data : []
  ) as Array<ListRow & { list_items?: ListItemRow[] }>;
  const matchedList =
    rawLists.find((l) => l.slug === 'groceries') ??
    rawLists.find((l) => l.type === 'grocery') ??
    null;

  let groceryList: ListRow | null = null;
  let initialGroceryItems: ListItemRow[] = [];
  if (matchedList) {
    const { list_items: embeddedItems, ...listOnly } = matchedList;
    groceryList = listOnly;
    initialGroceryItems = (Array.isArray(embeddedItems) ? embeddedItems : [])
      .slice()
      .sort((a, b) => {
        if (a.is_checked !== b.is_checked) return a.is_checked ? 1 : -1;
        return a.sort_order - b.sort_order;
      });
  }

  const rawRecipes = (
    !recipesRes.error && Array.isArray(recipesRes.data) ? recipesRes.data : []
  ) as Array<RecipeRow & { recipe_ingredients?: RecipeIngredientRow[] }>;
  const initialRecipes: RecipeRow[] = [];
  const initialIngredients: RecipeIngredientRow[] = [];
  for (const raw of rawRecipes) {
    const { recipe_ingredients: embeddedIngs, ...recipe } = raw;
    initialRecipes.push(recipe);
    if (Array.isArray(embeddedIngs)) {
      initialIngredients.push(...embeddedIngs);
    }
  }
  initialIngredients.sort((a, b) => {
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
    return a.created_at.localeCompare(b.created_at);
  });

  const initialMealPlans = (
    !mealPlansRes.error && Array.isArray(mealPlansRes.data)
      ? mealPlansRes.data
      : []
  ) as MealPlanRow[];

  const initialPhotoUrls = await presignKeysSafe(
    initialRecipes.map((r) => r.photo_key)
  );

  return (
    <CookbookTool
      currentUserId={auth.user.id}
      groceryList={groceryList}
      initialGroceryItems={initialGroceryItems}
      initialRecipes={initialRecipes}
      initialIngredients={initialIngredients}
      initialMealPlans={initialMealPlans}
      initialTab={initialTab}
      initialPhotoUrls={initialPhotoUrls}
    />
  );
}
