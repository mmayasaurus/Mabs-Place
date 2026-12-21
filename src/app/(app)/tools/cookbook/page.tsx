import { redirect } from 'next/navigation';
import { CookbookTool } from '@/components/tools/cookbook-tool';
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

  const [recipesRes, ingredientsRes, listsRes, mealPlansRes] = await Promise.all([
    auth.supabase
      .from('recipes')
      .select('*')
      .order('is_favorite', { ascending: false })
      .order('updated_at', { ascending: false }),
    auth.supabase
      .from('recipe_ingredients')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    auth.supabase
      .from('lists')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    auth.supabase
      .from('meal_plans')
      .select('*')
      .order('meal_date', { ascending: true }),
  ]);

  const allLists = (
    !listsRes.error && Array.isArray(listsRes.data) ? listsRes.data : []
  ) as ListRow[];
  const groceryList =
    allLists.find((l) => l.slug === 'groceries') ??
    allLists.find((l) => l.type === 'grocery') ??
    null;

  let initialGroceryItems: ListItemRow[] = [];
  if (groceryList) {
    const itemsRes = await auth.supabase
      .from('list_items')
      .select('*')
      .eq('list_id', groceryList.id)
      .order('is_checked', { ascending: true })
      .order('sort_order', { ascending: true });
    if (!itemsRes.error && Array.isArray(itemsRes.data)) {
      initialGroceryItems = itemsRes.data as ListItemRow[];
    }
  }

  const initialRecipes = (
    !recipesRes.error && Array.isArray(recipesRes.data)
      ? recipesRes.data
      : []
  ) as RecipeRow[];
  const initialIngredients = (
    !ingredientsRes.error && Array.isArray(ingredientsRes.data)
      ? ingredientsRes.data
      : []
  ) as RecipeIngredientRow[];

  const initialMealPlans = (
    !mealPlansRes.error && Array.isArray(mealPlansRes.data)
      ? mealPlansRes.data
      : []
  ) as MealPlanRow[];

  return (
    <CookbookTool
      currentUserId={auth.user.id}
      groceryList={groceryList}
      initialGroceryItems={initialGroceryItems}
      initialRecipes={initialRecipes}
      initialIngredients={initialIngredients}
      initialMealPlans={initialMealPlans}
      initialTab={initialTab}
    />
  );
}
