import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';
import { signR2PutObject } from '../_shared/r2.ts';

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;

function sanitizeFileName(fileName: string): string {
  return fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
}

async function sha256Hex(value: string): Promise<string> {
  const encoded = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function mimeMatches(pattern: string, mimeType: string): boolean {
  if (!pattern || !mimeType) return false;
  if (pattern.endsWith('/*')) {
    return mimeType.startsWith(pattern.slice(0, -1));
  }
  return pattern === mimeType;
}

function isMimeAllowed(mimeType: string, allowedPatterns: string[]): boolean {
  return allowedPatterns.some((pattern) => mimeMatches(pattern, mimeType));
}

function folderForEntity(entityType: string): string {
  if (entityType === 'application') return 'applications';
  if (entityType === 'loan') return 'loans';
  return 'clients';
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

    const form = await req.formData();
    const token = String(form.get('token') || '').trim();
    const file = form.get('file');

    if (!token || !(file instanceof File)) {
      return new Response(JSON.stringify({ error: 'Missing token or file' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (file.size <= 0 || file.size > MAX_FILE_SIZE_BYTES) {
      return new Response(JSON.stringify({ error: 'File size exceeds 10MB limit' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    if (!supabaseUrl || !supabaseServiceRoleKey) {
      return new Response(JSON.stringify({ error: 'Missing Supabase configuration' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const serviceClient = createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const tokenHash = await sha256Hex(token);
    const { data: link, error: linkError } = await serviceClient
      .from('document_upload_links')
      .select('*')
      .eq('token_hash', tokenHash)
      .maybeSingle();

    if (linkError || !link) {
      return new Response(JSON.stringify({ error: 'Invalid or expired link' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const now = new Date();
    const expiresAt = new Date(link.expires_at);
    if (
      link.status !== 'active' ||
      !(expiresAt.getTime() > now.getTime()) ||
      Number(link.uploads_count || 0) >= Number(link.max_uploads || 1)
    ) {
      if (link.status === 'active' && !(expiresAt.getTime() > now.getTime())) {
        await serviceClient
          .from('document_upload_links')
          .update({ status: 'expired', updated_at: new Date().toISOString() })
          .eq('id', link.id)
          .eq('status', 'active');
      }
      return new Response(JSON.stringify({ error: 'Upload link is no longer valid' }), {
        status: 410,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const mimeType = file.type || 'application/octet-stream';
    const allowedPatterns: string[] = Array.isArray(link.allowed_mime_patterns)
      ? link.allowed_mime_patterns
      : ['image/*', 'application/pdf'];
    if (!isMimeAllowed(mimeType, allowedPatterns)) {
      return new Response(JSON.stringify({ error: 'File type not allowed for this upload link' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const safeName = sanitizeFileName(file.name || 'upload.bin');
    const path = `${folderForEntity(link.entity_type)}/${link.entity_id}/${Date.now()}_${safeName}`;
    const bytes = new Uint8Array(await file.arrayBuffer());

    const { url, headers } = await signR2PutObject({
      key: path,
      payload: bytes,
      contentType: mimeType,
    });

    const putResponse = await fetch(url, {
      method: 'PUT',
      headers,
      body: bytes,
    });
    if (!putResponse.ok) {
      const details = await putResponse.text();
      return new Response(JSON.stringify({ error: 'Failed to upload file', details }), {
        status: 502,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const appId =
      link.application_id || (link.entity_type === 'application' ? String(link.entity_id) : null);

    const { data: insertedDoc, error: docError } = await serviceClient
      .from('documents')
      .insert({
        entity_type: link.entity_type,
        entity_id: link.entity_id,
        application_id: appId,
        document_type: link.document_type,
        name: file.name,
        file_path: path,
        file_name: file.name,
        file_size: file.size,
        mime_type: mimeType,
        uploaded_by_user_id: link.created_by_user_id || null,
        description: link.description || null,
        id_type: link.id_type || null,
        expiry_date: link.expiry_date || null,
      })
      .select('id')
      .single();

    if (docError || !insertedDoc) {
      return new Response(JSON.stringify({ error: docError?.message || 'Failed to save document record' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: updateData, error: updateError } = await serviceClient
      .from('document_upload_links')
      .update({
        uploads_count: Number(link.uploads_count || 0) + 1,
        status: 'used',
        used_at: new Date().toISOString(),
        used_ip: req.headers.get('x-forwarded-for') || null,
        used_user_agent: req.headers.get('user-agent') || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', link.id)
      .eq('status', 'active')
      .lt('uploads_count', Number(link.max_uploads || 1))
      .select('id')
      .maybeSingle();

    if (updateError || !updateData) {
      return new Response(JSON.stringify({ error: 'Upload link already used or expired' }), {
        status: 409,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ success: true, documentId: insertedDoc.id }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error: any) {
    return new Response(JSON.stringify({ error: error?.message || 'Upload failed' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
