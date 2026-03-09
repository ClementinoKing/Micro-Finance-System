// Supabase Edge Function to send daily admin summary emails
// This function should be called daily via pg_cron at 9:00 AM UTC
// 
// To deploy:
// supabase functions deploy daily-admin-summary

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
    const today = await getEffectiveBusinessDate(supabaseClient, effectiveDate);
    const thirtyDaysAgo = addDaysIso(today, -30);
    console.log(`Processing daily admin summary for ${today}`);

    // Fetch all active admin users
    const { data: admins, error: adminsError } = await supabaseClient
      .from('users')
      .select('id, name, email')
      .in('role', ['admin', 'super_admin', 'head_of_credit'])
      .eq('status', 'active')
      .is('deleted_at', null);

    if (adminsError || !admins || admins.length === 0) {
      console.log('No active admin users found');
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

    console.log(`Found ${admins.length} active admin users`);

    // Fetch pending approvals (approved applications not yet converted to loans)
    const { data: approvedApps, error: appsError } = await supabaseClient
      .from('loan_applications')
      .select(`
        id,
        application_number,
        amount,
        approved_at,
        client:clients(first_name, last_name),
        product:loan_products(name, type)
      `)
      .eq('status', 'approved')
      .is('deleted_at', null)
      .order('approved_at', { ascending: false });

    const { data: existingLoans } = await supabaseClient
      .from('loans')
      .select('application_id')
      .is('deleted_at', null);

    const loanApplicationIds = new Set((existingLoans || []).map((l: any) => l.application_id));
    const pendingApprovals = (approvedApps || []).filter(
      (app: any) => !loanApplicationIds.has(app.id)
    );

    // Fetch pending repayment confirmations
    const { data: pendingRepayments, error: pendingRepaymentsError } = await supabaseClient
      .from('repayments')
      .select(`
        id,
        amount,
        payment_date,
        status,
        loan:loans(
          id,
          loan_number,
          client:clients(first_name, last_name),
          product:loan_products(name, type)
        )
      `)
      .eq('status', 'pending')
      .is('deleted_at', null)
      .order('payment_date', { ascending: true })
      .limit(20);

    // Fetch pending disbursements (approved loans not yet disbursed)
    const { data: pendingDisbursements, error: disbursementsError } = await supabaseClient
      .from('loans')
      .select(`
        id,
        loan_number,
        principal_amount,
        approved_date,
        disbursement_date,
        client:clients(first_name, last_name),
        product:loan_products(name, type)
      `)
      .eq('status', 'pending')
      .is('disbursement_date', null)
      .is('deleted_at', null)
      .order('approved_date', { ascending: true });

    // Fetch critical overdue loans (30+ days)
    const { data: overdueLoans, error: overdueError } = await supabaseClient
      .from('repayment_schedules')
      .select(`
        id,
        loan_id,
        due_date,
        total_amount,
        status,
        loan:loans(
          id,
          loan_number,
          principal_amount,
          client:clients(first_name, last_name),
          product:loan_products(name, type)
        )
      `)
      .eq('status', 'overdue')
      .lte('due_date', thirtyDaysAgo)
      .is('loan.deleted_at', null)
      .eq('loan.status', 'active')
      .order('due_date', { ascending: true })
      .limit(20);

    // Fetch high/critical delinquent accounts
    const { data: delinquentAccounts, error: delinquentError } = await supabaseClient
      .from('loans')
      .select(`
        id,
        loan_number,
        total_outstanding,
        days_overdue,
        client:clients(first_name, last_name),
        product:loan_products(name, type)
      `)
      .eq('status', 'active')
      .gte('days_overdue', 30)
      .is('deleted_at', null)
      .order('days_overdue', { ascending: false })
      .limit(20);

    if (appsError || disbursementsError || overdueError || delinquentError || pendingRepaymentsError) {
      return new Response(
        JSON.stringify({
          error:
            appsError?.message ||
            disbursementsError?.message ||
            overdueError?.message ||
            delinquentError?.message ||
            pendingRepaymentsError?.message ||
            'Failed to load summary data',
        }),
        {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    // Calculate portfolio health metrics
    const { data: allActiveLoans } = await supabaseClient
      .from('loans')
      .select('principal_amount, total_outstanding, days_overdue')
      .eq('status', 'active')
      .is('deleted_at', null);

    const totalPortfolio = (allActiveLoans || []).reduce(
      (sum: number, loan: any) => sum + (loan.total_outstanding || 0),
      0
    );
    const totalOverdue = (allActiveLoans || []).reduce(
      (sum: number, loan: any) => sum + ((loan.days_overdue || 0) > 0 ? loan.total_outstanding || 0 : 0),
      0
    );
    const par30 = totalPortfolio > 0 ? (totalOverdue / totalPortfolio) * 100 : 0;

    // Calculate totals
    const pendingApprovalAmount = pendingApprovals.reduce(
      (sum: number, app: any) => sum + (app.amount || 0),
      0
    );
    const pendingDisbursementAmount = (pendingDisbursements || []).reduce(
      (sum: number, loan: any) => sum + (loan.principal_amount || 0),
      0
    );
    const criticalOverdueAmount = (overdueLoans || []).reduce(
      (sum: number, schedule: any) => sum + (schedule.total_amount || 0),
      0
    );
    const pendingRepaymentCount = (pendingRepayments || []).length;
    const pendingRepaymentAmount = (pendingRepayments || []).reduce(
      (sum: number, repayment: any) => sum + (repayment.amount || 0),
      0
    );

    const results = {
      emailsSent: 0,
      errors: [] as string[],
    };

    // Send email to each admin
    for (const admin of admins) {
      const subject = `Daily Admin Summary - ${pendingApprovals.length} Pending Approvals, ${(pendingDisbursements || []).length} Pending Disbursements, ${pendingRepaymentCount} Pending Repayments`;
      const emailHtml = renderPlatinumEmailTemplate({
        subject,
        title: 'Daily Admin Summary',
        bodyHtml: renderBodyFromLines([
          `Dear ${admin.name || 'Admin'},`,
          `Business date: ${today}`,
          `Pending Approvals: ${pendingApprovals.length} (MWK ${pendingApprovalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`,
          `Pending Disbursements: ${(pendingDisbursements || []).length} (MWK ${pendingDisbursementAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`,
          `Pending Repayment Confirmations: ${pendingRepaymentCount} (MWK ${pendingRepaymentAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`,
          `Critical Overdue Schedules: ${(overdueLoans || []).length} (MWK ${criticalOverdueAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`,
          `Delinquent Accounts: ${(delinquentAccounts || []).length}`,
          `Total Portfolio: MWK ${totalPortfolio.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
          `PAR 30: ${par30.toFixed(2)}%`,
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
          console.log(`Email sent successfully to ${admin.email}`);
        }
      } catch (emailErr: any) {
        results.errors.push(`Error sending email to ${admin.email}: ${emailErr.message}`);
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        timestamp: new Date().toISOString(),
        date: today,
        adminsProcessed: admins.length,
        emailsSent: results.emailsSent,
        errors: results.errors,
        summary: {
          pendingApprovals: pendingApprovals.length,
          pendingDisbursements: (pendingDisbursements || []).length,
          pendingRepaymentConfirmations: pendingRepaymentCount,
          criticalOverdue: (overdueLoans || []).length,
          delinquentAccounts: (delinquentAccounts || []).length,
        },
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  } catch (error: any) {
    console.error('Error in daily-admin-summary:', error);
    return new Response(
      JSON.stringify({
        error: error.message || 'Failed to process admin summary',
        timestamp: new Date().toISOString(),
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
});

function buildAdminSummaryEmailHtml(data: {
  adminName: string;
  date: string;
  pendingApprovals: { count: number; amount: number; items: any[] };
  pendingDisbursements: { count: number; amount: number; items: any[] };
  criticalOverdue: { count: number; amount: number; items: any[] };
  delinquentAccounts: { count: number; items: any[] };
  portfolioHealth: { totalPortfolio: number; activeLoans: number; par30: string; collectionRate: string };
  dashboardUrl: string;
}): string {
  const formatCurrency = (amount: number) => {
    return `MWK ${amount.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
  };

  const formatDate = (dateString: string | null) => {
    if (!dateString) return 'N/A';
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  };

  const calculateDaysSince = (dateString: string | null) => {
    if (!dateString) return 0;
    const date = new Date(dateString);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    date.setHours(0, 0, 0, 0);
    return Math.floor((today.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));
  };

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
    </head>
    <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Ubuntu, sans-serif; line-height: 1.6; color: #333; max-width: 700px; margin: 0 auto; padding: 20px; background-color: #f9fafb;">
      <div style="background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
        <div style="background: linear-gradient(135deg, #1e40af 0%, #3b82f6 100%); color: white; padding: 30px; text-align: center;">
          <h1 style="margin: 0; font-size: 28px; font-weight: bold;">Daily Admin Summary</h1>
          <p style="margin: 10px 0 0 0; opacity: 0.9; font-size: 14px;">${formatDate(data.date)}</p>
        </div>
        
        <div style="padding: 30px;">
          <p style="font-size: 16px; margin-bottom: 25px;">Dear ${data.adminName},</p>
          
          <p style="font-size: 16px; color: #4b5563; margin-bottom: 25px;">Here's your daily summary of critical items requiring attention:</p>
          
          <!-- Portfolio Health Overview -->
          <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 25px; border-radius: 8px; margin: 25px 0; color: white;">
            <h2 style="margin: 0 0 20px 0; font-size: 18px; font-weight: 600;">Portfolio Health</h2>
            <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 20px;">
              <div>
                <div style="font-size: 24px; font-weight: bold; margin-bottom: 5px;">${formatCurrency(data.portfolioHealth.totalPortfolio)}</div>
                <div style="font-size: 12px; opacity: 0.9;">Total Portfolio</div>
              </div>
              <div>
                <div style="font-size: 24px; font-weight: bold; margin-bottom: 5px;">${data.portfolioHealth.activeLoans}</div>
                <div style="font-size: 12px; opacity: 0.9;">Active Loans</div>
              </div>
              <div>
                <div style="font-size: 24px; font-weight: bold; margin-bottom: 5px;">${data.portfolioHealth.par30}%</div>
                <div style="font-size: 12px; opacity: 0.9;">PAR30</div>
              </div>
              <div>
                <div style="font-size: 24px; font-weight: bold; margin-bottom: 5px;">${data.portfolioHealth.collectionRate}%</div>
                <div style="font-size: 12px; opacity: 0.9;">Collection Rate</div>
              </div>
            </div>
          </div>

          <!-- Critical Metrics -->
          <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 15px; margin: 25px 0;">
            <div style="background-color: #fef3c7; border-left: 4px solid #f59e0b; padding: 20px; border-radius: 6px;">
              <div style="font-size: 32px; font-weight: bold; color: #92400e; margin-bottom: 5px;">${data.pendingApprovals.count}</div>
              <div style="font-size: 14px; color: #78350f; font-weight: 600; margin-bottom: 8px;">Pending Approvals</div>
              <div style="font-size: 18px; color: #92400e; font-weight: 600;">${formatCurrency(data.pendingApprovals.amount)}</div>
            </div>
            <div style="background-color: #dbeafe; border-left: 4px solid #3b82f6; padding: 20px; border-radius: 6px;">
              <div style="font-size: 32px; font-weight: bold; color: #1e40af; margin-bottom: 5px;">${data.pendingDisbursements.count}</div>
              <div style="font-size: 14px; color: #1e3a8a; font-weight: 600; margin-bottom: 8px;">Pending Disbursements</div>
              <div style="font-size: 18px; color: #1e40af; font-weight: 600;">${formatCurrency(data.pendingDisbursements.amount)}</div>
            </div>
            <div style="background-color: #fee2e2; border-left: 4px solid #dc2626; padding: 20px; border-radius: 6px;">
              <div style="font-size: 32px; font-weight: bold; color: #991b1b; margin-bottom: 5px;">${data.criticalOverdue.count}</div>
              <div style="font-size: 14px; color: #7f1d1d; font-weight: 600; margin-bottom: 8px;">Critical Overdue (30+ days)</div>
              <div style="font-size: 18px; color: #991b1b; font-weight: 600;">${formatCurrency(data.criticalOverdue.amount)}</div>
            </div>
            <div style="background-color: #fce7f3; border-left: 4px solid #ec4899; padding: 20px; border-radius: 6px;">
              <div style="font-size: 32px; font-weight: bold; color: #9f1239; margin-bottom: 5px;">${data.delinquentAccounts.count}</div>
              <div style="font-size: 14px; color: #831843; font-weight: 600;">Delinquent Accounts</div>
            </div>
          </div>

          ${data.pendingApprovals.count > 0 ? `
            <h2 style="color: #1e40af; margin-top: 35px; margin-bottom: 15px; font-size: 20px; border-bottom: 2px solid #e5e7eb; padding-bottom: 10px;">Pending Approvals (${data.pendingApprovals.count})</h2>
            <div style="overflow-x: auto; margin-bottom: 25px;">
              <table style="width: 100%; border-collapse: collapse; background-color: #ffffff;">
                <thead>
                  <tr style="background-color: #f9fafb; border-bottom: 2px solid #e5e7eb;">
                    <th style="padding: 12px; text-align: left; font-size: 12px; font-weight: 600; color: #6b7280; text-transform: uppercase;">Application #</th>
                    <th style="padding: 12px; text-align: left; font-size: 12px; font-weight: 600; color: #6b7280; text-transform: uppercase;">Client</th>
                    <th style="padding: 12px; text-align: right; font-size: 12px; font-weight: 600; color: #6b7280; text-transform: uppercase;">Amount</th>
                    <th style="padding: 12px; text-align: left; font-size: 12px; font-weight: 600; color: #6b7280; text-transform: uppercase;">Approved</th>
                    <th style="padding: 12px; text-align: left; font-size: 12px; font-weight: 600; color: #6b7280; text-transform: uppercase;">Days Since</th>
                  </tr>
                </thead>
                <tbody>
                  ${data.pendingApprovals.items.map((app: any, index: number) => {
                    const daysSince = calculateDaysSince(app.approved_at);
                    const clientName = app.client ? `${app.client.first_name} ${app.client.last_name}` : 'N/A';
                    return `
                      <tr style="border-bottom: 1px solid #e5e7eb; ${index % 2 === 0 ? 'background-color: #ffffff;' : 'background-color: #f9fafb;'}">
                        <td style="padding: 12px; font-size: 14px; font-weight: 600; color: #1e40af;">${app.application_number || 'N/A'}</td>
                        <td style="padding: 12px; font-size: 14px;">${clientName}</td>
                        <td style="padding: 12px; text-align: right; font-size: 14px; font-weight: 600; color: #059669;">${formatCurrency(app.amount || 0)}</td>
                        <td style="padding: 12px; font-size: 14px; color: #6b7280;">${formatDate(app.approved_at)}</td>
                        <td style="padding: 12px; font-size: 14px;">
                          <span style="background-color: ${daysSince > 7 ? '#fee2e2' : '#fef3c7'}; color: ${daysSince > 7 ? '#991b1b' : '#92400e'}; padding: 4px 8px; border-radius: 4px; font-size: 12px; font-weight: 600;">
                            ${daysSince} day${daysSince !== 1 ? 's' : ''}
                          </span>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
              ${data.pendingApprovals.count > data.pendingApprovals.items.length ? `
                <p style="color: #6b7280; font-size: 14px; margin-top: 10px; text-align: center;">
                  Showing ${data.pendingApprovals.items.length} of ${data.pendingApprovals.count} pending approvals
                </p>
              ` : ''}
            </div>
          ` : ''}

          ${data.pendingDisbursements.count > 0 ? `
            <h2 style="color: #1e40af; margin-top: 35px; margin-bottom: 15px; font-size: 20px; border-bottom: 2px solid #e5e7eb; padding-bottom: 10px;">Pending Disbursements (${data.pendingDisbursements.count})</h2>
            <div style="overflow-x: auto; margin-bottom: 25px;">
              <table style="width: 100%; border-collapse: collapse; background-color: #ffffff;">
                <thead>
                  <tr style="background-color: #f9fafb; border-bottom: 2px solid #e5e7eb;">
                    <th style="padding: 12px; text-align: left; font-size: 12px; font-weight: 600; color: #6b7280; text-transform: uppercase;">Loan #</th>
                    <th style="padding: 12px; text-align: left; font-size: 12px; font-weight: 600; color: #6b7280; text-transform: uppercase;">Client</th>
                    <th style="padding: 12px; text-align: right; font-size: 12px; font-weight: 600; color: #6b7280; text-transform: uppercase;">Amount</th>
                    <th style="padding: 12px; text-align: left; font-size: 12px; font-weight: 600; color: #6b7280; text-transform: uppercase;">Approved</th>
                    <th style="padding: 12px; text-align: left; font-size: 12px; font-weight: 600; color: #6b7280; text-transform: uppercase;">Days Since</th>
                  </tr>
                </thead>
                <tbody>
                  ${data.pendingDisbursements.items.map((loan: any, index: number) => {
                    const daysSince = calculateDaysSince(loan.approved_date);
                    const clientName = loan.client ? `${loan.client.first_name} ${loan.client.last_name}` : 'N/A';
                    return `
                      <tr style="border-bottom: 1px solid #e5e7eb; ${index % 2 === 0 ? 'background-color: #ffffff;' : 'background-color: #f9fafb;'}">
                        <td style="padding: 12px; font-size: 14px; font-weight: 600; color: #1e40af;">${loan.loan_number || 'N/A'}</td>
                        <td style="padding: 12px; font-size: 14px;">${clientName}</td>
                        <td style="padding: 12px; text-align: right; font-size: 14px; font-weight: 600; color: #059669;">${formatCurrency(loan.principal_amount || 0)}</td>
                        <td style="padding: 12px; font-size: 14px; color: #6b7280;">${formatDate(loan.approved_date)}</td>
                        <td style="padding: 12px; font-size: 14px;">
                          <span style="background-color: ${daysSince > 7 ? '#fee2e2' : '#dbeafe'}; color: ${daysSince > 7 ? '#991b1b' : '#1e40af'}; padding: 4px 8px; border-radius: 4px; font-size: 12px; font-weight: 600;">
                            ${daysSince} day${daysSince !== 1 ? 's' : ''}
                          </span>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
              ${data.pendingDisbursements.count > data.pendingDisbursements.items.length ? `
                <p style="color: #6b7280; font-size: 14px; margin-top: 10px; text-align: center;">
                  Showing ${data.pendingDisbursements.items.length} of ${data.pendingDisbursements.count} pending disbursements
                </p>
              ` : ''}
            </div>
          ` : ''}

          ${data.criticalOverdue.count > 0 ? `
            <h2 style="color: #dc2626; margin-top: 35px; margin-bottom: 15px; font-size: 20px; border-bottom: 2px solid #e5e7eb; padding-bottom: 10px;">⚠️ Critical Overdue Loans (30+ days)</h2>
            <div style="overflow-x: auto; margin-bottom: 25px;">
              <table style="width: 100%; border-collapse: collapse; background-color: #ffffff;">
                <thead>
                  <tr style="background-color: #f9fafb; border-bottom: 2px solid #e5e7eb;">
                    <th style="padding: 12px; text-align: left; font-size: 12px; font-weight: 600; color: #6b7280; text-transform: uppercase;">Loan #</th>
                    <th style="padding: 12px; text-align: left; font-size: 12px; font-weight: 600; color: #6b7280; text-transform: uppercase;">Client</th>
                    <th style="padding: 12px; text-align: right; font-size: 12px; font-weight: 600; color: #6b7280; text-transform: uppercase;">Amount</th>
                    <th style="padding: 12px; text-align: left; font-size: 12px; font-weight: 600; color: #6b7280; text-transform: uppercase;">Due Date</th>
                    <th style="padding: 12px; text-align: center; font-size: 12px; font-weight: 600; color: #6b7280; text-transform: uppercase;">Days Overdue</th>
                  </tr>
                </thead>
                <tbody>
                  ${data.criticalOverdue.items.map((schedule: any, index: number) => {
                    const dueDate = new Date(schedule.due_date);
                    const today = new Date();
                    today.setHours(0, 0, 0, 0);
                    dueDate.setHours(0, 0, 0, 0);
                    const daysOverdue = Math.floor((today.getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24));
                    const clientName = schedule.loan?.client ? `${schedule.loan.client.first_name} ${schedule.loan.client.last_name}` : 'N/A';
                    return `
                      <tr style="border-bottom: 1px solid #e5e7eb; ${index % 2 === 0 ? 'background-color: #ffffff;' : 'background-color: #f9fafb;'}">
                        <td style="padding: 12px; font-size: 14px; font-weight: 600; color: #1e40af;">${schedule.loan?.loan_number || 'N/A'}</td>
                        <td style="padding: 12px; font-size: 14px;">${clientName}</td>
                        <td style="padding: 12px; text-align: right; font-size: 14px; font-weight: 600; color: #dc2626;">${formatCurrency(schedule.total_amount || 0)}</td>
                        <td style="padding: 12px; font-size: 14px; color: #6b7280;">${formatDate(schedule.due_date)}</td>
                        <td style="padding: 12px; text-align: center;">
                          <span style="background-color: #fee2e2; color: #991b1b; padding: 6px 12px; border-radius: 6px; font-size: 12px; font-weight: 600;">
                            ${daysOverdue} days
                          </span>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
              ${data.criticalOverdue.count > data.criticalOverdue.items.length ? `
                <p style="color: #6b7280; font-size: 14px; margin-top: 10px; text-align: center;">
                  Showing ${data.criticalOverdue.items.length} of ${data.criticalOverdue.count} critical overdue loans
                </p>
              ` : ''}
            </div>
          ` : ''}

          <div style="margin-top: 35px; padding-top: 25px; border-top: 2px solid #e5e7eb; text-align: center;">
            <a href="${data.dashboardUrl}/dashboard" style="display: inline-block; background-color: #1e40af; color: white; padding: 14px 28px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 16px; margin-right: 10px;">
              View Dashboard
            </a>
            <a href="${data.dashboardUrl}/applications" style="display: inline-block; background-color: #f59e0b; color: white; padding: 14px 28px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 16px;">
              View Applications
            </a>
          </div>

          <p style="color: #9ca3af; font-size: 12px; margin-top: 30px; padding-top: 20px; border-top: 1px solid #e5e7eb; text-align: center;">
            This is an automated daily summary from Platinum Finance.<br>
            Generated on ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })}.
          </p>
        </div>
      </div>
    </body>
    </html>
  `;
}
