import { supabase } from './supabase';
import { sendWelcomeEmail } from './emailService';
import type { Role } from './roles';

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

type AdminUserManagementResponse<T> = {
  data?: T;
  error?: string;
};

async function invokeAdminUserManagement<T>(
  action: 'create' | 'update' | 'delete',
  payload: Record<string, unknown>
): Promise<{ data: T | null; error: ErrorLike }> {
  try {
    const { data, error } = await supabase.functions.invoke<AdminUserManagementResponse<T>>('admin-user-management', {
      body: { action, payload },
    });

    if (error) {
      return { data: null, error: { message: error.message } };
    }

    if (data?.error) {
      return { data: null, error: { message: data.error } };
    }

    return { data: data?.data ?? null, error: null };
  } catch (error) {
    return { data: null, error: { message: error instanceof Error ? error.message : 'Admin user request failed' } };
  }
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
    if (selectedRoleIds.length === 0) {
      return { data: null, error: { message: 'At least one role is required' } };
    }

    const response = await invokeAdminUserManagement<User>('create', {
      ...userData,
      role_id: selectedRoleIds[0],
      role_ids: selectedRoleIds,
    });

    if (response.error) {
      return response;
    }

    sendWelcomeEmail(userData.email, userData.name).catch((emailError) => {
      console.error('Failed to send welcome email:', emailError);
    });

    return response;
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

    return invokeAdminUserManagement<User>('update', {
      id,
      ...userData,
      role_id: primaryRoleId,
      role_ids: selectedRoleIds,
    });
  } catch (error) {
    return { data: null, error: { message: error instanceof Error ? error.message : 'Failed to update user' } };
  }
}

export async function deleteUser(id: string): Promise<{ error: ErrorLike }> {
  try {
    const { error } = await invokeAdminUserManagement<null>('delete', { id });
    return { error };
  } catch (error) {
    return { error: { message: error instanceof Error ? error.message : 'Failed to delete user' } };
  }
}
