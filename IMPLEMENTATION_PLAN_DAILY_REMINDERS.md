# Implementation Plan: Daily Loan Reminder Emails for Loan Officers

## Overview
Implement automated daily email reminders to loan officers about loans due today and overdue loans. The system will send personalized summary emails to each credit officer based on their assigned loan types.

## Objectives
1. Send daily reminder emails to loan officers at a scheduled time (8:00 AM UTC)
2. Group loans by loan officer based on their `credit_officer_loan_type`
3. Show summary statistics (due today, overdue, total amount)
4. List loan details with client information
5. Include direct links to collections dashboard

## Architecture

### Components
1. **Supabase Edge Function**: `daily-loan-reminders`
   - Fetches active credit officers
   - Fetches loans with payments due today or overdue
   - Groups loans by officer's loan type
   - Generates and sends HTML emails via Resend

2. **Scheduler**: pg_cron (Supabase built-in)
   - Runs daily at configured time
   - Calls Edge Function via HTTP POST

3. **Email Template**: HTML email with:
   - Summary statistics
   - Loan details table
   - Dashboard link

## Implementation Steps

### Phase 1: Create Edge Function
- [ ] Create `supabase/functions/daily-loan-reminders/index.ts`
- [ ] Implement loan fetching logic
- [ ] Implement officer grouping logic
- [ ] Implement email HTML generation
- [ ] Implement Resend API integration
- [ ] Add error handling and logging

### Phase 2: Deploy and Configure
- [ ] Deploy Edge Function to Supabase
- [ ] Set environment variables (BASE_URL, CRON_SECRET)
- [ ] Test Edge Function manually
- [ ] Verify email delivery

### Phase 3: Set Up Cron Schedule
- [ ] Enable pg_cron extension in Supabase
- [ ] Create cron job schedule
- [ ] Configure timezone (8:00 AM UTC recommended)
- [ ] Test cron job execution

### Phase 4: Testing & Validation
- [ ] Test with sample data
- [ ] Verify email formatting
- [ ] Verify loan filtering by type
- [ ] Verify officer filtering (active only)
- [ ] Test error scenarios

### Phase 5: Monitoring & Maintenance
- [ ] Set up logging/monitoring
- [ ] Create dashboard for cron job status
- [ ] Document maintenance procedures

## Technical Details

### Edge Function Endpoints
- **URL**: `https://[PROJECT_REF].supabase.co/functions/v1/daily-loan-reminders`
- **Method**: POST
- **Auth**: Optional CRON_SECRET header for security

### Database Queries

#### Fetch Active Credit Officers
```sql
SELECT id, name, email, credit_officer_loan_type
FROM users
WHERE role = 'credit_officer'
  AND status = 'active'
  AND deleted_at IS NULL
```

#### Fetch Due Loans
```sql
SELECT 
  rs.id,
  rs.loan_id,
  rs.due_date,
  rs.total_amount,
  rs.status,
  rs.payment_number,
  l.loan_number,
  l.client_id,
  c.first_name,
  c.last_name,
  c.email,
  c.main_phone,
  lp.type as loan_type
FROM repayment_schedules rs
JOIN loans l ON rs.loan_id = l.id
JOIN clients c ON l.client_id = c.id
JOIN loan_products lp ON l.product_id = lp.id
WHERE rs.status IN ('pending', 'overdue')
  AND rs.due_date <= CURRENT_DATE
  AND l.status = 'active'
  AND l.deleted_at IS NULL
ORDER BY rs.due_date ASC, rs.status DESC
```

### Email Content Structure
1. **Header**: "Daily Loan Reminder" with branding
2. **Summary Section**:
   - Due Today count
   - Overdue count
   - Total Amount
3. **Loan Details Table**:
   - Loan Number
   - Client Name
   - Amount Due
   - Due Date
   - Status (Due Today / Overdue X days)
4. **Footer**: Dashboard link and timestamp

