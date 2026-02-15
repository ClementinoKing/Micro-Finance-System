import { supabase } from './supabase';

export interface Permission {
  id: string;
  code: string;
  name: string;
  description: string | null;
  category: string;
}

export async function fetchPermissions(): Promise<{ data: Permission[] | null; error: unknown }> {
  try {
    const { data, error } = await supabase
      .from('permissions')
      .select('*')
      .order('category', { ascending: true })
      .order('code', { ascending: true });

    return { data: (data as Permission[]) || [], error };
  } catch (error) {
    return { data: null, error };
  }
}

export async function fetchRolePermissionIds(roleId: string): Promise<{ data: string[]; error: unknown }> {
  try {
    const { data, error } = await supabase
      .from('role_permissions')
      .select('permission_id')
      .eq('role_id', roleId);

    if (error) return { data: [], error };
    return { data: (data || []).map((item) => item.permission_id as string), error: null };
  } catch (error) {
    return { data: [], error };
  }
}

export async function upsertRolePermissions(
  roleId: string,
  permissionIds: string[]
): Promise<{ error: unknown }> {
  try {
    const uniqueIds = Array.from(new Set(permissionIds));

    const { error: deleteError } = await supabase
      .from('role_permissions')
      .delete()
      .eq('role_id', roleId);

    if (deleteError) return { error: deleteError };

    if (uniqueIds.length === 0) return { error: null };

    const rows = uniqueIds.map((permissionId) => ({ role_id: roleId, permission_id: permissionId }));
    const { error: insertError } = await supabase.from('role_permissions').insert(rows);
    return { error: insertError };
  } catch (error) {
    return { error };
  }
}

