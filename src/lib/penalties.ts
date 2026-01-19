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
  daily_penalty: number;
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
 * Calculate penalty for a specific date
 */
export async function calculatePenalty(
  loanId: string,
  date: string
): Promise<{ data: PenaltyCalculation | null; error: any }> {
  try {
    // Fetch loan details
    const { data: loan, error: loanError } = await supabase
      .from('loans')
      .select('contractual_due_date, penalty_rate, outstanding_principal, outstanding_interest, accrued_penalties')
      .eq('id', loanId)
      .single();

    if (loanError || !loan) {
      return { data: null, error: loanError || { message: 'Loan not found' } };
    }

    if (!loan.contractual_due_date) {
      return { data: null, error: { message: 'Loan does not have a contractual due date' } };
    }

    // Calculate days past due
    const dueDate = new Date(loan.contractual_due_date);
    const calcDate = new Date(date);
    const daysPastDue = Math.max(0, Math.floor((calcDate.getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24)));

    // Calculate outstanding balance
    const outstandingBalance = 
      (loan.outstanding_principal || 0) + 
      (loan.outstanding_interest || 0) + 
      (loan.accrued_penalties || 0);

    // Calculate daily penalty: (outstanding_balance * penalty_rate / 100) / 365
    const penaltyRate = loan.penalty_rate || 5.0;
    const dailyPenalty = (outstandingBalance * penaltyRate / 100) / 365;

    return {
      data: {
        loan_id: loanId,
        date,
        outstanding_balance: outstandingBalance,
        penalty_rate: penaltyRate,
        daily_penalty: dailyPenalty,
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
