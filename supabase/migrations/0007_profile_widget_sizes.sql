alter table public.profiles
  add column if not exists dashboard_widget_sizes jsonb not null default '{}'::jsonb;

alter table public.profiles
  drop constraint if exists profiles_dashboard_widget_sizes_check;

alter table public.profiles
  add constraint profiles_dashboard_widget_sizes_check
  check (jsonb_typeof(dashboard_widget_sizes) = 'object');
