import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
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

    await requireAuthenticatedUser(req);
    const body = await req.json().catch(() => ({}));
    const key = (body?.key || '').toString().trim();
    const expiresInSeconds = Number(body?.expiresInSeconds || 900);

    if (!key) {
      return new Response(
        JSON.stringify({ error: 'Missing key' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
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

