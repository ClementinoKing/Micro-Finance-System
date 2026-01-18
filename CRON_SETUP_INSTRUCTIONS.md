# Daily Loan Reminders - Cron Setup Instructions

## Quick Setup Guide

### Step 1: Set Environment Variables ✅ (Already Done)
The following secrets are already configured:
- `RESEND_API_KEY` ✅
- `FROM_EMAIL` ✅ (noreply@paliponse.com)
- `FROM_NAME` ✅ (Platinum Finance)
- `BASE_URL` ✅ (https://app.paliponse.com)

### Step 2: Get Your Supabase Anon Key
1. Go to: https://supabase.com/dashboard/project/gnfbakgvmwwusgjtcivq/settings/api
2. Copy the **anon/public** key
3. Keep it handy for Step 3

### Step 3: Set Up pg_cron Schedule

1. **Go to Supabase SQL Editor**
   - Navigate to: https://supabase.com/dashboard/project/gnfbakgvmwwusgjtcivq/sql/new

2. **Copy and paste this SQL** (replace `YOUR_ANON_KEY_HERE` with your actual anon key):

```sql
-- Enable pg_cron extension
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
```

3. **Replace `YOUR_ANON_KEY_HERE`** with your actual anon key from Step 2

4. **Click "Run"** to execute the SQL

### Step 4: Verify Setup

Run this query to verify the cron job was created:

```sql
SELECT * FROM cron.job WHERE jobname = 'daily-loan-reminders';
```

You should see one row with:
- `jobname`: `daily-loan-reminders`
- `schedule`: `0 8 * * *`
- `active`: `true`

### Step 5: Test Manually (Optional)

Before waiting for the scheduled time, test the function manually:

1. **Via Supabase Dashboard:**
   - Go to: https://supabase.com/dashboard/project/gnfbakgvmwwusgjtcivq/functions/daily-loan-reminders
   - Click "Invoke function"
   - Check the logs for results

2. **Via SQL (manual trigger):**
```sql
SELECT
  net.http_post(
    url := 'https://gnfbakgvmwwusgjtcivq.supabase.co/functions/v1/daily-loan-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer YOUR_ANON_KEY_HERE'
    ),
    body := '{}'::jsonb
  ) AS request_id;
```

3. **Via cURL:**
```bash
curl -X POST \
  https://gnfbakgvmwwusgjtcivq.supabase.co/functions/v1/daily-loan-reminders \
  -H "Authorization: Bearer YOUR_ANON_KEY_HERE" \
  -H "Content-Type: application/json" \
  -d '{}'
```

## Monitoring

### View Cron Job Status
```sql
SELECT * FROM cron.job WHERE jobname = 'daily-loan-reminders';
```

### View Execution History
```sql
SELECT 
  start_time,
  end_time,
  return_message,
  status
FROM cron.job_run_details 
WHERE jobid = (
  SELECT jobid FROM cron.job WHERE jobname = 'daily-loan-reminders'
) 
ORDER BY start_time DESC 
LIMIT 10;
```

### View Edge Function Logs
- Go to: https://supabase.com/dashboard/project/gnfbakgvmwwusgjtcivq/functions/daily-loan-reminders/logs

## Changing the Schedule

### Update to 9 AM UTC
```sql
SELECT cron.unschedule('daily-loan-reminders');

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

### Weekdays Only (Monday-Friday at 8 AM)
```sql
SELECT cron.unschedule('daily-loan-reminders');

SELECT cron.schedule(
  'daily-loan-reminders',
  '0 8 * * 1-5', -- 8 AM UTC, Monday-Friday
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

## Disabling/Removing

### Temporarily Disable
```sql
UPDATE cron.job SET active = false WHERE jobname = 'daily-loan-reminders';
```

### Re-enable
```sql
UPDATE cron.job SET active = true WHERE jobname = 'daily-loan-reminders';
```

### Remove Completely
```sql
SELECT cron.unschedule('daily-loan-reminders');
```

## Troubleshooting

### Cron Job Not Running
1. Check if pg_cron extension is enabled:
   ```sql
   SELECT * FROM pg_extension WHERE extname = 'pg_cron';
   ```

2. Check if job is active:
   ```sql
   SELECT * FROM cron.job WHERE jobname = 'daily-loan-reminders';
   ```

3. Check execution history for errors:
   ```sql
   SELECT * FROM cron.job_run_details 
   WHERE jobid = (SELECT jobid FROM cron.job WHERE jobname = 'daily-loan-reminders')
   ORDER BY start_time DESC LIMIT 5;
   ```

### Emails Not Being Sent
1. Check Edge Function logs for errors
2. Verify RESEND_API_KEY is set correctly
3. Check Resend dashboard for delivery status
4. Verify loan officers have valid email addresses

### No Loans Found
- This is normal if there are no loans due today or overdue
- The function will return success with `emailsSent: 0`
- Check logs to see the message

## Timezone Notes

- Cron schedule uses **UTC timezone**
- 8:00 AM UTC = 10:00 AM CAT (Central Africa Time)
- Adjust the schedule if you need a different local time

## Support

If you encounter issues:
1. Check Edge Function logs
2. Check cron job execution history
3. Verify all environment variables are set
4. Test the function manually first
