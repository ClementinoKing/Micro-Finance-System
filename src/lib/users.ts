import { supabase } from './supabase';
import { sendWelcomeEmail } from './emailService';
import type { Role } from './roles';
import { createClient } from '@supabase/supabase-js';

type ErrorLike = { message?: string } | null;
const isNonEmptyString = (value: string | undefined | null): value is string =>
  typeof value === 'string' && value.length > 0;

export interface User {
  id: string;
  name: string;
  email: string;
  role_id: string | null;
  role_ids?: string[];
  role: 'admin' | 'credit_officer' | 'head_of_credit' | 'super_admin';
  credit_officer_loan_type: 'civil' | 'business' | 'contract' | 'private_employee' | 'group' | null;
  status: 'active' | 'inactive' | 'suspended';
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  role_info?: Pick<Role, 'id' | 'name' | 'code' | 'app_role' | 'loan_type' | 'loan_types' | 'status'> | null;
}

export interface CreateUserData {
  name: string;
  email: string;
  password: string;
  role_id: string;
  role_ids?: string[];
  status: 'active' | 'inactive' | 'suspended';
  role_permission_ids?: string[];
}

export interface UpdateUserData {
  name?: string;
  role_id?: string;
  role_ids?: string[];
  status?: 'active' | 'inactive' | 'suspended';
  role_permission_ids?: string[];
}

async function upsertUserRoles(userId: string, roleIds: string[]): Promise<ErrorLike> {
  const uniqueRoleIds = Array.from(new Set(roleIds.filter(Boolean)));
  const { error: deleteError } = await supabase.from('user_roles').delete().eq('user_id', userId);
  if (deleteError) return { message: deleteError.message };

  if (uniqueRoleIds.length === 0) return null;

  const rows = uniqueRoleIds.map((roleId) => ({ user_id: userId, role_id: roleId }));
  const { error: insertError } = await supabase.from('user_roles').insert(rows);
  return insertError ? { message: insertError.message } : null;
}

export async function fetchUsers(): Promise<{ data: User[] | null; error: ErrorLike }> {
  try {
    const joinedQuery = await supabase
      .from('users')
      .select('*, role_info:roles(id, code, name, app_role, loan_type, loan_types, status), user_roles(role_id)')
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (!joinedQuery.error) {
      const normalized = ((joinedQuery.data as any[]) || []).map((user) => {
        const mappedRoleIds = Array.isArray(user.user_roles)
          ? user.user_roles.map((row: any) => row.role_id).filter(Boolean)
          : [];
        const roleIds = mappedRoleIds.length > 0
          ? mappedRoleIds
          : (user.role_id ? [user.role_id] : []);
        return {
          ...user,
          role_ids: roleIds,
        } as User;
      });
      return { data: normalized, error: null };
    }

    // Fallback query if roles relation is not yet deployed.
    const fallbackQuery = await supabase
      .from('users')
      .select('*')
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    return {
      data: (fallbackQuery.data as User[]) || [],
      error: fallbackQuery.error ? { message: fallbackQuery.error.message } : null,
    };
  } catch (error) {
    return { data: null, error: { message: error instanceof Error ? error.message : 'Failed to fetch users' } };
  }
}

