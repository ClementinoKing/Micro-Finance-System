-- Migration: Set up pg_cron for daily loan reminders
-- This script enables pg_cron and schedules the daily-loan-reminders Edge Function
-- 
-- To run this migration:
-- 1. Copy the SQL below
-- 2. Go to Supabase Dashboard > SQL Editor
-- 3. Paste and execute
--
-- Note: Replace YOUR_ANON_KEY_HERE with your actual Supabase anon key
-- You can find it in: Project Settings > API > anon/public key

-- Step 1: Enable pg_cron extension (if not already enabled)
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Step 2: Schedule daily reminder emails at 8:00 AM UTC
-- Cron format: minute hour day month weekday
-- '0 8 * * *' = Every day at 8:00 AM UTC
-- 
-- To change the time:
-- - 6 AM UTC: '0 6 * * *'
-- - 9 AM UTC: '0 9 * * *'
-- - Weekdays only at 8 AM: '0 8 * * 1-5'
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
-- Run this query to see all scheduled jobs:
-- SELECT * FROM cron.job WHERE jobname = 'daily-loan-reminders';

-- Step 4: View cron job execution history
-- SELECT * FROM cron.job_run_details WHERE jobid = (SELECT jobid FROM cron.job WHERE jobname = 'daily-loan-reminders') ORDER BY start_time DESC LIMIT 10;

-- To update the schedule (e.g., change to 9 AM):
-- SELECT cron.unschedule('daily-loan-reminders');
-- Then run the schedule command again with new time

-- To remove the scheduled job:
-- SELECT cron.unschedule('daily-loan-reminders');

-- To manually trigger the function (for testing):
-- SELECT
--   net.http_post(
--     url := 'https://gnfbakgvmwwusgjtcivq.supabase.co/functions/v1/daily-loan-reminders',
--     headers := jsonb_build_object(
--       'Content-Type', 'application/json',
--       'Authorization', 'Bearer YOUR_ANON_KEY_HERE'
--     ),
--     body := '{}'::jsonb
--   ) AS request_id;
