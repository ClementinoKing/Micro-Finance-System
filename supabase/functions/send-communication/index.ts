// Supabase Edge Function to send emails, SMS, and WhatsApp messages
// This function should be deployed to your Supabase project
// 
// To deploy:
// 1. Install Supabase CLI: npm install -g supabase
// 2. Login: supabase login
// 3. Link project: supabase link --project-ref your-project-ref
// 4. Deploy: supabase functions deploy send-communication

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') || '';
const TWILIO_ACCOUNT_SID = Deno.env.get('TWILIO_ACCOUNT_SID') || '';
const TWILIO_AUTH_TOKEN = Deno.env.get('TWILIO_AUTH_TOKEN') || '';
const TWILIO_PHONE_NUMBER = Deno.env.get('TWILIO_PHONE_NUMBER') || '';
const WHATSAPP_ACCESS_TOKEN = Deno.env.get('WHATSAPP_ACCESS_TOKEN') || '';
const WHATSAPP_PHONE_NUMBER_ID = Deno.env.get('WHATSAPP_PHONE_NUMBER_ID') || '';
const WHATSAPP_API_VERSION = Deno.env.get('WHATSAPP_API_VERSION') || 'v24.0';
const WHATSAPP_DEFAULT_LANGUAGE_CODE = Deno.env.get('WHATSAPP_DEFAULT_LANGUAGE_CODE') || 'en';
const FROM_EMAIL = Deno.env.get('FROM_EMAIL') || 'noreply@platinumfinancelimited.com';
const FROM_NAME = Deno.env.get('FROM_NAME') || 'Platinum Finance';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') || '';
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const OUTBOUND_COMMUNICATION_ENABLED =
  (Deno.env.get('OUTBOUND_COMMUNICATION_ENABLED') || 'true').toLowerCase() === 'true';

interface CommunicationRequest {
  communication_id?: string;
  communication_type: 'email' | 'sms' | 'whatsapp';
  recipient_email?: string;
  recipient_phone?: string;
  recipient_name: string;
  subject?: string;
  message: string;
  html?: string; // Pre-rendered HTML from React Email
  loan_id?: string;
  whatsapp_template_name?: string;
  whatsapp_language_code?: string;
  whatsapp_template_body_params?: string[];
  whatsapp_template_button_url?: string;
}

const corsHeaders = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
};

function sanitizePhoneNumber(phone: string): string {
  return phone.replace(/[^\d]/g, '');
}

function normalizeWhatsAppRecipient(phone: string): string {
  const digits = sanitizePhoneNumber(phone);

  // Malawi local format support:
  // 0998385884 -> 265998385884
  // 998385884  -> 265998385884
  if (digits.startsWith('0') && digits.length === 10) {
    return `265${digits.slice(1)}`;
  }
  if (digits.length === 9) {
    return `265${digits}`;
  }
  if (digits.startsWith('00')) {
    return digits.slice(2);
  }

  return digits;
}

function normalizeTemplateButtonParam(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';

  // For dynamic URL buttons, Meta expects the variable segment (e.g., token), not the full URL.
  // Support both legacy full URL input and direct token input.
  if (!trimmed.includes('://')) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    const token = parsed.searchParams.get('token')?.trim();
    return token || trimmed;
  } catch {
    return trimmed;
  }
}

function normalizeGraphApiVersion(version: string): string {
  const cleaned = String(version || '').trim().replace(/^\/+|\/+$/g, '');
  if (!cleaned) return 'v24.0';
  return cleaned.startsWith('v') ? cleaned : `v${cleaned}`;
}

