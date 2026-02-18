import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { getEffectiveBusinessDate } from '../_shared/businessDate.ts';

const CRON_SECRET = Deno.env.get('CRON_SECRET') || '';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';

const jsonHeaders = { 'Content-Type': 'application/json' };

serve(async (req) => {
  try {
    if (!CRON_SECRET) {
      return new Response(JSON.stringify({ error: 'CRON_SECRET is not configured' }), {
        status: 500,
        headers: jsonHeaders,
      });
    }

    const authHeader = req.headers.get('Authorization');
    if (authHeader !== `Bearer ${CRON_SECRET}`) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: jsonHeaders,
      });
    }

    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
      return new Response(JSON.stringify({ error: 'Missing Supabase environment configuration' }), {
        status: 500,
        headers: jsonHeaders,
      });
    }

    const supabaseClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const requestBody = await req.json().catch(() => ({}));
    const effectiveDate = typeof requestBody?.effectiveDate === 'string' ? requestBody.effectiveDate : null;
    const today = await getEffectiveBusinessDate(supabaseClient, effectiveDate);

    const { data, error } = await supabaseClient.rpc('evaluate_loans_daily');
    if (error) {
      throw new Error(error.message);
    }

    return new Response(
      JSON.stringify({
        success: true,
        date: today,
        result: data,
        timestamp: new Date().toISOString(),
      }),
      { status: 200, headers: jsonHeaders }
    );
  } catch (error: any) {
    console.error('Error in daily-loan-evaluation:', error);
    return new Response(
      JSON.stringify({ error: error?.message || 'Failed to run daily loan evaluation' }),
      { status: 500, headers: jsonHeaders }
    );
  }
});
