-- Check Cron Job Status
-- Run these queries in Supabase SQL Editor to check if cron jobs are set up

-- 1. Check if pg_cron extension is enabled
SELECT 
  extname as extension_name,
  extversion as version
FROM pg_extension 
WHERE extname = 'pg_cron';

-- 2. List all scheduled cron jobs
SELECT 
  jobid,
  jobname,
  schedule,
  command,
  nodename,
  nodeport,
  database,
  username,
  active,
  jobid::text as job_id_text
FROM cron.job
ORDER BY jobid;

-- 3. Check specifically for daily-loan-reminders job
SELECT 
  jobid,
  jobname,
  schedule,
  command,
  active,
  CASE 
    WHEN active THEN '✅ Active'
    ELSE '❌ Inactive'
  END as status
FROM cron.job 
WHERE jobname = 'daily-loan-reminders';

-- 4. View recent execution history (if job exists)
SELECT 
  jobid,
  runid,
  job_pid,
  database,
  username,
  command,
  status,
  return_message,
  start_time,
  end_time,
  CASE 
    WHEN end_time IS NOT NULL THEN 
      EXTRACT(EPOCH FROM (end_time - start_time))::text || ' seconds'
    ELSE 'Running...'
  END as duration
FROM cron.job_run_details 
WHERE jobid = (
  SELECT jobid FROM cron.job WHERE jobname = 'daily-loan-reminders'
)
ORDER BY start_time DESC 
LIMIT 10;

-- 5. Count total cron jobs
SELECT 
  COUNT(*) as total_jobs,
  COUNT(*) FILTER (WHERE active = true) as active_jobs,
  COUNT(*) FILTER (WHERE active = false) as inactive_jobs
FROM cron.job;
