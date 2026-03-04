import { supabase } from './supabase';

export interface RepaymentSchedule {
  id: string;
  loan_id: string;
  payment_number: number;
  due_date: string;
  principal_amount: number;
  interest_amount: number;
  total_amount: number;
  balance_after_payment: number;
  status: 'pending' | 'paid' | 'overdue' | 'skipped' | 'partial';
  paid_date: string | null;
  paid_amount: number;
  penalty_amount: number;
  created_at: string;
  updated_at: string;
}

/**
 * Generate repayment schedules for a loan
 * Creates one row per payment_number with due dates & amounts
 * Step 3 of lifecycle: When loan is created, generates repayment_schedules
 * Uses flat-rate interest calculation method
 */
export async function generateRepaymentSchedules(
  loanId: string,
  principalAmount: number,
  termMonths: number,
  interestRate: number,
  startDate: string,
  interestMethod: 'simple_compound' | 'true_compound' | 'reducing_balance' = 'simple_compound',
  options?: {
    paymentNumberOffset?: number;
    replaceUnpaid?: boolean;
    repaymentStartDelayDays?: number;
  }
): Promise<{ error: any }> {
  try {
    const { error: rpcError } = await supabase.rpc('create_repayment_schedule', {
      p_loan_id: loanId,
      p_principal: principalAmount,
      p_interest_rate: interestRate,
      p_term_months: termMonths,
      p_first_due_date: startDate,
      p_interest_method: interestMethod,
      p_repayment_start_delay_days: options?.repaymentStartDelayDays ?? 0,
      p_payment_number_offset: options?.paymentNumberOffset ?? 0,
      p_replace_unpaid: options?.replaceUnpaid ?? false,
    });

    if (rpcError) {
      return { error: rpcError };
    }
    return { error: null };
  } catch (error) {
    return { error };
  }
}

/**
 * Fetch repayment schedules for a loan
 */
export async function fetchRepaymentSchedules(
  loanId: string
): Promise<{ data: RepaymentSchedule[] | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('repayment_schedules')
      .select('*')
      .eq('loan_id', loanId)
      .order('payment_number', { ascending: true });

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Update repayment schedule status
 */
export async function updateRepaymentSchedule(
  scheduleId: string,
  updates: {
    status?: RepaymentSchedule['status'];
    paid_date?: string | null;
    paid_amount?: number;
    penalty_amount?: number;
  }
): Promise<{ data: RepaymentSchedule | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('repayment_schedules')
      .update({
        ...updates,
        updated_at: new Date().toISOString(),
      })
      .eq('id', scheduleId)
      .select()
      .single();

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Mark an unpaid schedule row as overdue.
 * Intended for backdated-loan quick actions on Loan Detail.
 */
export async function markRepaymentScheduleAsOverdue(
  scheduleId: string
): Promise<{ data: RepaymentSchedule | null; error: any }> {
  try {
    const { data: schedule, error: scheduleError } = await supabase
      .from('repayment_schedules')
      .select('*')
      .eq('id', scheduleId)
      .single();

    if (scheduleError || !schedule) {
      return { data: null, error: scheduleError || { message: 'Repayment schedule not found' } };
    }

    if (schedule.status === 'paid') {
      return { data: null, error: { message: 'Paid schedules cannot be marked overdue' } };
    }

    if (schedule.status === 'overdue') {
      return { data: schedule as RepaymentSchedule, error: null };
    }

    return await updateRepaymentSchedule(scheduleId, {
      status: 'overdue',
      paid_date: null,
    });
  } catch (error) {
    return { data: null, error };
  }
}
