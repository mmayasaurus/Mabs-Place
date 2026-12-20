-- Per-user box border style preference ('vines' or 'nails').
-- NULL falls back to the user's household default ('nails' for Sheridan, 'vines' for Maya).
alter table public.profiles
  add column if not exists border_style text
  check (border_style in ('vines', 'nails'));
