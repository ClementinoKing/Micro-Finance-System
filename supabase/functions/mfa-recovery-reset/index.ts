import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('');
}

async function hashCode(rawCode: string): Promise<string> {
  const normalized = rawCode.trim().toUpperCase();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalized));
  return toHex(digest);
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
      return jsonResponse({ error: 'Missing Supabase environment configuration' }, 500);
    }

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return jsonResponse({ error: 'Missing authorization header' }, 401);
    }

    const authClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: authData, error: authError } = await authClient.auth.getUser();
    if (authError || !authData.user) {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    const body = await req.json().catch(() => ({}));
    const rawCode = typeof body?.code === 'string' ? body.code : '';
    const suppliedHash = typeof body?.codeHash === 'string' ? body.codeHash : '';
    const codeHash = suppliedHash || (rawCode ? await hashCode(rawCode) : '');

    if (!codeHash) {
      return jsonResponse({ error: 'Backup code is required' }, 400);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: consumeResult, error: consumeError } = await authClient.rpc('consume_mfa_recovery_code', {
      p_code_hash: codeHash,
    });

    if (consumeError) {
      return jsonResponse({ error: consumeError.message || 'Failed to validate backup code' }, 400);
    }

    if (!consumeResult) {
      return jsonResponse({ error: 'Invalid or already used backup code' }, 400);
    }

    const adminMfa = (adminClient.auth.admin as any)?.mfa;
    if (adminMfa?.listFactors && adminMfa?.deleteFactor) {
      const { data: factorData, error: listError } = await adminMfa.listFactors({
        userId: authData.user.id,
      });

      if (!listError) {
        const factorIds: string[] = [
          ...((factorData?.totp ?? []).map((factor: any) => factor.id)),
          ...((factorData?.phone ?? []).map((factor: any) => factor.id)),
        ];

        for (const factorId of factorIds) {
          const result = await adminMfa.deleteFactor({
            userId: authData.user.id,
            id: factorId,
          });

          if (result?.error) {
            await adminMfa.deleteFactor({ id: factorId });
          }
        }
      }
    } else {
      const { error: deleteError } = await adminClient
        .schema('auth')
        .from('mfa_factors')
        .delete()
        .eq('user_id', authData.user.id);

      if (deleteError) {
        return jsonResponse({ error: deleteError.message || 'Failed to reset MFA factors' }, 500);
      }
    }

    return jsonResponse({
      success: true,
      message: 'Backup code accepted. MFA has been reset for this account. Please sign in again.',
    });
  } catch (error: any) {
    return jsonResponse({ error: error?.message || 'Request failed' }, 500);
  }
});
