import { supabase } from './supabase';

export type RoleType = 'super_admin' | 'admin' | 'credit_officer';
export type RoleStatus = 'active' | 'inactive';

export interface Role {
  id: string;
  code: string;
  name: string;
  app_role: RoleType;
  loan_type: 'civil' | 'business' | 'contract' | 'private_employee' | 'group' | null;
  is_system: boolean;
  status: RoleStatus;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CreateRoleData {
  code: string;
  name: string;
  app_role: RoleType;
  loan_type?: 'civil' | 'business' | 'contract' | 'private_employee' | 'group' | null;
  status: RoleStatus;
}

export interface UpdateRoleData {
  code?: string;
  name?: string;
  app_role?: RoleType;
  loan_type?: 'civil' | 'business' | 'contract' | 'private_employee' | 'group' | null;
  status?: RoleStatus;
}

export async function fetchRoles(): Promise<{ data: Role[] | null; error: unknown }> {
  try {
    const { data, error } = await supabase
      .from('roles')
      .select('*')
      .is('deleted_at', null)
      .order('created_at', { ascending: true });

    return { data: (data as Role[]) || [], error };
  } catch (error) {
    return { data: null, error };
  }
}

export async function createRole(roleData: CreateRoleData): Promise<{ data: Role | null; error: unknown }> {
  try {
    const { data, error } = await supabase
      .from('roles')
      .insert({
        ...roleData,
        loan_type: roleData.app_role === 'credit_officer' ? roleData.loan_type ?? null : null,
      })
      .select()
      .single();

    return { data: (data as Role) || null, error };
  } catch (error) {
    return { data: null, error };
  }
}

export async function updateRole(id: string, roleData: UpdateRoleData): Promise<{ data: Role | null; error: unknown }> {
  try {
    const payload = {
      ...roleData,
      loan_type:
        roleData.app_role && roleData.app_role !== 'credit_officer'
          ? null
          : roleData.loan_type,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from('roles')
      .update(payload)
      .eq('id', id)
      .is('deleted_at', null)
      .select()
      .single();

    return { data: (data as Role) || null, error };
  } catch (error) {
    return { data: null, error };
  }
}

export async function deleteRole(id: string): Promise<{ error: unknown }> {
  try {
    const { error } = await supabase
      .from('roles')
      .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('id', id)
      .is('is_system', false)
      .is('deleted_at', null);

    return { error };
  } catch (error) {
    return { error };
  }
}