export async function createUser(userData: CreateUserData): Promise<{ data: User | null; error: ErrorLike }> {
  try {
    const selectedRoleIds = Array.from(
      new Set((userData.role_ids && userData.role_ids.length > 0 ? userData.role_ids : [userData.role_id]).filter(isNonEmptyString))
    );
    const primaryRoleId = selectedRoleIds[0] || userData.role_id;

    const { data: selectedRole, error: roleError } = await supabase
      .from('roles')
      .select('id, app_role, loan_type, loan_types, status')
      .eq('id', primaryRoleId)
      .is('deleted_at', null)
      .single();

    if (roleError || !selectedRole || selectedRole.status !== 'active') {
      return { data: null, error: { message: roleError?.message || 'Invalid role selected' } };
    }

    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
    const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
    if (!supabaseUrl || !supabaseAnonKey) {
      return { data: null, error: { message: 'Supabase environment is not configured' } };
    }

    // Use isolated auth client so signUp does not replace current admin session.
    const isolatedAuthClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storageKey: 'sb-admin-user-create-isolated',
      },
    });

    const { data: authData, error: authError } = await isolatedAuthClient.auth.signUp({
      email: userData.email,
      password: userData.password,
      options: {
        data: { name: userData.name },
      },
    });

    if (authError || !authData.user?.id) {
      return { data: null, error: { message: authError?.message || 'Failed to create auth user' } };
    }

    const resolvedRole =
      selectedRole.app_role === 'credit_officer'
        ? 'credit_officer'
        : selectedRole.app_role === 'head_of_credit'
          ? 'head_of_credit'
          : selectedRole.app_role === 'super_admin'
            ? 'super_admin'
            : 'admin';
    const resolvedLoanType =
      selectedRole.app_role === 'credit_officer'
        ? (selectedRole.loan_types?.[0] || selectedRole.loan_type || null)
        : null;
    const { data, error } = await supabase
      .from('users')
      .insert({
        id: authData.user.id,
        name: userData.name,
        email: userData.email,
        role_id: primaryRoleId,
        role: resolvedRole,
        credit_officer_loan_type: resolvedLoanType,
        status: userData.status,
      })
      .select('*')
      .single();

    if (error) {
      return { data: null, error: { message: error.message } };
    }

    const rolesError = await upsertUserRoles(authData.user.id, selectedRoleIds);
    if (rolesError) {
      return { data: null, error: rolesError };
    }

    sendWelcomeEmail(userData.email, userData.name).catch((emailError) => {
      console.error('Failed to send welcome email:', emailError);
    });

    return { data: data as User, error: null };
  } catch (error) {
    return { data: null, error: { message: error instanceof Error ? error.message : 'Failed to create user' } };
  }
}

export async function updateUser(
  id: string,
  userData: UpdateUserData
): Promise<{ data: User | null; error: ErrorLike }> {
  try {
    const selectedRoleIds = Array.from(
      new Set((userData.role_ids && userData.role_ids.length > 0 ? userData.role_ids : [userData.role_id]).filter(isNonEmptyString))
    );
    const primaryRoleId = selectedRoleIds[0] || userData.role_id;
    if (!primaryRoleId) {
      return { data: null, error: { message: 'At least one role is required' } };
    }

    const { data: selectedRole, error: roleError } = await supabase
      .from('roles')
      .select('id, app_role, loan_type, loan_types, status')
      .eq('id', primaryRoleId)
      .is('deleted_at', null)
      .single();

    if (roleError || !selectedRole || selectedRole.status !== 'active') {
      return { data: null, error: { message: roleError?.message || 'Invalid primary role selected' } };
    }

    const resolvedRole =
      selectedRole.app_role === 'credit_officer'
        ? 'credit_officer'
        : selectedRole.app_role === 'head_of_credit'
          ? 'head_of_credit'
          : selectedRole.app_role === 'super_admin'
            ? 'super_admin'
            : 'admin';
    const resolvedLoanType =
      selectedRole.app_role === 'credit_officer'
        ? (selectedRole.loan_types?.[0] || selectedRole.loan_type || null)
        : null;

    const payload: Record<string, unknown> = {
      name: userData.name,
      role_id: primaryRoleId,
      role: resolvedRole,
      credit_officer_loan_type: resolvedLoanType,
      status: userData.status,
      updated_at: new Date().toISOString(),
    };
    const { data, error } = await supabase
      .from('users')
      .update(payload)
      .eq('id', id)
      .is('deleted_at', null)
      .select('*')
      .single();

    if (error) {
      return {
        data: null,
        error: { message: error.message },
      };
    }

    const rolesError = await upsertUserRoles(id, selectedRoleIds);
    if (rolesError) {
      return { data: null, error: rolesError };
    }

    return {
      data: (data as User) || null,
      error: null,
    };
  } catch (error) {
    return { data: null, error: { message: error instanceof Error ? error.message : 'Failed to update user' } };
  }
}

export async function deleteUser(id: string): Promise<{ error: ErrorLike }> {
  try {
    const { error } = await supabase
      .from('users')
      .update({
        deleted_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .is('deleted_at', null);

    return { error: error ? { message: error.message } : null };
  } catch (error) {
    return { error: { message: error instanceof Error ? error.message : 'Failed to delete user' } };
  }
}
