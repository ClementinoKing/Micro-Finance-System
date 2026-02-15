import { getCurrentUserNetworkAware, supabase } from './supabase';
import type { Loan } from './loans';
import type { User } from './users';
import { createRepaymentJournal } from './financialJournal';
import { updateRepaymentSchedule } from './repaymentSchedules';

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
  // Joined data
  loan?: Loan;
}

export interface RepaymentScheduleWithRelations extends RepaymentSchedule {
  loan: Loan;
}

export interface Repayment {
  id: string;
  repayment_number: string;
  loan_id: string;
  schedule_id: string | null;
  payment_date: string;
  amount: number;
  principal_amount: number;
  interest_amount: number;
  penalty_amount: number;
  payment_method: 'bank_transfer' | 'mobile_money' | 'cash' | 'cheque' | 'payroll_deduction';
  reference_number: string | null;
  receipt_number: string | null;
  status: 'pending' | 'confirmed' | 'reversed' | 'failed';
  recorded_by_user_id: string | null;
  confirmed_by_user_id: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  // Joined data
  loan?: Loan;
  schedule?: RepaymentSchedule;
  recorded_by_user?: User;
  confirmed_by_user?: User;
}

export interface RepaymentWithRelations extends Repayment {
  loan: Loan;
  schedule?: RepaymentSchedule;
  recorded_by_user?: User;
  confirmed_by_user?: User;
}

export interface CreateRepaymentData {
  loan_id: string;
  schedule_id?: string | null;
  payment_date: string; // ISO date string
  amount: number;
  principal_amount: number;
  interest_amount: number;
  penalty_amount?: number;
  payment_method: 'bank_transfer' | 'mobile_money' | 'cash' | 'cheque' | 'payroll_deduction';
  reference_number?: string | null;
  receipt_number?: string | null;
  notes?: string | null;
  status?: 'pending' | 'confirmed' | 'reversed' | 'failed';
}

/**
 * Fetch all repayments with relations (excluding soft-deleted)
 * Uses regular supabase client - RLS policies handle permissions
 */
