import { supabase } from './supabase';
import { sendWelcomeEmail } from './emailService';

export interface User {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'credit_officer';
  credit_officer_loan_type: 'civil' | 'business' | 'contract' | 'private_employee' | 'group' | null;
  status: 'active' | 'inactive' | 'suspended';
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CreateUserData {
  name: string;
  email: string;
  password: string;
  role: 'admin' | 'credit_officer';
  credit_officer_loan_type?: 'civil' | 'business' | 'contract' | 'private_employee' | 'group' | null;
  status: 'active' | 'inactive' | 'suspended';
}

export interface UpdateUserData {
  name?: string;
  role?: 'admin' | 'credit_officer' | 'agent';
  credit_officer_loan_type?: 'civil' | 'business' | 'contract' | 'private_employee' | 'group' | null;
  status?: 'active' | 'inactive' | 'suspended';
}

async function callUserManagement(action: string, payload?: unknown): Promise<{ data: any; error: any }> {
  const { data, error } = await supabase.functions.invoke('admin-user-management', {
    body: { action, payload },
  });

  if (error) {
    return { data: null, error };
  }

  if (data?.error) {
    return { data: null, error: { message: data.error } };
  }

  return { data: data?.data ?? data, error: null };
}

export async function fetchUsers(): Promise<{ data: User[] | null; error: any }> {
  try {
    // Prefer direct table read to avoid hard dependency on edge function availability
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (!error) {
      return { data: (data as User[]) || [], error: null };
    }

    // Fallback to edge function list endpoint if table read is blocked by RLS
    const { data: fnData, error: fnError } = await callUserManagement('list');
    return { data: (fnData as User[]) || [], error: fnError || error };
  } catch (error) {
    return { data: null, error };
  }
}

export async function createUser(userData: CreateUserData): Promise<{ data: User | null; error: any }> {
  try {
    const { data, error } = await callUserManagement('create', userData);
    if (error) {
      return { data: null, error };
    }

    sendWelcomeEmail(userData.email, userData.name).catch((emailError) => {
      console.error('Failed to send welcome email:', emailError);
    });

    return { data: data as User, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

export async function updateUser(
  id: string,
  userData: UpdateUserData
): Promise<{ data: User | null; error: any }> {
  try {
    const payload = {
      id,
      name: userData.name,
      role: userData.role === 'agent' ? 'credit_officer' : userData.role,
      credit_officer_loan_type: userData.credit_officer_loan_type,
      status: userData.status,
    };
    const { data, error } = await callUserManagement('update', payload);
    return { data: (data as User) || null, error };
  } catch (error) {
    return { data: null, error };
  }
}

export async function deleteUser(id: string): Promise<{ error: any }> {
  try {
    const { error } = await callUserManagement('delete', { id });
    return { error };
  } catch (error) {
    return { error };
  }
}
