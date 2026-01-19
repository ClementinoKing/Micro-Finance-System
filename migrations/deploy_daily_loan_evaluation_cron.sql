-- Deploy Daily Loan Evaluation Cron Job
-- This script schedules the daily loan evaluation function
-- Run this in Supabase SQL Editor

-- Step 1: Ensure pg_cron extension is enabled
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Step 2: Remove existing job if it exists (to avoid duplicates)
SELECT cron.unschedule('daily-loan-evaluation') WHERE EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'daily-loan-evaluation'
);

-- Step 3: Schedule daily evaluation at 1:00 AM UTC
-- Cron format: minute hour day month weekday
-- '0 1 * * *' = Every day at 1:00 AM UTC
SELECT cron.schedule(
  'daily-loan-evaluation',
  '0 1 * * *', -- 1 AM UTC every day
  $$
  SELECT * FROM evaluate_loans_daily();
  $$
);

-- Step 4: Verify the cron job was created successfully
SELECT 
  jobid,
  jobname,
  schedule,
  active,
  CASE 
    WHEN active THEN '✅ Active - Cron job is scheduled and will run daily at 1:00 AM UTC'
    ELSE '❌ Inactive - Cron job exists but is disabled'
  END as status,
  command
FROM cron.job 
WHERE jobname = 'daily-loan-evaluation';