serve(async (req) => {
  try {
    // Handle CORS
    if (req.method === 'OPTIONS') {
      return new Response('ok', {
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'POST',
          'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
        },
      });
    }

    if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
      return new Response(
        JSON.stringify({ error: 'Missing Supabase environment configuration' }),
        { status: 500, headers: corsHeaders }
      );
    }

    // Verify the request is authenticated
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Missing authorization header' }),
        { status: 401, headers: corsHeaders }
      );
    }

    const authClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: authData, error: authError } = await authClient.auth.getUser();
    if (authError || !authData.user) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: corsHeaders }
      );
    }

    const supabaseClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const { data: requester, error: requesterError } = await supabaseClient
      .from('users')
      .select('id, role, status, deleted_at')
      .eq('id', authData.user.id)
      .is('deleted_at', null)
      .single();

    if (requesterError || !requester || requester.status !== 'active') {
      return new Response(
        JSON.stringify({ error: 'Forbidden' }),
        { status: 403, headers: corsHeaders }
      );
    }

    const allowedRoles = new Set(['admin', 'super_admin', 'credit_officer', 'head_of_credit']);
    if (!allowedRoles.has(requester.role)) {
      return new Response(
        JSON.stringify({ error: 'Insufficient permissions' }),
        { status: 403, headers: corsHeaders }
      );
    }

    const requestBody = await req.json();
    // Handle both { data: {...} } and direct {...} formats
    const communication: CommunicationRequest = requestBody.data || requestBody;
    const sentAt = new Date().toISOString();

    if (!OUTBOUND_COMMUNICATION_ENABLED) {
      return new Response(
        JSON.stringify({
          error: 'Outbound communication is disabled by configuration',
          skipped: true,
          message: 'Set OUTBOUND_COMMUNICATION_ENABLED=true to resume sending.',
        }),
        { status: 503, headers: corsHeaders }
      );
    }

    if (communication.communication_type === 'email') {
      if (!communication.recipient_email) {
        return new Response(
          JSON.stringify({ error: 'Recipient email is required for email communications' }),
          { status: 400, headers: corsHeaders }
        );
      }

      // Send email using Resend API (or your preferred email service)
      if (!RESEND_API_KEY) {
        console.warn('RESEND_API_KEY not configured. Email sending is disabled.');
        return new Response(
          JSON.stringify({ 
            error: 'Email service not configured',
            message: 'Email record saved but not sent. Please configure RESEND_API_KEY in Supabase Edge Function secrets.'
          }),
          { status: 500, headers: corsHeaders }
        );
      }

      // Use pre-rendered HTML from React Email if provided, otherwise use fallback template
      const emailHtml = communication.html || `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #1e40af;">Platinum Finance</h2>
          <p>Dear ${communication.recipient_name},</p>
          <div style="background-color: #f3f4f6; padding: 20px; border-radius: 8px; margin: 20px 0;">
            ${communication.message.replace(/\n/g, '<br>')}
          </div>
          ${communication.loan_id ? `<p><strong>Loan ID:</strong> ${communication.loan_id}</p>` : ''}
          <p style="color: #6b7280; font-size: 12px; margin-top: 30px;">
            This is an automated message from Platinum Finance. Please do not reply to this email.
          </p>
        </div>
      `;

      const emailResponse = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: `${FROM_NAME} <${FROM_EMAIL}>`,
          to: [communication.recipient_email],
          subject: communication.subject || 'Message from Platinum Finance',
          html: emailHtml,
        }),
      });

      if (!emailResponse.ok) {
        const errorData = await emailResponse.json();
        throw new Error(`Failed to send email: ${errorData.message || 'Unknown error'}`);
      }

      // Update the communication record to mark as sent (if communication_id is provided)
      if (communication.communication_id) {
        await supabaseClient
          .from('client_communications')
          .update({ sent_at: sentAt })
          .eq('id', communication.communication_id);
      }

      return new Response(
        JSON.stringify({ success: true, message: 'Email sent successfully' }),
        { status: 200, headers: corsHeaders }
      );
    } else if (communication.communication_type === 'sms') {
      if (!communication.recipient_phone) {
        return new Response(
          JSON.stringify({ error: 'Recipient phone is required for SMS communications' }),
          { status: 400, headers: corsHeaders }
        );
      }

      // Send SMS using Twilio API (or your preferred SMS service)
      if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN) {
        console.warn('Twilio credentials not configured. SMS sending is disabled.');
        return new Response(
          JSON.stringify({ 
            error: 'SMS service not configured',
            message: 'SMS record saved but not sent. Please configure Twilio credentials in Supabase Edge Function secrets.'
          }),
          { status: 500, headers: corsHeaders }
        );
      }

      const smsMessage = communication.subject 
        ? `${communication.subject}\n\n${communication.message}`
        : communication.message;

      const twilioResponse = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`,
        {
          method: 'POST',
          headers: {
            'Authorization': `Basic ${btoa(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`)}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({
            From: TWILIO_PHONE_NUMBER,
            To: communication.recipient_phone,
            Body: smsMessage,
          }),
        }
      );

      if (!twilioResponse.ok) {
        const errorData = await twilioResponse.text();
        throw new Error(`Failed to send SMS: ${errorData}`);
      }

      // Update the communication record to mark as sent (if communication_id is provided)
      if (communication.communication_id) {
        await supabaseClient
          .from('client_communications')
          .update({ sent_at: sentAt })
          .eq('id', communication.communication_id);
      }

      return new Response(
        JSON.stringify({ success: true, message: 'SMS sent successfully' }),
        { status: 200, headers: corsHeaders }
      );
    } else if (communication.communication_type === 'whatsapp') {
      if (!communication.recipient_phone) {
        return new Response(
          JSON.stringify({ error: 'Recipient phone is required for WhatsApp communications' }),
          { status: 400, headers: corsHeaders }
        );
      }

      if (!WHATSAPP_ACCESS_TOKEN || !WHATSAPP_PHONE_NUMBER_ID) {
        console.warn('WhatsApp credentials not configured. WhatsApp sending is disabled.');
        return new Response(
          JSON.stringify({
            error: 'WhatsApp service not configured',
            message: 'Communication record saved but not sent. Please configure WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID in Supabase Edge Function secrets.',
          }),
          { status: 500, headers: corsHeaders }
        );
      }

      const toPhone = normalizeWhatsAppRecipient(communication.recipient_phone);
      const templateName = communication.whatsapp_template_name || '';
      const templateBodyParams = Array.isArray(communication.whatsapp_template_body_params)
        ? communication.whatsapp_template_body_params.map((value) => {
            const normalized = typeof value === 'string' ? value.trim() : String(value ?? '').trim();
            return normalized.length > 0 ? normalized : 'N/A';
          })
        : [];
      const buttonUrl = typeof communication.whatsapp_template_button_url === 'string'
        ? communication.whatsapp_template_button_url.trim()
        : '';
      const buttonParam = buttonUrl ? normalizeTemplateButtonParam(buttonUrl) : '';

      let whatsappPayload: Record<string, unknown>;
      if (templateName === 'payment_reminder') {
        // Keep payment reminder payload strict and aligned with Meta template parameters.
        whatsappPayload = {
          messaging_product: 'whatsapp',
          to: toPhone,
          type: 'template',
          template: {
            name: 'payment_reminder',
            language: { code: communication.whatsapp_language_code || 'en' },
            components: [
              {
                type: 'body',
                parameters: [
                  {
                    type: 'text',
                    parameter_name: 'client_name',
                    text: templateBodyParams[0] || communication.recipient_name || 'Client',
                  },
                  {
                    type: 'text',
                    parameter_name: 'amount_due',
                    text: templateBodyParams[1] || 'MWK 0',
                  },
                  {
                    type: 'text',
                    parameter_name: 'loan_number',
                    text: templateBodyParams[2] || 'N/A',
                  },
                  {
                    type: 'text',
                    parameter_name: 'due_date',
                    text: templateBodyParams[3] || 'N/A',
                  },
                ],
              },
            ],
          },
        };
      } else if (templateName === 'amortization_statement') {
        // Keep amortization template payload strict and aligned with approved named placeholders.
        whatsappPayload = {
          messaging_product: 'whatsapp',
          to: toPhone,
          type: 'template',
          template: {
            name: 'amortization_statement',
            language: { code: communication.whatsapp_language_code || 'en' },
            components: [
              {
                type: 'body',
                parameters: [
                  {
                    type: 'text',
                    parameter_name: 'client_name',
                    text: templateBodyParams[0] || communication.recipient_name || 'Client',
                  },
                  {
                    type: 'text',
                    parameter_name: 'loan_number',
                    text: templateBodyParams[1] || 'N/A',
                  },
                  {
                    type: 'text',
                    parameter_name: 'expiry_date',
                    text: templateBodyParams[2] || 'N/A',
                  },
                ],
              },
              ...(buttonParam
                ? [{
                    type: 'button',
                    sub_type: 'url',
                    index: '0',
                    parameters: [
                      {
                        type: 'text',
                        text: buttonParam,
                      },
                    ],
                  }]
                : []),
            ],
          },
        };
      } else if (templateName) {
        whatsappPayload = {
          messaging_product: 'whatsapp',
          to: toPhone,
          type: 'template',
          template: {
            name: templateName,
            language: { code: communication.whatsapp_language_code || WHATSAPP_DEFAULT_LANGUAGE_CODE },
            ...((templateBodyParams.length > 0 || buttonParam)
              ? {
                  components: [
                    ...(templateBodyParams.length > 0
                      ? [{
                          type: 'body',
                          parameters: templateBodyParams.map((value) => ({
                            type: 'text',
                            text: value,
                          })),
                        }]
                      : []),
                    ...(buttonParam
                      ? [{
                          type: 'button',
                          sub_type: 'url',
                          index: '0',
                          parameters: [
                            {
                              type: 'text',
                              text: buttonParam,
                            },
                          ],
                        }]
                      : []),
                  ],
                }
              : {}),
          },
        };
      } else {
        whatsappPayload = {
          messaging_product: 'whatsapp',
          to: toPhone,
          type: 'text',
          text: {
            body: communication.subject
              ? `${communication.subject}\n\n${communication.message}`
              : communication.message,
          },
        };
      }

      const graphApiVersion = normalizeGraphApiVersion(WHATSAPP_API_VERSION);
      const graphPhoneNumberId = String(WHATSAPP_PHONE_NUMBER_ID).trim();
      const graphUrl = `https://graph.facebook.com/${graphApiVersion}/${graphPhoneNumberId}/messages`;

      const whatsappResponse = await fetch(
        graphUrl,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${WHATSAPP_ACCESS_TOKEN}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(whatsappPayload),
        }
      );

      const responseText = await whatsappResponse.text();
      let responseData: any = null;
      try {
        responseData = responseText ? JSON.parse(responseText) : null;
      } catch {
        responseData = null;
      }

      if (!whatsappResponse.ok) {
        return new Response(
          JSON.stringify({
            error: 'Failed to send WhatsApp message',
            to: toPhone,
            status: whatsappResponse.status,
            graph_url: graphUrl,
            meta_error: responseData || responseText,
            debug_payload: whatsappPayload,
          }),
          { status: whatsappResponse.status, headers: corsHeaders }
        );
      }

      if (communication.communication_id) {
        await supabaseClient
          .from('client_communications')
          .update({ sent_at: sentAt })
          .eq('id', communication.communication_id);
      }

      return new Response(
        JSON.stringify({ success: true, message: 'WhatsApp message sent successfully' }),
        { status: 200, headers: corsHeaders }
      );
    } else {
      return new Response(
        JSON.stringify({ error: 'Unsupported communication type' }),
        { status: 400, headers: corsHeaders }
      );
    }
  } catch (error: any) {
    console.error('Error sending communication:', error);
    return new Response(
      JSON.stringify({ error: error.message || 'Failed to send communication' }),
      { status: 500, headers: corsHeaders }
    );
  }
});
