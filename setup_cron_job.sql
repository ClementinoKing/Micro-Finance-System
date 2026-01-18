-- Setup Daily Loan Reminders Cron Job
-- Run this in Supabase SQL Editor: https://supabase.com/dashboard/project/gnfbakgvmwwusgjtcivq/sql/new
--
-- IMPORTANT: Replace YOUR_ANON_KEY_HERE with your actual Supabase anon key
-- Get it from: https://supabase.com/dashboard/project/gnfbakgvmwwusgjtcivq/settings/api

-- Step 1: Ensure pg_cron extension is enabled (should already be enabled)
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Step 2: Schedule daily reminder emails at 8:00 AM UTC
-- Cron format: minute hour day month weekday
-- '0 8 * * *' = Every day at 8:00 AM UTC
-- 
-- To change the time, modify the schedule:
-- - 6 AM UTC: '0 6 * * *'
-- - 9 AM UTC: '0 9 * * *'
-- - Weekdays only: '0 8 * * 1-5'
SELECT cron.schedule(
  'daily-loan-reminders',
  '0 8 * * *', -- 8 AM UTC every day
  $$
  SELECT
    net.http_post(
      url := 'https://gnfbakgvmwwusgjtcivq.supabase.co/functions/v1/daily-loan-reminders',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer YOUR_ANON_KEY_HERE'
      ),
      body := '{}'::jsonb
    ) AS request_id;
  $$
);

-- Step 3: Verify the cron job was created
SELECT 
  jobid,
  jobname,
  schedule,
  active,
  CASE 
    WHEN active THEN '✅ Active'
    ELSE '❌ Inactive'
  END as status
FROM cron.job 
WHERE jobname = 'daily-loan-reminders';
