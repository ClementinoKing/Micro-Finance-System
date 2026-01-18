# Deploy Cron Job - Quick Instructions

## ✅ Ready to Deploy!

The SQL script `deploy_cron_job.sql` is ready with your anon key already included.

## One-Click Deployment

### Step 1: Open Supabase SQL Editor
👉 **Click here**: https://supabase.com/dashboard/project/gnfbakgvmwwusgjtcivq/sql/new

### Step 2: Copy and Paste
1. Open the file: `deploy_cron_job.sql`
2. Copy **ALL** the SQL code
3. Paste it into the SQL Editor

### Step 3: Run
1. Click the **"Run"** button (or press Cmd/Ctrl + Enter)
2. Wait for execution to complete

### Step 4: Verify
After running, you should see:
- ✅ Extension creation messages
- ✅ A jobid number (e.g., `123`)
- ✅ A verification query showing:
  - `jobname`: `daily-loan-reminders`
  - `schedule`: `0 8 * * *`
  - `status`: `✅ Active - Cron job is scheduled and will run daily at 8:00 AM UTC`

## What Happens Next

- **First Run**: Tomorrow at 8:00 AM UTC (10:00 AM CAT)
- **Frequency**: Every day at 8:00 AM UTC
- **Action**: Sends reminder emails to all active credit officers
- **Content**: Summary of loans due today and overdue loans

## Test It Now (Optional)

Before waiting for tomorrow, test the function:

1. Go to: https://supabase.com/dashboard/project/gnfbakgvmwwusgjtcivq/functions/daily-loan-reminders
2. Click **"Invoke function"**
3. Check logs to see if emails were sent

## Troubleshooting

### If you get an error about "net" extension:
The script already includes `CREATE EXTENSION IF NOT EXISTS pg_net;` - this should handle it automatically.

### If you get a duplicate job error:
The script includes code to remove existing jobs first, so this shouldn't happen. If it does, run:
```sql
SELECT cron.unschedule('daily-loan-reminders');
```
Then run the deployment script again.

### To check status later:
```sql
SELECT * FROM cron.job WHERE jobname = 'daily-loan-reminders';
```

## Done! 🎉

Once you see `✅ Active` in the results, the cron job is deployed and will run automatically!
