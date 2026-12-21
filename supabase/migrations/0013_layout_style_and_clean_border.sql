alter table public.profiles
  add column if not exists layout_style text;

alter table public.profiles
  drop constraint if exists profiles_layout_style_check;

alter table public.profiles
  add constraint profiles_layout_style_check
  check (
    layout_style is null
    or layout_style in ('bento', 'classic')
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
    or border_style in ('vines', 'nails', 'ferns', 'constellations', 'yarn', 'clean')
  );
