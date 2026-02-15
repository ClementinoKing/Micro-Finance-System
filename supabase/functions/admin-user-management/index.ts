import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';

interface CreateUserPayload {
  name: string;
  email: string;
  password: string;
  role_id: string;
  status: 'active' | 'inactive' | 'suspended';
}

interface UpdateUserPayload {
  id: string;
  name?: string;
  role_id?: string;
  status?: 'active' | 'inactive' | 'suspended';
}

interface DeleteUserPayload {
  id: string;
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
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

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || '').trim();
    const requesterId = authData.user.id;

    const { data: requester, error: requesterError } = await adminClient
      .from('users')
      .select('id, role, status, deleted_at')
      .eq('id', requesterId)
      .is('deleted_at', null)
      .single();

    if (requesterError || !requester) {
      return jsonResponse({ error: 'User profile not found' }, 403);
    }

    if (action === 'list') {
      const { data, error } = await adminClient
        .from('users')
        .select('*')
        .is('deleted_at', null)
        .order('created_at', { ascending: false });
      if (error) return jsonResponse({ error: error.message }, 400);
      return jsonResponse({ data });
    }

    if (requester.role !== 'admin' || requester.status !== 'active') {
      return jsonResponse({ error: 'Admin privileges required' }, 403);
    }

    if (action === 'create') {
      const payload = body?.payload as CreateUserPayload;
      if (!payload?.email || !payload?.password || !payload?.name || !payload?.role_id || !payload?.status) {
        return jsonResponse({ error: 'Missing required user fields' }, 400);
      }

      const { data: selectedRole, error: selectedRoleError } = await adminClient
        .from('roles')
        .select('id, app_role, loan_type, status')
        .eq('id', payload.role_id)
        .is('deleted_at', null)
        .single();

      if (selectedRoleError || !selectedRole || selectedRole.status !== 'active') {
        return jsonResponse({ error: 'Invalid role selected' }, 400);
      }

      const { data: authUserData, error: createAuthError } = await adminClient.auth.admin.createUser({
        email: payload.email,
        password: payload.password,
        email_confirm: true,
      });

      if (createAuthError || !authUserData.user) {
        return jsonResponse({ error: createAuthError?.message || 'Failed to create auth user' }, 400);
      }

      const { data, error } = await adminClient
        .from('users')
        .insert({
          id: authUserData.user.id,
          name: payload.name,
          email: payload.email,
          role_id: payload.role_id,
          role: selectedRole.app_role === 'credit_officer' ? 'credit_officer' : 'admin',
          credit_officer_loan_type:
            selectedRole.app_role === 'credit_officer'
              ? selectedRole.loan_type || null
              : null,
          status: payload.status,
        })
        .select()
        .single();

      if (error) {
        await adminClient.auth.admin.deleteUser(authUserData.user.id);
        return jsonResponse({ error: error.message }, 400);
      }

      return jsonResponse({ data });
    }

    if (action === 'update') {
      const payload = body?.payload as UpdateUserPayload;
      if (!payload?.id) {
        return jsonResponse({ error: 'User id is required' }, 400);
      }

      let resolvedRoleId: string | undefined;
      let resolvedRole: 'admin' | 'credit_officer' | undefined;
      let resolvedLoanType: 'civil' | 'business' | 'contract' | 'private_employee' | 'group' | null | undefined;

      if (payload.role_id) {
        const { data: selectedRole, error: selectedRoleError } = await adminClient
          .from('roles')
          .select('id, app_role, loan_type, status')
          .eq('id', payload.role_id)
          .is('deleted_at', null)
          .single();

        if (selectedRoleError || !selectedRole || selectedRole.status !== 'active') {
          return jsonResponse({ error: 'Invalid role selected' }, 400);
        }

        resolvedRoleId = selectedRole.id;
        resolvedRole = selectedRole.app_role === 'credit_officer' ? 'credit_officer' : 'admin';
        resolvedLoanType =
          selectedRole.app_role === 'credit_officer'
            ? selectedRole.loan_type || null
            : null;
      }

      const { data, error } = await adminClient
        .from('users')
        .update({
          name: payload.name,
          role_id: resolvedRoleId,
          role: resolvedRole,
          credit_officer_loan_type: resolvedLoanType,
          status: payload.status,
          updated_at: new Date().toISOString(),
        })
        .eq('id', payload.id)
        .is('deleted_at', null)
        .select()
        .single();

      if (error) return jsonResponse({ error: error.message }, 400);
      return jsonResponse({ data });
    }

    if (action === 'delete') {
      const payload = body?.payload as DeleteUserPayload;
      if (!payload?.id) {
        return jsonResponse({ error: 'User id is required' }, 400);
      }

      const { error } = await adminClient
        .from('users')
        .update({
          deleted_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', payload.id)
        .is('deleted_at', null);

      if (error) return jsonResponse({ error: error.message }, 400);
      return jsonResponse({ success: true });
    }

    return jsonResponse({ error: 'Unsupported action' }, 400);
  } catch (error: any) {
    return jsonResponse({ error: error?.message || 'Request failed' }, 500);
  }
});
