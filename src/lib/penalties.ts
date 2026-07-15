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

export async function fetchPenaltyAccruals(
  loanId: string
): Promise<{ data: PenaltyAccrual[] | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('penalty_accruals')
      .select('*')
      .eq('loan_id', loanId)
      .order('accrual_date', { ascending: false });

    return { data: data || [], error };
  } catch (error) {
    return { data: null, error };
  }
}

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

    return { data: data || [], error };
  } catch (error) {
    return { data: null, error };
  }
}

export async function calculatePenalty(
  loanId: string,
  date: string
): Promise<{ data: PenaltyCalculation | null; error: any }> {
  try {
    const { data: loan, error: loanError } = await supabase
      .from('loans')
      .select('penalty_rate, grace_period_days, contractual_due_date, outstanding_principal, outstanding_interest, accrued_penalties, product_id')
      .eq('id', loanId)
      .single();

    if (loanError || !loan) {
      return { data: null, error: loanError || { message: 'Loan not found' } };
    }

    let productPenaltyRate: number | null = null;
    let productGraceDays: number | null = null;
    if (loan.product_id) {
      const { data: product } = await supabase
        .from('loan_products')
        .select('penalty_rate, grace_period_days')
        .eq('id', loan.product_id)
        .single();
      productPenaltyRate = Number(product?.penalty_rate ?? NaN);
      productGraceDays = Number(product?.grace_period_days ?? NaN);
    }

    const calcDate = new Date(date);
    const asOfDate = calcDate.toISOString().split('T')[0];
    const principalInterestOutstanding = Math.max(
      0,
      Number(loan.outstanding_principal || 0) + Number(loan.outstanding_interest || 0)
    );
    const { data: historyRows } = await supabase
      .from('penalty_accruals')
      .select('penalty_amount')
      .eq('loan_id', loanId);
    const accruedFromHistory = (historyRows || []).reduce(
      (sum, row) => sum + Number(row.penalty_amount || 0),
      0
    );
    const accruedPenalties = Math.max(0, Number(loan.accrued_penalties || 0), accruedFromHistory);
    const compoundedOutstanding = principalInterestOutstanding + accruedPenalties;
    const penaltyRate = Number.isFinite(productPenaltyRate)
      ? Number(productPenaltyRate)
      : Number(loan.penalty_rate || 5.0);
    const graceDays = Number.isFinite(productGraceDays)
      ? Number(productGraceDays)
      : Number(loan.grace_period_days || 5);

    const contractualDueDate = loan.contractual_due_date
      ? new Date(`${loan.contractual_due_date}T00:00:00`)
      : null;
    const daysPastDue = (compoundedOutstanding <= 0 || !contractualDueDate || asOfDate < loan.contractual_due_date)
      ? 0
      : Math.max(0, Math.floor((calcDate.getTime() - contractualDueDate.getTime()) / 86400000));
    const monthlyPenalty = daysPastDue >= graceDays
      ? compoundedOutstanding * penaltyRate / 100
      : 0;

    return {
      data: {
        loan_id: loanId,
        date,
        outstanding_balance: compoundedOutstanding,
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

export async function getTotalAccruedPenalties(
  loanId: string
): Promise<{ data: number | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('penalty_accruals')
      .select('penalty_amount')
      .eq('loan_id', loanId);

    if (error) return { data: null, error };
    return { data: (data || []).reduce((sum, row) => sum + Number(row.penalty_amount || 0), 0), error: null };
  } catch (error) {
    return { data: null, error };
  }
}

export async function calculatePenaltiesToCurrentDate(): Promise<{ data: any; error: any }> {
  try {
    const { data, error } = await supabase.rpc('evaluate_loans_daily');
    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}
