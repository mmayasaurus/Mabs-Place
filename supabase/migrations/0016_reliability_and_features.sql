-- Migration 0016: Reliability hardening (recurrence uniqueness, Google sync outbox state,
-- pending/leased reminder dispatches, atomic AI daily quota, Mabel care schedules)

-- 1. Deduplicate any duplicate recurrence_id rows per source before creating unique partial index.
with ranked as (
  select
    id,
    row_number() over (
      partition by coalesce(source_id, '00000000-0000-0000-0000-000000000000'::uuid), recurrence_id
      order by updated_at desc nulls last, created_at desc nulls last, id desc
    ) as rn
  from public.calendar_events
  where recurrence_id is not null
)
delete from public.calendar_events
where id in (select id from ranked where rn > 1);

create unique index if not exists calendar_events_recurrence_id_unique_idx
  on public.calendar_events (
    (coalesce(source_id, '00000000-0000-0000-0000-000000000000'::uuid)),
    recurrence_id
  )
  where recurrence_id is not null;

-- 2. Durable outbound Google sync state on calendar_events
alter table public.calendar_events
  add column if not exists google_sync_state text not null default 'synced';

alter table public.calendar_events
  drop constraint if exists calendar_events_google_sync_state_check;

alter table public.calendar_events
  add constraint calendar_events_google_sync_state_check
  check (google_sync_state in ('synced', 'pending_push', 'pending_delete', 'failed'));

alter table public.calendar_events
  add column if not exists google_sync_error text;

create index if not exists calendar_events_pending_sync_idx
  on public.calendar_events (google_sync_state)
  where google_sync_state in ('pending_push', 'pending_delete');

-- 3. Allow pending/leased claims on reminder_dispatches & morning_digest_dispatches
alter table public.reminder_dispatches
  drop constraint if exists reminder_dispatches_status_check;

alter table public.reminder_dispatches
  add constraint reminder_dispatches_status_check
  check (status = any (array['pending'::text, 'sent'::text, 'skipped'::text, 'failed'::text]));

alter table public.reminder_dispatches
  add column if not exists claimed_at timestamptz not null default now();

alter table public.morning_digest_dispatches
  drop constraint if exists morning_digest_dispatches_status_check;

alter table public.morning_digest_dispatches
  add constraint morning_digest_dispatches_status_check
  check (status = any (array['pending'::text, 'sent'::text, 'skipped'::text, 'failed'::text]));

alter table public.morning_digest_dispatches
  add column if not exists claimed_at timestamptz not null default now();

-- 4. Atomic per-user daily AI usage quota table + RPC
create table if not exists public.ai_usage_daily (
  user_id uuid not null references public.profiles(id) on delete cascade,
  usage_date date not null,
  call_count integer not null default 0,
  web_search_count integer not null default 0,
  last_call_at timestamptz not null default now(),
  primary key (user_id, usage_date)
);

alter table public.ai_usage_daily enable row level security;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'ai_usage_daily'
      and policyname = 'ai_usage_daily_owner_household_all'
  ) then
    create policy ai_usage_daily_owner_household_all
      on public.ai_usage_daily for all to authenticated
      using (auth.uid() = user_id and (select public.is_household_member()))
      with check (auth.uid() = user_id and (select public.is_household_member()));
  end if;
end;
$$;

create or replace function public.consume_ai_quota(
  p_user_id uuid,
  p_daily_limit integer default 120,
  p_web_search boolean default false,
  p_web_search_limit integer default 40
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'UTC')::date;
  v_row public.ai_usage_daily%rowtype;
begin
  if auth.role() <> 'service_role' and auth.uid() is distinct from p_user_id then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  insert into public.ai_usage_daily (user_id, usage_date, call_count, web_search_count, last_call_at)
  values (p_user_id, v_today, 0, 0, now())
  on conflict (user_id, usage_date) do nothing;

  select * into v_row
  from public.ai_usage_daily
  where user_id = p_user_id and usage_date = v_today
  for update;

  if v_row.call_count >= p_daily_limit then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'daily_limit',
      'count', v_row.call_count,
      'limit', p_daily_limit,
      'web_search_count', v_row.web_search_count,
      'web_search_limit', p_web_search_limit
    );
  end if;

  if p_web_search and v_row.web_search_count >= p_web_search_limit then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'web_search_limit',
      'count', v_row.call_count,
      'limit', p_daily_limit,
      'web_search_count', v_row.web_search_count,
      'web_search_limit', p_web_search_limit
    );
  end if;

  update public.ai_usage_daily
  set
    call_count = call_count + 1,
    web_search_count = web_search_count + case when p_web_search then 1 else 0 end,
    last_call_at = now()
  where user_id = p_user_id and usage_date = v_today
  returning * into v_row;

  return jsonb_build_object(
    'allowed', true,
    'count', v_row.call_count,
    'limit', p_daily_limit,
    'web_search_count', v_row.web_search_count,
    'web_search_limit', p_web_search_limit
  );
end;
$$;

grant execute on function public.consume_ai_quota(uuid, integer, boolean, integer) to authenticated, service_role;

-- 5. Mabel care schedules (fed and litter only)
create table if not exists public.mabel_care_schedules (
  care_type text primary key check (care_type in ('fed', 'litter')),
  interval_hours numeric(5,2) not null default 12 check (interval_hours > 0 and interval_hours <= 168),
  label text not null,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.mabel_care_schedules enable row level security;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'mabel_care_schedules'
      and policyname = 'mabel_care_schedules_household_all'
  ) then
    create policy mabel_care_schedules_household_all
      on public.mabel_care_schedules for all to authenticated
      using ((select public.is_household_member()))
      with check ((select public.is_household_member()));
  end if;
end;
$$;

insert into public.mabel_care_schedules (care_type, interval_hours, label)
values
  ('fed', 12, 'Feeding'),
  ('litter', 24, 'Litter box')
on conflict (care_type) do nothing;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'mabel_care_schedules'
  ) then
    alter publication supabase_realtime add table public.mabel_care_schedules;
  end if;
end;
$$;
