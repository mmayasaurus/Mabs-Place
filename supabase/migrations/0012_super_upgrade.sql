-- Migration 0012: Super upgrade (purely additive) — meal_plans, chat location_data, and morning_digest_dispatches.

-- 1. Weekly Meal Planner table
create table if not exists public.meal_plans (
  id uuid primary key default gen_random_uuid(),
  meal_date date not null,
  meal_slot text not null default 'dinner'
    check (meal_slot in ('breakfast', 'lunch', 'dinner', 'snack')),
  recipe_id uuid references public.recipes(id) on delete cascade,
  custom_title text,
  notes text,
  calendar_event_id uuid references public.calendar_events(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint meal_plans_recipe_or_title_chk check (
    recipe_id is not null
    or (custom_title is not null and length(btrim(custom_title)) > 0)
  )
);

alter table public.meal_plans enable row level security;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'meal_plans'
      and policyname = 'meal_plans_household_all'
  ) then
    create policy meal_plans_household_all
      on public.meal_plans for all to authenticated
      using ((select public.is_household_member()))
      with check ((select public.is_household_member()));
  end if;
end;
$$;

do $$
begin
  if not exists (
    select 1
    from pg_trigger
    where tgname = 'trg_meal_plans_updated_at'
      and tgrelid = 'public.meal_plans'::regclass
  ) then
    create trigger trg_meal_plans_updated_at
      before update on public.meal_plans
      for each row
      execute function public.set_updated_at();
  end if;
end;
$$;

create index if not exists meal_plans_date_slot_idx
  on public.meal_plans (meal_date asc, meal_slot asc);

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'meal_plans'
  ) then
    alter publication supabase_realtime add table public.meal_plans;
  end if;
end;
$$;

-- 2. Chat location & ETA check-in payload (stored alongside existing kind='nudge' check constraint)
alter table public.chat_messages
  add column if not exists location_data jsonb;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'chat_messages_location_data_obj_chk'
      and conrelid = 'public.chat_messages'::regclass
  ) then
    alter table public.chat_messages
      add constraint chat_messages_location_data_obj_chk
      check (location_data is null or jsonb_typeof(location_data) = 'object');
  end if;
end;
$$;

create or replace function public.guard_chat_message_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.sender_id is distinct from old.sender_id
     or new.kind is distinct from old.kind
     or new.created_at is distinct from old.created_at then
    raise exception 'chat_messages sender_id, kind, and created_at are immutable';
  end if;

  if auth.uid() is not null and old.sender_id is distinct from auth.uid() then
    if new.body is distinct from old.body
       or new.media_key is distinct from old.media_key
       or new.media_mime is distinct from old.media_mime
       or new.media_size is distinct from old.media_size
       or new.gif_url is distinct from old.gif_url
       or new.gif_preview_url is distinct from old.gif_preview_url
       or new.nudge_key is distinct from old.nudge_key
       or new.location_data is distinct from old.location_data then
      raise exception 'Only the sender can edit chat message content';
    end if;
  end if;

  return new;
end;
$$;

-- 3. Morning Mabel Digest dispatch tracking
create table if not exists public.morning_digest_dispatches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  digest_date date not null,
  status text not null default 'sent'
    check (status in ('sent', 'skipped', 'failed')),
  dispatched_at timestamptz not null default now(),
  unique (user_id, digest_date)
);

alter table public.morning_digest_dispatches enable row level security;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'morning_digest_dispatches'
      and policyname = 'morning_digest_dispatches_select_own'
  ) then
    create policy morning_digest_dispatches_select_own
      on public.morning_digest_dispatches for select to authenticated
      using (user_id = (select auth.uid()));
  end if;
end;
$$;
