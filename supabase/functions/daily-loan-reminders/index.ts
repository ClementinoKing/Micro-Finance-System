// Supabase Edge Function to send daily loan reminders to loan officers
// This function should be called daily via pg_cron
// 
// To deploy:
// supabase functions deploy daily-loan-reminders
//
// To test manually:
// curl -X POST https://[PROJECT_REF].supabase.co/functions/v1/daily-loan-reminders \
//   -H "Authorization: Bearer [ANON_KEY]" \
//   -H "Content-Type: application/json"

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
    console.log(`Processing daily loan reminders for ${today}`);

    // Fetch all active credit officers
    const { data: loanOfficers, error: officersError } = await supabaseClient
      .from('users')
      .select('id, name, email, credit_officer_loan_type')
      .eq('role', 'credit_officer')
      .eq('status', 'active')
      .is('deleted_at', null);

    if (officersError) {
      throw new Error(`Failed to fetch loan officers: ${officersError.message}`);
    }

    if (!loanOfficers || loanOfficers.length === 0) {
      console.log('No active loan officers found');
      return new Response(
        JSON.stringify({
          success: true,
          message: 'No active loan officers found',
          emailsSent: 0,
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    console.log(`Found ${loanOfficers.length} active loan officers`);

    // Fetch loans with payments due today or overdue
    const { data: dueLoans, error: loansError } = await supabaseClient
      .from('repayment_schedules')
      .select(`
        id,
        loan_id,
        due_date,
        total_amount,
        status,
        payment_number,
        loan:loans(
          id,
          loan_number,
          client_id,
          product_id,
          status,
          client:clients(
            id,
            first_name,
            last_name,
            email,
            main_phone
          ),
          product:loan_products(
            id,
            type
          )
        )
      `)
      .in('status', ['pending', 'overdue'])
      .lte('due_date', today)
      .is('loan.deleted_at', null)
      .eq('loan.status', 'active');

    if (loansError) {
      throw new Error(`Failed to fetch due loans: ${loansError.message}`);
    }

    if (!dueLoans || dueLoans.length === 0) {
      console.log('No loans due today or overdue');
      return new Response(
        JSON.stringify({
          success: true,
          message: 'No loans due today or overdue',
          emailsSent: 0,
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    console.log(`Found ${dueLoans.length} loans due today or overdue`);

    const results = {
      emailsSent: 0,
      errors: [] as string[],
    };

    // Group loans by loan officer (based on loan product type)
    for (const officer of loanOfficers) {
      if (!officer.credit_officer_loan_type) {
        console.log(`Skipping officer ${officer.name} - no loan type assigned`);
        continue;
      }

      // Filter loans for this officer's loan type
      const officerLoans = (dueLoans || []).filter(
        (schedule: any) => schedule.loan?.product?.type === officer.credit_officer_loan_type
      );

      if (officerLoans.length === 0) {
        console.log(`No loans for officer ${officer.name} (type: ${officer.credit_officer_loan_type})`);
        continue;
      }

      console.log(`Processing ${officerLoans.length} loans for officer ${officer.name}`);

      // Calculate summary statistics
      const todayDue = officerLoans.filter(
        (s: any) => s.due_date === today && s.status === 'pending'
      );
      const overdue = officerLoans.filter((s: any) => s.status === 'overdue');
      const totalAmount = officerLoans.reduce(
        (sum: number, s: any) => sum + (s.total_amount || 0),
        0
      );

      // Build email content
      const subject = `Daily Loan Reminder - ${todayDue.length} Due Today, ${overdue.length} Overdue`;
      const collectionsUrl = `${BASE_URL}/collections`;
      const emailHtml = renderPlatinumEmailTemplate({
        subject,
        title: 'Daily Loan Reminder',
        bodyHtml: renderBodyFromLines([
          `Dear ${officer.name || 'Credit Officer'},`,
          `Business date: ${today}`,
          `Payments due today: ${todayDue.length}`,
          `Overdue payments: ${overdue.length}`,
          `Total value: MWK ${totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
          `Loans in this reminder: ${officerLoans.length}`,
        ]),
        primaryCtaUrl: collectionsUrl,
        primaryCtaText: 'Open Collections',
      });

      // Send email via Resend
      if (!RESEND_API_KEY) {
        results.errors.push(`RESEND_API_KEY not configured - email not sent to ${officer.email}`);
        console.warn(`RESEND_API_KEY not configured - email not sent to ${officer.email}`);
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
            to: [officer.email],
            subject,
            html: emailHtml,
          }),
        });

        if (!emailResponse.ok) {
          const errorData = await emailResponse.json();
          const errorMsg = `Failed to send email to ${officer.email}: ${errorData.message || 'Unknown error'}`;
          results.errors.push(errorMsg);
          console.error(errorMsg);
        } else {
          results.emailsSent++;
          console.log(`Email sent successfully to ${officer.email}`);
        }
      } catch (emailErr: any) {
        const errorMsg = `Error sending email to ${officer.email}: ${emailErr.message}`;
        results.errors.push(errorMsg);
        console.error(errorMsg);
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        timestamp: new Date().toISOString(),
        date: today,
        officersProcessed: loanOfficers.length,
        totalLoans: dueLoans.length,
        emailsSent: results.emailsSent,
        errors: results.errors,
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  } catch (error: any) {
    console.error('Error in daily-loan-reminders:', error);
    return new Response(
      JSON.stringify({
        error: error.message || 'Failed to process reminders',
        timestamp: new Date().toISOString(),
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
});

function buildReminderEmailHtml(data: {
  officerName: string;
  todayDueCount: number;
  overdueCount: number;
  totalAmount: number;
  loans: any[];
  totalLoans: number;
  dashboardUrl: string;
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
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    due.setHours(0, 0, 0, 0);
    return Math.max(0, Math.floor((today.getTime() - due.getTime()) / (1000 * 60 * 60 * 24)));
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
        <div style="background-color: #1e40af; color: white; padding: 30px; text-align: center;">
          <h1 style="margin: 0; font-size: 28px; font-weight: bold;">Daily Loan Reminder</h1>
          <p style="margin: 10px 0 0 0; opacity: 0.9; font-size: 14px;">${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</p>
        </div>
        
        <div style="padding: 30px;">
          <p style="font-size: 16px; margin-bottom: 20px;">Dear ${data.officerName},</p>
          
          <p style="font-size: 16px; color: #4b5563; margin-bottom: 25px;">Here's your daily summary of loans requiring attention:</p>
          
          <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 25px; border-radius: 8px; margin: 25px 0; color: white;">
            <div style="display: flex; justify-content: space-around; flex-wrap: wrap; gap: 20px;">
              <div style="text-align: center;">
                <div style="font-size: 42px; font-weight: bold; margin-bottom: 5px;">${data.todayDueCount}</div>
                <div style="font-size: 14px; opacity: 0.9;">Due Today</div>
              </div>
              <div style="text-align: center;">
                <div style="font-size: 42px; font-weight: bold; margin-bottom: 5px; color: #fef2f2;">${data.overdueCount}</div>
                <div style="font-size: 14px; opacity: 0.9;">Overdue</div>
              </div>
              <div style="text-align: center;">
                <div style="font-size: 28px; font-weight: bold; margin-bottom: 5px;">${formatCurrency(data.totalAmount)}</div>
                <div style="font-size: 14px; opacity: 0.9;">Total Amount</div>
              </div>
            </div>
          </div>

          ${data.loans.length > 0 ? `
            <h2 style="color: #1e40af; margin-top: 35px; margin-bottom: 20px; font-size: 20px; border-bottom: 2px solid #e5e7eb; padding-bottom: 10px;">Loan Details</h2>
            <div style="overflow-x: auto;">
              <table style="width: 100%; border-collapse: collapse; margin-bottom: 25px; background-color: #ffffff;">
                <thead>
                  <tr style="background-color: #f9fafb; border-bottom: 2px solid #e5e7eb;">
                    <th style="padding: 12px; text-align: left; font-size: 12px; font-weight: 600; color: #6b7280; text-transform: uppercase;">Loan #</th>
                    <th style="padding: 12px; text-align: left; font-size: 12px; font-weight: 600; color: #6b7280; text-transform: uppercase;">Client</th>
                    <th style="padding: 12px; text-align: right; font-size: 12px; font-weight: 600; color: #6b7280; text-transform: uppercase;">Amount</th>
                    <th style="padding: 12px; text-align: left; font-size: 12px; font-weight: 600; color: #6b7280; text-transform: uppercase;">Due Date</th>
                    <th style="padding: 12px; text-align: center; font-size: 12px; font-weight: 600; color: #6b7280; text-transform: uppercase;">Status</th>
                  </tr>
                </thead>
                <tbody>
                  ${data.loans.map((schedule: any, index: number) => {
                    const daysOverdue = calculateDaysOverdue(schedule.due_date);
                    const clientName = schedule.loan?.client 
                      ? `${schedule.loan.client.first_name} ${schedule.loan.client.last_name}`
                      : 'N/A';
                    const statusColor = schedule.status === 'overdue' ? '#dc2626' : '#f59e0b';
                    const statusBg = schedule.status === 'overdue' ? '#fef2f2' : '#fffbeb';
                    const statusText = schedule.status === 'overdue' 
                      ? `Overdue (${daysOverdue}d)`
                      : 'Due Today';
                    
                    return `
                      <tr style="border-bottom: 1px solid #e5e7eb; ${index % 2 === 0 ? 'background-color: #ffffff;' : 'background-color: #f9fafb;'}">
                        <td style="padding: 12px; font-size: 14px; font-weight: 600; color: #1e40af;">${schedule.loan?.loan_number || 'N/A'}</td>
                        <td style="padding: 12px; font-size: 14px;">${clientName}</td>
                        <td style="padding: 12px; text-align: right; font-size: 14px; font-weight: 600; color: #059669;">${formatCurrency(schedule.total_amount)}</td>
                        <td style="padding: 12px; font-size: 14px; color: #6b7280;">${formatDate(schedule.due_date)}</td>
                        <td style="padding: 12px; text-align: center;">
                          <span style="background-color: ${statusBg}; color: ${statusColor}; padding: 6px 12px; border-radius: 6px; font-size: 12px; font-weight: 600; display: inline-block;">
                            ${statusText}
                          </span>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
            
            ${data.totalLoans > data.loans.length ? `
              <p style="color: #6b7280; font-size: 14px; margin-top: 15px; padding: 12px; background-color: #f3f4f6; border-radius: 6px;">
                <strong>Note:</strong> Showing ${data.loans.length} of ${data.totalLoans} loans. View all loans in your dashboard.
              </p>
            ` : ''}
          ` : `
            <p style="color: #6b7280; font-size: 14px; padding: 20px; background-color: #f3f4f6; border-radius: 6px; text-align: center;">
              No loan details available at this time.
            </p>
          `}

          <div style="margin-top: 35px; padding-top: 25px; border-top: 2px solid #e5e7eb; text-align: center;">
            <a href="${data.dashboardUrl}" style="display: inline-block; background-color: #1e40af; color: white; padding: 14px 28px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 16px; transition: background-color 0.2s;">
              View Collections Dashboard
            </a>
          </div>

          <p style="color: #9ca3af; font-size: 12px; margin-top: 30px; padding-top: 20px; border-top: 1px solid #e5e7eb; text-align: center;">
            This is an automated daily reminder from Platinum Finance.<br>
            Generated on ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })}.
          </p>
        </div>
      </div>
    </body>
    </html>
  `;
}
