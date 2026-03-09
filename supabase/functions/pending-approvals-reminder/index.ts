// Supabase Edge Function to send pending approvals reminder to admins
// This function should be called daily via pg_cron at 10:00 AM UTC
// 
// To deploy:
// supabase functions deploy pending-approvals-reminder

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { getEffectiveBusinessDate } from '../_shared/businessDate.ts';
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

    console.log('Processing pending approvals reminder');

    // Fetch all active admin users
    const { data: admins, error: adminsError } = await supabaseClient
      .from('users')
      .select('id, name, email')
      .eq('role', 'admin')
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

    // Fetch approved applications not yet converted to loans
    const { data: approvedApps, error: appsError } = await supabaseClient
      .from('loan_applications')
      .select(`
        id,
        application_number,
        amount,
        approved_at,
        approved_by_user_id,
        client:clients(first_name, last_name, email),
        product:loan_products(name, type)
      `)
      .eq('status', 'approved')
      .is('deleted_at', null)
      .order('approved_at', { ascending: true });

    const { data: existingLoans } = await supabaseClient
      .from('loans')
      .select('application_id')
      .is('deleted_at', null);

    const loanApplicationIds = new Set((existingLoans || []).map((l: any) => l.application_id));
    const pendingApprovals = (approvedApps || []).filter(
      (app: any) => !loanApplicationIds.has(app.id)
    );

    if (pendingApprovals.length === 0) {
      console.log('No pending approvals found');
      return new Response(
        JSON.stringify({
          success: true,
          message: 'No pending approvals',
          emailsSent: 0,
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    const totalAmount = pendingApprovals.reduce(
      (sum: number, app: any) => sum + (app.amount || 0),
      0
    );

    const results = {
      emailsSent: 0,
      errors: [] as string[],
    };

    // Send email to each admin
    for (const admin of admins) {
      const subject = `Pending Approvals Reminder - ${pendingApprovals.length} Applications Need Loan Creation`;
      const applicationsUrl = `${BASE_URL}/applications`;
      const emailHtml = renderPlatinumEmailTemplate({
        subject,
        title: 'Pending Approvals Reminder',
        bodyHtml: renderBodyFromLines([
          `Dear ${admin.name || 'Admin'},`,
          `You have ${pendingApprovals.length} approved applications that still need loan creation.`,
          `Total amount pending: MWK ${totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
          `Business date: ${today}`,
        ]),
        primaryCtaUrl: applicationsUrl,
        primaryCtaText: 'Open Applications',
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
        adminsProcessed: admins.length,
        emailsSent: results.emailsSent,
        pendingApprovalsCount: pendingApprovals.length,
        errors: results.errors,
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  } catch (error: any) {
    console.error('Error in pending-approvals-reminder:', error);
    return new Response(
      JSON.stringify({
        error: error.message || 'Failed to process pending approvals reminder',
        timestamp: new Date().toISOString(),
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
});

function buildPendingApprovalsEmailHtml(data: {
  todayDate: string;
  adminName: string;
  pendingApprovals: { count: number; amount: number; items: any[] };
  applicationsUrl: string;
}): string {
  const formatCurrency = (amount: number) => {
    return `MWK ${amount.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
  };

  const formatDate = (dateString: string | null) => {
    if (!dateString) return 'N/A';
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  };

  const calculateDaysSince = (dateString: string | null) => {
    if (!dateString) return 0;
    const date = new Date(dateString);
    const today = new Date(`${data.todayDate}T00:00:00`);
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
    <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Ubuntu, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f9fafb;">
      <div style="background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
        <div style="background-color: #f59e0b; color: white; padding: 30px; text-align: center;">
          <h1 style="margin: 0; font-size: 28px; font-weight: bold;">⚠️ Pending Approvals Reminder</h1>
        </div>
        
        <div style="padding: 30px;">
          <p style="font-size: 16px; margin-bottom: 20px;">Dear ${data.adminName},</p>
          
          <p style="font-size: 16px; color: #4b5563; margin-bottom: 25px;">
            You have <strong style="color: #f59e0b; font-size: 20px;">${data.pendingApprovals.count}</strong> approved applications that need to be converted to loans.
          </p>
          
          <div style="background-color: #fffbeb; border-left: 4px solid #f59e0b; padding: 20px; border-radius: 6px; margin: 25px 0;">
            <div style="text-align: center;">
              <div style="font-size: 36px; font-weight: bold; color: #92400e; margin-bottom: 10px;">${formatCurrency(data.pendingApprovals.amount)}</div>
              <div style="font-size: 14px; color: #78350f;">Total Amount Pending</div>
            </div>
          </div>

          <h2 style="color: #1e40af; margin-top: 30px; margin-bottom: 15px; font-size: 20px; border-bottom: 2px solid #e5e7eb; padding-bottom: 10px;">Pending Applications</h2>
          <div style="overflow-x: auto;">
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

          <div style="margin-top: 35px; padding-top: 25px; border-top: 2px solid #e5e7eb; text-align: center;">
            <a href="${data.applicationsUrl}" style="display: inline-block; background-color: #f59e0b; color: white; padding: 14px 28px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 16px;">
              View Applications
            </a>
          </div>

          <p style="color: #9ca3af; font-size: 12px; margin-top: 30px; padding-top: 20px; border-top: 1px solid #e5e7eb; text-align: center;">
            This is an automated reminder from Platinum Finance.
          </p>
        </div>
      </div>
    </body>
    </html>
  `;
}
