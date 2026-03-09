-- Configure admin email cron jobs.
-- NOTE: Replace REPLACE_WITH_CRON_SECRET with the CRON_SECRET value configured
-- in Supabase Edge Function secrets before applying in production environments.

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'pending-approvals-reminder') THEN
    PERFORM cron.unschedule('pending-approvals-reminder');
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'daily-admin-summary') THEN
    PERFORM cron.unschedule('daily-admin-summary');
  END IF;
END $$;

SELECT cron.schedule(
  'daily-admin-summary',
  '0 6 * * *', -- 08:00 Africa/Blantyre (UTC+2)
  $$
  SELECT net.http_post(
    url := 'https://gnfbakgvmwwusgjtcivq.supabase.co/functions/v1/daily-admin-summary',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer REPLACE_WITH_CRON_SECRET'
    ),
    body := '{}'::jsonb
  ) AS request_id;
  $$
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'weekly-portfolio-report') THEN
    PERFORM cron.unschedule('weekly-portfolio-report');
  END IF;
END $$;

SELECT cron.schedule(
  'weekly-portfolio-report',
  '0 6 * * 1', -- Monday 08:00 Africa/Blantyre (UTC+2)
  $$
  SELECT net.http_post(
    url := 'https://gnfbakgvmwwusgjtcivq.supabase.co/functions/v1/weekly-portfolio-report',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer REPLACE_WITH_CRON_SECRET'
    ),
    body := '{}'::jsonb
  ) AS request_id;
  $$
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'monthly-admin-report') THEN
    PERFORM cron.unschedule('monthly-admin-report');
  END IF;
END $$;

SELECT cron.schedule(
  'monthly-admin-report',
  '0 6 1 * *', -- Day 1 at 08:00 Africa/Blantyre (UTC+2)
  $$
  SELECT net.http_post(
    url := 'https://gnfbakgvmwwusgjtcivq.supabase.co/functions/v1/monthly-admin-report',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer REPLACE_WITH_CRON_SECRET'
    ),
    body := '{}'::jsonb
  ) AS request_id;
  $$
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'critical-overdue-alert') THEN
    PERFORM cron.unschedule('critical-overdue-alert');
  END IF;
END $$;

SELECT cron.schedule(
  'critical-overdue-alert',
  '0 14 * * *', -- Keep existing cadence
  $$
  SELECT net.http_post(
    url := 'https://gnfbakgvmwwusgjtcivq.supabase.co/functions/v1/critical-overdue-alert',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer REPLACE_WITH_CRON_SECRET'
    ),
    body := '{}'::jsonb
  ) AS request_id;
  $$
);
