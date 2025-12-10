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
  monthlyPayment: number,
  termMonths: number,
  interestRate: number,
  startDate: string,
  _interestMethod: 'simple_compound' | 'true_compound' | 'reducing_balance' = 'simple_compound'
): Promise<{ error: any }> {
  try {
    const schedules: Omit<RepaymentSchedule, 'id' | 'created_at' | 'updated_at'>[] = [];
    let remainingPrincipal = principalAmount;
    
    // Flat-rate interest calculation:
    // P = Principal, R = Monthly flat rate (decimal), M = Number of months
    // monthly_interest = P * R
    // total_interest = monthly_interest * M
    const monthlyFlatRate = interestRate / 100; // Convert percentage to decimal (e.g., 9.5% = 0.095)
    const monthlyInterest = principalAmount * monthlyFlatRate;
    
    // Calculate principal per payment (equal distribution)
    const principalPerPayment = principalAmount / termMonths;
    // Interest amount is the same for all payments (flat-rate)
    const interestPerPayment = monthlyInterest;
    // Use the provided monthlyPayment which includes processing fee portion
    // This ensures consistency with the loan terms calculation

    const start = new Date(startDate);
    
    for (let i = 1; i <= termMonths; i++) {
      const dueDate = new Date(start);
      dueDate.setMonth(dueDate.getMonth() + i);
      
      // Calculate balance after this payment
      remainingPrincipal -= principalPerPayment;
      const balanceAfterPayment = Math.max(0, remainingPrincipal);

      schedules.push({
        loan_id: loanId,
        payment_number: i,
        due_date: dueDate.toISOString().split('T')[0],
        principal_amount: Math.round(principalPerPayment * 100) / 100,
        interest_amount: Math.round(interestPerPayment * 100) / 100,
        total_amount: Math.round(monthlyPayment * 100) / 100, // Use provided monthlyPayment to ensure consistency
        balance_after_payment: Math.round(balanceAfterPayment * 100) / 100,
        status: 'pending',
        paid_date: null,
        paid_amount: 0,
        penalty_amount: 0,
      });
    }

    const { error } = await supabase
      .from('repayment_schedules')
      .insert(schedules);

    return { error };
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