export async function fetchRepayments(): Promise<{
  data: RepaymentWithRelations[] | null;
  error: any;
}> {
  try {
    const { data, error } = await supabase
      .from('repayments')
      .select(`
        *,
        loan:loans(
          *,
          client:clients(*),
          product:loan_products(*),
          application:loan_applications(*)
        ),
        schedule:repayment_schedules(*),
        recorded_by_user:users!repayments_recorded_by_user_id_fkey(*),
        confirmed_by_user:users!repayments_confirmed_by_user_id_fkey(*)
      `)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (error) {
      return { data: null, error };
    }

    // Type the data properly
    const typedData = (data || []).map((item: any) => ({
      ...item,
      loan: item.loan as Loan,
      schedule: item.schedule as RepaymentSchedule | null,
      recorded_by_user: item.recorded_by_user as User | null,
      confirmed_by_user: item.confirmed_by_user as User | null,
    })) as RepaymentWithRelations[];

    return { data: typedData, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch a single repayment by ID with all relations
 */
export async function fetchRepayment(
  id: string
): Promise<{ data: RepaymentWithRelations | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('repayments')
      .select(`
        *,
        loan:loans(
          *,
          client:clients(*),
          product:loan_products(*),
          application:loan_applications(*)
        ),
        schedule:repayment_schedules(*),
        recorded_by_user:users!repayments_recorded_by_user_id_fkey(*),
        confirmed_by_user:users!repayments_confirmed_by_user_id_fkey(*)
      `)
      .eq('id', id)
      .is('deleted_at', null)
      .single();

    if (error) {
      return { data: null, error };
    }

    const typedData = {
      ...data,
      loan: data.loan as Loan,
      schedule: data.schedule as RepaymentSchedule | null,
      recorded_by_user: data.recorded_by_user as User | null,
      confirmed_by_user: data.confirmed_by_user as User | null,
    } as RepaymentWithRelations;

    return { data: typedData, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch repayment schedules
 * If loanId is provided, fetches schedules for that loan only
 * Otherwise, fetches all schedules with loan relations
 */
export async function fetchRepaymentSchedules(
  loanId?: string
): Promise<{
  data: RepaymentScheduleWithRelations[] | null;
  error: any;
}> {
  try {
    let query = supabase
      .from('repayment_schedules')
      .select(`
        *,
        loan:loans(
          *,
          client:clients(*),
          product:loan_products(*)
        )
      `)
      .order('due_date', { ascending: true });

    if (loanId) {
      query = query.eq('loan_id', loanId);
    }

    const { data, error } = await query;

    if (error) {
      return { data: null, error };
    }

    // Type the data properly
    const typedData = (data || []).map((item: any) => ({
      ...item,
      loan: item.loan as Loan,
    })) as RepaymentScheduleWithRelations[];

    return { data: typedData, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Generate a unique repayment number (format: REP-YYYY-NNNN)
 */
async function generateRepaymentNumber(): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `REP-${year}-`;
  
  // Get the latest repayment number for this year
  const { data, error } = await supabase
    .from('repayments')
    .select('repayment_number')
    .like('repayment_number', `${prefix}%`)
    .order('repayment_number', { ascending: false })
    .limit(1);

  if (error || !data || data.length === 0) {
    return `${prefix}0001`;
  }

  const lastNumber = data[0].repayment_number;
  const lastSequence = parseInt(lastNumber.split('-')[2] || '0', 10);
  const nextSequence = (lastSequence + 1).toString().padStart(4, '0');

  return `${prefix}${nextSequence}`;
}

/**
 * Create a new repayment
 * Auto-generates repayment_number and sets recorded_by_user_id
 */
export async function createRepayment(
  repaymentData: CreateRepaymentData
): Promise<{ data: Repayment | null; error: any }> {
  try {
    // Get the current authenticated user
    const { user, error: userError } = await getCurrentUserNetworkAware();

    if (userError || !user) {
      return {
        data: null,
        error: { message: 'User not authenticated' },
      };
    }

    // Generate repayment number
    const repayment_number = await generateRepaymentNumber();

    const { data, error } = await supabase
      .from('repayments')
      .insert({
        ...repaymentData,
        repayment_number,
        penalty_amount: repaymentData.penalty_amount ?? 0,
        status: repaymentData.status || 'pending',
        recorded_by_user_id: user.id,
      })
      .select()
      .single();

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Process a repayment (complete workflow)
 * Step 5 of lifecycle: Repayments
 * - Creates repayments row
 * - Updates repayment_schedules status to paid
 * - Updates loans aggregates
 * - Creates financial_journal with corresponding entries
 */
export async function processRepayment(
  repaymentData: CreateRepaymentData
): Promise<{ data: Repayment | null; error: any }> {
  try {
    const { user, error: userError } = await getCurrentUserNetworkAware();
    if (userError || !user) {
      return { data: null, error: { message: 'User not authenticated' } };
    }

    // 1. Create repayment record
    const repayment_number = await generateRepaymentNumber();
    const { data: repayment, error: repaymentError } = await supabase
      .from('repayments')
      .insert({
        ...repaymentData,
        repayment_number,
        penalty_amount: repaymentData.penalty_amount ?? 0,
        status: 'confirmed', // Auto-confirm for now
        recorded_by_user_id: user.id,
        confirmed_by_user_id: user.id,
      })
      .select()
      .single();

    if (repaymentError || !repayment) {
      return { data: null, error: repaymentError };
    }

    // 2. Update repayment_schedules if schedule_id provided
    if (repaymentData.schedule_id) {
      await updateRepaymentSchedule(repaymentData.schedule_id, {
        status: 'paid',
        paid_date: repaymentData.payment_date,
        paid_amount: repaymentData.amount,
      });
    }

    // 3. Update loan aggregates
    const { data: loan } = await supabase
      .from('loans')
      .select('status, total_paid, principal_paid, interest_paid, outstanding_principal, outstanding_interest, total_outstanding, payments_made, payments_remaining, total_interest, accrued_penalties')
      .eq('id', repaymentData.loan_id)
      .single();

    if (loan) {
      const newTotalPaid = (loan.total_paid || 0) + repaymentData.amount;
      const newPrincipalPaid = (loan.principal_paid || 0) + repaymentData.principal_amount;
      const newInterestPaid = (loan.interest_paid || 0) + repaymentData.interest_amount;
      const penaltyPaid = Math.min(
        loan.accrued_penalties || 0,
        repaymentData.penalty_amount || 0
      );
      const newOutstandingPrincipal = Math.max(0, (loan.outstanding_principal || 0) - repaymentData.principal_amount);
      const newPaymentsMade = (loan.payments_made || 0) + 1;
      const newPaymentsRemaining = Math.max(0, (loan.payments_remaining || 0) - 1);

      // Recalculate outstanding interest
      const newOutstandingInterest = Math.max(0, (loan.total_interest || 0) - newInterestPaid);
      const newAccruedPenalties = Math.max(0, (loan.accrued_penalties || 0) - penaltyPaid);
      const newTotalOutstanding = newOutstandingPrincipal + newOutstandingInterest + newAccruedPenalties;

      // Update next_payment_date if there are remaining payments
      let nextPaymentDate = null;
      if (newPaymentsRemaining > 0) {
        const { data: nextSchedule } = await supabase
          .from('repayment_schedules')
          .select('due_date')
          .eq('loan_id', repaymentData.loan_id)
          .in('status', ['pending', 'overdue'])
          .order('due_date', { ascending: true })
          .limit(1)
          .single();
        
        nextPaymentDate = nextSchedule?.due_date || null;
      }

      // Update loan status to completed if fully paid
      let newStatus = loan.status;
      if (newTotalOutstanding <= 0 && newPaymentsRemaining === 0 && newAccruedPenalties <= 0) {
        newStatus = 'completed';
      }

      await supabase
        .from('loans')
        .update({
          total_paid: newTotalPaid,
          principal_paid: newPrincipalPaid,
          interest_paid: newInterestPaid,
          outstanding_principal: newOutstandingPrincipal,
          outstanding_interest: newOutstandingInterest,
          accrued_penalties: newAccruedPenalties,
          total_outstanding: newTotalOutstanding,
          payments_made: newPaymentsMade,
          payments_remaining: newPaymentsRemaining,
          last_payment_date: repaymentData.payment_date,
          next_payment_date: nextPaymentDate,
          status: newStatus,
          days_overdue: 0, // Reset overdue when payment is made
          updated_at: new Date().toISOString(),
        })
        .eq('id', repaymentData.loan_id);
    }

    // 4. Create financial journal entry
    const { error: journalError } = await createRepaymentJournal(
      repayment.id,
      repaymentData.loan_id,
      repaymentData.principal_amount,
      repaymentData.interest_amount,
      repaymentData.penalty_amount ?? 0
    );

    if (journalError) {
      console.error('Failed to create repayment journal:', journalError);
      // Don't fail the repayment, but log the error
    }

    return { data: repayment, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Confirm a repayment (admin only)
 * Updates repayment status to 'confirmed' and sets confirmed_by_user_id
 */
export async function confirmRepayment(
  repaymentId: string
): Promise<{ data: Repayment | null; error: any }> {
  try {
    // Get the current authenticated user
    const { user, error: userError } = await getCurrentUserNetworkAware();

    if (userError || !user) {
      return {
        data: null,
        error: { message: 'User not authenticated' },
      };
    }

    // Update repayment status to confirmed
    const { data, error } = await supabase
      .from('repayments')
      .update({
        status: 'confirmed',
        confirmed_by_user_id: user.id,
        updated_at: new Date().toISOString(),
      })
      .eq('id', repaymentId)
      .select()
      .single();

    if (error) {
      return { data: null, error };
    }

    return { data, error: null };
  } catch (error) {
    return { data: null, error };
  }
}
