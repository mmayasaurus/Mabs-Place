-- Shared household contact & payment handles keyed by person_key so either
-- partner can pre-fill or update phone, FaceTime, Cash App, and PayPal info
-- even before the other partner signs in for the first time.

create table if not exists public.household_contacts (
  person_key text primary key check (person_key in ('maya', 'sheridan')),
  display_name text not null default '',
  phone text,
  facetime_handle text,
  cashapp_handle text,
  paypal_handle text,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_household_contacts_updated_at on public.household_contacts;
create trigger trg_household_contacts_updated_at
  before update on public.household_contacts
  for each row execute function public.set_updated_at();

alter table public.household_contacts enable row level security;

revoke all on table public.household_contacts from anon;

drop policy if exists household_contacts_household_all on public.household_contacts;
create policy household_contacts_household_all
  on public.household_contacts for all to authenticated
  using ((select public.is_household_member()))
  with check ((select public.is_household_member()));

insert into public.household_contacts (person_key, display_name)
values
  ('maya', 'Maya'),
  ('sheridan', 'Sheridan')
on conflict (person_key) do nothing;

-- Backfill from any existing profiles rows matched via household_allowlist.
update public.household_contacts as hc
set
  display_name = coalesce(nullif(btrim(p.display_name), ''), hc.display_name),
  phone = coalesce(p.phone, hc.phone),
  facetime_handle = coalesce(p.facetime_handle, hc.facetime_handle),
  cashapp_handle = coalesce(p.cashapp_handle, hc.cashapp_handle),
  paypal_handle = coalesce(p.paypal_handle, hc.paypal_handle)
from public.profiles as p
join public.household_allowlist as a on a.email = p.email
where a.person_key = hc.person_key;
