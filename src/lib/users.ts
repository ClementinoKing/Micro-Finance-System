import { supabase } from './supabase';
import { sendWelcomeEmail } from './emailService';
import type { Role } from './roles';
import { createClient } from '@supabase/supabase-js';

type ErrorLike = { message?: string } | null;

export interface User {
  id: string;
  name: string;
  email: string;
  role_id: string | null;
  role: 'admin' | 'credit_officer';
  credit_officer_loan_type: 'civil' | 'business' | 'contract' | 'private_employee' | 'group' | null;
  status: 'active' | 'inactive' | 'suspended';
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  role_info?: Pick<Role, 'id' | 'name' | 'code' | 'app_role' | 'loan_type' | 'status'> | null;
}

export interface CreateUserData {
  name: string;
  email: string;
  password: string;
  role_id: string;
  status: 'active' | 'inactive' | 'suspended';
  role_permission_ids?: string[];
}

export interface UpdateUserData {
  name?: string;
  role_id?: string;
  status?: 'active' | 'inactive' | 'suspended';
  role_permission_ids?: string[];
}

export async function fetchUsers(): Promise<{ data: User[] | null; error: ErrorLike }> {
  try {
    const joinedQuery = await supabase
      .from('users')
      .select('*, role_info:roles(id, code, name, app_role, loan_type, status)')
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (!joinedQuery.error) {
      return { data: (joinedQuery.data as User[]) || [], error: null };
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
    const { data: selectedRole, error: roleError } = await supabase
      .from('roles')
      .select('id, app_role, loan_type, status')
      .eq('id', userData.role_id)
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

    const resolvedRole = selectedRole.app_role === 'credit_officer' ? 'credit_officer' : 'admin';
    const resolvedLoanType = selectedRole.app_role === 'credit_officer' ? selectedRole.loan_type : null;

    const { data, error } = await supabase
      .from('users')
      .insert({
        id: authData.user.id,
        name: userData.name,
        email: userData.email,
        role_id: userData.role_id,
        role: resolvedRole,
        credit_officer_loan_type: resolvedLoanType,
        status: userData.status,
      })
      .select('*')
      .single();

    if (error) {
      return { data: null, error: { message: error.message } };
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
    const payload: Record<string, unknown> = {
      name: userData.name,
      role_id: userData.role_id,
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

    return {
      data: (data as User) || null,
      error: error ? { message: error.message } : null,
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
