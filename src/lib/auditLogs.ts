import { supabase } from './supabase';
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
  changed_by_user?: User;
}

export interface LoanAuditLogWithRelations extends LoanAuditLog {
  changed_by_user: User | null;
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
      const { data: { user } } = await supabase.auth.getUser();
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
