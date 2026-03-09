import { getCurrentUserNetworkAware, supabase } from './supabase';
import type { Loan } from './loans';
import type { User } from './users';
import { createRepaymentJournal } from './financialJournal';
import {
  applyLoanTypeFilter,
  getPortfolioScopeContext,
  isCreditOfficerPortfolioScoped,
} from './portfolioScope';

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
  received_amount: number;
  principal_amount: number;
  interest_amount: number;
  penalty_amount: number;
  payment_method: 'bank_transfer' | 'mobile_money' | 'cash' | 'cheque' | 'payroll_deduction';
  payment_state: 'full' | 'partial';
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
  received_amount?: number;
  principal_amount: number;
  interest_amount: number;
  penalty_amount?: number;
  payment_method: 'bank_transfer' | 'mobile_money' | 'cash' | 'cheque' | 'payroll_deduction';
  payment_state?: 'full' | 'partial';
  reference_number?: string | null;
  receipt_number?: string | null;
  notes?: string | null;
  status?: 'pending' | 'confirmed' | 'reversed' | 'failed';
}

async function notifyRepaymentPendingConfirmation(repaymentId: string): Promise<void> {
  try {
    const { error } = await supabase.functions.invoke('notify-repayment-pending-confirmation', {
      body: { repayment_id: repaymentId },
    });
    if (error) {
      console.warn('Failed to send pending repayment notification:', error.message || error);
    }
  } catch (error) {
    console.warn('Failed to invoke pending repayment notification:', error);
  }
}

type QuickRecordRole = 'admin' | 'super_admin' | 'credit_officer' | 'head_of_credit' | null | undefined;

function roundTo2(value: number): number {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

function toDateOnly(value: string): string {
  return value.includes('T') ? value.split('T')[0] : value;
}

function getRemainingSplit(
  schedule: RepaymentSchedule,
  requestedAmount?: number
): {
  remainingAmount: number;
  amount: number;
  principal: number;
  interest: number;
  penalty: number;
} {
  const total = Number(schedule.total_amount || 0);
  const paid = Math.max(0, Number(schedule.paid_amount || 0));
  const remaining = Math.max(total - paid, 0);

  if (remaining <= 0 || total <= 0) {
    return { remainingAmount: 0, amount: 0, principal: 0, interest: 0, penalty: 0 };
  }

  const requested = Number(requestedAmount ?? remaining);
  if (!Number.isFinite(requested) || requested <= 0) {
    return { remainingAmount: remaining, amount: 0, principal: 0, interest: 0, penalty: 0 };
  }
  const amountToAllocate = roundTo2(Math.min(requested, remaining));

  const principalWeight = Number(schedule.principal_amount || 0) / total;
  const interestWeight = Number(schedule.interest_amount || 0) / total;
  const penaltyWeight = Number(schedule.penalty_amount || 0) / total;

  const principal = roundTo2(amountToAllocate * principalWeight);
  const interest = roundTo2(amountToAllocate * interestWeight);
  const preliminaryPenalty = roundTo2(amountToAllocate * penaltyWeight);
  const diff = roundTo2(amountToAllocate - (principal + interest + preliminaryPenalty));
  const penalty = roundTo2(Math.max(0, preliminaryPenalty + diff));

  return {
    remainingAmount: roundTo2(remaining),
    amount: amountToAllocate,
    principal,
    interest,
    penalty,
  };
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
    const { data: scopeContext, error: scopeError } = await getPortfolioScopeContext();
    if (scopeError || !scopeContext) {
      return { data: null, error: scopeError ?? { message: 'Unable to resolve user scope' } };
    }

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

    if (!isCreditOfficerPortfolioScoped(scopeContext)) {
      return { data: typedData, error: null };
    }

    const filtered = applyLoanTypeFilter(
      typedData,
      (item) => item.loan?.product?.type ?? null,
      scopeContext.creditOfficerLoanType
    );

    return { data: filtered, error: null };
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
    const { data: scopeContext, error: scopeError } = await getPortfolioScopeContext();
    if (scopeError || !scopeContext) {
      return { data: null, error: scopeError ?? { message: 'Unable to resolve user scope' } };
    }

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

    if (!isCreditOfficerPortfolioScoped(scopeContext)) {
      return { data: typedData, error: null };
    }

    if (!scopeContext.creditOfficerLoanType || typedData.loan?.product?.type !== scopeContext.creditOfficerLoanType) {
      return { data: null, error: { message: 'Repayment not found' } };
    }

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
    const { data: scopeContext, error: scopeError } = await getPortfolioScopeContext();
    if (scopeError || !scopeContext) {
      return { data: null, error: scopeError ?? { message: 'Unable to resolve user scope' } };
    }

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

    if (!isCreditOfficerPortfolioScoped(scopeContext)) {
      return { data: typedData, error: null };
    }

    const filtered = applyLoanTypeFilter(
      typedData,
      (item) => item.loan?.product?.type ?? null,
      scopeContext.creditOfficerLoanType
    );

    return { data: filtered, error: null };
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
        received_amount: repaymentData.received_amount ?? repaymentData.amount,
        penalty_amount: repaymentData.penalty_amount ?? 0,
        payment_state: repaymentData.payment_state ?? 'full',
        status: repaymentData.status || 'pending',
        recorded_by_user_id: user.id,
      })
      .select()
      .single();

    if (!error && data?.id) {
      const createdStatus = data.status || repaymentData.status || 'pending';
      if (createdStatus === 'pending') {
        await notifyRepaymentPendingConfirmation(data.id);
      }
    }

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Record a repayment as pending.
 * Loan lifecycle and balances are updated only on admin confirmation.
 */
