# Check Cron Job Status

## Quick Status Check

To check if cron jobs are set up in your Supabase database, follow these steps:

### Step 1: Open Supabase SQL Editor
1. Go to: https://supabase.com/dashboard/project/gnfbakgvmwwusgjtcivq/sql/new
2. Or navigate: Dashboard → SQL Editor → New Query

### Step 2: Run Status Check Queries

Copy and paste these queries one by one:

#### Query 1: Check if pg_cron extension is enabled
```sql
SELECT 
  extname as extension_name,
  extversion as version
FROM pg_extension 
WHERE extname = 'pg_cron';
```

**Expected Result:**
- If enabled: One row showing `pg_cron` with a version number
- If not enabled: Empty result (0 rows)

#### Query 2: List all cron jobs
```sql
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
ORDER BY jobid;
```

**Expected Result:**
- If `daily-loan-reminders` is set up: One row with jobname `daily-loan-reminders`
- If not set up: Empty result or other jobs only

#### Query 3: Check specifically for daily-loan-reminders
```sql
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
```

**Expected Result:**
- If set up: One row showing the job details
- If not set up: Empty result (0 rows)

#### Query 4: View execution history (if job exists)
```sql
SELECT 
  start_time,
  end_time,
  status,
  return_message,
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
```

**Expected Result:**
- Shows execution history with timestamps and status
- Empty if job hasn't run yet

## Status Interpretation

### ✅ Cron Job is Set Up
If Query 3 returns a row with:
- `jobname`: `daily-loan-reminders`
- `schedule`: `0 8 * * *` (or similar)
- `active`: `true`

**Status**: ✅ Cron job is configured and active!

### ❌ Cron Job Not Set Up
If Query 3 returns 0 rows:

**Status**: ❌ Cron job is not set up yet.

**Next Steps**: Follow the instructions in `CRON_SETUP_INSTRUCTIONS.md` to set it up.

### ⚠️ Extension Not Enabled
If Query 1 returns 0 rows:

**Status**: ⚠️ pg_cron extension is not enabled.

**Fix**: Run this first:
```sql
CREATE EXTENSION IF NOT EXISTS pg_cron;
```

Then proceed with setting up the cron job.

## Quick One-Line Check

Run this single query to get a quick overview:

```sql
SELECT 
  CASE 
    WHEN EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') 
    THEN '✅ pg_cron enabled'
    ELSE '❌ pg_cron NOT enabled'
  END as extension_status,
  CASE 
    WHEN EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'daily-loan-reminders' AND active = true)
    THEN '✅ daily-loan-reminders ACTIVE'
    WHEN EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'daily-loan-reminders' AND active = false)
    THEN '⚠️ daily-loan-reminders INACTIVE'
    ELSE '❌ daily-loan-reminders NOT SET UP'
  END as job_status,
  (SELECT schedule FROM cron.job WHERE jobname = 'daily-loan-reminders' LIMIT 1) as schedule;
```

This will show you:
- Whether pg_cron is enabled
- Whether the job is set up and active
- The schedule if it exists
