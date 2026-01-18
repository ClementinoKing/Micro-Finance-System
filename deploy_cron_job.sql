-- Deploy Daily Loan Reminders Cron Job
-- This script is ready to run - anon key is already included
-- Run this in Supabase SQL Editor: https://supabase.com/dashboard/project/gnfbakgvmwwusgjtcivq/sql/new

-- Step 1: Ensure pg_cron extension is enabled (should already be enabled)
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Step 2: Ensure pg_net extension is enabled (required for http_post)
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Step 3: Remove existing job if it exists (to avoid duplicates)
SELECT cron.unschedule('daily-loan-reminders') WHERE EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'daily-loan-reminders'
);

-- Step 4: Schedule daily reminder emails at 8:00 AM UTC
-- Cron format: minute hour day month weekday
-- '0 8 * * *' = Every day at 8:00 AM UTC (10:00 AM CAT)
SELECT cron.schedule(
  'daily-loan-reminders',
  '0 8 * * *', -- 8 AM UTC every day
  $$
  SELECT
    net.http_post(
      url := 'https://gnfbakgvmwwusgjtcivq.supabase.co/functions/v1/daily-loan-reminders',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImduZmJha2d2bXd3dXNnanRjaXZxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjQxNDc3MTIsImV4cCI6MjA3OTcyMzcxMn0.oAjdS7xple2VeySFPHjyjvaEIjVl2cig2us2Wr3e5CQ'
      ),
      body := '{}'::jsonb
    ) AS request_id;
  $$
);

-- Step 5: Verify the cron job was created successfully
SELECT 
  jobid,
  jobname,
  schedule,
  active,
  CASE 
    WHEN active THEN '✅ Active - Cron job is scheduled and will run daily at 8:00 AM UTC'
    ELSE '❌ Inactive - Cron job exists but is disabled'
  END as status,
  command
FROM cron.job 
WHERE jobname = 'daily-loan-reminders';
