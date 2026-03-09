// Supabase Edge Function to send weekly admin summary to leadership
// This function should be called weekly via pg_cron on Mondays at 8:00 AM UTC
// 
// To deploy:
// supabase functions deploy weekly-portfolio-report

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { addDaysIso, getEffectiveBusinessDate } from '../_shared/businessDate.ts';
import { APP_MAIN_DOMAIN } from '../_shared/appDomain.ts';
import { renderBodyFromLines, renderPlatinumEmailTemplate } from '../_shared/emailTemplate.ts';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') || '';
const FROM_EMAIL = Deno.env.get('FROM_EMAIL') || 'noreply@platinumfinancelimited.com';
const FROM_NAME = Deno.env.get('FROM_NAME') || 'Platinum Finance';
const BASE_URL = APP_MAIN_DOMAIN;
const CRON_SECRET = Deno.env.get('CRON_SECRET') || '';

serve(async (req) => {
  try {
    if (!CRON_SECRET) {
      return new Response(
        JSON.stringify({ error: 'CRON_SECRET is not configured' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const authHeader = req.headers.get('Authorization');
    if (authHeader !== `Bearer ${CRON_SECRET}`) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    const requestBody = await req.json().catch(() => ({}));
    const effectiveDate = typeof requestBody?.effectiveDate === 'string'
      ? requestBody.effectiveDate
      : null;
    const todayStr = await getEffectiveBusinessDate(supabaseClient, effectiveDate);
    const weekStartStr = addDaysIso(todayStr, -7);

    console.log(`Processing weekly admin summary for week ending ${todayStr}`);

    // Fetch all active admin users
    const { data: admins, error: adminsError } = await supabaseClient
      .from('users')
      .select('id, name, email')
      .in('role', ['admin', 'super_admin', 'head_of_credit'])
      .eq('status', 'active')
      .is('deleted_at', null);

    if (adminsError || !admins || admins.length === 0) {
      return new Response(
        JSON.stringify({
          success: true,
          message: 'No active admin users found',
          emailsSent: 0,
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    // Fetch loans for portfolio metrics
    const { data: allLoans, error: loansError } = await supabaseClient
      .from('loans')
      .select(`
        id,
        loan_number,
        principal_amount,
        total_outstanding,
        days_overdue,
        status,
        created_at,
        disbursement_date,
        client:clients(first_name, last_name),
        product:loan_products(name, type)
      `)
      .is('deleted_at', null);

    // Fetch repayments for the week
    const { data: weeklyRepayments, error: repaymentsError } = await supabaseClient
      .from('repayments')
      .select('amount, payment_date, created_at')
      .gte('created_at', weekStartStr)
      .lte('created_at', todayStr)
      .eq('status', 'confirmed')
      .is('deleted_at', null);

    // Fetch disbursements for the week
    const { data: weeklyDisbursements, error: disbursementsError } = await supabaseClient
      .from('loans')
      .select('principal_amount, disbursement_date')
      .gte('disbursement_date', weekStartStr)
      .lte('disbursement_date', todayStr)
      .is('deleted_at', null);

    // Snapshot current operational queues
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

    if (loansError || repaymentsError || disbursementsError || approvedAppsError || existingLoansError || pendingDisbursementsError || pendingRepaymentsError) {
      return new Response(
        JSON.stringify({
          error:
            loansError?.message ||
            repaymentsError?.message ||
            disbursementsError?.message ||
            approvedAppsError?.message ||
            existingLoansError?.message ||
            pendingDisbursementsError?.message ||
            pendingRepaymentsError?.message ||
            'Failed to load weekly summary data',
        }),
        {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    // Calculate metrics
    const activeLoans = (allLoans || []).filter((l: any) => l.status === 'active');
    const totalPortfolio = activeLoans.reduce(
      (sum: number, loan: any) => sum + (loan.total_outstanding || 0),
      0
    );
    const totalOverdue = activeLoans.reduce(
      (sum: number, loan: any) => sum + ((loan.days_overdue || 0) > 0 ? loan.total_outstanding || 0 : 0),
      0
    );
    const par30 = totalPortfolio > 0 ? (totalOverdue / totalPortfolio) * 100 : 0;

    const weeklyRepaymentTotal = (weeklyRepayments || []).reduce(
      (sum: number, r: any) => sum + (r.amount || 0),
      0
    );
    const weeklyDisbursementTotal = (weeklyDisbursements || []).reduce(
      (sum: number, l: any) => sum + (l.principal_amount || 0),
      0
    );
    const loanApplicationIds = new Set((existingLoans || []).map((l: any) => l.application_id));
    const pendingApprovals = (approvedApps || []).filter((app: any) => !loanApplicationIds.has(app.id));
    const pendingApprovalsAmount = pendingApprovals.reduce((sum: number, app: any) => sum + (app.amount || 0), 0);
    const pendingDisbursementAmount = (pendingDisbursements || []).reduce((sum: number, loan: any) => sum + (loan.principal_amount || 0), 0);
    const pendingRepaymentAmount = (pendingRepayments || []).reduce((sum: number, repayment: any) => sum + (repayment.amount || 0), 0);

    // Get previous week for comparison (if needed)
    const previousWeekStartStr = addDaysIso(weekStartStr, -7);

    const { data: previousWeekRepayments } = await supabaseClient
      .from('repayments')
      .select('amount')
      .gte('created_at', previousWeekStartStr)
      .lt('created_at', weekStartStr)
      .eq('status', 'confirmed')
      .is('deleted_at', null);

    const previousWeekRepaymentTotal = (previousWeekRepayments || []).reduce(
      (sum: number, r: any) => sum + (r.amount || 0),
      0
    );

    const repaymentGrowth = previousWeekRepaymentTotal > 0
      ? ((weeklyRepaymentTotal - previousWeekRepaymentTotal) / previousWeekRepaymentTotal * 100)
      : 0;

    const results = {
      emailsSent: 0,
      errors: [] as string[],
    };

    // Send email to each admin
    for (const admin of admins) {
      const subject = `Weekly Admin Summary - Week Ending ${new Date(todayStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
      const emailHtml = renderPlatinumEmailTemplate({
        subject,
        title: 'Weekly Admin Summary',
        bodyHtml: renderBodyFromLines([
          `Dear ${admin.name || 'Admin'},`,
          `Week ending: ${todayStr}`,
          `Active Loans: ${activeLoans.length}`,
          `Total Portfolio: MWK ${totalPortfolio.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
          `PAR 30: ${par30.toFixed(2)}%`,
          `Collection Rate: ${totalPortfolio > 0 ? ((totalPortfolio - totalOverdue) / totalPortfolio * 100).toFixed(2) : '100.00'}%`,
          `Weekly Disbursements: MWK ${weeklyDisbursementTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
          `Weekly Repayments: MWK ${weeklyRepaymentTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
          `Repayment Growth: ${repaymentGrowth.toFixed(1)}%`,
          `Pending Approvals: ${pendingApprovals.length} (MWK ${pendingApprovalsAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`,
          `Pending Disbursements: ${(pendingDisbursements || []).length} (MWK ${pendingDisbursementAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`,
          `Pending Repayment Confirmations: ${(pendingRepayments || []).length} (MWK ${pendingRepaymentAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`,
        ]),
        primaryCtaUrl: BASE_URL,
        primaryCtaText: 'Open Dashboard',
      });

      if (!RESEND_API_KEY) {
        results.errors.push(`RESEND_API_KEY not configured - email not sent to ${admin.email}`);
        continue;
      }

      try {
        const emailResponse = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${RESEND_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: `${FROM_NAME} <${FROM_EMAIL}>`,
            to: [admin.email],
            subject,
            html: emailHtml,
          }),
        });

        if (!emailResponse.ok) {
          const errorData = await emailResponse.json();
          results.errors.push(`Failed to send email to ${admin.email}: ${errorData.message || 'Unknown error'}`);
        } else {
          results.emailsSent++;
        }
      } catch (emailErr: any) {
        results.errors.push(`Error sending email to ${admin.email}: ${emailErr.message}`);
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        timestamp: new Date().toISOString(),
        weekEnding: todayStr,
        adminsProcessed: admins.length,
        emailsSent: results.emailsSent,
        errors: results.errors,
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  } catch (error: any) {
    console.error('Error in weekly-portfolio-report:', error);
    return new Response(
      JSON.stringify({
        error: error.message || 'Failed to process weekly report',
        timestamp: new Date().toISOString(),
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
});

function buildWeeklyReportEmailHtml(data: {
  adminName: string;
  weekEnding: string;
  portfolioHealth: { totalPortfolio: number; activeLoans: number; par30: string; collectionRate: string };
  weeklyMetrics: { disbursements: number; repayments: number; repaymentGrowth: string };
  dashboardUrl: string;
}): string {
  const formatCurrency = (amount: number) => {
    return `MWK ${amount.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  };

  const weekStart = new Date(data.weekEnding);
  weekStart.setDate(weekStart.getDate() - 6);

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
    </head>
    <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Ubuntu, sans-serif; line-height: 1.6; color: #333; max-width: 700px; margin: 0 auto; padding: 20px; background-color: #f9fafb;">
      <div style="background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
        <div style="background: linear-gradient(135deg, #059669 0%, #10b981 100%); color: white; padding: 30px; text-align: center;">
          <h1 style="margin: 0; font-size: 28px; font-weight: bold;">Weekly Portfolio Report</h1>
          <p style="margin: 10px 0 0 0; opacity: 0.9; font-size: 14px;">${formatDate(weekStart.toISOString())} - ${formatDate(data.weekEnding)}</p>
        </div>
        
        <div style="padding: 30px;">
          <p style="font-size: 16px; margin-bottom: 25px;">Dear ${data.adminName},</p>
          
          <p style="font-size: 16px; color: #4b5563; margin-bottom: 25px;">Here's your weekly portfolio health summary:</p>
          
          <!-- Portfolio Health -->
          <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 25px; border-radius: 8px; margin: 25px 0; color: white;">
            <h2 style="margin: 0 0 20px 0; font-size: 18px; font-weight: 600;">Portfolio Overview</h2>
            <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 20px;">
              <div>
                <div style="font-size: 28px; font-weight: bold; margin-bottom: 5px;">${formatCurrency(data.portfolioHealth.totalPortfolio)}</div>
                <div style="font-size: 12px; opacity: 0.9;">Total Portfolio</div>
              </div>
              <div>
                <div style="font-size: 28px; font-weight: bold; margin-bottom: 5px;">${data.portfolioHealth.activeLoans}</div>
                <div style="font-size: 12px; opacity: 0.9;">Active Loans</div>
              </div>
              <div>
                <div style="font-size: 28px; font-weight: bold; margin-bottom: 5px;">${data.portfolioHealth.par30}%</div>
                <div style="font-size: 12px; opacity: 0.9;">PAR30</div>
              </div>
              <div>
                <div style="font-size: 28px; font-weight: bold; margin-bottom: 5px;">${data.portfolioHealth.collectionRate}%</div>
                <div style="font-size: 12px; opacity: 0.9;">Collection Rate</div>
              </div>
            </div>
          </div>

          <!-- Weekly Performance -->
          <h2 style="color: #1e40af; margin-top: 35px; margin-bottom: 15px; font-size: 20px; border-bottom: 2px solid #e5e7eb; padding-bottom: 10px;">This Week's Performance</h2>
          <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 15px; margin-bottom: 25px;">
            <div style="background-color: #dbeafe; border-left: 4px solid #3b82f6; padding: 20px; border-radius: 6px;">
              <div style="font-size: 24px; font-weight: bold; color: #1e40af; margin-bottom: 5px;">${formatCurrency(data.weeklyMetrics.disbursements)}</div>
              <div style="font-size: 14px; color: #1e3a8a; font-weight: 600;">Disbursements</div>
            </div>
            <div style="background-color: #d1fae5; border-left: 4px solid #10b981; padding: 20px; border-radius: 6px;">
              <div style="font-size: 24px; font-weight: bold; color: #065f46; margin-bottom: 5px;">${formatCurrency(data.weeklyMetrics.repayments)}</div>
              <div style="font-size: 14px; color: #047857; font-weight: 600;">
                Repayments
                ${parseFloat(data.weeklyMetrics.repaymentGrowth) > 0 ? `
                  <span style="color: #059669; margin-left: 8px;">↑ ${Math.abs(parseFloat(data.weeklyMetrics.repaymentGrowth))}%</span>
                ` : parseFloat(data.weeklyMetrics.repaymentGrowth) < 0 ? `
                  <span style="color: #dc2626; margin-left: 8px;">↓ ${Math.abs(parseFloat(data.weeklyMetrics.repaymentGrowth))}%</span>
                ` : ''}
              </div>
            </div>
          </div>

          <div style="margin-top: 35px; padding-top: 25px; border-top: 2px solid #e5e7eb; text-align: center;">
            <a href="${data.dashboardUrl}/dashboard" style="display: inline-block; background-color: #059669; color: white; padding: 14px 28px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 16px;">
              View Full Dashboard
            </a>
          </div>

          <p style="color: #9ca3af; font-size: 12px; margin-top: 30px; padding-top: 20px; border-top: 1px solid #e5e7eb; text-align: center;">
            This is an automated weekly report from Platinum Finance.<br>
            Generated on ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}.
          </p>
        </div>
      </div>
    </body>
    </html>
  `;
}
