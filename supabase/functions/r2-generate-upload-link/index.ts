import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';
import { requireAuthenticatedUser } from '../_shared/auth.ts';

type EntityType = 'client' | 'application' | 'loan';
type LinkStatus = 'active' | 'used' | 'expired' | 'revoked';

const ALLOWED_ROLES = new Set(['admin', 'super_admin', 'credit_officer', 'head_of_credit']);
const MAX_EXPIRY_SECONDS = 300;
const DEFAULT_PUBLIC_UPLOAD_BASE_URL = 'https://app.platinumfinancelimited.com';

function isEntityType(value: string): value is EntityType {
  return value === 'client' || value === 'application' || value === 'loan';
}

function normalizeBaseUrl(raw?: string): string | null {
  const input = (raw || '').trim();
  if (!input) return null;
  try {
    const parsed = new URL(input);
    if (!['http:', 'https:'].includes(parsed.protocol)) return null;
    return `${parsed.origin}`.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

async function sha256Hex(value: string): Promise<string> {
  const encoded = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    if (req.method !== 'POST') {
      return new Response(JSON.stringify({ error: 'Method not allowed' }), {
        status: 405,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const user = await requireAuthenticatedUser(req);
    const body = await req.json().catch(() => ({}));

    const entityType = String(body?.entityType || '').trim();
    const entityId = String(body?.entityId || '').trim();
    const applicationId = body?.applicationId ? String(body.applicationId) : null;
    const documentType = String(body?.documentType || '').trim();
    const description = body?.description ? String(body.description) : null;
    const idType = body?.idType ? String(body.idType) : null;
    const expiryDate = body?.expiryDate ? String(body.expiryDate) : null;
    const requestedExpirySeconds = Number(body?.expiresInSeconds || MAX_EXPIRY_SECONDS);
    const baseUrl =
      normalizeBaseUrl(Deno.env.get('PUBLIC_APP_URL') || '') ||
      normalizeBaseUrl(Deno.env.get('SITE_URL') || '') ||
      DEFAULT_PUBLIC_UPLOAD_BASE_URL;

    if (!isEntityType(entityType) || !entityId || !documentType || !baseUrl) {
      return new Response(JSON.stringify({ error: 'Missing or invalid payload fields' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const expiresInSeconds = Math.max(60, Math.min(MAX_EXPIRY_SECONDS, requestedExpirySeconds));
    const expiresAt = new Date(Date.now() + expiresInSeconds * 1000).toISOString();

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const authHeader = req.headers.get('Authorization') || '';
    if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceRoleKey || !authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Supabase configuration' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const serviceClient = createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: requester, error: requesterError } = await userClient
      .from('users')
      .select('id,role,status,deleted_at')
      .eq('id', user.id)
      .maybeSingle();

    if (
      requesterError ||
      !requester ||
      requester.deleted_at !== null ||
      requester.status !== 'active' ||
      !ALLOWED_ROLES.has(String(requester.role || ''))
    ) {
      return new Response(JSON.stringify({ error: 'Forbidden' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (entityType === 'application') {
      const { data: applicationRow, error: applicationError } = await serviceClient
        .from('loan_applications')
        .select('id,created_by_user_id,deleted_at')
        .eq('id', entityId)
        .maybeSingle();

      if (applicationError || !applicationRow || applicationRow.deleted_at !== null) {
        return new Response(JSON.stringify({ error: applicationError?.message || 'Application not found' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const canGenerateForApplication =
        String(applicationRow.created_by_user_id || '') === user.id ||
        String(requester.role || '') === 'admin' ||
        String(requester.role || '') === 'head_of_credit';

      if (!canGenerateForApplication) {
        return new Response(JSON.stringify({ error: 'Only the creator, admin, or head of credit can generate upload links' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    const token = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '');
    const tokenHash = await sha256Hex(token);

    const insertPayload: {
      token_hash: string;
      entity_type: EntityType;
      entity_id: string;
      application_id: string | null;
      document_type: string;
      description: string | null;
      id_type: string | null;
      expiry_date: string | null;
      status: LinkStatus;
      expires_at: string;
      max_uploads: number;
      uploads_count: number;
      created_by_user_id: string;
    } = {
      token_hash: tokenHash,
      entity_type: entityType,
      entity_id: entityId,
      application_id: applicationId || (entityType === 'application' ? entityId : null),
      document_type: documentType,
      description,
      id_type: idType,
      expiry_date: expiryDate,
      status: 'active',
      expires_at: expiresAt,
      max_uploads: 1,
      uploads_count: 0,
      created_by_user_id: user.id,
    };

    const { data: insertedLink, error: insertError } = await serviceClient
      .from('document_upload_links')
      .insert(insertPayload)
      .select('id')
      .single();
    if (insertError || !insertedLink) {
      return new Response(JSON.stringify({ error: insertError.message || 'Failed to create upload link' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const uploadUrl = `${baseUrl}/secure-upload/${token}`;

    return new Response(
      JSON.stringify({
        success: true,
        linkId: insertedLink.id,
        url: uploadUrl,
        expiresAt,
        expiresInSeconds,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      },
    );
  } catch (error: any) {
    return new Response(JSON.stringify({ error: error?.message || 'Failed to generate upload link' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
