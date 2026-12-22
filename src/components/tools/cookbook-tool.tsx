'use client';

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import Link from 'next/link';
import {
  CalendarPlus,
  Check,
  ChefHat,
  Clock,
  ExternalLink,
  Image,
  Loader2,
  Pencil,
  Plus,
  Search,
  ShoppingBasket,
  Sparkles,
  Star,
  Trash2,
  X,
} from '@/components/icons';
import { CookbookMealIdeas } from '@/components/tools/cookbook-meal-ideas';
import { MealPlannerPanel } from '@/components/tools/meal-planner-panel';
import { PrivatePhoto } from '@/components/tools/private-photo';
import { ToolBackHeader } from '@/components/tools/tool-back-header';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { MAX_AI_IMAGES, prepareAiImageData } from '@/lib/ai/client-image';
import type { AiImageInput } from '@/lib/ai/claude';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import {
  normalizeGroceryMetadata,
  sanitizeExternalUrl,
  type GroceryProductResult,
} from '@/lib/lists/schemas';
import {
  seedPresignedUrlCache,
  uploadHouseholdImage,
} from '@/lib/storage/client-upload';
import {
  RECIPE_TEMPLATES,
  findMatchingUncheckedGroceryItem,
  formatIngredientLine,
  formatTotalMinutes,
  getRecipeTemplate,
  summarizeRecipePantry,
} from '@/lib/tools/cookbook';
import type {
  IngredientHaveStatus,
  ListItemRow,
  ListRow,
  MealPlanRow,
  RecipeIngredientRow,
  RecipeRow,
  RecipeTemplateType,
} from '@/lib/types/domain';

interface DraftIngredient {
  tempId: string;
  id?: string;
  name: string;
  quantity: string;
  aisle: string;
  brand: string;
  productTags: string[];
  haveStatus: IngredientHaveStatus;
  groceryItemId: string | null;
}

export interface CookbookToolProps {
  currentUserId: string;
  groceryList: ListRow | null;
  initialGroceryItems: ListItemRow[];
  initialRecipes: RecipeRow[];
  initialIngredients: RecipeIngredientRow[];
  initialMealPlans?: MealPlanRow[];
  initialTab?: 'recipes' | 'meal-ideas' | 'meal-plan';
  initialPhotoUrls?: Record<string, string>;
}

function makeTempId(): string {
  return `draft-${Math.random().toString(36).slice(2, 10)}`;
}

