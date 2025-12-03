import { supabase, supabaseAdmin } from './supabase';

export interface AuditLog {
  id: string;
  user_id: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  old_values: Record<string, any> | null;
  new_values: Record<string, any> | null;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
}

export interface AuditLogFilters {
  user_id?: string;
  action?: string;
  entity_type?: string;
  entity_id?: string;
  start_date?: string;
  end_date?: string;
}

/**
 * Fetch audit logs with optional filters
 * Uses admin client to bypass RLS for admin operations
 */
export async function fetchAuditLogs(
  filters?: AuditLogFilters,
  limit: number = 100,
  offset: number = 0
): Promise<{ data: AuditLog[] | null; error: any; count: number | null }> {
  try {
    // Use admin client to bypass RLS for admin operations
    const client = supabaseAdmin || supabase;

    let query = client
      .from('audit_logs')
      .select('*', { count: 'exact' });

    // Apply filters
    if (filters?.user_id) {
      query = query.eq('user_id', filters.user_id);
    }
    if (filters?.action) {
      query = query.eq('action', filters.action);
    }
    if (filters?.entity_type) {
      query = query.eq('entity_type', filters.entity_type);
    }
    if (filters?.entity_id) {
      query = query.eq('entity_id', filters.entity_id);
    }
    if (filters?.start_date) {
      query = query.gte('created_at', filters.start_date);
    }
    if (filters?.end_date) {
      query = query.lte('created_at', filters.end_date);
    }

    // Order by created_at descending (newest first)
    query = query.order('created_at', { ascending: false });

    // Apply pagination
    query = query.range(offset, offset + limit - 1);

    const { data, error, count } = await query;

    return { data, error, count };
  } catch (error) {
    return { data: null, error, count: null };
  }
}

/**
 * Get action label for display
 */
export function getActionLabel(action: string): string {
  const labels: Record<string, string> = {
    create: 'Create',
    update: 'Update',
    delete: 'Delete',
    login: 'Login',
    logout: 'Logout',
    view: 'View',
  };
  return labels[action.toLowerCase()] || action;
}

/**
 * Format date for display
 */
export function formatAuditDate(dateString: string): string {
  const date = new Date(dateString);
  return date.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

