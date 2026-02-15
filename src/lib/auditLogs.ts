import { getCurrentUserNetworkAware, supabase } from './supabase';
import type { User } from './users';

export type AuditEventType =
  | 'penalty_accrual'
  | 'status_change'
  | 'notice_issued'
  | 'threshold_flag'
  | 'manual_override'
  | 'collateral_endorsed'
  | 'disbursement'
  | 'repayment'
  | 'extension'
  | 'other';

export interface LoanAuditLog {
  id: string;
  loan_id: string;
  event_type: AuditEventType;
  event_description: string;
  old_value: Record<string, any> | null;
  new_value: Record<string, any> | null;
  changed_by_user_id: string | null;
  created_at: string;
  // Joined data
  changed_by_user?: User | null;
}

export interface LoanAuditLogWithRelations extends LoanAuditLog {
  changed_by_user: User | null;
}

/** Generic audit log shape for the Audit Logs page (loan-centric for now) */
export interface AuditLog {
  id: string;
  created_at: string;
  user_id?: string | null;
  action: string;
  entity_type?: string | null;
  entity_id?: string | null;
}

export interface AuditLogFilters {
  action?: string;
}

/** Format date for audit log display */
export function formatAuditDate(dateStr: string): string {
  const d = new Date(dateStr);
  return d.toLocaleString(undefined, {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

/** Human-readable label for audit action/event type */
export function getActionLabel(action: string): string {
  const labels: Record<string, string> = {
    penalty_accrual: 'Penalty accrual',
    status_change: 'Status change',
    notice_issued: 'Notice issued',
    threshold_flag: 'Threshold flag',
    manual_override: 'Manual override',
    collateral_endorsed: 'Collateral endorsed',
    disbursement: 'Disbursement',
    repayment: 'Repayment',
    extension: 'Extension',
    other: 'Other',
  };
  return labels[action] ?? action.replace(/_/g, ' ');
}

/**
 * Fetch audit logs for the global Audit Logs page (loan events only for now)
 */
export async function fetchAuditLogs(
  filters: AuditLogFilters,
  limit: number,
  offset: number
): Promise<{ data: AuditLog[] | null; error: { message: string } | null; count: number | null }> {
  try {
    let q = supabase
      .from('loan_audit_logs')
      .select('id, event_type, event_description, loan_id, changed_by_user_id, created_at', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);
    if (filters.action?.trim()) {
      q = q.eq('event_type', filters.action.trim());
    }
    const { data, error, count } = await q;

    if (error) {
      return { data: null, error: { message: error.message }, count: null };
    }

    const logs: AuditLog[] = (data || []).map((row: any) => ({
      id: row.id,
      created_at: row.created_at,
      user_id: row.changed_by_user_id,
      action: row.event_type,
      entity_type: 'loan',
      entity_id: row.loan_id,
    }));

    return { data: logs, error: null, count: count ?? 0 };
  } catch (err: any) {
    return { data: null, error: { message: err?.message ?? 'Failed to fetch' }, count: null };
  }
}

/**
 * Fetch all audit logs for a loan
 */
export async function fetchLoanAuditLogs(
  loanId: string
): Promise<{ data: LoanAuditLogWithRelations[] | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('loan_audit_logs')
      .select(`
        *,
        changed_by_user:users!loan_audit_logs_changed_by_user_id_fkey(*)
      `)
      .eq('loan_id', loanId)
      .order('created_at', { ascending: false });

    if (error) {
      return { data: null, error };
    }

    const typedData = (data || []).map((item: any) => ({
      ...item,
      changed_by_user: item.changed_by_user as User | null,
    })) as LoanAuditLogWithRelations[];

    return { data: typedData, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch audit logs by event type
 */
export async function fetchLoanAuditLogsByEventType(
  loanId: string,
  eventType: AuditEventType
): Promise<{ data: LoanAuditLogWithRelations[] | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('loan_audit_logs')
      .select(`
        *,
        changed_by_user:users!loan_audit_logs_changed_by_user_id_fkey(*)
      `)
      .eq('loan_id', loanId)
      .eq('event_type', eventType)
      .order('created_at', { ascending: false });

    if (error) {
      return { data: null, error };
    }

    const typedData = (data || []).map((item: any) => ({
      ...item,
      changed_by_user: item.changed_by_user as User | null,
    })) as LoanAuditLogWithRelations[];

    return { data: typedData, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Create an audit log entry
 */
export async function logLoanEvent(
  loanId: string,
  eventType: AuditEventType,
  description: string,
  oldValue: Record<string, any> | null = null,
  newValue: Record<string, any> | null = null,
  userId: string | null = null
): Promise<{ data: LoanAuditLog | null; error: any }> {
  try {
    // If userId not provided, try to get current user
    let finalUserId = userId;
    if (!finalUserId) {
      const { user } = await getCurrentUserNetworkAware();
      finalUserId = user?.id || null;
    }

    const { data: logEntry, error } = await supabase
      .from('loan_audit_logs')
      .insert({
        loan_id: loanId,
        event_type: eventType,
        event_description: description,
        old_value: oldValue,
        new_value: newValue,
        changed_by_user_id: finalUserId,
      })
      .select()
      .single();

    if (error) {
      return { data: null, error };
    }

    return { data: logEntry, error: null };
  } catch (error) {
    return { data: null, error };
  }
}
