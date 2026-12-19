-- Allow multiple Google emails per household member (e.g. primary + secondary email)
-- and align anon execute revocation with production security hardening.

alter table public.household_allowlist
  drop constraint if exists household_allowlist_person_key_key;

create index if not exists idx_household_allowlist_person_key
  on public.household_allowlist (person_key);

revoke execute on function public.is_household_member() from anon;
