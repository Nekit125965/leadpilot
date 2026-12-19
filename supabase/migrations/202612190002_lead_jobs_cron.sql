begin;

create extension if not exists pg_cron;
create extension if not exists pg_net;
create extension if not exists supabase_vault with schema vault;

-- Cron only issues an HTTP request when an unclaimed job is ready.
-- Both settings are supplied privately via Supabase Vault after deployment.
select cron.schedule('leadpilot-process-jobs', '15 seconds', $job$
  select net.http_post(
    url := rtrim(config.worker_url, '/') || '/api/internal/jobs',
    headers := jsonb_build_object('Authorization', 'Bearer ' || config.worker_secret,
                                  'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 24000
  )
  from (
    select
      max(decrypted_secret) filter (where name = 'leadpilot_app_url') as worker_url,
      max(decrypted_secret) filter (where name = 'leadpilot_cron_secret') as worker_secret
    from vault.decrypted_secrets
    where name in ('leadpilot_app_url', 'leadpilot_cron_secret')
  ) as config
  where config.worker_url like 'https://%' and config.worker_secret is not null
    and exists (
      select 1 from public.leads
      where due_at <= now() and (lease_until is null or lease_until <= now())
    );
$job$);

select cron.schedule('leadpilot-expire-rate-limits', '17 3 * * *', $job$
  delete from public.rate_limits where expires_at <= now();
$job$);

commit;
