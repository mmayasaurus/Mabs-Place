-- Migration 0014: Echo AI assistant chat history (per-user, household-gated, additive)

create table if not exists public.echo_messages (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  sources jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.echo_messages enable row level security;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'echo_messages'
      and policyname = 'echo_messages_owner_household_all'
  ) then
    create policy echo_messages_owner_household_all
      on public.echo_messages for all to authenticated
      using (
        auth.uid() = owner_id
        and (select public.is_household_member())
      )
      with check (
        auth.uid() = owner_id
        and (select public.is_household_member())
      );
  end if;
end;
$$;

create index if not exists echo_messages_owner_created_idx
  on public.echo_messages (owner_id, created_at desc);

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'echo_messages'
  ) then
    alter publication supabase_realtime add table public.echo_messages;
  end if;
end;
$$;
