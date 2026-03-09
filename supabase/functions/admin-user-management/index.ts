import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';

interface CreateUserPayload {
  name: string;
  email: string;
  password: string;
  role_id: string;
  role_ids?: string[];
  status: 'active' | 'inactive' | 'suspended';
}

interface UpdateUserPayload {
  id: string;
  name?: string;
  role_id?: string;
  role_ids?: string[];
  status?: 'active' | 'inactive' | 'suspended';
}

interface DeleteUserPayload {
  id: string;
}

type AppRole = 'admin' | 'credit_officer' | 'head_of_credit' | 'super_admin';
type LoanType = 'civil' | 'business' | 'contract' | 'private_employee' | 'group';

interface RoleRecord {
  id: string;
  app_role: AppRole;
  loan_type: LoanType | null;
  loan_types?: LoanType[] | null;
  status: 'active' | 'inactive';
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function normalizeRoleIds(roleId: string | undefined, roleIds?: string[]) {
  return Array.from(
    new Set(
      (roleIds && roleIds.length > 0 ? roleIds : [roleId]).filter(
        (value): value is string => typeof value === 'string' && value.length > 0,
      ),
    ),
  );
}

function resolveRoleAttributes(role: RoleRecord) {
  const resolvedRole: AppRole =
    role.app_role === 'credit_officer'
      ? 'credit_officer'
      : role.app_role === 'head_of_credit'
        ? 'head_of_credit'
        : role.app_role === 'super_admin'
          ? 'super_admin'
          : 'admin';

  const resolvedLoanType =
    resolvedRole === 'credit_officer'
      ? role.loan_types?.[0] || role.loan_type || null
      : null;

  return {
    resolvedRole,
    resolvedLoanType,
  };
}

async function upsertUserRoles(adminClient: ReturnType<typeof createClient>, userId: string, roleIds: string[]) {
  const uniqueRoleIds = Array.from(new Set(roleIds.filter(Boolean)));
  const { error: deleteError } = await adminClient.from('user_roles').delete().eq('user_id', userId);
  if (deleteError) return deleteError;

  if (uniqueRoleIds.length === 0) return null;

  const rows = uniqueRoleIds.map((roleId) => ({ user_id: userId, role_id: roleId }));
  const { error: insertError } = await adminClient.from('user_roles').insert(rows);
  return insertError;
}

async function syncAuthUserState(
  adminClient: ReturnType<typeof createClient>,
  userId: string,
  attributes: {
    name?: string;
    email?: string;
    role: AppRole;
    creditOfficerLoanType: LoanType | null;
    status: 'active' | 'inactive' | 'suspended';
  },
) {
  const updatePayload: Record<string, unknown> = {
    user_metadata: {
      name: attributes.name,
      role: attributes.role,
      credit_officer_loan_type: attributes.creditOfficerLoanType,
      status: attributes.status,
    },
    ban_duration: attributes.status === 'active' ? 'none' : '876000h',
  };

  if (attributes.email) {
    updatePayload.email = attributes.email;
  }

  const { error } = await adminClient.auth.admin.updateUserById(userId, updatePayload);

  return error;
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

    if (!['admin', 'super_admin'].includes(requester.role) || requester.status !== 'active') {
      return jsonResponse({ error: 'Admin privileges required' }, 403);
    }

    if (action === 'create') {
      const payload = body?.payload as CreateUserPayload;
      if (!payload?.email || !payload?.password || !payload?.name || !payload?.role_id || !payload?.status) {
        return jsonResponse({ error: 'Missing required user fields' }, 400);
      }

      const selectedRoleIds = normalizeRoleIds(payload.role_id, payload.role_ids);
      if (selectedRoleIds.length === 0) {
        return jsonResponse({ error: 'At least one role is required' }, 400);
      }

      const { data: selectedRole, error: selectedRoleError } = await adminClient
        .from('roles')
        .select('id, app_role, loan_type, loan_types, status')
        .eq('id', payload.role_id)
        .is('deleted_at', null)
        .single();

      if (selectedRoleError || !selectedRole || selectedRole.status !== 'active') {
        return jsonResponse({ error: 'Invalid role selected' }, 400);
      }

      const { resolvedRole, resolvedLoanType } = resolveRoleAttributes(selectedRole as RoleRecord);

      const { data: authUserData, error: createAuthError } = await adminClient.auth.admin.createUser({
        email: payload.email,
        password: payload.password,
        email_confirm: true,
        user_metadata: {
          name: payload.name,
          role: resolvedRole,
          credit_officer_loan_type: resolvedLoanType,
          status: payload.status,
        },
        ban_duration: payload.status === 'active' ? 'none' : '876000h',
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
          role: resolvedRole,
          credit_officer_loan_type: resolvedLoanType,
          status: payload.status,
        })
        .select()
        .single();

      if (error) {
        await adminClient.auth.admin.deleteUser(authUserData.user.id);
        return jsonResponse({ error: error.message }, 400);
      }

      const rolesError = await upsertUserRoles(adminClient, authUserData.user.id, selectedRoleIds);
      if (rolesError) {
        await adminClient.auth.admin.deleteUser(authUserData.user.id);
        return jsonResponse({ error: rolesError.message }, 400);
      }

      const authSyncError = await syncAuthUserState(adminClient, authUserData.user.id, {
        name: payload.name,
        email: payload.email,
        role: resolvedRole,
        creditOfficerLoanType: resolvedLoanType,
        status: payload.status,
      });

      if (authSyncError) {
        return jsonResponse({ error: authSyncError.message }, 400);
      }

      return jsonResponse({ data });
    }

    if (action === 'update') {
      const payload = body?.payload as UpdateUserPayload;
      if (!payload?.id) {
        return jsonResponse({ error: 'User id is required' }, 400);
      }

      const { data: existingUser, error: existingUserError } = await adminClient
        .from('users')
        .select('id, name, email, role_id, role, credit_officer_loan_type, status')
        .eq('id', payload.id)
        .is('deleted_at', null)
        .single();

      if (existingUserError || !existingUser) {
        return jsonResponse({ error: 'User not found' }, 404);
      }

      const selectedRoleIds = normalizeRoleIds(payload.role_id ?? existingUser.role_id, payload.role_ids);
      if (selectedRoleIds.length === 0) {
        return jsonResponse({ error: 'At least one role is required' }, 400);
      }

      let resolvedRoleId = payload.role_id ?? existingUser.role_id ?? undefined;
      let resolvedRole = existingUser.role as AppRole;
      let resolvedLoanType = existingUser.credit_officer_loan_type as LoanType | null;

      if (resolvedRoleId) {
        const { data: selectedRole, error: selectedRoleError } = await adminClient
          .from('roles')
          .select('id, app_role, loan_type, loan_types, status')
          .eq('id', resolvedRoleId)
          .is('deleted_at', null)
          .single();

        if (selectedRoleError || !selectedRole || selectedRole.status !== 'active') {
          return jsonResponse({ error: 'Invalid role selected' }, 400);
        }

        resolvedRoleId = selectedRole.id;
        const resolved = resolveRoleAttributes(selectedRole as RoleRecord);
        resolvedRole = resolved.resolvedRole;
        resolvedLoanType = resolved.resolvedLoanType;
      }

      const { data, error } = await adminClient
        .from('users')
        .update({
          name: payload.name ?? existingUser.name,
          role_id: resolvedRoleId,
          role: resolvedRole,
          credit_officer_loan_type: resolvedLoanType,
          status: payload.status ?? existingUser.status,
          updated_at: new Date().toISOString(),
        })
        .eq('id', payload.id)
        .is('deleted_at', null)
        .select()
        .single();

      if (error) return jsonResponse({ error: error.message }, 400);

      const rolesError = await upsertUserRoles(adminClient, payload.id, selectedRoleIds);
      if (rolesError) return jsonResponse({ error: rolesError.message }, 400);

      const authSyncError = await syncAuthUserState(adminClient, payload.id, {
        name: (payload.name ?? existingUser.name) as string,
        email: existingUser.email as string,
        role: resolvedRole,
        creditOfficerLoanType: resolvedLoanType,
        status: (payload.status ?? existingUser.status) as 'active' | 'inactive' | 'suspended',
      });

      if (authSyncError) return jsonResponse({ error: authSyncError.message }, 400);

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

      const { error: authSyncError } = await adminClient.auth.admin.updateUserById(payload.id, {
        ban_duration: '876000h',
        user_metadata: {
          status: 'inactive',
        },
      });

      if (authSyncError) return jsonResponse({ error: authSyncError.message }, 400);
      return jsonResponse({ success: true });
    }

    return jsonResponse({ error: 'Unsupported action' }, 400);
  } catch (error: any) {
    return jsonResponse({ error: error?.message || 'Request failed' }, 500);
  }
});
