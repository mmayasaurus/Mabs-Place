-- Shared Recipe Cookbook & Grocery Price Comparison tables.

-- 1. Recipes
create table if not exists public.recipes (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  template_type text not null default 'weeknight' check (
    template_type in (
      'weeknight',
      'soup_stew',
      'baking',
      'slow_cooker',
      'breakfast',
      'cocktail_drink',
      'custom'
    )
  ),
  description text,
  servings text,
  prep_minutes integer check (prep_minutes is null or prep_minutes >= 0),
  cook_minutes integer check (cook_minutes is null or cook_minutes >= 0),
  tags text[] not null default '{}',
  source_url text,
  photo_key text,
  steps jsonb not null default '[]'::jsonb check (jsonb_typeof(steps) = 'array'),
  notes text,
  is_favorite boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Recipe Ingredients (with pantry status & optional link to Groceries list item)
create table if not exists public.recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  name text not null,
  quantity text,
  aisle text,
  brand text,
  product_tags text[] not null default '{}',
  have_status text not null default 'need' check (have_status in ('have', 'need')),
  grocery_item_id uuid references public.list_items(id) on delete set null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Grocery Price Comparison Entries
create table if not exists public.grocery_price_entries (
  id uuid primary key default gen_random_uuid(),
  item_key text not null,
  item_label text not null,
  brand text,
  package_size text,
  store_name text not null,
  platform text not null default 'instacart' check (
    platform in ('instacart', 'ubereats', 'in_store', 'other')
  ),
  price_cents integer not null check (price_cents >= 0),
  unit_note text,
  product_url text,
  checked_by uuid references public.profiles(id) on delete set null,
  checked_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Indexes
create index if not exists recipes_fav_updated_idx
  on public.recipes (is_favorite desc, updated_at desc);
create index if not exists recipe_ingredients_recipe_sort_idx
  on public.recipe_ingredients (recipe_id, sort_order, created_at);
create index if not exists grocery_price_entries_item_key_idx
  on public.grocery_price_entries (item_key, checked_at desc);

-- updated_at triggers (reusing public.set_updated_at())
drop trigger if exists trg_recipes_updated_at on public.recipes;
create trigger trg_recipes_updated_at
  before update on public.recipes
  for each row execute function public.set_updated_at();

drop trigger if exists trg_recipe_ingredients_updated_at on public.recipe_ingredients;
create trigger trg_recipe_ingredients_updated_at
  before update on public.recipe_ingredients
  for each row execute function public.set_updated_at();

drop trigger if exists trg_grocery_price_entries_updated_at on public.grocery_price_entries;
create trigger trg_grocery_price_entries_updated_at
  before update on public.grocery_price_entries
  for each row execute function public.set_updated_at();

-- Enable RLS & restrict strictly to household members
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'recipes',
    'recipe_ingredients',
    'grocery_price_entries'
  ] loop
    execute format('alter table public.%I enable row level security', tbl);
    execute format('revoke all on table public.%I from anon', tbl);
    execute format('drop policy if exists %I on public.%I', tbl || '_household_all', tbl);
    execute format(
      'create policy %I on public.%I for all to authenticated using ((select public.is_household_member())) with check ((select public.is_household_member()))',
      tbl || '_household_all',
      tbl
    );
  end loop;
end;
$$;

-- Add all 3 tables to Supabase Realtime publication
do $$
declare
  tbl text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach tbl in array array[
      'recipes',
      'recipe_ingredients',
      'grocery_price_entries'
    ] loop
      if not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = tbl
      ) then
        execute format('alter publication supabase_realtime add table public.%I', tbl);
      end if;
    end loop;
  end if;
end;
$$;
