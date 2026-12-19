-- Mab's Place V1 initial database schema
-- Strict 2-person household security via Google OAuth allowlist + Postgres RLS.
--
-- Deploy-time allowlist setup (do NOT commit real personal emails to git):
--   insert into public.household_allowlist (email, display_name, person_key) values
--     ('maya-google-account@example.com', 'Maya', 'maya'),
--     ('sheridan-google-account@example.com', 'Sheridan', 'sheridan')
--   on conflict (email) do nothing;

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Helper functions
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Household allowlist & user profiles
-- ---------------------------------------------------------------------------

create table if not exists public.household_allowlist (
  email text primary key
    check (email = lower(btrim(email)) and length(email) > 0),
  display_name text not null default '',
  person_key text unique check (person_key in ('maya', 'sheridan')),
  created_at timestamptz not null default now()
);

create or replace function public.is_household_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.household_allowlist as allowlist
    where allowlist.email = lower(btrim(coalesce((select auth.jwt()) ->> 'email', '')))
  );
$$;

revoke all on function public.is_household_member() from public;
grant execute on function public.is_household_member() to authenticated, service_role;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  email text not null unique
    check (email = lower(btrim(email)) and length(email) > 0),
  avatar_url text,
  phone text,
  facetime_handle text,
  cashapp_handle text,
  paypal_handle text,
  theme_mode text not null default 'system'
    check (theme_mode in ('system', 'light', 'dark')),
  dashboard_widget_order jsonb default null
    check (dashboard_widget_order is null or jsonb_typeof(dashboard_widget_order) = 'array'),
  notification_prefs jsonb not null default jsonb_build_object(
    'chat', true,
    'nudge', true,
    'calendar', true,
    'push_google_synced_reminders', true,
    'list_tag', true,
    'tiebreaker', true
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Service-role-only encrypted OAuth token store (zero client RLS policies)
create table if not exists public.oauth_tokens (
  user_id uuid primary key references auth.users(id) on delete cascade,
  provider text not null default 'google' check (provider in ('google')),
  encrypted_access_token text,
  encrypted_refresh_token text,
  scopes text[] not null default '{}',
  expires_at timestamptz,
  needs_reconnect boolean not null default false,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Home dashboard tables
-- ---------------------------------------------------------------------------

create table if not exists public.bulletin_notes (
  id uuid primary key default gen_random_uuid(),
  title text not null default '',
  body text not null default '',
  color text not null default 'cream',
  is_pinned boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.countdowns (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  target_date date not null,
  color text not null default 'sage',
  icon text not null default 'calendar',
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.mabel_care_logs (
  id uuid primary key default gen_random_uuid(),
  care_type text not null check (care_type in ('fed', 'litter', 'meds', 'note')),
  note text,
  logged_by uuid references public.profiles(id) on delete set null,
  logged_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Smart lists & tiebreaker tables
-- ---------------------------------------------------------------------------

create table if not exists public.lists (
  id uuid primary key default gen_random_uuid(),
  slug text unique,
  name text not null,
  type text not null default 'basic'
    check (type in ('basic', 'grocery', 'watch', 'todo', 'place', 'bucket')),
  icon text not null default 'list',
  color text not null default 'sage',
  is_default boolean not null default false,
  sort_order integer not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Shared calendar tables
-- ---------------------------------------------------------------------------

create table if not exists public.calendar_sources (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  provider text not null default 'google' check (provider in ('google', 'native')),
  google_calendar_id text,
  name text not null,
  color text not null default '#5F8575',
  is_primary boolean not null default false,
  is_shared boolean not null default false,
  is_enabled boolean not null default false,
  access_role text not null default 'owner'
    check (access_role in ('owner', 'writer', 'reader')),
  sync_token text,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists calendar_sources_owner_google_id_idx
  on public.calendar_sources (owner_id, google_calendar_id)
  where google_calendar_id is not null;

create table if not exists public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  source_id uuid references public.calendar_sources(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  title text not null,
  description text,
  location text,
  color text,
  category text,
  start_at timestamptz not null,
  end_at timestamptz not null,
  all_day boolean not null default false,
  timezone text not null default 'America/New_York',
  rrule text,
  recurrence_id text,
  sync_to_google boolean not null default false,
  google_event_id text,
  google_etag text,
  attachments jsonb not null default '[]'::jsonb
    check (jsonb_typeof(attachments) = 'array'),
  reminder_offsets integer[] not null default '{}',
  source_list_item_id uuid,
  cancelled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_at >= start_at)
);

create unique index if not exists calendar_events_source_google_event_idx
  on public.calendar_events (source_id, google_event_id)
  where source_id is not null and google_event_id is not null;

create table if not exists public.list_items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.lists(id) on delete cascade,
  title text not null,
  notes text,
  url text,
  is_checked boolean not null default false,
  checked_at timestamptz,
  checked_by uuid references public.profiles(id) on delete set null,
  due_date date,
  person_tag text check (person_tag in ('maya', 'sheridan', 'both')),
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object'),
  add_to_calendar boolean not null default false,
  linked_event_id uuid references public.calendar_events(id) on delete set null,
  memory_note text,
  memory_photos jsonb not null default '[]'::jsonb
    check (jsonb_typeof(memory_photos) = 'array'),
  sort_order integer not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'calendar_events_source_list_item_id_fkey'
  ) then
    alter table public.calendar_events
      add constraint calendar_events_source_list_item_id_fkey
      foreign key (source_list_item_id)
      references public.list_items(id)
      on delete set null;
  end if;
end;
$$;

create table if not exists public.tiebreaker_sessions (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.lists(id) on delete cascade,
  mode text not null check (mode in ('random', 'pick_three')),
  status text not null default 'awaiting_partner'
    check (status in ('awaiting_partner', 'completed', 'cancelled')),
  candidate_item_ids uuid[] not null default '{}',
  winner_item_id uuid references public.list_items(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  chooser_id uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.event_attendees (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.calendar_events(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  email text not null
    check (email = lower(btrim(email)) and length(email) > 0),
  display_name text,
  is_external boolean not null default false,
  rsvp_status text not null default 'needsAction'
    check (rsvp_status in ('accepted', 'tentative', 'declined', 'needsAction')),
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, email)
);

create table if not exists public.reminder_dispatches (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.calendar_events(id) on delete cascade,
  occurrence_start timestamptz not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  offset_minutes integer not null check (offset_minutes >= 0),
  status text not null default 'sent' check (status in ('sent', 'skipped', 'failed')),
  dispatched_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, occurrence_start, user_id, offset_minutes)
);

-- ---------------------------------------------------------------------------
-- Push subscriptions, private chat, and shortcuts
-- ---------------------------------------------------------------------------

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid references public.profiles(id) on delete set null,
  kind text not null default 'text'
    check (kind in ('text', 'image', 'video', 'file', 'gif', 'nudge')),
  body text,
  media_key text,
  media_mime text,
  media_size bigint check (media_size is null or media_size >= 0),
  gif_url text,
  gif_preview_url text,
  nudge_key text,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.shortcuts (
  id uuid primary key default gen_random_uuid(),
  slug text unique,
  label text not null,
  url_template text not null,
  icon text not null default 'link',
  color text not null default 'sage',
  category text not null default 'general',
  sort_order integer not null default 0,
  is_default boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Indexes for foreign keys and frequent queries
-- ---------------------------------------------------------------------------

create index if not exists bulletin_notes_pinned_updated_idx
  on public.bulletin_notes (is_pinned desc, updated_at desc);
create index if not exists countdowns_target_date_idx
  on public.countdowns (target_date asc);
create index if not exists mabel_care_logs_logged_at_idx
  on public.mabel_care_logs (care_type, logged_at desc);
create index if not exists list_items_list_sort_idx
  on public.list_items (list_id, is_checked, sort_order, created_at);
create index if not exists list_items_linked_event_idx
  on public.list_items (linked_event_id)
  where linked_event_id is not null;
create index if not exists tiebreaker_sessions_status_idx
  on public.tiebreaker_sessions (status, created_at desc);
create index if not exists calendar_sources_owner_idx
  on public.calendar_sources (owner_id);
create index if not exists calendar_events_source_start_idx
  on public.calendar_events (source_id, start_at);
create index if not exists calendar_events_start_end_idx
  on public.calendar_events (start_at, end_at)
  where cancelled = false;
create index if not exists calendar_events_source_list_item_idx
  on public.calendar_events (source_list_item_id)
  where source_list_item_id is not null;
create index if not exists event_attendees_event_idx
  on public.event_attendees (event_id);
create index if not exists event_attendees_user_idx
  on public.event_attendees (user_id)
  where user_id is not null;
create index if not exists reminder_dispatches_user_idx
  on public.reminder_dispatches (user_id, dispatched_at desc);
create index if not exists push_subscriptions_user_idx
  on public.push_subscriptions (user_id);
create index if not exists chat_messages_created_at_idx
  on public.chat_messages (created_at desc);
create index if not exists chat_messages_unread_idx
  on public.chat_messages (sender_id, created_at)
  where read_at is null;
create index if not exists shortcuts_sort_order_idx
  on public.shortcuts (sort_order, created_at);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'profiles',
    'oauth_tokens',
    'bulletin_notes',
    'countdowns',
    'mabel_care_logs',
    'lists',
    'list_items',
    'tiebreaker_sessions',
    'calendar_sources',
    'calendar_events',
    'event_attendees',
    'reminder_dispatches',
    'push_subscriptions',
    'chat_messages',
    'shortcuts'
  ] loop
    execute format('drop trigger if exists set_%s_updated_at on public.%I', tbl, tbl);
    execute format(
      'create trigger set_%s_updated_at before update on public.%I for each row execute function public.set_updated_at()',
      tbl,
      tbl
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row-Level Security (RLS)
-- ---------------------------------------------------------------------------

alter table public.household_allowlist enable row level security;
alter table public.profiles enable row level security;
alter table public.oauth_tokens enable row level security;
alter table public.bulletin_notes enable row level security;
alter table public.countdowns enable row level security;
alter table public.mabel_care_logs enable row level security;
alter table public.lists enable row level security;
alter table public.list_items enable row level security;
alter table public.tiebreaker_sessions enable row level security;
alter table public.calendar_sources enable row level security;
alter table public.calendar_events enable row level security;
alter table public.event_attendees enable row level security;
alter table public.reminder_dispatches enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.chat_messages enable row level security;
alter table public.shortcuts enable row level security;

-- Lock oauth_tokens strictly to service_role (zero client policies + revoked privileges)
revoke all on table public.oauth_tokens from anon, authenticated;

-- Revoke anon access across all household tables
revoke all on table
  public.household_allowlist,
  public.profiles,
  public.bulletin_notes,
  public.countdowns,
  public.mabel_care_logs,
  public.lists,
  public.list_items,
  public.tiebreaker_sessions,
  public.calendar_sources,
  public.calendar_events,
  public.event_attendees,
  public.reminder_dispatches,
  public.push_subscriptions,
  public.chat_messages,
  public.shortcuts
from anon;

-- household_allowlist: read-only for authenticated household members
create policy household_allowlist_select
  on public.household_allowlist for select to authenticated
  using ((select public.is_household_member()));

-- profiles: household members can read both; users can only write their own profile
create policy profiles_select
  on public.profiles for select to authenticated
  using ((select public.is_household_member()));

create policy profiles_insert_own
  on public.profiles for insert to authenticated
  with check (
    (select public.is_household_member())
    and id = (select auth.uid())
  );

create policy profiles_update_own
  on public.profiles for update to authenticated
  using (
    (select public.is_household_member())
    and id = (select auth.uid())
  )
  with check (
    (select public.is_household_member())
    and id = (select auth.uid())
  );

-- Shared household CRUD tables
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'bulletin_notes',
    'countdowns',
    'mabel_care_logs',
    'lists',
    'list_items',
    'tiebreaker_sessions',
    'shortcuts'
  ] loop
    execute format(
      'create policy %I on public.%I for all to authenticated using ((select public.is_household_member())) with check ((select public.is_household_member()))',
      tbl || '_household_all',
      tbl
    );
  end loop;
end;
$$;

-- calendar_sources: unselected secondary calendars remain private to their owner
create policy calendar_sources_select
  on public.calendar_sources for select to authenticated
  using (
    (select public.is_household_member())
    and (owner_id = (select auth.uid()) or is_enabled = true)
  );

create policy calendar_sources_insert_own
  on public.calendar_sources for insert to authenticated
  with check (
    (select public.is_household_member())
    and owner_id = (select auth.uid())
  );

create policy calendar_sources_update_own
  on public.calendar_sources for update to authenticated
  using (
    (select public.is_household_member())
    and owner_id = (select auth.uid())
  )
  with check (
    (select public.is_household_member())
    and owner_id = (select auth.uid())
  );

create policy calendar_sources_delete_own
  on public.calendar_sources for delete to authenticated
  using (
    (select public.is_household_member())
    and owner_id = (select auth.uid())
  );

-- calendar_events: read native + enabled sources; write native + shared + own sources only
create policy calendar_events_select
  on public.calendar_events for select to authenticated
  using (
    (select public.is_household_member())
    and (
      source_id is null
      or exists (
        select 1
        from public.calendar_sources as cs
        where cs.id = calendar_events.source_id
          and (cs.owner_id = (select auth.uid()) or cs.is_enabled = true)
      )
    )
  );

create policy calendar_events_insert
  on public.calendar_events for insert to authenticated
  with check (
    (select public.is_household_member())
    and (
      source_id is null
      or exists (
        select 1
        from public.calendar_sources as cs
        where cs.id = calendar_events.source_id
          and (cs.owner_id = (select auth.uid()) or (cs.is_shared = true and cs.is_enabled = true))
      )
    )
  );

create policy calendar_events_update
  on public.calendar_events for update to authenticated
  using (
    (select public.is_household_member())
    and (
      source_id is null
      or exists (
        select 1
        from public.calendar_sources as cs
        where cs.id = calendar_events.source_id
          and (cs.owner_id = (select auth.uid()) or (cs.is_shared = true and cs.is_enabled = true))
      )
    )
  )
  with check (
    (select public.is_household_member())
    and (
      source_id is null
      or exists (
        select 1
        from public.calendar_sources as cs
        where cs.id = calendar_events.source_id
          and (cs.owner_id = (select auth.uid()) or (cs.is_shared = true and cs.is_enabled = true))
      )
    )
  );

create policy calendar_events_delete
  on public.calendar_events for delete to authenticated
  using (
    (select public.is_household_member())
    and (
      source_id is null
      or exists (
        select 1
        from public.calendar_sources as cs
        where cs.id = calendar_events.source_id
          and (cs.owner_id = (select auth.uid()) or (cs.is_shared = true and cs.is_enabled = true))
      )
    )
  );

-- event_attendees: visible when event is visible; own RSVP updatable; add/remove on writable events
create policy event_attendees_select
  on public.event_attendees for select to authenticated
  using (
    (select public.is_household_member())
    and exists (
      select 1
      from public.calendar_events as ce
      where ce.id = event_attendees.event_id
        and (
          ce.source_id is null
          or exists (
            select 1
            from public.calendar_sources as cs
            where cs.id = ce.source_id
              and (cs.owner_id = (select auth.uid()) or cs.is_enabled = true)
          )
        )
    )
  );

create policy event_attendees_insert
  on public.event_attendees for insert to authenticated
  with check (
    (select public.is_household_member())
    and exists (
      select 1
      from public.calendar_events as ce
      where ce.id = event_attendees.event_id
        and (
          ce.source_id is null
          or exists (
            select 1
            from public.calendar_sources as cs
            where cs.id = ce.source_id
              and (cs.owner_id = (select auth.uid()) or (cs.is_shared = true and cs.is_enabled = true))
          )
        )
    )
  );

create policy event_attendees_update
  on public.event_attendees for update to authenticated
  using (
    (select public.is_household_member())
    and (
      user_id = (select auth.uid())
      or exists (
        select 1
        from public.calendar_events as ce
        where ce.id = event_attendees.event_id
          and (
            ce.source_id is null
            or exists (
              select 1
              from public.calendar_sources as cs
              where cs.id = ce.source_id
                and (cs.owner_id = (select auth.uid()) or (cs.is_shared = true and cs.is_enabled = true))
            )
          )
      )
    )
  )
  with check (
    (select public.is_household_member())
    and (
      user_id = (select auth.uid())
      or exists (
        select 1
        from public.calendar_events as ce
        where ce.id = event_attendees.event_id
          and (
            ce.source_id is null
            or exists (
              select 1
              from public.calendar_sources as cs
              where cs.id = ce.source_id
                and (cs.owner_id = (select auth.uid()) or (cs.is_shared = true and cs.is_enabled = true))
            )
          )
      )
    )
  );

create policy event_attendees_delete
  on public.event_attendees for delete to authenticated
  using (
    (select public.is_household_member())
    and exists (
      select 1
      from public.calendar_events as ce
      where ce.id = event_attendees.event_id
        and (
          ce.source_id is null
          or exists (
            select 1
            from public.calendar_sources as cs
            where cs.id = ce.source_id
              and (cs.owner_id = (select auth.uid()) or (cs.is_shared = true and cs.is_enabled = true))
          )
        )
    )
  );

-- reminder_dispatches: users can inspect own rows; writes are service_role only
create policy reminder_dispatches_select_own
  on public.reminder_dispatches for select to authenticated
  using (
    (select public.is_household_member())
    and user_id = (select auth.uid())
  );

revoke insert, update, delete on table public.reminder_dispatches from authenticated;

-- push_subscriptions: strictly per-user
create policy push_subscriptions_own_all
  on public.push_subscriptions for all to authenticated
  using (
    (select public.is_household_member())
    and user_id = (select auth.uid())
  )
  with check (
    (select public.is_household_member())
    and user_id = (select auth.uid())
  );

-- chat_messages: household reads & read-receipts; sender owns insert/delete
create policy chat_messages_select
  on public.chat_messages for select to authenticated
  using ((select public.is_household_member()));

create policy chat_messages_insert_own
  on public.chat_messages for insert to authenticated
  with check (
    (select public.is_household_member())
    and sender_id = (select auth.uid())
  );

create policy chat_messages_update
  on public.chat_messages for update to authenticated
  using ((select public.is_household_member()))
  with check ((select public.is_household_member()));

create policy chat_messages_delete_own
  on public.chat_messages for delete to authenticated
  using (
    (select public.is_household_member())
    and sender_id = (select auth.uid())
  );

-- ---------------------------------------------------------------------------
-- Supabase Realtime publication
-- ---------------------------------------------------------------------------

do $$
declare
  tbl text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach tbl in array array[
      'bulletin_notes',
      'countdowns',
      'mabel_care_logs',
      'lists',
      'list_items',
      'tiebreaker_sessions',
      'calendar_events',
      'event_attendees',
      'chat_messages'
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

-- ---------------------------------------------------------------------------
-- Idempotent seed rows: 5 default lists & 8 default shortcuts
-- ---------------------------------------------------------------------------

insert into public.lists (slug, name, type, icon, color, is_default, sort_order) values
  ('groceries', 'Groceries', 'grocery', 'shopping-basket', 'sage', true, 1),
  ('things-to-watch', 'Things to Watch', 'watch', 'film', 'blush', true, 2),
  ('things-to-do', 'Things to Do', 'todo', 'check-square', 'olive', true, 3),
  ('places-to-go', 'Places to Go', 'place', 'map-pin', 'sage', true, 4),
  ('bucket-list', 'Bucket List', 'bucket', 'sparkles', 'blush', true, 5)
on conflict (slug) do nothing;

insert into public.shortcuts (slug, label, url_template, icon, color, category, sort_order, is_default) values
  ('cash-app', 'Cash App', 'https://cash.app/${cashapp}', 'dollar-sign', '#00D632', 'payments', 1, true),
  ('paypal', 'PayPal', 'https://www.paypal.com/paypalme/{paypal}', 'wallet', '#0070BA', 'payments', 2, true),
  ('instacart', 'Instacart', 'https://www.instacart.com/', 'shopping-cart', '#43B02A', 'groceries', 3, true),
  ('uber', 'Uber', 'uber://', 'car', '#3A3540', 'transit', 4, true),
  ('lyft', 'Lyft', 'lyft://', 'car-front', '#FF00BF', 'transit', 5, true),
  ('uber-eats', 'Uber Eats', 'ubereats://', 'utensils', '#06C167', 'food', 6, true),
  ('doordash', 'DoorDash', 'doordash://', 'bike', '#FF3008', 'food', 7, true),
  ('apple-find-my', 'Apple Find My', 'findmy://', 'map-pin', '#5F8575', 'location', 8, true)
on conflict (slug) do nothing;
