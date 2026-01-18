# Admin Cron Jobs Setup Guide

## Overview

This guide will help you set up 4 automated email cron jobs for administrators:

1. **Daily Admin Summary** - 9:00 AM UTC daily
2. **Pending Approvals Reminder** - 10:00 AM UTC daily
3. **Weekly Portfolio Report** - Monday 8:00 AM UTC
4. **Critical Overdue Alert** - 2:00 PM UTC daily

## Quick Deployment

### Step 1: Open Supabase SQL Editor
👉 **Click here**: https://supabase.com/dashboard/project/gnfbakgvmwwusgjtcivq/sql/new

### Step 2: Copy and Run SQL
1. Open the file: `deploy_admin_cron_jobs.sql`
2. Copy **ALL** the SQL code
3. Paste it into the SQL Editor
4. Click **"Run"** (or press Cmd/Ctrl + Enter)

### Step 3: Verify Setup
After running, you should see 4 rows in the results showing all cron jobs as `✅ Active`.

## Cron Job Details

### 1. Daily Admin Summary
**Schedule**: `0 9 * * *` (9:00 AM UTC / 11:00 AM CAT daily)

**What it includes**:
- Portfolio health metrics (Total Portfolio, Active Loans, PAR30, Collection Rate)
- Pending approvals count and list
- Pending disbursements count and list
- Critical overdue loans (30+ days)
- Delinquent accounts summary

**Edge Function**: `daily-admin-summary`

### 2. Pending Approvals Reminder
**Schedule**: `0 10 * * *` (10:00 AM UTC / 12:00 PM CAT daily)

**What it includes**:
- List of approved applications waiting to be converted to loans
- Days since approval for each application
- Total amount pending
- Direct link to applications page

**Edge Function**: `pending-approvals-reminder`

### 3. Weekly Portfolio Report
**Schedule**: `0 8 * * 1` (8:00 AM UTC / 10:00 AM CAT every Monday)

**What it includes**:
- Portfolio overview (Total Portfolio, Active Loans, PAR30, Collection Rate)
- Weekly disbursements total
- Weekly repayments total with growth percentage
- Week-over-week comparison

**Edge Function**: `weekly-portfolio-report`

### 4. Critical Overdue Alert
**Schedule**: `0 14 * * *` (2:00 PM UTC / 4:00 PM CAT daily)

**What it includes**:
- Loans overdue 30+ days (critical)
- Loans overdue 60+ days (very critical)
- Total overdue amounts
- Client information and contact details
- Direct link to collections dashboard

**Edge Function**: `critical-overdue-alert`

## Timezone Reference

All schedules use **UTC timezone**:
- 8:00 AM UTC = 10:00 AM CAT (Central Africa Time)
- 9:00 AM UTC = 11:00 AM CAT
- 10:00 AM UTC = 12:00 PM CAT
- 2:00 PM UTC = 4:00 PM CAT

## Verification Queries

### Check All Admin Cron Jobs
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
WHERE jobname IN (
  'daily-admin-summary',
  'pending-approvals-reminder',
  'weekly-portfolio-report',
  'critical-overdue-alert'
)
ORDER BY jobname;
```

### View Execution History
```sql
SELECT 
  j.jobname,
  jrd.start_time,
  jrd.end_time,
  jrd.status,
  jrd.return_message
FROM cron.job_run_details jrd
JOIN cron.job j ON jrd.jobid = j.jobid
WHERE j.jobname IN (
  'daily-admin-summary',
  'pending-approvals-reminder',
  'weekly-portfolio-report',
  'critical-overdue-alert'
)
ORDER BY jrd.start_time DESC
LIMIT 20;
```

## Testing

### Test Daily Admin Summary
```sql
SELECT
  net.http_post(
    url := 'https://gnfbakgvmwwusgjtcivq.supabase.co/functions/v1/daily-admin-summary',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer YOUR_ANON_KEY_HERE'
    ),
    body := '{}'::jsonb
  ) AS request_id;
```

### Test Pending Approvals Reminder
```sql
SELECT
  net.http_post(
    url := 'https://gnfbakgvmwwusgjtcivq.supabase.co/functions/v1/pending-approvals-reminder',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer YOUR_ANON_KEY_HERE'
    ),
    body := '{}'::jsonb
  ) AS request_id;
