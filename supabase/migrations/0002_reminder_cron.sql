-- Mab's Place V1 minute-level calendar reminder scheduler.
--
-- Vercel Hobby Cron only runs once per day, so calendar reminders dispatch
-- every minute via Supabase pg_cron + pg_net calling the `dispatch-reminders`
-- Edge Function.
--
-- Deploy-time Supabase Vault setup (do NOT commit real URLs or secrets to git):
--   select vault.create_secret(
--     'https://<project-ref>.supabase.co/functions/v1/dispatch-reminders',
--     'mabs_place_edge_url',
--     'Mab''s Place dispatch-reminders Edge Function URL'
--   );
--
--   select vault.create_secret(
--     '<generate-a-long-random-hex-secret>',
--     'mabs_place_cron_secret',
--     'Shared secret matching Edge Function MABS_PLACE_CRON_SECRET'
--   );
--
-- Deploy the Edge Function with JWT verification disabled (pg_cron calls it
-- using the shared `x-cron-secret` header instead of a user JWT; also configured
-- in supabase/config.toml):
--   supabase functions deploy dispatch-reminders --no-verify-jwt
--
-- Set the matching Edge Function secrets via Supabase CLI or dashboard:
--   supabase secrets set \
--     MABS_PLACE_CRON_SECRET=<same-random-secret> \
--     VAPID_PUBLIC_KEY=<public-key> \
--     VAPID_PRIVATE_KEY=<private-key> \
--     VAPID_SUBJECT=mailto:you@example.com
--
-- Note: Until both Vault secrets exist and are non-empty, each cron tick is a
-- safe no-op returning zero rows.

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
declare
  existing_job_id bigint;
begin
  select jobid into existing_job_id
  from cron.job
  where jobname = 'mabs-place-dispatch-reminders'
  limit 1;

  if existing_job_id is not null then
    perform cron.unschedule(existing_job_id);
  end if;
end;
$$;

select cron.schedule(
  'mabs-place-dispatch-reminders',
  '* * * * *',
  $$
  select net.http_post(
    url := url_secret.decrypted_secret,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', token_secret.decrypted_secret
    ),
    body := jsonb_build_object('source', 'pg_cron'),
    timeout_milliseconds := 10000
  )
  from vault.decrypted_secrets as url_secret
  cross join vault.decrypted_secrets as token_secret
  where url_secret.name = 'mabs_place_edge_url'
    and token_secret.name = 'mabs_place_cron_secret'
    and length(btrim(url_secret.decrypted_secret)) > 0
    and length(btrim(token_secret.decrypted_secret)) > 0;
  $$
);
