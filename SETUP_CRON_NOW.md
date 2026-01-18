# Quick Setup: Daily Loan Reminders Cron Job

## Current Status
- ✅ pg_cron extension: **ENABLED**
- ❌ daily-loan-reminders job: **NOT SET UP**

## Setup Steps (5 minutes)

### Step 1: Get Your Supabase Anon Key

1. Open: https://supabase.com/dashboard/project/gnfbakgvmwwusgjtcivq/settings/api
2. Find the **"anon public"** key (it's a long string starting with `eyJ...`)
3. Copy it to your clipboard

### Step 2: Open SQL Editor

1. Go to: https://supabase.com/dashboard/project/gnfbakgvmwwusgjtcivq/sql/new
2. Or: Dashboard → SQL Editor → New Query

### Step 3: Copy and Run This SQL

**IMPORTANT:** Replace `YOUR_ANON_KEY_HERE` with the anon key you copied in Step 1.

```sql
-- Enable pg_cron extension (should already be enabled)
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Schedule daily reminder emails at 8:00 AM UTC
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

-- Verify the cron job was created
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

### Step 4: Verify Setup

After running the SQL, you should see:
- First query: `CREATE EXTENSION` (should say "already exists" or create it)
- Second query: Returns a jobid (e.g., `123`)
- Third query: Shows one row with:
  - `jobname`: `daily-loan-reminders`
  - `schedule`: `0 8 * * *`
  - `status`: `✅ Active`

## What Happens Next

- **Schedule**: Emails will be sent daily at **8:00 AM UTC** (10:00 AM CAT)
- **Recipients**: All active credit officers (filtered by loan type)
- **Content**: Summary of loans due today and overdue loans

## Test It Now (Optional)

Before waiting for the scheduled time, test the function manually:

1. Go to: https://supabase.com/dashboard/project/gnfbakgvmwwusgjtcivq/functions/daily-loan-reminders
2. Click **"Invoke function"**
3. Check the logs to see if emails were sent

## Troubleshooting

### If you get an error about "net" extension:
Run this first:
```sql
CREATE EXTENSION IF NOT EXISTS pg_net;
```

### If you want to change the schedule:
```sql
-- Remove old schedule
SELECT cron.unschedule('daily-loan-reminders');

-- Add new schedule (e.g., 9 AM UTC)
SELECT cron.schedule(
  'daily-loan-reminders',
  '0 9 * * *', -- 9 AM UTC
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
```

## Done! 🎉

Once you see `✅ Active` in the verification query, the cron job is set up and will run automatically every day at 8:00 AM UTC.
