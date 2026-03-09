import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { APP_MAIN_DOMAIN } from '../_shared/appDomain.ts';
import { getEffectiveBusinessDate } from '../_shared/businessDate.ts';
import { renderBodyFromLines, renderPlatinumEmailTemplate } from '../_shared/emailTemplate.ts';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') || '';
const FROM_EMAIL = Deno.env.get('FROM_EMAIL') || 'noreply@platinumfinancelimited.com';
const FROM_NAME = Deno.env.get('FROM_NAME') || 'Platinum Finance';
const BASE_URL = APP_MAIN_DOMAIN;
const CRON_SECRET = Deno.env.get('CRON_SECRET') || '';

function startOfMonth(isoDate: string): string {
  const [year, month] = isoDate.split('-');
  return `${year}-${month}-01`;
}

function monthLabel(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00`);
  return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

serve(async (req) => {
  try {
    if (!CRON_SECRET) {
      return new Response(JSON.stringify({ error: 'CRON_SECRET is not configured' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const authHeader = req.headers.get('Authorization');
    if (authHeader !== `Bearer ${CRON_SECRET}`) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      {
        auth: { autoRefreshToken: false, persistSession: false },
      }
    );

    const requestBody = await req.json().catch(() => ({}));
    const effectiveDate = typeof requestBody?.effectiveDate === 'string' ? requestBody.effectiveDate : null;
    const today = await getEffectiveBusinessDate(supabaseClient, effectiveDate);
    const monthStart = startOfMonth(today);
    const reportMonth = monthLabel(today);

    const { data: recipients, error: recipientsError } = await supabaseClient
      .from('users')
      .select('id, name, email')
      .in('role', ['admin', 'super_admin', 'head_of_credit'])
      .eq('status', 'active')
      .is('deleted_at', null);

    if (recipientsError || !recipients || recipients.length === 0) {
      return new Response(
        JSON.stringify({ success: true, message: 'No active recipients found', emailsSent: 0 }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    const { data: loans, error: loansError } = await supabaseClient
      .from('loans')
      .select('id, loan_number, total_outstanding, principal_amount, days_overdue, status, disbursement_date, created_at')
      .is('deleted_at', null);

    const { data: monthRepayments, error: monthRepaymentsError } = await supabaseClient
      .from('repayments')
      .select('id, amount, status, payment_date, created_at')
      .eq('status', 'confirmed')
      .gte('payment_date', monthStart)
      .lte('payment_date', today)
      .is('deleted_at', null);

    const { data: monthDisbursements, error: monthDisbursementsError } = await supabaseClient
      .from('loans')
      .select('id, principal_amount, disbursement_date')
      .gte('disbursement_date', monthStart)
      .lte('disbursement_date', today)
      .is('deleted_at', null);

    const { data: monthPenalties, error: monthPenaltiesError } = await supabaseClient
      .from('penalty_accruals')
      .select('id, penalty_amount, accrual_date')
      .gte('accrual_date', monthStart)
      .lte('accrual_date', today);

    const { data: approvedApps, error: approvedAppsError } = await supabaseClient
      .from('loan_applications')
      .select('id, amount')
      .eq('status', 'approved')
      .is('deleted_at', null);

    const { data: existingLoans, error: existingLoansError } = await supabaseClient
      .from('loans')
      .select('application_id')
      .is('deleted_at', null);

    const { data: pendingDisbursements, error: pendingDisbursementsError } = await supabaseClient
      .from('loans')
      .select('id, principal_amount')
      .eq('status', 'pending')
      .is('disbursement_date', null)
      .is('deleted_at', null);

    const { data: pendingRepayments, error: pendingRepaymentsError } = await supabaseClient
      .from('repayments')
      .select('id, amount')
      .eq('status', 'pending')
      .is('deleted_at', null);

    if (
      loansError ||
      monthRepaymentsError ||
      monthDisbursementsError ||
      monthPenaltiesError ||
      approvedAppsError ||
      existingLoansError ||
      pendingDisbursementsError ||
      pendingRepaymentsError
    ) {
      return new Response(
        JSON.stringify({
          error:
            loansError?.message ||
            monthRepaymentsError?.message ||
            monthDisbursementsError?.message ||
            monthPenaltiesError?.message ||
            approvedAppsError?.message ||
            existingLoansError?.message ||
            pendingDisbursementsError?.message ||
            pendingRepaymentsError?.message ||
            'Failed to load monthly data',
        }),
        {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    const activeLoans = (loans || []).filter((loan: any) => loan.status === 'active');
    const totalOutstanding = activeLoans.reduce((sum: number, loan: any) => sum + Number(loan.total_outstanding || 0), 0);
    const overdue30Outstanding = activeLoans
      .filter((loan: any) => Number(loan.days_overdue || 0) >= 30)
      .reduce((sum: number, loan: any) => sum + Number(loan.total_outstanding || 0), 0);
    const overdue60Outstanding = activeLoans
      .filter((loan: any) => Number(loan.days_overdue || 0) >= 60)
      .reduce((sum: number, loan: any) => sum + Number(loan.total_outstanding || 0), 0);
    const overdue90Outstanding = activeLoans
      .filter((loan: any) => Number(loan.days_overdue || 0) >= 90)
      .reduce((sum: number, loan: any) => sum + Number(loan.total_outstanding || 0), 0);

    const par30 = totalOutstanding > 0 ? (overdue30Outstanding / totalOutstanding) * 100 : 0;
    const par60 = totalOutstanding > 0 ? (overdue60Outstanding / totalOutstanding) * 100 : 0;
    const par90 = totalOutstanding > 0 ? (overdue90Outstanding / totalOutstanding) * 100 : 0;

    const monthRepaymentAmount = (monthRepayments || []).reduce((sum: number, row: any) => sum + Number(row.amount || 0), 0);
    const monthDisbursementAmount = (monthDisbursements || []).reduce((sum: number, row: any) => sum + Number(row.principal_amount || 0), 0);
    const monthPenaltyAmount = (monthPenalties || []).reduce((sum: number, row: any) => sum + Number(row.penalty_amount || 0), 0);

    const loanApplicationIds = new Set((existingLoans || []).map((row: any) => row.application_id));
    const pendingApprovals = (approvedApps || []).filter((app: any) => !loanApplicationIds.has(app.id));
    const pendingApprovalsAmount = pendingApprovals.reduce((sum: number, app: any) => sum + Number(app.amount || 0), 0);
    const pendingDisbursementAmount = (pendingDisbursements || []).reduce((sum: number, row: any) => sum + Number(row.principal_amount || 0), 0);
    const pendingRepaymentAmount = (pendingRepayments || []).reduce((sum: number, row: any) => sum + Number(row.amount || 0), 0);

    const topDelinquent = activeLoans
      .filter((loan: any) => Number(loan.days_overdue || 0) > 0)
      .sort((a: any, b: any) => Number(b.days_overdue || 0) - Number(a.days_overdue || 0))
      .slice(0, 5);

    const results = { emailsSent: 0, errors: [] as string[] };

    for (const recipient of recipients) {
      const subject = `Monthly Admin Report - ${reportMonth}`;
      const emailLines = [
        `Dear ${recipient.name || 'Administrator'},`,
        `Business date: ${today}`,
        `Reporting period: ${monthStart} to ${today}`,
        `Active Loans: ${activeLoans.length}`,
        `Portfolio Outstanding: MWK ${totalOutstanding.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        `PAR 30: ${par30.toFixed(2)}%`,
        `PAR 60: ${par60.toFixed(2)}%`,
        `PAR 90: ${par90.toFixed(2)}%`,
        `Monthly Disbursements: ${monthDisbursements?.length || 0} (MWK ${monthDisbursementAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`,
        `Monthly Confirmed Repayments: ${monthRepayments?.length || 0} (MWK ${monthRepaymentAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`,
        `Monthly Penalty Accruals: MWK ${monthPenaltyAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        `Pending Approvals: ${pendingApprovals.length} (MWK ${pendingApprovalsAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`,
        `Pending Disbursements: ${(pendingDisbursements || []).length} (MWK ${pendingDisbursementAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`,
        `Pending Repayment Confirmations: ${(pendingRepayments || []).length} (MWK ${pendingRepaymentAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`,
      ];

      if (topDelinquent.length > 0) {
        emailLines.push('Top Delinquent Loans:');
        for (const loan of topDelinquent) {
          emailLines.push(
            `- ${loan.loan_number}: ${Number(loan.days_overdue || 0)} days overdue, MWK ${Number(loan.total_outstanding || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
          );
        }
      }

      const emailHtml = renderPlatinumEmailTemplate({
        subject,
        title: 'Monthly Admin Report',
        bodyHtml: renderBodyFromLines(emailLines),
        primaryCtaUrl: `${BASE_URL}/dashboard`,
        primaryCtaText: 'Open Dashboard',
      });

      if (!RESEND_API_KEY) {
        results.errors.push(`RESEND_API_KEY not configured - email not sent to ${recipient.email}`);
        continue;
      }

      try {
        const emailResponse = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${RESEND_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: `${FROM_NAME} <${FROM_EMAIL}>`,
            to: [recipient.email],
            subject,
            html: emailHtml,
          }),
        });

        if (!emailResponse.ok) {
          const errorData = await emailResponse.json().catch(() => ({}));
          results.errors.push(`Failed to send email to ${recipient.email}: ${errorData?.message || 'Unknown error'}`);
        } else {
          results.emailsSent += 1;
        }
      } catch (emailError: any) {
        results.errors.push(`Error sending email to ${recipient.email}: ${emailError?.message || 'Unknown error'}`);
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        timestamp: new Date().toISOString(),
        date: today,
        monthStart,
        recipientsProcessed: recipients.length,
        emailsSent: results.emailsSent,
        errors: results.errors,
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  } catch (error: any) {
    return new Response(
      JSON.stringify({
        error: error?.message || 'Failed to process monthly admin report',
        timestamp: new Date().toISOString(),
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
});
