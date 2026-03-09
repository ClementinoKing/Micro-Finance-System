// Supabase Edge Function to send critical overdue loans alert to admins
// This function should be called daily via pg_cron at 2:00 PM UTC
// 
// To deploy:
// supabase functions deploy critical-overdue-alert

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
    const sixtyDaysAgo = addDaysIso(today, -60);

    console.log(`Processing critical overdue loans alert for ${today}`);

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

    // Fetch critical overdue loans (30+ days)
    const { data: overdue30Plus, error: overdue30Error } = await supabaseClient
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
          total_outstanding,
          days_overdue,
          client:clients(first_name, last_name, email, main_phone),
          product:loan_products(name, type)
        )
      `)
      .eq('status', 'overdue')
      .lte('due_date', thirtyDaysAgo)
      .is('loan.deleted_at', null)
      .in('loan.status', ['active', 'grace_period', 'penalized', 'defaulted'])
      .order('due_date', { ascending: true });

    // Fetch very critical overdue loans (60+ days)
    const { data: overdue60Plus, error: overdue60Error } = await supabaseClient
      .from('repayment_schedules')
      .select(`
        id,
        loan_id,
        due_date,
        total_amount,
        loan:loans(
          id,
          loan_number,
          principal_amount,
          total_outstanding,
          days_overdue,
          client:clients(first_name, last_name, email, main_phone),
          product:loan_products(name, type)
        )
      `)
      .eq('status', 'overdue')
      .lte('due_date', sixtyDaysAgo)
      .is('loan.deleted_at', null)
      .in('loan.status', ['active', 'grace_period', 'penalized', 'defaulted'])
      .order('due_date', { ascending: true });

    if ((overdue30Plus || []).length === 0) {
      console.log('No critical overdue loans found');
      return new Response(
        JSON.stringify({
          success: true,
          message: 'No critical overdue loans',
          emailsSent: 0,
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    const total30PlusAmount = (overdue30Plus || []).reduce(
      (sum: number, schedule: any) => sum + (schedule.total_amount || 0),
      0
    );
    const total60PlusAmount = (overdue60Plus || []).reduce(
      (sum: number, schedule: any) => sum + (schedule.total_amount || 0),
      0
    );

    const results = {
      emailsSent: 0,
      errors: [] as string[],
    };

    // Send email to each admin
    for (const admin of admins) {
      const subject = `Critical Overdue Alert - ${(overdue30Plus || []).length} Loans Overdue 30+ Days`;
      const collectionsUrl = `${BASE_URL}/collections`;
      const emailHtml = renderPlatinumEmailTemplate({
        subject,
        title: 'Critical Overdue Alert',
        bodyHtml: renderBodyFromLines([
          `Dear ${admin.name || 'Admin'},`,
          `Critical action required as of ${today}.`,
          `Loans overdue 30+ days: ${(overdue30Plus || []).length} (MWK ${total30PlusAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`,
          `Loans overdue 60+ days: ${(overdue60Plus || []).length} (MWK ${total60PlusAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`,
        ]),
        primaryCtaUrl: collectionsUrl,
        primaryCtaText: 'Open Collections',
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
        date: today,
        adminsProcessed: admins.length,
        emailsSent: results.emailsSent,
        overdue30Plus: (overdue30Plus || []).length,
        overdue60Plus: (overdue60Plus || []).length,
        errors: results.errors,
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  } catch (error: any) {
    console.error('Error in critical-overdue-alert:', error);
    return new Response(
      JSON.stringify({
        error: error.message || 'Failed to process critical overdue alert',
        timestamp: new Date().toISOString(),
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
});

function buildCriticalOverdueEmailHtml(data: {
  todayDate: string;
  adminName: string;
  overdue30Plus: { count: number; amount: number; items: any[] };
  overdue60Plus: { count: number; amount: number; items: any[] };
  collectionsUrl: string;
}): string {
  const formatCurrency = (amount: number) => {
    return `MWK ${amount.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  };

  const calculateDaysOverdue = (dueDate: string) => {
    const due = new Date(dueDate);
    const today = new Date(`${data.todayDate}T00:00:00`);
    today.setHours(0, 0, 0, 0);
    due.setHours(0, 0, 0, 0);
    return Math.floor((today.getTime() - due.getTime()) / (1000 * 60 * 60 * 24));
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
        <div style="background: linear-gradient(135deg, #dc2626 0%, #ef4444 100%); color: white; padding: 30px; text-align: center;">
          <h1 style="margin: 0; font-size: 28px; font-weight: bold;">🚨 Critical Overdue Alert</h1>
          <p style="margin: 10px 0 0 0; opacity: 0.9; font-size: 14px;">Immediate Attention Required</p>
        </div>
        
        <div style="padding: 30px;">
          <p style="font-size: 16px; margin-bottom: 20px;">Dear ${data.adminName},</p>
          
          <p style="font-size: 16px; color: #4b5563; margin-bottom: 25px;">
            <strong style="color: #dc2626;">Critical Action Required:</strong> You have loans that are significantly overdue and require immediate attention.
          </p>
          
          <!-- Critical Metrics -->
          <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 15px; margin: 25px 0;">
            <div style="background-color: #fee2e2; border-left: 4px solid #dc2626; padding: 20px; border-radius: 6px;">
              <div style="font-size: 32px; font-weight: bold; color: #991b1b; margin-bottom: 5px;">${data.overdue30Plus.count}</div>
              <div style="font-size: 14px; color: #7f1d1d; font-weight: 600; margin-bottom: 8px;">Overdue 30+ Days</div>
              <div style="font-size: 18px; color: #991b1b; font-weight: 600;">${formatCurrency(data.overdue30Plus.amount)}</div>
            </div>
            <div style="background-color: #fecaca; border-left: 4px solid #b91c1c; padding: 20px; border-radius: 6px;">
              <div style="font-size: 32px; font-weight: bold; color: #7f1d1d; margin-bottom: 5px;">${data.overdue60Plus.count}</div>
              <div style="font-size: 14px; color: #7f1d1d; font-weight: 600; margin-bottom: 8px;">Overdue 60+ Days</div>
              <div style="font-size: 18px; color: #7f1d1d; font-weight: 600;">${formatCurrency(data.overdue60Plus.amount)}</div>
            </div>
          </div>

          ${data.overdue60Plus.count > 0 ? `
            <h2 style="color: #b91c1c; margin-top: 35px; margin-bottom: 15px; font-size: 20px; border-bottom: 2px solid #fee2e2; padding-bottom: 10px;">🚨 Very Critical: Overdue 60+ Days</h2>
            <div style="background-color: #fef2f2; border: 2px solid #dc2626; border-radius: 8px; padding: 20px; margin-bottom: 25px;">
              <p style="color: #991b1b; font-weight: 600; margin-bottom: 15px;">These loans require IMMEDIATE collection action:</p>
              <div style="overflow-x: auto;">
                <table style="width: 100%; border-collapse: collapse;">
                  <thead>
                    <tr style="background-color: #fee2e2; border-bottom: 2px solid #dc2626;">
                      <th style="padding: 10px; text-align: left; font-size: 11px; font-weight: 600; color: #991b1b; text-transform: uppercase;">Loan #</th>
                      <th style="padding: 10px; text-align: left; font-size: 11px; font-weight: 600; color: #991b1b; text-transform: uppercase;">Client</th>
                      <th style="padding: 10px; text-align: right; font-size: 11px; font-weight: 600; color: #991b1b; text-transform: uppercase;">Amount</th>
                      <th style="padding: 10px; text-align: center; font-size: 11px; font-weight: 600; color: #991b1b; text-transform: uppercase;">Days Overdue</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${data.overdue60Plus.items.map((schedule: any, index: number) => {
                      const daysOverdue = calculateDaysOverdue(schedule.due_date);
                      const clientName = schedule.loan?.client ? `${schedule.loan.client.first_name} ${schedule.loan.client.last_name}` : 'N/A';
                      return `
                        <tr style="border-bottom: 1px solid #fecaca;">
                          <td style="padding: 10px; font-size: 13px; font-weight: 600; color: #991b1b;">${schedule.loan?.loan_number || 'N/A'}</td>
                          <td style="padding: 10px; font-size: 13px;">${clientName}</td>
                          <td style="padding: 10px; text-align: right; font-size: 13px; font-weight: 600; color: #991b1b;">${formatCurrency(schedule.total_amount || 0)}</td>
                          <td style="padding: 10px; text-align: center;">
                            <span style="background-color: #991b1b; color: white; padding: 4px 8px; border-radius: 4px; font-size: 11px; font-weight: 600;">
                              ${daysOverdue} days
                            </span>
                          </td>
                        </tr>
                      `;
                    }).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          ` : ''}

          ${data.overdue30Plus.count > 0 ? `
            <h2 style="color: #dc2626; margin-top: 35px; margin-bottom: 15px; font-size: 20px; border-bottom: 2px solid #e5e7eb; padding-bottom: 10px;">⚠️ Critical: Overdue 30+ Days</h2>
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
                  ${data.overdue30Plus.items.map((schedule: any, index: number) => {
                    const daysOverdue = calculateDaysOverdue(schedule.due_date);
                    const clientName = schedule.loan?.client ? `${schedule.loan.client.first_name} ${schedule.loan.client.last_name}` : 'N/A';
                    const isVeryCritical = daysOverdue >= 60;
                    return `
                      <tr style="border-bottom: 1px solid #e5e7eb; ${index % 2 === 0 ? 'background-color: #ffffff;' : 'background-color: #f9fafb;'}">
                        <td style="padding: 12px; font-size: 14px; font-weight: 600; color: #1e40af;">${schedule.loan?.loan_number || 'N/A'}</td>
                        <td style="padding: 12px; font-size: 14px;">${clientName}</td>
                        <td style="padding: 12px; text-align: right; font-size: 14px; font-weight: 600; color: #dc2626;">${formatCurrency(schedule.total_amount || 0)}</td>
                        <td style="padding: 12px; font-size: 14px; color: #6b7280;">${formatDate(schedule.due_date)}</td>
                        <td style="padding: 12px; text-align: center;">
                          <span style="background-color: ${isVeryCritical ? '#991b1b' : '#dc2626'}; color: white; padding: 6px 12px; border-radius: 6px; font-size: 12px; font-weight: 600;">
                            ${daysOverdue} days
                          </span>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
              ${data.overdue30Plus.count > data.overdue30Plus.items.length ? `
                <p style="color: #6b7280; font-size: 14px; margin-top: 10px; text-align: center;">
                  Showing ${data.overdue30Plus.items.length} of ${data.overdue30Plus.count} critical overdue loans
                </p>
              ` : ''}
            </div>
          ` : ''}

          <div style="background-color: #fef2f2; border-left: 4px solid #dc2626; padding: 20px; border-radius: 6px; margin: 25px 0;">
            <p style="color: #991b1b; font-weight: 600; margin: 0;">
              ⚠️ Immediate action required: Please review these accounts and initiate collection procedures.
            </p>
          </div>

          <div style="margin-top: 35px; padding-top: 25px; border-top: 2px solid #e5e7eb; text-align: center;">
            <a href="${data.collectionsUrl}" style="display: inline-block; background-color: #dc2626; color: white; padding: 14px 28px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 16px;">
              View Collections Dashboard
            </a>
          </div>

          <p style="color: #9ca3af; font-size: 12px; margin-top: 30px; padding-top: 20px; border-top: 1px solid #e5e7eb; text-align: center;">
            This is an automated critical alert from Platinum Finance.<br>
            Generated on ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })}.
          </p>
        </div>
      </div>
    </body>
    </html>
  `;
}
