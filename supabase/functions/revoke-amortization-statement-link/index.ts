import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { requireAuthenticatedUser } from '../_shared/auth.ts';
import {
  baseHeaders,
  createServiceClient,
  jsonResponse,
  logStatementAccess,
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
    const linkId = String(body?.link_id || '').trim();
    const loanId = String(body?.loan_id || '').trim();

    if (!linkId && !loanId) {
      return jsonResponse({ error: 'link_id or loan_id is required' }, 400, baseHeaders());
    }

    let targetLinks: Array<{ id: string }> = [];

    if (linkId) {
      const { data, error } = await adminClient
        .from('amortization_statement_links')
        .select('id')
        .eq('id', linkId)
        .is('revoked_at', null);

      if (error) {
        return jsonResponse({ error: error.message }, 500, baseHeaders());
      }

      targetLinks = data || [];
    } else {
      const { data, error } = await adminClient
        .from('amortization_statement_links')
        .select('id')
        .eq('loan_id', loanId)
        .is('revoked_at', null)
        .gt('expires_at', new Date().toISOString());

      if (error) {
        return jsonResponse({ error: error.message }, 500, baseHeaders());
      }

      targetLinks = data || [];
    }

    if (targetLinks.length === 0) {
      return jsonResponse({ success: true, revoked_count: 0 }, 200, baseHeaders());
    }

    const targetIds = targetLinks.map((item) => item.id);
    const now = new Date().toISOString();

    const { error: updateError } = await adminClient
      .from('amortization_statement_links')
      .update({
        revoked_at: now,
        revoked_by_user_id: requester.id,
      })
      .in('id', targetIds)
      .is('revoked_at', null);

    if (updateError) {
      return jsonResponse({ error: updateError.message }, 500, baseHeaders());
    }

    await Promise.all(targetIds.map((id) => logStatementAccess(adminClient, id, 'revoked', req)));

    return jsonResponse({ success: true, revoked_count: targetIds.length }, 200, baseHeaders());
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to revoke statement link';
    return jsonResponse({ error: message }, 500, baseHeaders());
  }
});
