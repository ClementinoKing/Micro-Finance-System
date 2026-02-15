import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';
import { requireAuthenticatedUser } from '../_shared/auth.ts';
import { createR2PresignedGetUrl } from '../_shared/r2.ts';

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    if (req.method !== 'POST') {
      return new Response(
        JSON.stringify({ error: 'Method not allowed' }),
        { status: 405, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const requester = await requireAuthenticatedUser(req);
    const body = await req.json().catch(() => ({}));
    const key = (body?.key || '').toString().trim();
    const expiresInSeconds = Number(body?.expiresInSeconds || 900);

    if (!key) {
      return new Response(
        JSON.stringify({ error: 'Missing key' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const authHeader = req.headers.get('Authorization') || '';
    if (!supabaseUrl || !supabaseAnonKey || !authHeader) {
      return new Response(
        JSON.stringify({ error: 'Missing Supabase environment configuration' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // Authorize signed URL generation against document row access under caller RLS.
    // A user must be able to read the document record with this file_path.
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: doc, error: docError } = await userClient
      .from('documents')
      .select('id')
      .eq('file_path', key)
      .is('deleted_at', null)
      .maybeSingle();

    if (docError || !doc) {
      return new Response(
        JSON.stringify({ error: 'Forbidden' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const url = await createR2PresignedGetUrl({
      key,
      expiresInSeconds,
    });

    return new Response(
      JSON.stringify({ success: true, url, expiresInSeconds }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (error: any) {
    return new Response(
      JSON.stringify({ error: error?.message || 'Failed to generate signed URL' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
