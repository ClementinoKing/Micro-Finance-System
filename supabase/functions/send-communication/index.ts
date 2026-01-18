// Supabase Edge Function to send emails and SMS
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
const FROM_EMAIL = Deno.env.get('FROM_EMAIL') || 'noreply@paliponse.com';
const FROM_NAME = Deno.env.get('FROM_NAME') || 'Platinum Finance';

interface CommunicationRequest {
  communication_id?: string;
  communication_type: 'email' | 'sms';
  recipient_email?: string;
  recipient_phone?: string;
  recipient_name: string;
  subject?: string;
  message: string;
  html?: string; // Pre-rendered HTML from React Email
  loan_id?: string;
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

    // Verify the request is authenticated
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Missing authorization header' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const requestBody = await req.json();
    // Handle both { data: {...} } and direct {...} formats
    const communication: CommunicationRequest = requestBody.data || requestBody;

    if (communication.communication_type === 'email') {
      if (!communication.recipient_email) {
        return new Response(
          JSON.stringify({ error: 'Recipient email is required for email communications' }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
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
          { status: 500, headers: { 'Content-Type': 'application/json' } }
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
          .update({ sent_at: new Date().toISOString() })
          .eq('id', communication.communication_id);
      }

      return new Response(
        JSON.stringify({ success: true, message: 'Email sent successfully' }),
        { 
          status: 200, 
          headers: { 
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
          } 
        }
      );
    } else if (communication.communication_type === 'sms') {
      if (!communication.recipient_phone) {
        return new Response(
          JSON.stringify({ error: 'Recipient phone is required for SMS communications' }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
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
          { status: 500, headers: { 'Content-Type': 'application/json' } }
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
          .update({ sent_at: new Date().toISOString() })
          .eq('id', communication.communication_id);
      }

      return new Response(
        JSON.stringify({ success: true, message: 'SMS sent successfully' }),
        { 
          status: 200, 
          headers: { 
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
          } 
        }
      );
    } else {
      return new Response(
        JSON.stringify({ error: 'Unsupported communication type' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }
  } catch (error: any) {
    console.error('Error sending communication:', error);
    return new Response(
      JSON.stringify({ error: error.message || 'Failed to send communication' }),
      { 
        status: 500, 
        headers: { 
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
        } 
      }
    );
  }
});
