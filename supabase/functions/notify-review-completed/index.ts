import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') || '';
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') || '';
const FROM_EMAIL = Deno.env.get('FROM_EMAIL') || 'noreply@platinumfinancelimited.com';
const FROM_NAME = Deno.env.get('FROM_NAME') || 'Platinum Finance';
const APP_BASE_URL = (Deno.env.get('APP_BASE_URL') || 'https://app.platinumfinancelimited.com').replace(/\/$/, '');
const OUTBOUND_COMMUNICATION_ENABLED =
  (Deno.env.get('OUTBOUND_COMMUNICATION_ENABLED') || 'true').toLowerCase() === 'true';

const corsHeaders = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
};

type NotifyPayload = {
  application_id?: string;
};

function formatCurrency(amount: number | null | undefined): string {
  if (typeof amount !== 'number' || Number.isNaN(amount)) return 'N/A';
  return `MWK ${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

serve(async (req) => {
  try {
    if (req.method === 'OPTIONS') {
      return new Response('ok', {
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
        },
      });
    }

    if (req.method !== 'POST') {
      return new Response(JSON.stringify({ error: 'Method not allowed' }), {
        status: 405,
        headers: corsHeaders,
      });
    }

    if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
      return new Response(JSON.stringify({ error: 'Missing Supabase environment configuration' }), {
        status: 500,
        headers: corsHeaders,
      });
    }

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing authorization header' }), {
        status: 401,
        headers: corsHeaders,
      });
    }

    const authClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: authData, error: authError } = await authClient.auth.getUser();
    if (authError || !authData.user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: corsHeaders,
      });
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: requester, error: requesterError } = await supabase
      .from('users')
      .select('id, name, role, status, deleted_at')
      .eq('id', authData.user.id)
      .is('deleted_at', null)
      .single();

    if (requesterError || !requester || requester.status !== 'active') {
      return new Response(JSON.stringify({ error: 'Forbidden' }), {
        status: 403,
        headers: corsHeaders,
      });
    }

    const allowedRoles = new Set(['admin', 'super_admin', 'credit_officer', 'head_of_credit']);
    if (!allowedRoles.has(requester.role)) {
      return new Response(JSON.stringify({ error: 'Insufficient permissions' }), {
        status: 403,
        headers: corsHeaders,
      });
    }

    const payload: NotifyPayload = await req.json().catch(() => ({}));
    const applicationId = payload.application_id?.trim();

    if (!applicationId) {
      return new Response(JSON.stringify({ error: 'application_id is required' }), {
        status: 400,
        headers: corsHeaders,
      });
    }

    const { data: application, error: applicationError } = await supabase
      .from('loan_applications')
      .select(`
        id,
        application_number,
        reviewed,
        amount,
        term,
        interest_rate,
        monthly_payment,
        total_amount,
        status,
        client:clients(first_name, last_name),
        product:loan_products(name, type),
        created_by_user:users!loan_applications_created_by_user_id_fkey(name)
      `)
      .eq('id', applicationId)
      .is('deleted_at', null)
      .single();

    if (applicationError || !application) {
      return new Response(JSON.stringify({ error: 'Application not found' }), {
        status: 404,
        headers: corsHeaders,
      });
    }

    if (!application.reviewed) {
      return new Response(JSON.stringify({ error: 'Application is not marked as reviewed' }), {
        status: 400,
        headers: corsHeaders,
      });
    }

    const { data: recipients, error: recipientsError } = await supabase
      .from('users')
      .select('name, email')
      .in('role', ['admin', 'super_admin'])
      .eq('status', 'active')
      .is('deleted_at', null);

    if (recipientsError) {
      return new Response(JSON.stringify({ error: recipientsError.message }), {
        status: 500,
        headers: corsHeaders,
      });
    }

    const validRecipients = (recipients || []).filter(
      (recipient) => typeof recipient.email === 'string' && recipient.email.trim().length > 0,
    );

    if (!validRecipients.length) {
      return new Response(JSON.stringify({ success: true, sent: 0, skipped: 'No active admin recipients found' }), {
        status: 200,
        headers: corsHeaders,
      });
    }

    if (!OUTBOUND_COMMUNICATION_ENABLED) {
      return new Response(
        JSON.stringify({
          error: 'Outbound communication is disabled by configuration',
          skipped: true,
          sent: 0,
        }),
        { status: 503, headers: corsHeaders },
      );
    }

    if (!RESEND_API_KEY) {
      return new Response(JSON.stringify({ error: 'Email service not configured' }), {
        status: 500,
        headers: corsHeaders,
      });
    }

    const actionsUrl = `${APP_BASE_URL}/actions`;
    const reviewerName = requester.name || 'Reviewer';
    const creatorName = application.created_by_user?.name || 'Unknown';
    const clientName = `${application.client?.first_name || ''} ${application.client?.last_name || ''}`.trim() || 'N/A';
    const productName = application.product?.name || application.product?.type || 'N/A';
    const subject = `Application Reviewed - ${application.application_number}`;
    const message = [
      `Loan application ${application.application_number} has been marked as reviewed by ${reviewerName}.`,
      `Created by: ${creatorName}`,
      '',
      'Loan summary:',
      `- Client: ${clientName}`,
      `- Product: ${productName}`,
      `- Amount: ${formatCurrency(application.amount)}`,
      `- Term: ${application.term ?? 'N/A'} months`,
      `- Interest Rate: ${application.interest_rate ?? 'N/A'}%`,
      `- Monthly Payment: ${formatCurrency(application.monthly_payment)}`,
      `- Total Repayable: ${formatCurrency(application.total_amount)}`,
      `- Status: ${application.status || 'N/A'}`,
      '',
      `Open Actions: ${actionsUrl}`,
    ].join('\n');

    let sent = 0;
    const failed: Array<{ email: string; error: string }> = [];

    for (const recipient of validRecipients) {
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
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
              <h2 style="color: #1e40af;">Platinum Finance</h2>
              <p>Dear ${recipient.name || 'Administrator'},</p>
              <div style="background-color: #f3f4f6; padding: 20px; border-radius: 8px; margin: 20px 0; white-space: pre-line;">
                ${message}
              </div>
              <p style="margin-top: 16px;">
                <a href="${actionsUrl}" style="display:inline-block;padding:10px 14px;background:#1e40af;color:#fff;text-decoration:none;border-radius:6px;">Open Actions</a>
              </p>
            </div>
          `,
        }),
      });

      if (!emailResponse.ok) {
        const errorJson = await emailResponse.json().catch(() => ({}));
        failed.push({
          email: recipient.email,
          error: typeof errorJson?.message === 'string' ? errorJson.message : 'Failed to send email',
        });
        continue;
      }

      sent += 1;
    }

    return new Response(JSON.stringify({ success: failed.length === 0, sent, failed }), {
      status: failed.length > 0 ? 207 : 200,
      headers: corsHeaders,
    });
  } catch (error) {
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unexpected error' }),
      { status: 500, headers: corsHeaders },
    );
  }
});