export async function processRepayment(
  repaymentData: CreateRepaymentData
): Promise<{ data: Repayment | null; error: any }> {
  try {
    const { data, error } = await createRepayment({
      ...repaymentData,
      status: 'pending',
    });
    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Confirm a repayment (super admin/admin)
 * Updates repayment status to 'confirmed' and sets confirmed_by_user_id
 */
export async function confirmRepayment(
  repaymentId: string
): Promise<{ data: Repayment | null; error: any }> {
  try {
    const { user, error: userError } = await getCurrentUserNetworkAware();

    if (userError || !user) {
      return {
        data: null,
        error: { message: 'User not authenticated' },
      };
    }

    const { data: rpcData, error: rpcError } = await supabase.rpc('confirm_repayment', {
      p_repayment_id: repaymentId,
    });

    let repayment: any = null;

    if (rpcError) {
      // Backward-compatible fallback for environments where confirm_repayment RPC
      // has not been deployed yet.
      const rpcMissing =
        rpcError.code === 'PGRST202' ||
        String(rpcError.message || '').toLowerCase().includes('could not find the function') ||
        String(rpcError.message || '').toLowerCase().includes('not found');

      if (!rpcMissing) {
        return { data: null, error: rpcError };
      }

      const { data: updatedRepayment, error: updateError } = await supabase
        .from('repayments')
        .update({
          status: 'confirmed',
          confirmed_by_user_id: user.id,
          updated_at: new Date().toISOString(),
        })
        .eq('id', repaymentId)
        .select()
        .single();

      if (updateError || !updatedRepayment) {
        return { data: null, error: updateError || { message: 'Failed to confirm repayment' } };
      }

      repayment = updatedRepayment;
    } else if (!rpcData) {
      return { data: null, error: { message: 'Failed to confirm repayment' } };
    } else {
      repayment = Array.isArray(rpcData) ? rpcData[0] : rpcData;
    }

    const { data: existingJournal, error: existingJournalError } = await supabase
      .from('financial_journal')
      .select('id')
      .eq('related_entity_type', 'repayment')
      .eq('related_entity_id', repayment.id)
      .limit(1)
      .maybeSingle();

    if (existingJournalError) {
      return { data: null, error: existingJournalError };
    }

    if (existingJournal) {
      return { data: repayment, error: null };
    }

    const { error: journalError } = await createRepaymentJournal(
      repayment.id,
      repayment.loan_id,
      repayment.principal_amount ?? 0,
      repayment.interest_amount ?? 0,
      repayment.penalty_amount ?? 0
    );

    if (journalError) {
      console.error('Failed to create repayment journal:', journalError);
    }

    return { data: repayment, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Quick-record repayment for a specific schedule row.
 * For admins/super-admins this auto-confirms immediately.
 */
export async function quickRecordSchedulePayment(
  schedule: RepaymentSchedule,
  loan: Pick<Loan, 'id'>,
  actorRole: QuickRecordRole,
  options?: {
    amountOverride?: number;
    paymentDateOverride?: string;
    notes?: string;
  }
): Promise<{ data: Repayment | null; error: any; confirmed: boolean }> {
  try {
    const split = getRemainingSplit(schedule, options?.amountOverride);
    if (Number(options?.amountOverride ?? 0) > split.remainingAmount + 0.01) {
      return {
        data: null,
        error: { message: `Amount exceeds schedule remaining balance (${split.remainingAmount.toFixed(2)})` },
        confirmed: false,
      };
    }
    if (split.amount <= 0) {
      return { data: null, error: { message: 'No remaining amount on this schedule' }, confirmed: false };
    }

    const paymentDate = options?.paymentDateOverride
      ? toDateOnly(options.paymentDateOverride)
      : toDateOnly(schedule.due_date);
    const isPartialPayment = split.amount + 0.01 < split.remainingAmount;

    const createData: CreateRepaymentData = {
      loan_id: loan.id,
      schedule_id: schedule.id,
      payment_date: paymentDate,
      amount: split.amount,
      received_amount: split.amount,
      principal_amount: split.principal,
      interest_amount: split.interest,
      penalty_amount: split.penalty,
      payment_method: 'cash',
      payment_state: isPartialPayment ? 'partial' : 'full',
      notes: options?.notes || 'Quick mark from Loan Detail backdated action',
      status: 'pending',
    };

    const { data: created, error: createError } = await processRepayment(createData);
    if (createError || !created) {
      return { data: null, error: createError || { message: 'Failed to record repayment' }, confirmed: false };
    }

    const shouldAutoConfirm = actorRole === 'admin' || actorRole === 'super_admin';
    if (!shouldAutoConfirm) {
      return { data: created, error: null, confirmed: false };
    }

    const { data: confirmedData, error: confirmError } = await confirmRepayment(created.id);
    if (confirmError) {
      return { data: created, error: confirmError, confirmed: false };
    }

    return { data: confirmedData || created, error: null, confirmed: true };
  } catch (error) {
    return { data: null, error, confirmed: false };
  }
}
