import { supabase } from './supabase';

export interface PenaltyAccrual {
  id: string;
  loan_id: string;
  accrual_date: string;
  outstanding_balance: number;
  penalty_rate: number;
  penalty_amount: number;
  days_past_due: number;
  created_at: string;
}

export interface PenaltyCalculation {
  loan_id: string;
  date: string;
  outstanding_balance: number;
  penalty_rate: number;
  monthly_penalty: number;
  days_past_due: number;
}

/**
 * Fetch all penalty accruals for a loan
 */
export async function fetchPenaltyAccruals(
  loanId: string
): Promise<{ data: PenaltyAccrual[] | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('penalty_accruals')
      .select('*')
      .eq('loan_id', loanId)
      .order('accrual_date', { ascending: false });

    if (error) {
      return { data: null, error };
    }

    return { data: data || [], error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch penalty accruals for a date range
 */
export async function fetchPenaltyAccrualsByDateRange(
  loanId: string,
  startDate: string,
  endDate: string
): Promise<{ data: PenaltyAccrual[] | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('penalty_accruals')
      .select('*')
      .eq('loan_id', loanId)
      .gte('accrual_date', startDate)
      .lte('accrual_date', endDate)
      .order('accrual_date', { ascending: true });

    if (error) {
      return { data: null, error };
    }

    return { data: data || [], error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Calculate monthly penalty for a specific date
 * Uses missed repayment schedules as the penalty base.
 */
export async function calculatePenalty(
  loanId: string,
  date: string
): Promise<{ data: PenaltyCalculation | null; error: any }> {
  try {
    // Fetch loan details
    const { data: loan, error: loanError } = await supabase
      .from('loans')
      .select('penalty_rate')
      .eq('id', loanId)
      .single();

    if (loanError || !loan) {
      return { data: null, error: loanError || { message: 'Loan not found' } };
    }

    // Base penalty on currently missed repayments
    const calcDate = new Date(date);
    const dateOnly = calcDate.toISOString().split('T')[0];
    const { data: missedSchedules, error: scheduleError } = await supabase
      .from('repayment_schedules')
      .select('due_date, total_amount, paid_amount, status')
      .eq('loan_id', loanId)
      .lt('due_date', dateOnly)
      .in('status', ['pending', 'overdue', 'partial']);

    if (scheduleError) {
      return { data: null, error: scheduleError };
    }

    const schedules = missedSchedules || [];
    const outstandingBalance = schedules.reduce((sum, schedule) => {
      const remaining = Math.max(0, (schedule.total_amount || 0) - (schedule.paid_amount || 0));
      return sum + remaining;
    }, 0);

    const oldestDueDate = schedules.reduce<Date | null>((oldest, schedule) => {
      const due = new Date(schedule.due_date);
      if (!oldest || due.getTime() < oldest.getTime()) return due;
      return oldest;
    }, null);
    const daysPastDue = oldestDueDate
      ? Math.max(0, Math.floor((calcDate.getTime() - oldestDueDate.getTime()) / (1000 * 60 * 60 * 24)))
      : 0;

    // Monthly penalty: outstanding missed repayment balance x penalty rate
    const penaltyRate = loan.penalty_rate || 5.0;
    const monthlyPenalty = (outstandingBalance * penaltyRate / 100);

    return {
      data: {
        loan_id: loanId,
        date,
        outstanding_balance: outstandingBalance,
        penalty_rate: penaltyRate,
        monthly_penalty: monthlyPenalty,
        days_past_due: daysPastDue,
      },
      error: null,
    };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Get total accrued penalties for a loan
 */
export async function getTotalAccruedPenalties(
  loanId: string
): Promise<{ data: number | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('penalty_accruals')
      .select('penalty_amount')
      .eq('loan_id', loanId);

    if (error) {
      return { data: null, error };
    }

    const total = (data || []).reduce((sum, accrual) => sum + accrual.penalty_amount, 0);
    return { data: total, error: null };
  } catch (error) {
    return { data: null, error };
  }
}