```

### Test Weekly Portfolio Report
```sql
SELECT
  net.http_post(
    url := 'https://gnfbakgvmwwusgjtcivq.supabase.co/functions/v1/weekly-portfolio-report',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer YOUR_ANON_KEY_HERE'
    ),
    body := '{}'::jsonb
  ) AS request_id;
```

### Test Critical Overdue Alert
```sql
SELECT
  net.http_post(
    url := 'https://gnfbakgvmwwusgjtcivq.supabase.co/functions/v1/critical-overdue-alert',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer YOUR_ANON_KEY_HERE'
    ),
    body := '{}'::jsonb
  ) AS request_id;
```

## Modifying Schedules

### Change Daily Admin Summary to 10 AM UTC
```sql
SELECT cron.unschedule('daily-admin-summary');

SELECT cron.schedule(
  'daily-admin-summary',
  '0 10 * * *', -- 10 AM UTC
  $$
  SELECT
    net.http_post(
      url := 'https://gnfbakgvmwwusgjtcivq.supabase.co/functions/v1/daily-admin-summary',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer YOUR_ANON_KEY_HERE'
      ),
      body := '{}'::jsonb
    ) AS request_id;
  $$
);
```

### Change Weekly Report to Friday
```sql
SELECT cron.unschedule('weekly-portfolio-report');

SELECT cron.schedule(
  'weekly-portfolio-report',
  '0 8 * * 5', -- 8 AM UTC every Friday
  $$
  SELECT
    net.http_post(
      url := 'https://gnfbakgvmwwusgjtcivq.supabase.co/functions/v1/weekly-portfolio-report',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer YOUR_ANON_KEY_HERE'
      ),
      body := '{}'::jsonb
    ) AS request_id;
  $$
);
```

## Disabling/Removing

### Temporarily Disable All Admin Cron Jobs
```sql
UPDATE cron.job 
SET active = false 
WHERE jobname IN (
  'daily-admin-summary',
  'pending-approvals-reminder',
  'weekly-portfolio-report',
  'critical-overdue-alert'
);
```

### Re-enable All Admin Cron Jobs
```sql
UPDATE cron.job 
SET active = true 
WHERE jobname IN (
  'daily-admin-summary',
  'pending-approvals-reminder',
  'weekly-portfolio-report',
  'critical-overdue-alert'
);
```

### Remove All Admin Cron Jobs
```sql
SELECT cron.unschedule('daily-admin-summary');
SELECT cron.unschedule('pending-approvals-reminder');
SELECT cron.unschedule('weekly-portfolio-report');
SELECT cron.unschedule('critical-overdue-alert');
```

## Troubleshooting

### No Emails Being Sent
1. Check Edge Function logs in Supabase Dashboard
2. Verify RESEND_API_KEY is set correctly
3. Check that admin users have valid email addresses
4. Verify admin users have `role = 'admin'` and `status = 'active'`

### Cron Jobs Not Running
1. Check if pg_cron extension is enabled:
   ```sql
   SELECT * FROM pg_extension WHERE extname = 'pg_cron';
   ```

2. Check if jobs are active:
   ```sql
   SELECT * FROM cron.job WHERE jobname IN (
     'daily-admin-summary',
     'pending-approvals-reminder',
     'weekly-portfolio-report',
     'critical-overdue-alert'
   );
   ```

3. Check execution history for errors:
   ```sql
   SELECT * FROM cron.job_run_details 
   WHERE jobid IN (
     SELECT jobid FROM cron.job 
     WHERE jobname IN (
       'daily-admin-summary',
       'pending-approvals-reminder',
       'weekly-portfolio-report',
       'critical-overdue-alert'
     )
   )
   ORDER BY start_time DESC LIMIT 10;
   ```

## Summary

✅ **4 Edge Functions Created and Deployed**
✅ **4 Cron Jobs Ready to Schedule**
✅ **All Functions Tested and Verified**

Once you run the SQL script, all admin cron jobs will be active and sending emails automatically according to their schedules!
