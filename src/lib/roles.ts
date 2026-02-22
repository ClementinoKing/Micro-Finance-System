import { supabase } from './supabase';

export type RoleType = 'super_admin' | 'admin' | 'credit_officer' | 'head_of_credit';
export type RoleStatus = 'active' | 'inactive';

export interface Role {
  id: string;
  code: string;
  name: string;
  app_role: RoleType;
  loan_type: 'civil' | 'business' | 'contract' | 'private_employee' | 'group' | null;
  loan_types: Array<'civil' | 'business' | 'contract' | 'private_employee' | 'group'>;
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
  loan_types?: Array<'civil' | 'business' | 'contract' | 'private_employee' | 'group'>;
  status: RoleStatus;
}

export interface UpdateRoleData {
  code?: string;
  name?: string;
  app_role?: RoleType;
  loan_type?: 'civil' | 'business' | 'contract' | 'private_employee' | 'group' | null;
  loan_types?: Array<'civil' | 'business' | 'contract' | 'private_employee' | 'group'>;
  status?: RoleStatus;
}

export async function fetchRoles(): Promise<{ data: Role[] | null; error: unknown }> {
  try {
    const { data, error } = await supabase
      .from('roles')
      .select('*')
      .is('deleted_at', null)
      .order('created_at', { ascending: true });

    const normalized = ((data as Role[]) || []).map((role) => ({
      ...role,
      loan_types: role.loan_types && role.loan_types.length > 0
        ? role.loan_types
        : (role.loan_type ? [role.loan_type] : []),
    }));

    return { data: normalized, error };
  } catch (error) {
    return { data: null, error };
  }
}

export async function createRole(roleData: CreateRoleData): Promise<{ data: Role | null; error: unknown }> {
  try {
    const normalizedLoanTypes = (roleData.loan_types || []).filter(Boolean);
    const { data, error } = await supabase
      .from('roles')
      .insert({
        ...roleData,
        loan_types: roleData.app_role === 'credit_officer' ? normalizedLoanTypes : [],
        loan_type:
          roleData.app_role === 'credit_officer'
            ? (normalizedLoanTypes[0] ?? roleData.loan_type ?? null)
            : null,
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
    const normalizedLoanTypes = (roleData.loan_types || []).filter(Boolean);
    const payload = {
      ...roleData,
      loan_types:
        roleData.app_role && roleData.app_role !== 'credit_officer'
          ? []
          : normalizedLoanTypes,
      loan_type:
        roleData.app_role && roleData.app_role !== 'credit_officer'
          ? null
          : (normalizedLoanTypes[0] ?? roleData.loan_type ?? null),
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
