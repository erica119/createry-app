-- Daily schedule for the trial-reminders edge function.
-- The shared secret is generated and kept in Supabase Vault; it never leaves the database.

select vault.create_secret(
  encode(extensions.gen_random_bytes(32), 'hex'),
  'trial_reminders_cron',
  'Shared secret for the daily trial-reminders cron call'
)
where not exists (select 1 from vault.secrets where name = 'trial_reminders_cron');

create or replace function public.verify_trial_reminders_secret(p_secret text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from vault.decrypted_secrets
    where name = 'trial_reminders_cron' and decrypted_secret = p_secret
  )
$$;

revoke all on function public.verify_trial_reminders_secret(text) from public, anon, authenticated;
grant execute on function public.verify_trial_reminders_secret(text) to service_role;

-- 17:17 UTC = 9:17am Pacific (10:17am during daylight time)
select cron.unschedule('trial-reminders-daily')
where exists (select 1 from cron.job where jobname = 'trial-reminders-daily');

select cron.schedule(
  'trial-reminders-daily',
  '17 17 * * *',
  $cron$
  select net.http_post(
    url := 'https://xtgbmmiaareidjxsooqh.supabase.co/functions/v1/trial-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'trial_reminders_cron')
    ),
    body := '{}'::jsonb
  )
  $cron$
);
