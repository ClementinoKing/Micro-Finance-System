import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { corsHeaders } from '../_shared/cors.ts';
import { requireAuthenticatedUser } from '../_shared/auth.ts';
import { signR2PutObject } from '../_shared/r2.ts';

function sanitizeFileName(fileName: string): string {
  return fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function isAllowedDocumentKey(key: string): boolean {
  if (!key || key.includes('..')) return false;
  return /^(applications|clients|loans|documents)\//.test(key);
}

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

    const user = await requireAuthenticatedUser(req);
    const form = await req.formData();

    const file = form.get('file');
    if (!(file instanceof File)) {
      return new Response(
        JSON.stringify({ error: 'Missing file' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const providedKey = (form.get('key') || '').toString().trim();
    const fileName = sanitizeFileName(file.name || 'upload.bin');
    const key = providedKey || `documents/${user.id}/${Date.now()}_${fileName}`;

    if (!isAllowedDocumentKey(key)) {
      return new Response(
        JSON.stringify({ error: 'Invalid storage key' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const fileBytes = new Uint8Array(await file.arrayBuffer());
    const { url, headers } = await signR2PutObject({
      key,
      payload: fileBytes,
      contentType: file.type || 'application/octet-stream',
    });

    const uploadResponse = await fetch(url, {
      method: 'PUT',
      headers,
      body: fileBytes,
    });

    if (!uploadResponse.ok) {
      const uploadError = await uploadResponse.text();
      return new Response(
        JSON.stringify({ error: 'Failed to upload to R2', details: uploadError }),
        { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        key,
        size: file.size,
        mimeType: file.type || 'application/octet-stream',
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (error: any) {
    return new Response(
      JSON.stringify({ error: error?.message || 'Upload failed' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
