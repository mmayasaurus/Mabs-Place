alter table public.profiles
  add column if not exists color_scheme text;

alter table public.profiles
  drop constraint if exists profiles_color_scheme_check;

alter table public.profiles
  add constraint profiles_color_scheme_check
  check (
    color_scheme is null
    or color_scheme in ('wisteria', 'moss', 'iron', 'starlight', 'yarn')
  );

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
    or border_style in ('vines', 'nails', 'ferns', 'constellations', 'yarn')
  );
