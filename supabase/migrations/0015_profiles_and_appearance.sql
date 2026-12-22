-- Expand appearance customization (color schemes, borders, background patterns)
-- and add customizable profile fields on household_contacts so both Maya and
-- Sheridan profiles work immediately before and after login.

-- 1. Profiles: expand color_scheme check constraint
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%color_scheme%'
  loop
    execute format('alter table public.profiles drop constraint %I', c.conname);
  end loop;
end;
$$;

alter table public.profiles
  add constraint profiles_color_scheme_check
  check (
    color_scheme is null
    or color_scheme in (
      'wisteria',
      'moss',
      'iron',
      'starlight',
      'yarn',
      'tidepool',
      'amethyst',
      'evergreen',
      'graphite'
    )
  );

-- 2. Profiles: expand border_style check constraint
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%border_style%'
  loop
    execute format('alter table public.profiles drop constraint %I', c.conname);
  end loop;
end;
$$;

alter table public.profiles
  add constraint profiles_border_style_check
  check (
    border_style is null
    or border_style in (
      'vines',
      'nails',
      'ferns',
      'constellations',
      'yarn',
      'clean',
      'waves',
      'stitches',
      'double',
      'glow'
    )
  );

-- 3. Profiles: add background_style column + check constraint
alter table public.profiles
  add column if not exists background_style text;

alter table public.profiles
  drop constraint if exists profiles_background_style_check;

alter table public.profiles
  add constraint profiles_background_style_check
  check (
    background_style is null
    or background_style in (
      'solid',
      'dots',
      'grid',
      'mesh',
      'linen',
      'stripes',
      'stars'
    )
  );

-- 4. Household contacts: customizable profile fields for Maya & Sheridan
alter table public.household_contacts
  add column if not exists avatar_key text;

alter table public.household_contacts
  add column if not exists banner_accent text;

alter table public.household_contacts
  drop constraint if exists household_contacts_banner_accent_check;

alter table public.household_contacts
  add constraint household_contacts_banner_accent_check
  check (
    banner_accent is null
    or banner_accent in ('wisteria', 'slate', 'forest', 'indigo', 'plum', 'ocean')
  );

alter table public.household_contacts
  add column if not exists bio text;

alter table public.household_contacts
  add column if not exists status_text text;

alter table public.household_contacts
  add column if not exists pronouns text;

alter table public.household_contacts
  add column if not exists favorites jsonb not null default '[]'::jsonb;
