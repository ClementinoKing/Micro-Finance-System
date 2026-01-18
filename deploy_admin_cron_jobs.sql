-- Deploy Admin Cron Jobs
-- This script schedules all admin email cron jobs
-- Run this in Supabase SQL Editor: https://supabase.com/dashboard/project/gnfbakgvmwwusgjtcivq/sql/new
--
-- This script is ready to run - anon key is already included

-- Step 1: Ensure extensions are enabled
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Step 2: Remove existing admin cron jobs if they exist (to avoid duplicates)
SELECT cron.unschedule('daily-admin-summary') WHERE EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'daily-admin-summary'
);
SELECT cron.unschedule('pending-approvals-reminder') WHERE EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'pending-approvals-reminder'
);
SELECT cron.unschedule('weekly-portfolio-report') WHERE EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'weekly-portfolio-report'
);
SELECT cron.unschedule('critical-overdue-alert') WHERE EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'critical-overdue-alert'
);

-- Step 3: Schedule Daily Admin Summary (9:00 AM UTC daily)
-- Provides comprehensive daily overview of critical metrics
SELECT cron.schedule(
  'daily-admin-summary',
  '0 9 * * *', -- 9 AM UTC every day (11 AM CAT)
  $$
  SELECT
    net.http_post(
      url := 'https://gnfbakgvmwwusgjtcivq.supabase.co/functions/v1/daily-admin-summary',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImduZmJha2d2bXd3dXNnanRjaXZxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjQxNDc3MTIsImV4cCI6MjA3OTcyMzcxMn0.oAjdS7xple2VeySFPHjyjvaEIjVl2cig2us2Wr3e5CQ'
      ),
      body := '{}'::jsonb
    ) AS request_id;
  $$
);

-- Step 4: Schedule Pending Approvals Reminder (10:00 AM UTC daily)
-- Reminds admins about approved applications needing loan creation
SELECT cron.schedule(
  'pending-approvals-reminder',
  '0 10 * * *', -- 10 AM UTC every day (12 PM CAT)
  $$
  SELECT
    net.http_post(
      url := 'https://gnfbakgvmwwusgjtcivq.supabase.co/functions/v1/pending-approvals-reminder',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImduZmJha2d2bXd3dXNnanRjaXZxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjQxNDc3MTIsImV4cCI6MjA3OTcyMzcxMn0.oAjdS7xple2VeySFPHjyjvaEIjVl2cig2us2Wr3e5CQ'
      ),
      body := '{}'::jsonb
    ) AS request_id;
  $$
);

-- Step 5: Schedule Weekly Portfolio Report (Monday 8:00 AM UTC)
-- Weekly summary of portfolio health and performance
SELECT cron.schedule(
  'weekly-portfolio-report',
  '0 8 * * 1', -- 8 AM UTC every Monday (10 AM CAT)
  $$
  SELECT
    net.http_post(
      url := 'https://gnfbakgvmwwusgjtcivq.supabase.co/functions/v1/weekly-portfolio-report',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImduZmJha2d2bXd3dXNnanRjaXZxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjQxNDc3MTIsImV4cCI6MjA3OTcyMzcxMn0.oAjdS7xple2VeySFPHjyjvaEIjVl2cig2us2Wr3e5CQ'
      ),
      body := '{}'::jsonb
    ) AS request_id;
  $$
);

-- Step 6: Schedule Critical Overdue Alert (2:00 PM UTC daily)
-- Alerts admins about loans overdue 30+ days requiring immediate attention
SELECT cron.schedule(
  'critical-overdue-alert',
  '0 14 * * *', -- 2 PM UTC every day (4 PM CAT)
  $$
  SELECT
    net.http_post(
      url := 'https://gnfbakgvmwwusgjtcivq.supabase.co/functions/v1/critical-overdue-alert',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImduZmJha2d2bXd3dXNnanRjaXZxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjQxNDc3MTIsImV4cCI6MjA3OTcyMzcxMn0.oAjdS7xple2VeySFPHjyjvaEIjVl2cig2us2Wr3e5CQ'
      ),
      body := '{}'::jsonb
    ) AS request_id;
  $$
);

-- Step 7: Verify all cron jobs were created successfully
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
WHERE jobname IN (
  'daily-admin-summary',
  'pending-approvals-reminder',
  'weekly-portfolio-report',
  'critical-overdue-alert'
)
ORDER BY jobname;