export function CookbookTool({
  currentUserId,
  groceryList,
  initialGroceryItems,
  initialRecipes,
  initialIngredients,
  initialMealPlans = [],
  initialTab = 'recipes',
  initialPhotoUrls,
}: CookbookToolProps) {
  useEffect(() => {
    if (initialPhotoUrls && Object.keys(initialPhotoUrls).length > 0) {
      seedPresignedUrlCache(initialPhotoUrls);
    }
  }, [initialPhotoUrls]);
  const [recipes, setRecipes] = useState<RecipeRow[]>(initialRecipes);
  const [ingredients, setIngredients] =
    useState<RecipeIngredientRow[]>(initialIngredients);
  const [groceryItems, setGroceryItems] =
    useState<ListItemRow[]>(initialGroceryItems);
  const [mealPlans, setMealPlans] = useState<MealPlanRow[]>(initialMealPlans);
  const [activeTab, setActiveTab] = useState<'recipes' | 'meal-ideas' | 'meal-plan'>(initialTab);
  const [plannerRecipeId, setPlannerRecipeId] = useState<string | null>(null);

  // AI Recipe Import state (inside New Recipe form)
  const [importUrl, setImportUrl] = useState('');
  const [importText, setImportText] = useState('');
  const [importPhotos, setImportPhotos] = useState<
    Array<{ id: string; name: string; input: AiImageInput }>
  >([]);
  const [importingRecipe, setImportingRecipe] = useState(false);
  const importPhotoRef = useRef<HTMLInputElement>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterTemplate, setFilterTemplate] = useState<
    'all' | 'favorites' | RecipeTemplateType
  >('all');
  const [selectedRecipeId, setSelectedRecipeId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Create / Edit Form state
  const [formOpen, setFormOpen] = useState(false);
  const [editingRecipeId, setEditingRecipeId] = useState<string | null>(null);
  const [templateType, setTemplateType] =
    useState<RecipeTemplateType>('weeknight');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [servings, setServings] = useState('4');
  const [prepMinutes, setPrepMinutes] = useState('15');
  const [cookMinutes, setCookMinutes] = useState('25');
  const [tagsInput, setTagsInput] = useState('Dinner, Quick');
  const [sourceUrl, setSourceUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [photoKey, setPhotoKey] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [draftSteps, setDraftSteps] = useState<string[]>([
    ...RECIPE_TEMPLATES[0].starterSteps,
  ]);
  const [draftIngredients, setDraftIngredients] = useState<DraftIngredient[]>([]);
  const [autoAddToGroceries, setAutoAddToGroceries] = useState(true);
  const [saving, setSaving] = useState(false);

  // Food product lookup helper inside ingredient builder
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookupResults, setLookupResults] = useState<GroceryProductResult[]>([]);
  const [lookingUp, setLookingUp] = useState(false);
  const [pendingDeleteRecipe, setPendingDeleteRecipe] = useState<RecipeRow | null>(null);

  useEffect(() => {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel('mabs-cookbook-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'recipes' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const id = (payload.old as { id?: string }).id;
            if (id) {
              setRecipes((prev) => prev.filter((r) => r.id !== id));
              setSelectedRecipeId((prev) => (prev === id ? null : prev));
            }
          } else {
            const row = payload.new as RecipeRow;
            if (!row?.id) return;
            setRecipes((prev) =>
              prev.some((r) => r.id === row.id)
                ? prev.map((r) => (r.id === row.id ? row : r))
                : [row, ...prev]
            );
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'recipe_ingredients' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const id = (payload.old as { id?: string }).id;
            if (id) setIngredients((prev) => prev.filter((i) => i.id !== id));
          } else {
            const row = payload.new as RecipeIngredientRow;
            if (!row?.id) return;
            setIngredients((prev) =>
              prev.some((i) => i.id === row.id)
                ? prev.map((i) => (i.id === row.id ? row : i))
                : [...prev, row]
            );
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'meal_plans' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const id = (payload.old as { id?: string }).id;
            if (id) setMealPlans((prev) => prev.filter((m) => m.id !== id));
          } else {
            const row = payload.new as MealPlanRow;
            if (!row?.id) return;
            setMealPlans((prev) =>
              prev.some((m) => m.id === row.id)
                ? prev.map((m) => (m.id === row.id ? row : m))
                : [...prev, row]
            );
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  const ingredientsByRecipe = useMemo(() => {
    const map = new Map<string, RecipeIngredientRow[]>();
    for (const ing of ingredients) {
      const list = map.get(ing.recipe_id) ?? [];
      list.push(ing);
      map.set(ing.recipe_id, list);
    }
    return map;
  }, [ingredients]);

  const filteredRecipes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...recipes]
      .filter((recipe) => {
        if (filterTemplate === 'favorites' && !recipe.is_favorite) return false;
        if (
          filterTemplate !== 'all' &&
          filterTemplate !== 'favorites' &&
          recipe.template_type !== filterTemplate
        ) {
          return false;
        }
        if (!q) return true;
        const ingNames = (ingredientsByRecipe.get(recipe.id) ?? []).map((i) =>
          i.name.toLowerCase()
        );
        return (
          recipe.title.toLowerCase().includes(q) ||
          (recipe.tags ?? []).some((t) => t.toLowerCase().includes(q)) ||
          ingNames.some((n) => n.includes(q))
        );
      })
      .sort((a, b) => {
        if (a.is_favorite !== b.is_favorite) return a.is_favorite ? -1 : 1;
        return b.updated_at.localeCompare(a.updated_at);
      });
  }, [recipes, filterTemplate, searchQuery, ingredientsByRecipe]);

  const selectedRecipe = useMemo(
    () => recipes.find((r) => r.id === selectedRecipeId) ?? null,
    [recipes, selectedRecipeId]
  );

  function applyTemplate(type: RecipeTemplateType) {
    const tpl = getRecipeTemplate(type);
    setTemplateType(type);
    if (!editingRecipeId) {
      setServings(tpl.defaultServings);
      setPrepMinutes(String(tpl.defaultPrepMinutes));
      setCookMinutes(String(tpl.defaultCookMinutes));
      setTagsInput(tpl.defaultTags.join(', '));
      setDraftSteps([...tpl.starterSteps]);
      setDraftIngredients(
        tpl.starterIngredients.map((item) => ({
          tempId: makeTempId(),
          name: item.name,
          quantity: item.quantity,
          aisle: item.aisle,
          brand: '',
          productTags: [],
          haveStatus: 'have',
          groceryItemId: null,
        }))
      );
    }
  }

  function openNewForm() {
    setEditingRecipeId(null);
    setTitle('');
    setDescription('');
    setSourceUrl('');
    setNotes('');
    setPhotoKey(null);
    setAutoAddToGroceries(true);
    setLookupQuery('');
    setLookupResults([]);
    setImportUrl('');
    setImportText('');
    setImportPhotos([]);
    setErrorMsg(null);
    applyTemplate('weeknight');
    setFormOpen(true);
    setSelectedRecipeId(null);
  }

  async function handleImportPhotoSelect(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;
    setErrorMsg(null);
    const remaining = MAX_AI_IMAGES - importPhotos.length;
    try {
      const prepared = await Promise.all(
        files.slice(0, Math.max(0, remaining)).map(async (file) => ({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: file.name || 'photo',
          input: await prepareAiImageData(file),
        }))
      );
      setImportPhotos((prev) => [...prev, ...prepared].slice(0, MAX_AI_IMAGES));
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : 'Could not read recipe photo.'
      );
    }
  }

  async function handleAutoImportRecipe() {
    if (!importUrl.trim() && !importText.trim() && importPhotos.length === 0) {
      setErrorMsg('Paste a recipe URL, copied text, or attach a recipe photo.');
      return;
    }
    setImportingRecipe(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const response = await fetch('/api/ai/cookbook/import', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          url: importUrl.trim() || undefined,
          text: importText.trim() || undefined,
          images: importPhotos.map((p) => p.input),
        }),
      });
      const body = (await response.json().catch(() => null)) as {
        recipe?: {
          title: string;
          templateType: RecipeTemplateType;
          description: string | null;
          servings: string | null;
          prepMinutes: number | null;
          cookMinutes: number | null;
          tags: string[];
          sourceUrl: string | null;
          notes: string | null;
          ingredients: Array<{ name: string; quantity: string | null; aisle: string | null }>;
          steps: string[];
        };
        error?: string;
      } | null;

      if (!response.ok || !body?.recipe) {
        setErrorMsg(body?.error || 'Could not import that recipe.');
        return;
      }

      const r = body.recipe;
      setTitle(r.title);
      setTemplateType(r.templateType);
      setDescription(r.description ?? '');
      setServings(r.servings ?? '');
      setPrepMinutes(r.prepMinutes != null ? String(r.prepMinutes) : '');
      setCookMinutes(r.cookMinutes != null ? String(r.cookMinutes) : '');
      setTagsInput(r.tags.join(', '));
      setSourceUrl(r.sourceUrl ?? importUrl.trim());
      setNotes(r.notes ?? '');
      setDraftSteps(r.steps.length > 0 ? r.steps : ['']);
      setDraftIngredients(
        r.ingredients.map((ing) => ({
          tempId: makeTempId(),
          name: ing.name,
          quantity: ing.quantity ?? '',
          aisle: ing.aisle ?? '',
          brand: '',
          productTags: [],
          haveStatus: 'have',
          groceryItemId: null,
        }))
      );
      setNotice('Auto-filled recipe — review and save.');
    } catch {
      setErrorMsg('Network error importing recipe.');
    } finally {
      setImportingRecipe(false);
    }
  }

  function openEditForm(recipe: RecipeRow) {
    setEditingRecipeId(recipe.id);
    setTemplateType(recipe.template_type);
    setTitle(recipe.title);
    setDescription(recipe.description ?? '');
    setServings(recipe.servings ?? '');
    setPrepMinutes(recipe.prep_minutes != null ? String(recipe.prep_minutes) : '');
    setCookMinutes(recipe.cook_minutes != null ? String(recipe.cook_minutes) : '');
    setTagsInput((recipe.tags ?? []).join(', '));
    setSourceUrl(recipe.source_url ?? '');
    setNotes(recipe.notes ?? '');
    setPhotoKey(recipe.photo_key);
    setDraftSteps(Array.isArray(recipe.steps) ? [...recipe.steps] : []);
    setDraftIngredients(
      (ingredientsByRecipe.get(recipe.id) ?? []).map((ing) => ({
        tempId: ing.id,
        id: ing.id,
        name: ing.name,
        quantity: ing.quantity ?? '',
        aisle: ing.aisle ?? '',
        brand: ing.brand ?? '',
        productTags: ing.product_tags ?? [],
        haveStatus: ing.have_status,
        groceryItemId: ing.grocery_item_id,
      }))
    );
    setAutoAddToGroceries(true);
    setErrorMsg(null);
    setFormOpen(true);
  }

  async function handlePhotoUpload(file: File | undefined) {
    if (!file) return;
    setUploadingPhoto(true);
    setErrorMsg(null);
    try {
      const uploaded = await uploadHouseholdImage(file);
      setPhotoKey(uploaded.key);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Couldn't upload recipe photo."
      );
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleIngredientLookup() {
    const q = lookupQuery.trim();
    if (q.length < 2) return;
    setLookingUp(true);
    try {
      const res = await fetch(`/api/grocery/search?q=${encodeURIComponent(q)}`);
      const body = (await res.json().catch(() => null)) as {
        results?: GroceryProductResult[];
      } | null;
      setLookupResults(res.ok ? body?.results ?? [] : []);
    } catch {
      setLookupResults([]);
    } finally {
      setLookingUp(false);
    }
  }

  async function ensureIngredientOnGroceries(
    supabase: NonNullable<ReturnType<typeof tryCreateBrowserSupabaseClient>>,
    recipeTitle: string,
    ing: {
      name: string;
      quantity: string | null;
      aisle: string | null;
      brand: string | null;
      product_tags: string[];
    },
    currentGroceryItems: ListItemRow[]
  ): Promise<{ groceryItemId: string | null; addedItem: ListItemRow | null }> {
    if (!groceryList) return { groceryItemId: null, addedItem: null };
    const existing = findMatchingUncheckedGroceryItem(
      currentGroceryItems,
      ing.name,
      groceryList.id
    );
    if (existing) {
      return { groceryItemId: existing.id, addedItem: null };
    }
    const maxSort = currentGroceryItems.reduce(
      (max, item) => (item.sort_order > max ? item.sort_order : max),
      0
    );
    const { data, error } = await supabase
      .from('list_items')
      .insert({
        list_id: groceryList.id,
        title: ing.name.trim(),
        notes: `For recipe: ${recipeTitle}`,
        is_checked: false,
        metadata: normalizeGroceryMetadata({
          quantity: ing.quantity,
          aisle: ing.aisle,
          brand: ing.brand,
          productTags: ing.product_tags,
        }),
        sort_order: maxSort + 1,
        created_by: currentUserId || null,
        updated_by: currentUserId || null,
      })
      .select('*')
      .single();
    if (error || !data) {
      return { groceryItemId: null, addedItem: null };
    }
    return {
      groceryItemId: (data as ListItemRow).id,
      addedItem: data as ListItemRow,
    };
  }

  async function handleSaveRecipe(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErrorMsg('Please give your recipe a title.');
      return;
    }
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setErrorMsg('Reconnect to save recipes.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    setNotice(null);

    const parsedPrep = prepMinutes.trim() ? Math.max(0, Math.round(Number(prepMinutes))) : null;
    const parsedCook = cookMinutes.trim() ? Math.max(0, Math.round(Number(cookMinutes))) : null;
    const cleanTags = tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const cleanSteps = draftSteps.map((s) => s.trim()).filter(Boolean);
    const safeSourceUrl = sourceUrl.trim()
      ? sanitizeExternalUrl(sourceUrl.trim())
      : null;

    const recipePayload = {
      title: cleanTitle,
      template_type: templateType,
      description: description.trim() || null,
      servings: servings.trim() || null,
      prep_minutes: Number.isFinite(parsedPrep) ? parsedPrep : null,
      cook_minutes: Number.isFinite(parsedCook) ? parsedCook : null,
      tags: cleanTags,
      source_url: safeSourceUrl,
      photo_key: photoKey,
      steps: cleanSteps,
      notes: notes.trim() || null,
      updated_by: currentUserId || null,
    };

    const recipeRes = editingRecipeId
      ? await supabase
          .from('recipes')
          .update(recipePayload)
          .eq('id', editingRecipeId)
          .select('*')
          .single()
      : await supabase
          .from('recipes')
          .insert({
            ...recipePayload,
            created_by: currentUserId || null,
          })
          .select('*')
          .single();

    if (recipeRes.error || !recipeRes.data) {
      setSaving(false);
      setErrorMsg("Couldn't save that recipe right now.");
      return;
    }

    const savedRecipe = recipeRes.data as RecipeRow;

    const cleanDraftIngs = draftIngredients.filter((ing) => ing.name.trim());
    const workingGrocery = [...groceryItems];
    let addedCount = 0;
    const rowsToInsert = [];

    for (let idx = 0; idx < cleanDraftIngs.length; idx += 1) {
      const ing = cleanDraftIngs[idx];
      let linkedId = ing.groceryItemId;
      if (autoAddToGroceries && ing.haveStatus === 'need' && !linkedId) {
        const result = await ensureIngredientOnGroceries(
          supabase,
          savedRecipe.title,
          {
            name: ing.name.trim(),
            quantity: ing.quantity.trim() || null,
            aisle: ing.aisle.trim() || null,
            brand: ing.brand.trim() || null,
            product_tags: ing.productTags,
          },
          workingGrocery
        );
        linkedId = result.groceryItemId;
        if (result.addedItem) {
          workingGrocery.push(result.addedItem);
          addedCount += 1;
        }
      }
      rowsToInsert.push({
        recipe_id: savedRecipe.id,
        name: ing.name.trim(),
        quantity: ing.quantity.trim() || null,
        aisle: ing.aisle.trim() || null,
        brand: ing.brand.trim() || null,
        product_tags: ing.productTags,
        have_status: ing.haveStatus,
        grocery_item_id: linkedId,
        sort_order: idx + 1,
      });
    }

    // Insert new ingredients before deleting previous ones so a failed insert
    // never wipes the recipe's existing ingredients.
    const previousIngIds = editingRecipeId
      ? ingredients
          .filter((i) => i.recipe_id === editingRecipeId)
          .map((i) => i.id)
      : [];

    let savedIngs: RecipeIngredientRow[] = [];
    if (rowsToInsert.length > 0) {
      const ingRes = await supabase
        .from('recipe_ingredients')
        .insert(rowsToInsert)
        .select('*');
      if (ingRes.error || !Array.isArray(ingRes.data)) {
        setSaving(false);
        setGroceryItems(workingGrocery);
        setRecipes((prev) =>
          prev.some((r) => r.id === savedRecipe.id)
            ? prev.map((r) => (r.id === savedRecipe.id ? savedRecipe : r))
            : [savedRecipe, ...prev]
        );
        setErrorMsg(
          "Saved recipe details, but couldn't update ingredients. Your previous ingredients were kept."
        );
        return;
      }
      savedIngs = ingRes.data as RecipeIngredientRow[];
    }

    if (editingRecipeId && previousIngIds.length > 0) {
      const delRes = await supabase
        .from('recipe_ingredients')
        .delete()
        .in('id', previousIngIds);
      if (delRes.error) {
        setErrorMsg(
          "Saved updated ingredients, but couldn't clean up old rows — refresh to verify."
        );
      }
    }

    setGroceryItems(workingGrocery);
    setRecipes((prev) =>
      prev.some((r) => r.id === savedRecipe.id)
        ? prev.map((r) => (r.id === savedRecipe.id ? savedRecipe : r))
        : [savedRecipe, ...prev]
    );
    setIngredients((prev) => [
      ...prev.filter((i) => i.recipe_id !== savedRecipe.id),
      ...savedIngs,
    ]);
    setSaving(false);
    setFormOpen(false);
    setSelectedRecipeId(savedRecipe.id);
    setNotice(
      addedCount > 0
        ? `Saved "${savedRecipe.title}" and added ${addedCount} ingredient${addedCount === 1 ? '' : 's'} to Groceries!`
        : `Saved "${savedRecipe.title}".`
    );
  }

  async function handleToggleFavorite(recipe: RecipeRow) {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    const nextFav = !recipe.is_favorite;
    setRecipes((prev) =>
      prev.map((r) => (r.id === recipe.id ? { ...r, is_favorite: nextFav } : r))
    );
    const { error } = await supabase
      .from('recipes')
      .update({ is_favorite: nextFav })
      .eq('id', recipe.id);
    if (error) {
      setRecipes((prev) =>
        prev.map((r) =>
          r.id === recipe.id ? { ...r, is_favorite: !nextFav } : r
        )
      );
    }
  }

  async function handleToggleIngredientStatus(
    recipe: RecipeRow,
    ing: RecipeIngredientRow
  ) {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setErrorMsg('Reconnect to update pantry status.');
      return;
    }
    const nextStatus: IngredientHaveStatus =
      ing.have_status === 'have' ? 'need' : 'have';
    setErrorMsg(null);

    if (nextStatus === 'need') {
      const { groceryItemId, addedItem } = await ensureIngredientOnGroceries(
        supabase,
        recipe.title,
        ing,
        groceryItems
      );
      const { data, error } = await supabase
        .from('recipe_ingredients')
        .update({ have_status: 'need', grocery_item_id: groceryItemId })
        .eq('id', ing.id)
        .select('*')
        .single();
      if (error || !data) {
        setErrorMsg("Couldn't update that ingredient right now.");
        return;
      }
      if (addedItem) {
        setGroceryItems((prev) => [...prev, addedItem]);
      }
      setIngredients((prev) =>
        prev.map((row) => (row.id === ing.id ? (data as RecipeIngredientRow) : row))
      );
      setNotice(
        addedItem
          ? `Added "${ing.name}" to Groceries!`
          : groceryItemId
            ? `Linked "${ing.name}" to your existing Groceries item.`
            : `Marked "${ing.name}" as Need to buy.`
      );
    } else {
      const prevGroceryId = ing.grocery_item_id;
      const { data, error } = await supabase
        .from('recipe_ingredients')
        .update({ have_status: 'have', grocery_item_id: null })
        .eq('id', ing.id)
        .select('*')
        .single();
      if (error || !data) {
        setErrorMsg("Couldn't update that ingredient right now.");
        return;
      }
      setIngredients((prev) =>
        prev.map((row) => (row.id === ing.id ? (data as RecipeIngredientRow) : row))
      );
      if (prevGroceryId) {
        const linked = groceryItems.find((item) => item.id === prevGroceryId);
        if (linked && !linked.is_checked) {
          await supabase.from('list_items').delete().eq('id', prevGroceryId);
          setGroceryItems((prev) =>
            prev.filter((item) => item.id !== prevGroceryId)
          );
          setNotice(`Marked "${ing.name}" as Have and removed it from Groceries.`);
          return;
        }
      }
      setNotice(`Marked "${ing.name}" as Have.`);
    }
  }

  async function handleSyncAllNeeded(recipe: RecipeRow) {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase || !groceryList) return;
    const needed = (ingredientsByRecipe.get(recipe.id) ?? []).filter(
      (i) => i.have_status === 'need' && !i.grocery_item_id
    );
    if (needed.length === 0) {
      setNotice('Every "Need to buy" ingredient is already on Groceries!');
      return;
    }
    const working = [...groceryItems];
    let added = 0;
    const updates: RecipeIngredientRow[] = [];
    for (const ing of needed) {
      const res = await ensureIngredientOnGroceries(
        supabase,
        recipe.title,
        ing,
        working
      );
      if (res.addedItem) {
        working.push(res.addedItem);
        added += 1;
      }
      if (res.groceryItemId) {
        const { data } = await supabase
          .from('recipe_ingredients')
          .update({ grocery_item_id: res.groceryItemId })
          .eq('id', ing.id)
          .select('*')
          .single();
        if (data) updates.push(data as RecipeIngredientRow);
      }
    }
    setGroceryItems(working);
    if (updates.length > 0) {
      const byId = new Map(updates.map((u) => [u.id, u]));
      setIngredients((prev) => prev.map((row) => byId.get(row.id) ?? row));
    }
    setNotice(
      added > 0
        ? `Added ${added} missing ingredient${added === 1 ? '' : 's'} to Groceries!`
        : 'All needed ingredients are already linked on Groceries.'
    );
  }

  async function handleDeleteRecipe(id: string) {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    const { error } = await supabase.from('recipes').delete().eq('id', id);
    if (error) {
      setErrorMsg("Couldn't delete that recipe right now.");
      return;
    }
    setRecipes((prev) => prev.filter((r) => r.id !== id));
    setIngredients((prev) => prev.filter((i) => i.recipe_id !== id));
    setSelectedRecipeId(null);
    setNotice('Deleted recipe.');
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ToolBackHeader
        title="Recipe Cookbook"
        subtitle="Save recipes, generate meals from ingredients, plan meals & sync to Groceries"
        icon={<ChefHat className="h-6 w-6" aria-hidden="true" />}
        action={
          <button
            type="button"
            onClick={() => {
              setActiveTab('recipes');
              if (formOpen) setFormOpen(false);
              else openNewForm();
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-sage-ink px-3.5 text-xs font-semibold text-white hover:opacity-90 dark:bg-sage dark:text-canvas"
          >
            {formOpen && activeTab === 'recipes' ? (
              <>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Cancel
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                New Recipe
              </>
            )}
          </button>
        }
      />

      <div
        role="tablist"
        aria-label="Cookbook sections"
        className="inline-flex w-fit flex-wrap items-center gap-1 rounded-full border border-border-subtle bg-surface p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'recipes'}
          onClick={() => setActiveTab('recipes')}
          className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
            activeTab === 'recipes'
              ? 'bg-sage-ink text-white dark:bg-sage dark:text-canvas'
              : 'text-ink-muted hover:text-ink'
          }`}
        >
          Recipes ({recipes.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'meal-ideas'}
          onClick={() => setActiveTab('meal-ideas')}
          className={`inline-flex items-center gap-1 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
            activeTab === 'meal-ideas'
              ? 'bg-sage-ink text-white dark:bg-sage dark:text-canvas'
              : 'text-ink-muted hover:text-ink'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Meal Ideas
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'meal-plan'}
          onClick={() => setActiveTab('meal-plan')}
          className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
            activeTab === 'meal-plan'
              ? 'bg-sage-ink text-white dark:bg-sage dark:text-canvas'
              : 'text-ink-muted hover:text-ink'
          }`}
        >
          Meal Plan
        </button>
      </div>

      {activeTab === 'meal-ideas' ? (
        <CookbookMealIdeas
          currentUserId={currentUserId}
          recipes={recipes}
          ingredients={ingredients}
          groceryList={groceryList}
          groceryItems={groceryItems}
          onRecipeSaved={(createdRecipe, createdIngs) => {
            setRecipes((prev) =>
              prev.some((r) => r.id === createdRecipe.id)
                ? prev
                : [createdRecipe, ...prev]
            );
            if (createdIngs.length > 0) {
              setIngredients((prev) => [...prev, ...createdIngs]);
            }
          }}
          onGroceryItemsAdded={(added) => {
            setGroceryItems((prev) => [...prev, ...added]);
          }}
        />
      ) : activeTab === 'meal-plan' ? (
        <MealPlannerPanel
          currentUserId={currentUserId}
          recipes={recipes}
          ingredients={ingredients}
          mealPlans={mealPlans}
          onMealPlansChange={setMealPlans}
          groceryList={groceryList}
          groceryItems={groceryItems}
          onGroceryItemsChange={setGroceryItems}
          preselectedRecipeId={plannerRecipeId}
          onClearPreselectedRecipe={() => setPlannerRecipeId(null)}
        />
      ) : (
        <>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-blush/50 bg-blush-soft px-4 py-2.5 text-xs font-medium text-ink"
        >
          {errorMsg}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sage/35 bg-sage-soft/60 px-4 py-2.5 text-xs font-medium text-ink"
        >
          <span>{notice}</span>
          {groceryList && notice.includes('Groceries') && (
            <Link
              href={`/lists/${groceryList.id}`}
              className="inline-flex items-center gap-1 font-bold text-sage-ink underline"
            >
              Open Groceries
            </Link>
          )}
        </div>
      )}

      {/* Template-Driven Create/Edit Form */}
      {formOpen && (
        <form
          onSubmit={(e) => void handleSaveRecipe(e)}
          className="vine-box flex flex-col gap-4 rounded-3xl bg-surface p-4 shadow-xs sm:p-6"
        >
          {!editingRecipeId && (
            <div className="flex flex-col gap-2.5 rounded-2xl border border-sage/35 bg-sage-soft/40 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 text-xs font-bold text-sage-ink">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Auto-import from URL, text, or recipe photo
                </p>
              </div>
              <input
                type="url"
                value={importUrl}
                onChange={(e) => setImportUrl(e.target.value)}
                aria-label="Recipe URL to import"
                placeholder="https://example.com/recipe…"
                className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-2 text-xs text-ink"
              />
              <textarea
                rows={2}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                aria-label="Paste recipe text"
                placeholder="Or paste copied recipe text…"
                className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-2 text-xs text-ink"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    ref={importPhotoRef}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(e) => void handleImportPhotoSelect(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={importPhotos.length >= MAX_AI_IMAGES}
                    onClick={() => importPhotoRef.current?.click()}
                    className="inline-flex h-8 items-center gap-1 rounded-full border border-border-subtle bg-surface px-2.5 text-[11px] font-semibold text-ink hover:bg-surface-muted disabled:opacity-45"
                  >
                    <Image className="h-3.5 w-3.5" aria-hidden="true" />
                    Recipe photo
                  </button>
                  {importPhotos.map((p) => (
                    <span
                      key={p.id}
                      className="inline-flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-[10px] font-semibold text-ink"
                    >
                      <span className="max-w-[100px] truncate">{p.name}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${p.name}`}
                        onClick={() =>
                          setImportPhotos((prev) =>
                            prev.filter((item) => item.id !== p.id)
                          )
                        }
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={importingRecipe}
                  onClick={() => void handleAutoImportRecipe()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-sage-ink px-3.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 dark:bg-sage dark:text-canvas"
                >
                  {importingRecipe ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      Importing…
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      Auto-fill recipe
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-2">
            <h2 className="text-sm font-bold text-ink">
              {editingRecipeId ? 'Edit recipe' : 'Pick a recipe template'}
            </h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {RECIPE_TEMPLATES.map((tpl) => {
                const active = templateType === tpl.type;
                return (
                  <button
                    key={tpl.type}
                    type="button"
                    aria-pressed={active}
                    onClick={() => applyTemplate(tpl.type)}
                    className={`rounded-2xl border px-3 py-2 text-left transition ${
                      active
                        ? 'border-sage bg-sage-soft text-sage-ink'
                        : 'border-border-subtle bg-canvas text-ink hover:bg-surface-muted'
                    }`}
                  >
                    <p className="text-xs font-bold">{tpl.label}</p>
                    <p className="mt-0.5 line-clamp-1 text-[10px] opacity-80">
                      {tpl.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="recipe-title" className="mb-1 block text-xs font-semibold text-ink-muted">
                Recipe title
              </label>
              <input
                id="recipe-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Garlic Lemon Butter Pasta"
                className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="recipe-desc" className="mb-1 block text-xs font-semibold text-ink-muted">
                Short description
              </label>
              <input
                id="recipe-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="25-minute weeknight dinner"
                className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
              />
            </div>

            <div className="grid grid-cols-3 gap-2 sm:col-span-2">
              <div>
                <label htmlFor="recipe-servings" className="mb-1 block text-[11px] font-semibold text-ink-muted">
                  Servings
                </label>
                <input
                  id="recipe-servings"
                  type="text"
                  value={servings}
                  onChange={(e) => setServings(e.target.value)}
                  className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-1.5 text-xs text-ink"
                />
              </div>
              <div>
                <label htmlFor="recipe-prep" className="mb-1 block text-[11px] font-semibold text-ink-muted">
                  Prep (min)
                </label>
                <input
                  id="recipe-prep"
                  type="number"
                  min={0}
                  value={prepMinutes}
                  onChange={(e) => setPrepMinutes(e.target.value)}
                  className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-1.5 text-xs text-ink"
                />
              </div>
              <div>
                <label htmlFor="recipe-cook" className="mb-1 block text-[11px] font-semibold text-ink-muted">
                  Cook (min)
                </label>
                <input
                  id="recipe-cook"
                  type="number"
                  min={0}
                  value={cookMinutes}
                  onChange={(e) => setCookMinutes(e.target.value)}
                  className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-1.5 text-xs text-ink"
                />
              </div>
            </div>

            <div>
              <label htmlFor="recipe-tags" className="mb-1 block text-[11px] font-semibold text-ink-muted">
                Tags (comma separated)
              </label>
              <input
                id="recipe-tags"
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="Dinner, Quick, Vegetarian"
                className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-1.5 text-xs text-ink"
              />
            </div>

            <div>
              <label htmlFor="recipe-source" className="mb-1 block text-[11px] font-semibold text-ink-muted">
                Source link (optional)
              </label>
              <input
                id="recipe-source"
                type="url"
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-1.5 text-xs text-ink"
              />
            </div>

            <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border-subtle bg-canvas px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted">
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handlePhotoUpload(e.target.files?.[0])}
                />
                {uploadingPhoto ? 'Uploading photo…' : photoKey ? 'Replace photo' : 'Add photo'}
              </label>
              {photoKey && (
                <div className="flex items-center gap-2">
                  <div className="h-12 w-12 overflow-hidden rounded-xl border border-border-subtle">
                    <PrivatePhoto
                      storageKey={photoKey}
                      alt="Recipe photo preview"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setPhotoKey(null)}
                    className="text-xs font-semibold text-ink-muted hover:text-ink"
                  >
                    Remove photo
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Ingredients Builder */}
          <div className="flex flex-col gap-2.5 rounded-2xl border border-border-subtle bg-canvas/70 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-ink">
                Ingredients &amp; pantry check
              </h3>
              <button
                type="button"
                onClick={() =>
                  setDraftIngredients((prev) => [
                    ...prev,
                    {
                      tempId: makeTempId(),
                      name: '',
                      quantity: '',
                      aisle: '',
                      brand: '',
                      productTags: [],
                      haveStatus: 'need',
                      groceryItemId: null,
                    },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-full bg-sage-soft px-3 py-1 text-[11px] font-semibold text-sage-ink"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                Add ingredient
              </button>
            </div>

            {/* Optional Open Food Facts quick lookup */}
            <div className="flex gap-2">
              <input
                type="search"
                value={lookupQuery}
                onChange={(e) => setLookupQuery(e.target.value)}
                aria-label="Look up specific ingredient brand"
                placeholder="Optional: look up specific food product to add…"
                className="min-w-0 flex-1 rounded-full border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
              />
              <button
                type="button"
                disabled={lookingUp}
                onClick={() => void handleIngredientLookup()}
                className="shrink-0 rounded-full border border-border-subtle bg-surface px-3 py-1.5 text-[11px] font-semibold text-ink hover:bg-surface-muted"
              >
                {lookingUp ? '…' : 'Lookup'}
              </button>
            </div>
            {lookupResults.length > 0 && (
              <ul className="flex max-h-40 flex-col gap-1 overflow-y-auto">
                {lookupResults.slice(0, 5).map((product) => (
                  <li key={product.code}>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftIngredients((prev) => [
                          ...prev,
                          {
                            tempId: makeTempId(),
                            name: product.name,
                            quantity: product.packageSize ?? '',
                            aisle: product.aisle ?? '',
                            brand: product.brand ?? '',
                            productTags: product.tags,
                            haveStatus: 'need',
                            groceryItemId: null,
                          },
                        ]);
                        setLookupResults([]);
                        setLookupQuery('');
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-left text-xs hover:bg-sage-soft/50"
                    >
                      <span className="truncate font-semibold text-ink">
                        {product.brand ? `${product.brand} · ` : ''}
                        {product.name}
                      </span>
                      <span className="shrink-0 text-[10px] font-bold text-sage-ink">
                        + Need
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-col gap-2">
              {draftIngredients.map((ing) => (
                <div
                  key={ing.tempId}
                  className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border-subtle bg-surface p-2"
                >
                  <input
                    type="text"
                    value={ing.quantity}
                    onChange={(e) =>
                      setDraftIngredients((prev) =>
                        prev.map((row) =>
                          row.tempId === ing.tempId
                            ? { ...row, quantity: e.target.value }
                            : row
                        )
                      )
                    }
                    aria-label="Ingredient quantity"
                    placeholder="Qty"
                    className="w-20 rounded-lg border border-border-subtle bg-canvas px-2 py-1 text-xs text-ink"
                  />
                  <input
                    type="text"
                    value={ing.name}
                    onChange={(e) =>
                      setDraftIngredients((prev) =>
                        prev.map((row) =>
                          row.tempId === ing.tempId
                            ? { ...row, name: e.target.value }
                            : row
                        )
                      )
                    }
                    aria-label="Ingredient name"
                    placeholder="Ingredient name"
                    className="min-w-0 flex-1 rounded-lg border border-border-subtle bg-canvas px-2.5 py-1 text-xs text-ink"
                  />
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      aria-pressed={ing.haveStatus === 'have'}
                      onClick={() =>
                        setDraftIngredients((prev) =>
                          prev.map((row) =>
                            row.tempId === ing.tempId
                              ? { ...row, haveStatus: 'have' }
                              : row
                          )
                        )
                      }
                      className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
                        ing.haveStatus === 'have'
                          ? 'bg-sage-soft text-sage-ink'
                          : 'bg-surface-muted text-ink-muted'
                      }`}
                    >
                      Have
                    </button>
                    <button
                      type="button"
                      aria-pressed={ing.haveStatus === 'need'}
                      onClick={() =>
                        setDraftIngredients((prev) =>
                          prev.map((row) =>
                            row.tempId === ing.tempId
                              ? { ...row, haveStatus: 'need' }
                              : row
                          )
                        )
                      }
                      className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
                        ing.haveStatus === 'need'
                          ? 'bg-blush-soft text-ink ring-1 ring-blush/50'
                          : 'bg-surface-muted text-ink-muted'
                      }`}
                    >
                      Need
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${ing.name || 'ingredient'}`}
                      onClick={() =>
                        setDraftIngredients((prev) =>
                          prev.filter((row) => row.tempId !== ing.tempId)
                        )
                      }
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full text-ink-muted hover:bg-blush-soft hover:text-ink"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <label className="mt-1 flex cursor-pointer items-center gap-2 text-xs font-medium text-ink">
              <input
                type="checkbox"
                checked={autoAddToGroceries}
                onChange={(e) => setAutoAddToGroceries(e.target.checked)}
                className="h-4 w-4 rounded accent-sage"
              />
              <span>
                Auto-add &ldquo;Need&rdquo; ingredients to Groceries when saving
              </span>
            </label>
          </div>

          {/* Steps Builder */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-ink">Steps</h3>
              <button
                type="button"
                onClick={() => setDraftSteps((prev) => [...prev, ''])}
                className="text-xs font-semibold text-sage-ink hover:underline"
              >
                + Add step
              </button>
            </div>
            {draftSteps.map((step, idx) => (
              <div key={idx} className="flex items-start gap-2">
                <span className="mt-2 w-5 shrink-0 text-right text-xs font-bold text-ink-muted">
                  {idx + 1}.
                </span>
                <textarea
                  rows={2}
                  value={step}
                  onChange={(e) =>
                    setDraftSteps((prev) =>
                      prev.map((s, i) => (i === idx ? e.target.value : s))
                    )
                  }
                  aria-label={`Step ${idx + 1}`}
                  className="min-w-0 flex-1 rounded-xl border border-border-subtle bg-canvas px-3 py-1.5 text-xs text-ink"
                />
                <button
                  type="button"
                  aria-label={`Remove step ${idx + 1}`}
                  onClick={() =>
                    setDraftSteps((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="mt-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-blush-soft"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>

          <div>
            <label htmlFor="recipe-notes" className="mb-1 block text-xs font-semibold text-ink-muted">
              Notes / tweaks
            </label>
            <textarea
              id="recipe-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Double the garlic next time!"
              className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-full border border-border-subtle bg-canvas px-4 py-2 text-xs font-semibold text-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-full bg-sage-ink px-5 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 dark:bg-sage dark:text-canvas"
            >
              {saving ? 'Saving…' : editingRecipeId ? 'Save changes' : 'Save recipe'}
            </button>
          </div>
        </form>
      )}

      {/* Selected Recipe Detail View */}
      {!formOpen && selectedRecipe && (() => {
        const recipeIngs = ingredientsByRecipe.get(selectedRecipe.id) ?? [];
        const pantry = summarizeRecipePantry(recipeIngs);
        const totalTime = formatTotalMinutes(
          selectedRecipe.prep_minutes,
          selectedRecipe.cook_minutes
        );
        const safeUrl = sanitizeExternalUrl(selectedRecipe.source_url);

        return (
          <article className="vine-box flex flex-col gap-4 rounded-3xl bg-surface p-4 shadow-xs sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => setSelectedRecipeId(null)}
                  className="mb-2 text-xs font-semibold text-sage-ink hover:underline"
                >
                  ← Back to all recipes
                </button>
                <h2 className="text-xl font-bold text-ink">
                  {selectedRecipe.title}
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {getRecipeTemplate(selectedRecipe.template_type).label}
                  {selectedRecipe.servings ? ` · Serves ${selectedRecipe.servings}` : ''}
                  {totalTime ? ` · ${totalTime}` : ''}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  aria-label={
                    selectedRecipe.is_favorite ? 'Unfavorite recipe' : 'Favorite recipe'
                  }
                  onClick={() => void handleToggleFavorite(selectedRecipe)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border-subtle bg-canvas"
                >
                  <Star filled={selectedRecipe.is_favorite} className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Plan this meal"
                  onClick={() => {
                    setPlannerRecipeId(selectedRecipe.id);
                    setActiveTab('meal-plan');
                  }}
                  className="inline-flex h-9 items-center gap-1 rounded-full border border-border-subtle bg-canvas px-3 text-xs font-semibold text-ink hover:bg-surface-muted"
                >
                  <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  Plan meal
                </button>
                <button
                  type="button"
                  aria-label="Edit recipe"
                  onClick={() => openEditForm(selectedRecipe)}
                  className="inline-flex h-9 items-center gap-1 rounded-full bg-sage-soft px-3 text-xs font-semibold text-sage-ink"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  Edit
                </button>
                <button
                  type="button"
                  aria-label="Delete recipe"
                  onClick={() => setPendingDeleteRecipe(selectedRecipe)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border-subtle bg-canvas text-ink-muted hover:bg-blush-soft hover:text-ink"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {selectedRecipe.photo_key && (
              <div className="max-h-64 overflow-hidden rounded-2xl border border-border-subtle">
                <PrivatePhoto
                  storageKey={selectedRecipe.photo_key}
                  alt={selectedRecipe.title}
                  className="h-64 w-full object-cover"
                />
              </div>
            )}

            {selectedRecipe.description && (
              <p className="text-sm leading-relaxed text-ink">
                {selectedRecipe.description}
              </p>
            )}

            {safeUrl && (
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-fit items-center gap-1.5 rounded-full border border-border-subtle bg-canvas px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                Original recipe link
              </a>
            )}

            {/* Interactive Pantry Checklist */}
            <section className="flex flex-col gap-2.5 rounded-2xl border border-border-subtle bg-canvas/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-ink">
                  Ingredients ({pantry.haveCount} have · {pantry.needCount} need)
                </h3>
                {groceryList && pantry.needCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleSyncAllNeeded(selectedRecipe)}
                    className="inline-flex items-center gap-1 rounded-full bg-sage-ink px-3 py-1 text-[11px] font-semibold text-white dark:bg-sage dark:text-canvas"
                  >
                    <ShoppingBasket className="h-3 w-3" aria-hidden="true" />
                    Sync needed to Groceries
                  </button>
                )}
              </div>

              {recipeIngs.length === 0 ? (
                <p className="text-xs text-ink-muted">No ingredients added yet.</p>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {recipeIngs.map((ing) => (
                    <li
                      key={ing.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-surface px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-ink">
                          {formatIngredientLine(ing)}
                        </p>
                        {ing.product_tags.length > 0 && (
                          <div className="mt-0.5 flex flex-wrap gap-1">
                            {ing.product_tags.map((tag) => (
                              <span
                                key={tag}
                                className="rounded-full bg-surface-muted px-1.5 py-0.5 text-[9px] font-semibold text-ink-muted"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void handleToggleIngredientStatus(selectedRecipe, ing)
                        }
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold transition ${
                          ing.have_status === 'have'
                            ? 'bg-sage-soft text-sage-ink'
                            : 'bg-blush-soft text-ink ring-1 ring-blush/50'
                        }`}
                      >
                        {ing.have_status === 'have' ? (
                          <>
                            <Check className="h-3 w-3" aria-hidden="true" />
                            Have
                          </>
                        ) : (
                          <>
                            <ShoppingBasket className="h-3 w-3" aria-hidden="true" />
                            Need to buy
                          </>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Steps */}
            {selectedRecipe.steps.length > 0 && (
              <section className="flex flex-col gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-ink-muted">
                  Instructions
                </h3>
                <ol className="flex flex-col gap-2">
                  {selectedRecipe.steps.map((step, idx) => (
                    <li
                      key={idx}
                      className="flex gap-2.5 rounded-2xl bg-canvas px-3.5 py-2.5 text-sm leading-relaxed text-ink"
                    >
                      <span className="shrink-0 font-bold text-sage-ink">
                        {idx + 1}.
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {selectedRecipe.notes && (
              <p className="rounded-2xl border border-blush/40 bg-blush-soft/45 px-3.5 py-2.5 text-xs leading-relaxed text-ink">
                <strong className="font-bold">Notes:</strong> {selectedRecipe.notes}
              </p>
            )}
          </article>
        );
      })()}

      {/* Browse & Filter Grid */}
      {!formOpen && !selectedRecipe && (
        <>
          <div className="flex flex-col gap-2.5">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search recipes"
                placeholder="Search recipes, tags, or ingredients…"
                className="w-full rounded-full border border-border-subtle bg-surface py-2 pr-4 pl-10 text-sm text-ink placeholder:text-ink-muted/70"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'all', label: 'All' },
                { id: 'favorites', label: 'Favorites' },
                ...RECIPE_TEMPLATES.map((t) => ({ id: t.type, label: t.label })),
              ].map((pill) => {
                const active = filterTemplate === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      setFilterTemplate(
                        pill.id as 'all' | 'favorites' | RecipeTemplateType
                      )
                    }
                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                      active
                        ? 'border-sage bg-sage-soft text-sage-ink'
                        : 'border-border-subtle bg-surface text-ink-muted hover:text-ink'
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>
          </div>

          {filteredRecipes.length === 0 ? (
            <div className="vine-box flex flex-col items-center gap-4 rounded-3xl bg-surface px-5 py-8 text-center">
              <MabelIllustration mood="groceries" size={88} label="Mabel cookbook" />
              <div>
                <p className="text-sm font-bold text-ink">
                  {recipes.length === 0
                    ? 'Your shared recipe box & pantry tracker'
                    : 'No matching recipes'}
                </p>
                {recipes.length === 0 && (
                  <ol className="mt-3 grid max-w-lg grid-cols-1 gap-2 text-left text-xs text-ink-muted sm:grid-cols-3">
                    <li className="rounded-2xl border border-border-subtle bg-canvas p-2.5">
                      <span className="font-bold text-ink">1. Save or import</span>
                      <p className="mt-0.5">Add from a template, paste a URL, or snap a recipe page.</p>
                    </li>
                    <li className="rounded-2xl border border-border-subtle bg-canvas p-2.5">
                      <span className="font-bold text-ink">2. Generate meals</span>
                      <p className="mt-0.5">List what you have or upload a fridge photo for meal ideas.</p>
                    </li>
                    <li className="rounded-2xl border border-border-subtle bg-canvas p-2.5">
                      <span className="font-bold text-ink">3. Sync lists</span>
                      <p className="mt-0.5">Push missing items to Groceries and meals to Calendar.</p>
                    </li>
                  </ol>
                )}
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                {recipes.length > 0 &&
                  (searchQuery.trim() || filterTemplate !== 'all') && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setFilterTemplate('all');
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border-subtle bg-canvas px-4 text-xs font-semibold text-sage-ink hover:bg-sage-soft"
                    >
                      Clear filters
                    </button>
                  )}
                <button
                  type="button"
                  onClick={openNewForm}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-sage-ink px-4 text-xs font-semibold text-white hover:opacity-90 dark:bg-sage dark:text-canvas"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  New / Import Recipe
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('meal-ideas')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border-subtle bg-canvas px-4 text-xs font-semibold text-ink hover:bg-surface-muted"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Open Meal Ideas
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {filteredRecipes.map((recipe) => {
                const pantry = summarizeRecipePantry(
                  ingredientsByRecipe.get(recipe.id) ?? []
                );
                const totalTime = formatTotalMinutes(
                  recipe.prep_minutes,
                  recipe.cook_minutes
                );
                return (
                  <button
                    key={recipe.id}
                    type="button"
                    onClick={() => setSelectedRecipeId(recipe.id)}
                    className="mabs-feed-card vine-box-sm flex flex-col gap-2.5 rounded-3xl bg-surface p-4 text-left shadow-xs transition hover:-translate-y-0.5 hover:shadow-sm"
                  >
                    {recipe.photo_key && (
                      <div className="h-32 w-full overflow-hidden rounded-2xl border border-border-subtle">
                        <PrivatePhoto
                          storageKey={recipe.photo_key}
                          alt={recipe.title}
                          className="h-full w-full object-cover"
                        />
                      </div>
                    )}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-base font-bold text-ink">
                          {recipe.title}
                        </p>
                        <p className="text-[11px] text-ink-muted">
                          {getRecipeTemplate(recipe.template_type).label}
                        </p>
                      </div>
                      {recipe.is_favorite && (
                        <Star className="h-4 w-4 shrink-0" aria-hidden="true" />
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      {totalTime && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2 py-0.5 font-medium text-ink">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          {totalTime}
                        </span>
                      )}
                      {pantry.totalCount > 0 && (
                        <>
                          <span className="rounded-full bg-sage-soft px-2 py-0.5 font-semibold text-sage-ink">
                            Have {pantry.haveCount}
                          </span>
                          {pantry.needCount > 0 && (
                            <span className="rounded-full bg-blush-soft px-2 py-0.5 font-semibold text-ink">
                              Need {pantry.needCount}
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}
        </>
      )}

      <ConfirmDialog
        open={Boolean(pendingDeleteRecipe)}
        title={`Delete "${pendingDeleteRecipe?.title ?? 'recipe'}"?`}
        description="This permanently removes the recipe and its ingredient list from the cookbook."
        confirmLabel="Delete"
        tone="danger"
        onConfirm={() => {
          const target = pendingDeleteRecipe;
          setPendingDeleteRecipe(null);
          if (target) void handleDeleteRecipe(target.id);
        }}
        onCancel={() => setPendingDeleteRecipe(null)}
      />
    </div>
  );
}
