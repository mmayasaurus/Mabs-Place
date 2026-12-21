-- Migration 0011: Audit polish Wave A — verified email check, tightened calendar/attendee RLS,
-- chat message update guard trigger, integrity check constraints, query indexes, and Realtime tables.

-- 1. Require a verified email address on auth.users inside is_household_member().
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
  )
  and exists (
    select 1
    from auth.users as u
    where u.id = (select auth.uid())
      and u.email_confirmed_at is not null
  );
$$;

revoke all on function public.is_household_member() from public;
grant execute on function public.is_household_member() to authenticated, service_role;

-- 2. Tighten calendar_sources, calendar_events, and event_attendees RLS policies.
drop policy if exists calendar_sources_select on public.calendar_sources;
create policy calendar_sources_select
  on public.calendar_sources for select to authenticated
  using (
    (select public.is_household_member())
    and (
      owner_id = (select auth.uid())
      or (is_enabled = true and (is_primary = true or is_shared = true))
    )
  );

drop policy if exists calendar_events_select on public.calendar_events;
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
          and (
            cs.owner_id = (select auth.uid())
            or (cs.is_enabled = true and (cs.is_primary = true or cs.is_shared = true))
          )
      )
    )
  );

drop policy if exists calendar_events_insert on public.calendar_events;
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
          and cs.access_role <> 'reader'
          and (
            cs.owner_id = (select auth.uid())
            or (cs.is_shared = true and cs.is_enabled = true and cs.is_primary = false)
          )
      )
    )
  );

drop policy if exists calendar_events_update on public.calendar_events;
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
          and cs.access_role <> 'reader'
          and (
            cs.owner_id = (select auth.uid())
            or (cs.is_shared = true and cs.is_enabled = true and cs.is_primary = false)
          )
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
          and cs.access_role <> 'reader'
          and (
            cs.owner_id = (select auth.uid())
            or (cs.is_shared = true and cs.is_enabled = true and cs.is_primary = false)
          )
      )
    )
  );

drop policy if exists calendar_events_delete on public.calendar_events;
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
          and cs.access_role <> 'reader'
          and (
            cs.owner_id = (select auth.uid())
            or (cs.is_shared = true and cs.is_enabled = true and cs.is_primary = false)
          )
      )
    )
  );

drop policy if exists event_attendees_select on public.event_attendees;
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
              and (
                cs.owner_id = (select auth.uid())
                or (cs.is_enabled = true and (cs.is_primary = true or cs.is_shared = true))
              )
          )
        )
    )
  );

drop policy if exists event_attendees_insert on public.event_attendees;
create policy event_attendees_insert
  on public.event_attendees for insert to authenticated
  with check (
    (select public.is_household_member())
    and (
      (
        user_id = (select auth.uid())
        and lower(btrim(email)) = lower(btrim(coalesce((select auth.jwt()) ->> 'email', '')))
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
                  and (
                    cs.owner_id = (select auth.uid())
                    or (cs.is_enabled = true and (cs.is_primary = true or cs.is_shared = true))
                  )
              )
            )
        )
      )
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
                and cs.access_role <> 'reader'
                and (
                  cs.owner_id = (select auth.uid())
                  or (cs.is_shared = true and cs.is_enabled = true and cs.is_primary = false)
                )
            )
          )
      )
    )
  );

drop policy if exists event_attendees_update on public.event_attendees;
create policy event_attendees_update
  on public.event_attendees for update to authenticated
  using (
    (select public.is_household_member())
    and (
      user_id = (select auth.uid())
      or lower(btrim(email)) = lower(btrim(coalesce((select auth.jwt()) ->> 'email', '')))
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
                and cs.access_role <> 'reader'
                and (
                  cs.owner_id = (select auth.uid())
                  or (cs.is_shared = true and cs.is_enabled = true and cs.is_primary = false)
                )
            )
          )
      )
    )
  )
  with check (
    (select public.is_household_member())
    and (
      user_id = (select auth.uid())
      or lower(btrim(email)) = lower(btrim(coalesce((select auth.jwt()) ->> 'email', '')))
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
                and cs.access_role <> 'reader'
                and (
                  cs.owner_id = (select auth.uid())
                  or (cs.is_shared = true and cs.is_enabled = true and cs.is_primary = false)
                )
            )
          )
      )
    )
  );

drop policy if exists event_attendees_delete on public.event_attendees;
create policy event_attendees_delete
  on public.event_attendees for delete to authenticated
  using (
    (select public.is_household_member())
    and (
      user_id = (select auth.uid())
      or lower(btrim(email)) = lower(btrim(coalesce((select auth.jwt()) ->> 'email', '')))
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
                and cs.access_role <> 'reader'
                and (
                  cs.owner_id = (select auth.uid())
                  or (cs.is_shared = true and cs.is_enabled = true and cs.is_primary = false)
                )
            )
          )
      )
    )
  );

-- 3. Guard public.chat_messages updates against immutable/non-sender content mutation.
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
       or new.nudge_key is distinct from old.nudge_key then
      raise exception 'Only the sender can edit chat message content';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_chat_messages_guard_update on public.chat_messages;
create trigger trg_chat_messages_guard_update
  before update on public.chat_messages
  for each row
  execute function public.guard_chat_message_update();

-- 4. Data integrity constraints and query performance indexes (idempotent).
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'weather_locations_lat_bounds_chk'
      and conrelid = 'public.weather_locations'::regclass
  ) then
    alter table public.weather_locations
      add constraint weather_locations_lat_bounds_chk
      check (latitude >= -90 and latitude <= 90);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'weather_locations_lon_bounds_chk'
      and conrelid = 'public.weather_locations'::regclass
  ) then
    alter table public.weather_locations
      add constraint weather_locations_lon_bounds_chk
      check (longitude >= -180 and longitude <= 180);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'journal_entries_photos_array_chk'
      and conrelid = 'public.journal_entries'::regclass
  ) then
    alter table public.journal_entries
      add constraint journal_entries_photos_array_chk
      check (jsonb_typeof(photos) = 'array');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'shared_timers_running_ends_at_chk'
      and conrelid = 'public.shared_timers'::regclass
  ) then
    alter table public.shared_timers
      add constraint shared_timers_running_ends_at_chk
      check (status <> 'running' or ends_at is not null);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'shared_timers_remaining_le_duration_chk'
      and conrelid = 'public.shared_timers'::regclass
  ) then
    alter table public.shared_timers
      add constraint shared_timers_remaining_le_duration_chk
      check (remaining_seconds <= duration_seconds);
  end if;
end;
$$;

create index if not exists weather_locations_starred_order_idx
  on public.weather_locations (is_starred desc, sort_order asc, created_at asc);

create index if not exists tiebreaker_sessions_list_status_idx
  on public.tiebreaker_sessions (list_id, status, created_at desc);

create index if not exists tiebreaker_sessions_chooser_status_idx
  on public.tiebreaker_sessions (chooser_id, status, created_at desc);

create index if not exists calendar_events_reminders_active_idx
  on public.calendar_events (start_at, end_at)
  where cancelled = false and cardinality(reminder_offsets) > 0;

-- 5. Add shortcuts and calendar_sources to supabase_realtime publication.
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'shortcuts'
  ) then
    alter publication supabase_realtime add table public.shortcuts;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'calendar_sources'
  ) then
    alter publication supabase_realtime add table public.calendar_sources;
  end if;
end;
$$;
