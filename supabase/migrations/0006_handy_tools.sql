-- Wave 1 Handy Tools Hub tables with household-only RLS and Realtime.

-- 1. Saved Weather Locations
create table if not exists public.weather_locations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  admin1 text,
  country text,
  latitude double precision not null,
  longitude double precision not null,
  timezone text not null default 'auto',
  sort_order integer not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Shared Journal Entries & Partner Replies
create table if not exists public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  title text not null default '',
  body text not null,
  entry_date date not null default current_date,
  mood text,
  prompt text,
  photos jsonb not null default '[]'::jsonb,
  author_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.journal_replies (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.journal_entries(id) on delete cascade,
  body text not null,
  author_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 3. Shared Photo Albums & Tagged Photos
create table if not exists public.photo_albums (
  id uuid primary key default gen_random_uuid(),
  slug text unique,
  title text not null,
  description text,
  cover_key text,
  is_default boolean not null default false,
  sort_order integer not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.album_photos (
  id uuid primary key default gen_random_uuid(),
  album_id uuid not null references public.photo_albums(id) on delete cascade,
  storage_key text not null,
  file_name text not null,
  caption text not null default '',
  people_tags text[] not null default '{}',
  location_tag text,
  taken_on date,
  uploaded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. House & Pet Info Vault
create table if not exists public.vault_items (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('home', 'mabel', 'contacts', 'misc')),
  label text not null,
  value text not null,
  notes text,
  is_pinned boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. Shared Live Timers
create table if not exists public.shared_timers (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  preset text,
  duration_seconds integer not null check (duration_seconds > 0),
  remaining_seconds integer not null check (remaining_seconds >= 0),
  status text not null check (status in ('running', 'paused', 'completed')),
  ends_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Helpful indexes
create index if not exists weather_locations_sort_idx
  on public.weather_locations (sort_order, created_at);
create index if not exists journal_entries_date_idx
  on public.journal_entries (entry_date desc, created_at desc);
create index if not exists journal_replies_entry_idx
  on public.journal_replies (entry_id, created_at);
create index if not exists album_photos_album_idx
  on public.album_photos (album_id, created_at desc);
create index if not exists album_photos_people_idx
  on public.album_photos using gin (people_tags);
create index if not exists vault_items_category_idx
  on public.vault_items (category, is_pinned desc, created_at desc);
create index if not exists shared_timers_status_idx
  on public.shared_timers (status, created_at desc);

-- updated_at triggers (reusing public.set_updated_at())
drop trigger if exists trg_weather_locations_updated_at on public.weather_locations;
create trigger trg_weather_locations_updated_at
  before update on public.weather_locations
  for each row execute function public.set_updated_at();

drop trigger if exists trg_journal_entries_updated_at on public.journal_entries;
create trigger trg_journal_entries_updated_at
  before update on public.journal_entries
  for each row execute function public.set_updated_at();

drop trigger if exists trg_photo_albums_updated_at on public.photo_albums;
create trigger trg_photo_albums_updated_at
  before update on public.photo_albums
  for each row execute function public.set_updated_at();

drop trigger if exists trg_album_photos_updated_at on public.album_photos;
create trigger trg_album_photos_updated_at
  before update on public.album_photos
  for each row execute function public.set_updated_at();

drop trigger if exists trg_vault_items_updated_at on public.vault_items;
create trigger trg_vault_items_updated_at
  before update on public.vault_items
  for each row execute function public.set_updated_at();

drop trigger if exists trg_shared_timers_updated_at on public.shared_timers;
create trigger trg_shared_timers_updated_at
  before update on public.shared_timers
  for each row execute function public.set_updated_at();

-- Enable RLS & restrict strictly to household members
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'weather_locations',
    'journal_entries',
    'journal_replies',
    'photo_albums',
    'album_photos',
    'vault_items',
    'shared_timers'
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

-- Add all 7 tables to Supabase Realtime publication
do $$
declare
  tbl text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach tbl in array array[
      'weather_locations',
      'journal_entries',
      'journal_replies',
      'photo_albums',
      'album_photos',
      'vault_items',
      'shared_timers'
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

-- Idempotent seed: default Mabel photo album
insert into public.photo_albums (slug, title, description, is_default, sort_order)
values ('mabel', 'Mabel', 'Our favorite photos of Mabel', true, 1)
on conflict (slug) do nothing;
