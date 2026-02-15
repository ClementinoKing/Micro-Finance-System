import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { requireAuthenticatedUser } from '../_shared/auth.ts';
import {
  baseHeaders,
  createServiceClient,
  generateSecureToken,
  jsonResponse,
  sha256Hex,
} from '../_shared/amortizationStatements.ts';

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: baseHeaders() });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, baseHeaders());
  }

  try {
    const requester = await requireAuthenticatedUser(req);
    const adminClient = createServiceClient();
    const { data: requesterProfile, error: requesterError } = await adminClient
      .from('users')
      .select('id, role, status')
      .eq('id', requester.id)
      .is('deleted_at', null)
      .single();

    const allowedRoles = new Set(['admin', 'super_admin', 'credit_officer']);
    if (
      requesterError ||
      !requesterProfile ||
      requesterProfile.status !== 'active' ||
      !allowedRoles.has(requesterProfile.role)
    ) {
      return jsonResponse({ error: 'Insufficient permissions' }, 403, baseHeaders());
    }

    const body = await req.json().catch(() => ({}));
    const loanId = String(body?.loan_id || '').trim();
    const ttlDaysRaw = Number(body?.ttl_days ?? 7);
    const ttlDays = Number.isFinite(ttlDaysRaw) ? Math.min(Math.max(Math.floor(ttlDaysRaw), 1), 30) : 7;

    if (!loanId) {
      return jsonResponse({ error: 'loan_id is required' }, 400, baseHeaders());
    }

    const { data: loan, error: loanError } = await adminClient
      .from('loans')
      .select('id, client_id, loan_number')
      .eq('id', loanId)
      .is('deleted_at', null)
      .single();

    if (loanError || !loan) {
      return jsonResponse({ error: 'Loan not found' }, 404, baseHeaders());
    }

    const token = generateSecureToken(32);
    const tokenHash = await sha256Hex(token);
    const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000).toISOString();

    const { data: created, error: createError } = await adminClient
      .from('amortization_statement_links')
      .insert({
        loan_id: loan.id,
        client_id: loan.client_id,
        token_hash: tokenHash,
        expires_at: expiresAt,
        created_by_user_id: requester.id,
      })
      .select('id, expires_at')
      .single();

    if (createError || !created) {
      return jsonResponse({ error: createError?.message || 'Failed to create statement link' }, 500, baseHeaders());
    }

    const publicAppUrl = 'https://app.platinumfinancelimited.com';

    const statementUrl = `${publicAppUrl.replace(/\/$/, '')}/statement?token=${encodeURIComponent(token)}`;

    return jsonResponse(
      {
        success: true,
        link_id: created.id,
        expires_at: created.expires_at,
        statement_url: statementUrl,
      },
      200,
      baseHeaders(),
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to create statement link';
    return jsonResponse({ error: message }, 500, baseHeaders());
  }
});
