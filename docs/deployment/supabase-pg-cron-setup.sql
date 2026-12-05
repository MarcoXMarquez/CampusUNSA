-- CampusUNSA Serverless Job Dispatcher (Supabase pg_cron + pg_net + Vault)
-- Run this script once in the Supabase SQL Editor after provisioning the Vercel backend.
-- Never hardcode secrets in SQL: store them in Supabase Vault first.

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- 1. Create Vault secrets manually in the SQL Editor (replace placeholders before running):
-- SELECT vault.create_secret('https://<your-api-project>.vercel.app', 'campusunsa_api_url');
-- SELECT vault.create_secret('<INTERNAL_CRON_SECRET_FROM_VERCEL>', 'campusunsa_cron_secret');

-- 2. Remove any previous jobs with the same names so this script is idempotent.
SELECT cron.unschedule(jobid)
FROM cron.job
WHERE jobname IN ('campusunsa-job-dispatch', 'campusunsa-academic-sync');

-- 3. Schedule reminder, ticket notice, and queue retry sweeps every 2 minutes.
-- Uses timeout_milliseconds := 25000 (pg_net defaults to 2000ms otherwise).
SELECT cron.schedule(
  'campusunsa-job-dispatch',
  '*/2 * * * *',
  $$
  SELECT net.http_post(
    url := (
      SELECT decrypted_secret
      FROM vault.decrypted_secrets
      WHERE name = 'campusunsa_api_url'
      LIMIT 1
    ) || '/api/v1/internal/jobs/dispatch',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (
        SELECT decrypted_secret
        FROM vault.decrypted_secrets
        WHERE name = 'campusunsa_cron_secret'
        LIMIT 1
      )
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 25000
  ) AS request_id;
  $$
);

-- 4. Schedule periodic Classroom and DUTIC Moodle iCal synchronization every 30 minutes.
-- Uses timeout_milliseconds := 50000 to stay safely below Vercel maxDuration (60s).
SELECT cron.schedule(
  'campusunsa-academic-sync',
  '*/30 * * * *',
  $$
  SELECT net.http_post(
    url := (
      SELECT decrypted_secret
      FROM vault.decrypted_secrets
      WHERE name = 'campusunsa_api_url'
      LIMIT 1
    ) || '/api/v1/internal/jobs/sync-academic',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (
        SELECT decrypted_secret
        FROM vault.decrypted_secrets
        WHERE name = 'campusunsa_cron_secret'
        LIMIT 1
      )
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 50000
  ) AS request_id;
  $$
);
