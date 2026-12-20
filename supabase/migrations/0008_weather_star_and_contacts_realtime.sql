alter table public.weather_locations
  add column if not exists is_starred boolean not null default false;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'household_contacts'
    ) then
      alter publication supabase_realtime add table public.household_contacts;
    end if;
  end if;
end;
$$;
