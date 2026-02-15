import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import {
  baseHeaders,
  createServiceClient,
  fetchStatementData,
  jsonResponse,
  logStatementAccess,
  resolveStatementLink,
} from '../_shared/amortizationStatements.ts';

const noCacheHeaders = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
  Pragma: 'no-cache',
  Expires: '0',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: baseHeaders(noCacheHeaders) });
  }

  if (req.method !== 'GET') {
    return jsonResponse({ error: 'Method not allowed' }, 405, baseHeaders(noCacheHeaders));
  }

  try {
    const token = new URL(req.url).searchParams.get('token')?.trim() || '';
    if (!token) {
      return jsonResponse({ error: 'Missing token', code: 'missing_token' }, 400, baseHeaders(noCacheHeaders));
    }

    const adminClient = createServiceClient();
    const resolution = await resolveStatementLink(adminClient, token);

    if (!resolution.ok) {
      if (resolution.link && (resolution.reason === 'expired' || resolution.reason === 'revoked')) {
        await logStatementAccess(adminClient, resolution.link.id, 'expired_attempt', req);
      }

      const status = resolution.reason === 'invalid' ? 404 : 410;
      return jsonResponse(
        {
          error:
            resolution.reason === 'invalid'
              ? 'Invalid statement token'
              : resolution.reason === 'revoked'
              ? 'Statement link has been revoked'
              : 'Statement link has expired',
          code: resolution.reason,
        },
        status,
        baseHeaders(noCacheHeaders),
      );
    }

    const statement = await fetchStatementData(adminClient, resolution.link);

    await adminClient
      .from('amortization_statement_links')
      .update({ last_accessed_at: new Date().toISOString() })
      .eq('id', resolution.link.id);

    await logStatementAccess(adminClient, resolution.link.id, 'view', req);

    return jsonResponse(
      {
        success: true,
        expires_at: resolution.link.expires_at,
        statement,
      },
      200,
      baseHeaders(noCacheHeaders),
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to load statement';
    return jsonResponse({ error: message }, 500, baseHeaders(noCacheHeaders));
  }
});