### Environment Variables
- `RESEND_API_KEY`: Already configured
- `FROM_EMAIL`: Already configured (noreply@paliponse.com)
- `FROM_NAME`: Already configured (Platinum Finance)
- `BASE_URL`: App URL (https://app.paliponse.com)
- `CRON_SECRET`: Optional security token
- `SUPABASE_URL`: Auto-provided
- `SUPABASE_SERVICE_ROLE_KEY`: Auto-provided

### Cron Schedule Format
- **Recommended**: `0 8 * * *` (8:00 AM UTC daily)
- **Alternative times**:
  - `0 6 * * *` (6:00 AM UTC)
  - `0 9 * * *` (9:00 AM UTC)
  - `0 8 * * 1-5` (8:00 AM UTC, weekdays only)

## File Structure
```
supabase/
  functions/
    daily-loan-reminders/
      index.ts          # Main Edge Function code
```

## Testing Checklist

### Unit Tests
- [ ] Test loan fetching query
- [ ] Test officer filtering
- [ ] Test loan grouping by type
- [ ] Test email HTML generation
- [ ] Test date calculations (due today, overdue days)

### Integration Tests
- [ ] Test Edge Function invocation
- [ ] Test Resend API integration
- [ ] Test email delivery
- [ ] Test cron job execution

### Manual Tests
- [ ] Trigger function manually via Supabase dashboard
- [ ] Verify email received by loan officer
- [ ] Verify email content accuracy
- [ ] Verify links work correctly
- [ ] Test with different loan types
- [ ] Test with no loans scenario

## Error Handling

### Scenarios to Handle
1. **No active officers**: Skip email sending, log info
2. **No due loans**: Skip email sending, log info
3. **Resend API failure**: Log error, continue with other officers
4. **Database query failure**: Return error response
5. **Invalid loan data**: Skip invalid loans, log warning

### Logging
- Log number of emails sent
- Log errors per officer
- Log total loans processed
- Log execution time

## Security Considerations

### Authentication
- Optional CRON_SECRET header check
- Service role key used for database access
- No user authentication required (cron job)

### Data Privacy
- Only send emails to active officers
- Only include loans assigned to officer's loan type
- No sensitive data in logs

## Performance Considerations

### Optimization
- Limit loan list to 20 in email (show summary if more)
- Use efficient database queries with proper indexes
- Batch email sending (sequential to avoid rate limits)
- Cache officer list if needed

### Expected Performance
- Execution time: < 30 seconds for 100+ loans
- Email sending: ~1 second per officer
- Total time: < 2 minutes for 10 officers

## Rollout Plan

### Phase 1: Development (Day 1)
- Create Edge Function
- Implement core logic
- Test locally with sample data

### Phase 2: Staging (Day 2)
- Deploy to Supabase
- Test with real data (limited)
- Verify email delivery

### Phase 3: Production (Day 3)
- Enable cron schedule
- Monitor first few executions
- Gather feedback from loan officers

### Phase 4: Optimization (Week 2)
- Review performance metrics
- Optimize queries if needed
- Add additional features based on feedback

## Success Criteria

### Functional Requirements
✅ Daily emails sent at scheduled time
✅ Emails contain accurate loan information
✅ Loans correctly grouped by officer's loan type
✅ Summary statistics are correct
✅ Links to dashboard work correctly

### Non-Functional Requirements
✅ Emails sent within 5 minutes of scheduled time
✅ No duplicate emails sent
✅ Error handling prevents system failures
✅ Logs provide sufficient debugging information

## Future Enhancements

### Potential Additions
1. **Configurable schedule**: Allow admins to set reminder time
2. **Email preferences**: Allow officers to opt-out or change frequency
3. **SMS notifications**: Add SMS option for critical overdue loans
4. **Weekly summary**: Add weekly summary email option
5. **Custom templates**: Allow customization of email template
6. **Analytics dashboard**: Show reminder email statistics
7. **A/B testing**: Test different email formats

## Maintenance

### Regular Tasks
- Monitor cron job execution logs weekly
- Review email delivery rates monthly
- Update email template quarterly
- Review and optimize queries as data grows

### Troubleshooting
- Check Supabase Edge Function logs
- Verify pg_cron job status
- Check Resend API status
- Verify database query performance

## Documentation

### User Documentation
- How reminder emails work
- What information is included
- How to access collections dashboard

### Technical Documentation
- Edge Function API documentation
- Cron job configuration
- Environment variables reference
- Troubleshooting guide

## Dependencies

### External Services
- Supabase (database, Edge Functions)
- Resend (email delivery)
- pg_cron (scheduling)

### Internal Dependencies
- `users` table (loan officers)
- `loans` table (loan data)
- `repayment_schedules` table (payment due dates)
- `clients` table (client information)
- `loan_products` table (loan type information)

## Risk Assessment

### Low Risk
- Email delivery failures (non-critical, logged)
- Single officer email failure (doesn't affect others)

### Medium Risk
- Database query performance (mitigated by indexes)
- Resend API rate limits (mitigated by sequential sending)

### High Risk
- Cron job not executing (monitoring required)
- Complete system failure (fallback: manual trigger)

## Rollback Plan

### If Issues Occur
1. Disable cron job: `SELECT cron.unschedule('daily-loan-reminders');`
2. Fix issues in Edge Function
3. Redeploy Edge Function
4. Re-enable cron job

### Emergency Procedures
- Manual trigger available via Supabase dashboard
- Can disable via SQL command
- No data modification, only read operations

---

## Implementation Status

- [ ] Phase 1: Edge Function Created
- [ ] Phase 2: Deployed and Configured
- [ ] Phase 3: Cron Schedule Set Up
- [ ] Phase 4: Testing Complete
- [ ] Phase 5: Monitoring Active

**Last Updated**: [Date]
**Status**: Planning Phase
**Next Steps**: Begin Phase 1 - Create Edge Function
