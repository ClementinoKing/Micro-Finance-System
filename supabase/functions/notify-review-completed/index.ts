import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { APP_MAIN_DOMAIN } from '../_shared/appDomain.ts';
import { renderBodyFromLines, renderPlatinumEmailTemplate } from '../_shared/emailTemplate.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') || '';
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') || '';
const FROM_EMAIL = Deno.env.get('FROM_EMAIL') || 'noreply@platinumfinancelimited.com';
const FROM_NAME = Deno.env.get('FROM_NAME') || 'Platinum Finance';
const APP_BASE_URL = APP_MAIN_DOMAIN;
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

function normalizeText(value: string | null | undefined): string {
  return String(value || '').trim();
}

function resolveBorrowerDisplayName(application: any, hasGroupMembers: boolean): string {
  const groupName = normalizeText(application?.group_name);
  if (groupName) return groupName;

  const isGroup =
    application?.product?.requires_group === true ||
    String(application?.product?.type || '').toLowerCase() === 'group' ||
    hasGroupMembers;
  if (isGroup) return 'Unnamed Group';

  const firstName = normalizeText(application?.client?.first_name);
  const lastName = normalizeText(application?.client?.last_name);
  const clientName = `${firstName} ${lastName}`.trim();
  return clientName || 'N/A';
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
        group_name,
        client:clients(first_name, last_name),
        product:loan_products(name, type, requires_group),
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
    const { data: groupMembers, error: groupMembersError } = await supabase
      .from('group_members')
      .select('id')
      .eq('application_id', applicationId)
      .limit(1);

    if (groupMembersError) {
      console.warn('Failed to resolve group members for reviewed application email:', groupMembersError.message);
    }

    const hasGroupMembers = Boolean(groupMembers && groupMembers.length > 0);
    const reviewerName = requester.name || 'Reviewer';
    const creatorName = application.created_by_user?.name || 'Unknown';
    const borrowerName = resolveBorrowerDisplayName(application, hasGroupMembers);
    const productName = application.product?.name || application.product?.type || 'N/A';
    const subject = `Application Reviewed - ${application.application_number}`;

    let sent = 0;
    const failed: Array<{ email: string; error: string }> = [];

    for (const recipient of validRecipients) {
      const emailHtml = renderPlatinumEmailTemplate({
        subject,
        title: 'Application Reviewed',
        bodyHtml: renderBodyFromLines([
          `Dear ${recipient.name || 'Administrator'},`,
          `Loan application ${application.application_number} has been marked as reviewed by ${reviewerName}.`,
          `Created by: ${creatorName}`,
          'Loan summary:',
          `Client/Group: ${borrowerName}`,
          `Product: ${productName}`,
          `Amount: ${formatCurrency(application.amount)}`,
          `Term: ${application.term ?? 'N/A'} months`,
          `Interest Rate: ${application.interest_rate ?? 'N/A'}%`,
          `Monthly Payment: ${formatCurrency(application.monthly_payment)}`,
          `Total Repayable: ${formatCurrency(application.total_amount)}`,
          `Status: ${application.status || 'N/A'}`,
        ]),
        primaryCtaUrl: actionsUrl,
        primaryCtaText: 'Open Actions',
      });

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
