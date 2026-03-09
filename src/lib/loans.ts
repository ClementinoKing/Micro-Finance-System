import { getCurrentUserNetworkAware, supabase } from './supabase';
import type { Client } from './clients';
import type { LoanProduct } from './loanProducts';
import type { LoanApplication } from './loanApplications';
import { logLoanEvent } from './auditLogs';
import { generateRepaymentSchedules } from './repaymentSchedules';
import { createDisbursementJournal, postJournal } from './financialJournal';
import { sendDelinquencyNotifications } from './collections';
import { getBusinessDate, getBusinessDateObject } from './businessDate';
import {
  applyLoanTypeFilter,
  getPortfolioScopeContext,
  isCreditOfficerPortfolioScoped,
} from './portfolioScope';

export interface Loan {
  id: string;
  loan_number: string;
  application_id: string;
  client_id: string;
  product_id: string;
  principal_amount: number;
  interest_rate: number;
  processing_fee: number;
  total_interest: number;
  total_amount: number;
  monthly_payment: number;
  term_months: number;
  interest_method: 'simple_compound' | 'true_compound' | 'reducing_balance';
  repayment_start_delay: number;
  application_date: string;
  approved_date: string | null;
  disbursement_date: string | null;
  start_date: string | null;
  maturity_date: string | null;
  next_payment_date: string | null;
  last_payment_date: string | null;
  status: 'pending' | 'active' | 'grace_period' | 'penalized' | 'completed' | 'defaulted' | 'written_off' | 'cancelled';
  total_paid: number;
  principal_paid: number;
  interest_paid: number;
  outstanding_principal: number;
  outstanding_interest: number;
  total_outstanding: number;
  days_overdue: number;
  payments_made: number;
  payments_remaining: number;
  contractual_due_date: string | null;
  penalty_rate: number;
  arrangement_fee: number;
  accrued_penalties: number;
  grace_period_days: number;
  grace_period_end_date: string | null;
  exposure_threshold_flag: boolean;
  final_notice_date: string | null;
  final_notice_expiry_date: string | null;
  disbursement_method: 'bank_transfer' | 'mobile_money' | 'cash' | 'cheque' | null;
  disbursement_account: string | null;
  disbursement_reference: string | null;
  approved_by_user_id: string | null;
  disbursed_by_user_id: string | null;
  notes: string | null;
  internal_notes: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  // Joined data
  client?: Client;
  product?: LoanProduct;
  application?: LoanApplication;
  group_members?: Array<{
    name: string;
    national_id: string | null;
    amount: number;
  }>;
}

export interface LoanWithRelations extends Loan {
  client: Client;
  product: LoanProduct;
  application: LoanApplication;
}

function attachGroupMembersToLoans(loans: LoanWithRelations[], groupMembers: Array<{
  application_id: string;
  name: string;
  national_id: string | null;
  amount: number;
}>): LoanWithRelations[] {
  if (!loans.length || !groupMembers.length) {
    return loans.map((loan) => ({ ...loan, group_members: [] }));
  }

  const membersByApplicationId = new Map<string, Array<{
    name: string;
    national_id: string | null;
    amount: number;
  }>>();

  for (const member of groupMembers) {
    const existing = membersByApplicationId.get(member.application_id) || [];
    existing.push({
      name: member.name,
      national_id: member.national_id,
      amount: Number(member.amount || 0),
    });
    membersByApplicationId.set(member.application_id, existing);
  }

  return loans.map((loan) => ({
    ...loan,
    group_members: loan.application_id ? (membersByApplicationId.get(loan.application_id) || []) : [],
  }));
}

/**
 * Fetch all loans with relations (excluding soft-deleted)
 * Uses regular supabase client - RLS policies handle permissions
 */
export async function fetchLoans(): Promise<{
  data: LoanWithRelations[] | null;
  error: any;
}> {
  try {
    const { data: scopeContext, error: scopeError } = await getPortfolioScopeContext();
    if (scopeError || !scopeContext) {
      return { data: null, error: scopeError ?? { message: 'Unable to resolve user scope' } };
    }

    const { data, error } = await supabase
      .from('loans')
      .select(`
        *,
        client:clients(*),
        product:loan_products(*),
        application:loan_applications(*)
      `)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (error) {
      return { data: null, error };
    }

    // Type the data properly
    const typedData = (data || []).map((item: any) => ({
      ...item,
      client: item.client as Client,
      product: item.product as LoanProduct,
      application: item.application as LoanApplication,
    })) as LoanWithRelations[];

    const scopedLoans = !isCreditOfficerPortfolioScoped(scopeContext)
      ? typedData
      : applyLoanTypeFilter(
      typedData,
      (item) => item.product?.type ?? null,
      scopeContext.creditOfficerLoanType
    );

    const applicationIds = Array.from(
      new Set((scopedLoans || []).map((loan) => loan.application_id).filter((id): id is string => !!id))
    );

    if (applicationIds.length === 0) {
      return { data: scopedLoans.map((loan) => ({ ...loan, group_members: [] })), error: null };
    }

    const { data: groupMembersData, error: groupMembersError } = await supabase
      .from('group_members')
      .select('application_id,name,national_id,amount')
      .in('application_id', applicationIds);

    if (groupMembersError) {
      return { data: scopedLoans.map((loan) => ({ ...loan, group_members: [] })), error: null };
    }

    const loansWithGroupMembers = attachGroupMembersToLoans(
      scopedLoans,
      (groupMembersData || []) as Array<{ application_id: string; name: string; national_id: string | null; amount: number }>
    );

    return { data: loansWithGroupMembers, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch a single loan by ID with all relations
 */
export async function fetchLoan(
  id: string
): Promise<{ data: LoanWithRelations | null; error: any }> {
  try {
    const { data: scopeContext, error: scopeError } = await getPortfolioScopeContext();
    if (scopeError || !scopeContext) {
      return { data: null, error: scopeError ?? { message: 'Unable to resolve user scope' } };
    }

    const { data, error } = await supabase
      .from('loans')
      .select(`
        *,
        client:clients(*),
        product:loan_products(*),
        application:loan_applications(*)
      `)
      .eq('id', id)
      .is('deleted_at', null)
      .single();

    if (error) {
      return { data: null, error };
    }

    const typedData = {
      ...data,
      client: data.client as Client,
      product: data.product as LoanProduct,
      application: data.application as LoanApplication,
    } as LoanWithRelations;

    if (
      isCreditOfficerPortfolioScoped(scopeContext)
      && (!scopeContext.creditOfficerLoanType || typedData.product?.type !== scopeContext.creditOfficerLoanType)
    ) {
      return { data: null, error: { message: 'Loan not found' } };
    }

    const applicationId = typedData.application_id;
    if (!applicationId) {
      return { data: { ...typedData, group_members: [] }, error: null };
    }

    const { data: groupMembersData, error: groupMembersError } = await supabase
      .from('group_members')
      .select('application_id,name,national_id,amount')
      .eq('application_id', applicationId);

    if (groupMembersError) {
      return { data: { ...typedData, group_members: [] }, error: null };
    }

    const [loanWithGroupMembers] = attachGroupMembersToLoans(
      [typedData],
      (groupMembersData || []) as Array<{ application_id: string; name: string; national_id: string | null; amount: number }>
    );

    return { data: loanWithGroupMembers, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Generate a unique loan number (format: LOAN-YYYY-NNNN)
 */
async function generateLoanNumber(): Promise<string> {
  const businessDate = await getBusinessDateObject();
  const year = businessDate.getFullYear();
  const prefix = `LOAN-${year}-`;

  const { data, error } = await supabase
    .from('loans')
    .select('loan_number')
    .like('loan_number', `${prefix}%`)
    .order('loan_number', { ascending: false })
    .limit(1);

  if (error || !data || data.length === 0) {
    return `${prefix}0001`;
  }

  const lastNumber = data[0].loan_number;
  const lastSequence = parseInt(lastNumber.split('-')[2] || '0', 10);
  const nextSequence = (lastSequence + 1).toString().padStart(4, '0');

  return `${prefix}${nextSequence}`;
}

/**
 * Calculate dates for loan
 */
function calculateLoanDates(
  applicationDate: string,
  termMonths: number,
  repaymentStartDelay: number,
  immediateFirstPayment = false
): {
  startDate: string;
  maturityDate: string;
  nextPaymentDate: string;
} {
  const appDate = new Date(applicationDate);
  const startDate = new Date(appDate);
  startDate.setDate(startDate.getDate() + repaymentStartDelay);

  const nextPaymentDate = new Date(startDate);
  if (!immediateFirstPayment) {
    nextPaymentDate.setMonth(nextPaymentDate.getMonth() + 1);
  }

  const maturityDate = new Date(nextPaymentDate);
  maturityDate.setMonth(maturityDate.getMonth() + Math.max(0, termMonths - 1));

  return {
    startDate: startDate.toISOString().split('T')[0],
    maturityDate: maturityDate.toISOString().split('T')[0],
    nextPaymentDate: nextPaymentDate.toISOString().split('T')[0],
  };
}

function getIssueDateRepaymentPolicy(
  disbursementDate: string,
  configuredRepaymentStartDelay: number,
  configuredGracePeriodDays: number
): {
  repaymentStartDelay: number;
  gracePeriodDays: number;
  immediateFirstPayment: boolean;
} {
  const issueDate = new Date(`${disbursementDate}T00:00:00`);
  const issueDay = issueDate.getDate();
  const issuedAfter25th = issueDay > 25;

  if (issuedAfter25th) {
    return {
      repaymentStartDelay: 0,
      gracePeriodDays: 0,
      immediateFirstPayment: true,
    };
  }

  return {
    repaymentStartDelay: Math.max(0, Number(configuredRepaymentStartDelay || 0)),
    gracePeriodDays: Math.max(0, Number(configuredGracePeriodDays || 0)),
    immediateFirstPayment: false,
  };
}

function toDateOnly(value: string | null | undefined): string | null {
  if (!value) return null;
  const normalized = String(value).trim();
  if (!normalized) return null;
  return normalized.includes('T') ? normalized.split('T')[0] : normalized;
}

function calculateContractualTotals(
  principal: number,
  interestRate: number,
  termMonths: number,
  interestMethod: 'simple_compound' | 'true_compound' | 'reducing_balance'
): { totalInterest: number; monthlyPayment: number; totalAmount: number } {
  const p = Math.max(0, Number(principal || 0));
  const n = Math.max(1, Number(termMonths || 0));
  const r = Math.max(0, Number(interestRate || 0)) / 100;
  const method = String(interestMethod || 'simple_compound').toLowerCase();

  let monthlyPayment = 0;
  let totalInterest = 0;

  if (method === 'simple_compound') {
    totalInterest = p * r * n;
    monthlyPayment = (p + totalInterest) / n;
  } else if (r === 0) {
    totalInterest = 0;
    monthlyPayment = p / n;
  } else {
    const factor = Math.pow(1 + r, n);
    monthlyPayment = p * ((r * factor) / (factor - 1));
    totalInterest = monthlyPayment * n - p;
  }

  const totalAmount = p + totalInterest;
  return {
    totalInterest: Math.round(totalInterest * 100) / 100,
    monthlyPayment: Math.round(monthlyPayment * 100) / 100,
    totalAmount: Math.round(totalAmount * 100) / 100,
  };
}

/**
 * Create a loan from an approved application
 * Step 3 of lifecycle: Approval & creation of loan
 * - Creates loans row
 * - Generates repayment_schedules
 * - Creates financial_journal entry for disbursement
 */
export async function createLoanFromApplication(
  applicationId: string
): Promise<{ data: Loan | null; error: any }> {
  try {
    const businessDate = await getBusinessDate();
    const { user, error: userError } = await getCurrentUserNetworkAware();
    if (userError || !user) {
      return { data: null, error: { message: 'User not authenticated' } };
    }

    // 1. Fetch the approved application (select only needed fields to avoid referencing non-existent columns)
    const { data: application, error: appError } = await supabase
      .from('loan_applications')
      .select(`
        id,
        client_id,
        product_id,
        amount,
        term,
        interest_rate,
        processing_fee,
        monthly_payment,
        total_interest,
        total_amount,
        created_at,
        disbursement_date,
        approved_at,
        approved_by_user_id,
        notes,
        internal_notes,
        group_name,
        administration_fee
      `)
      .eq('id', applicationId)
      .eq('status', 'approved')
      .is('deleted_at', null)
      .single();

    if (appError || !application) {
      return { data: null, error: { message: 'Application not found or not approved' } };
    }

    // Idempotency: if a loan already exists for this application, reuse it.
    // This prevents duplicate loans when approval is retried or invoked concurrently.
    const { data: existingLoan, error: existingLoanError } = await supabase
      .from('loans')
      .select('*')
      .eq('application_id', applicationId)
      .is('deleted_at', null)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (existingLoanError) {
      return { data: null, error: existingLoanError };
    }

    if (existingLoan) {
      const { data: existingSchedules, error: existingSchedulesError } = await supabase
        .from('repayment_schedules')
        .select('id')
        .eq('loan_id', existingLoan.id)
        .limit(1);

      if (existingSchedulesError) {
        return { data: null, error: existingSchedulesError };
      }

      if (!existingSchedules || existingSchedules.length === 0) {
        const { error: scheduleError } = await regenerateLoanRepaymentSchedule(existingLoan.id);
        if (scheduleError) {
          return { data: null, error: scheduleError };
        }
      }

      return { data: existingLoan as Loan, error: null };
    }

    // 1.5. Check if this is a group loan by checking for group members
    const { data: groupMembers } = await supabase
      .from('group_members')
      .select('*')
      .eq('application_id', applicationId);

    const isGroupLoan = groupMembers && groupMembers.length > 0;

    // 2. Generate loan_number
    const loan_number = await generateLoanNumber();

    // 3. Fetch product configuration values used when creating the loan
    const { data: product } = await supabase
      .from('loan_products')
      .select('interest_method, repayment_start_delay, penalty_rate, grace_period_days')
      .eq('id', application.product_id)
      .single();

    const repaymentStartDelay = product?.repayment_start_delay || 1;
    const interestMethod = (product?.interest_method || 'simple_compound') as 'simple_compound' | 'true_compound' | 'reducing_balance';
    const penaltyRate = product?.penalty_rate ?? 5.0;
    const configuredGracePeriodDays = product?.grace_period_days ?? 5;

    // 4. Calculate dates
    const effectiveAnchorDate = toDateOnly(application.disbursement_date) || toDateOnly(application.created_at) || businessDate;
    const issuePolicy = getIssueDateRepaymentPolicy(
      effectiveAnchorDate,
      repaymentStartDelay,
      configuredGracePeriodDays
    );
    const dates = calculateLoanDates(
      effectiveAnchorDate,
      application.term,
      issuePolicy.repaymentStartDelay,
      issuePolicy.immediateFirstPayment
    );

    // 4.5. Calculate penalty-related dates
    const contractualDueDate = dates.maturityDate;
    const gracePeriodEndDate = new Date(contractualDueDate);
    gracePeriodEndDate.setDate(gracePeriodEndDate.getDate() + issuePolicy.gracePeriodDays);

    // 5. Create loan record
    // For group loans, use group_name from application, otherwise use application number
    const loanName = isGroupLoan && application.group_name 
      ? application.group_name 
      : undefined; // Only include name if it's a group loan with a name

    const contractual = calculateContractualTotals(
      Number(application.amount || 0),
      Number(application.interest_rate || 0),
      Number(application.term || 0),
      interestMethod
    );
    const baseTotalInterest = contractual.totalInterest;
    const baseTotalAmount = contractual.totalAmount;
    const baseMonthlyPayment = contractual.monthlyPayment;

    const loanData: Record<string, any> = {
      loan_number,
      application_id: application.id,
      client_id: application.client_id,
      product_id: application.product_id,
      principal_amount: application.amount,
      interest_rate: application.interest_rate,
      processing_fee: application.processing_fee,
      total_interest: baseTotalInterest,
      total_amount: Math.round(baseTotalAmount * 100) / 100,
      monthly_payment: Math.round(baseMonthlyPayment * 100) / 100,
      term_months: application.term,
      interest_method: interestMethod,
      repayment_start_delay: issuePolicy.repaymentStartDelay,
      application_date: effectiveAnchorDate,
      approved_date: application.approved_at?.split('T')[0] || businessDate,
      start_date: dates.startDate,
      maturity_date: dates.maturityDate,
      next_payment_date: dates.nextPaymentDate,
      contractual_due_date: contractualDueDate,
      penalty_rate: penaltyRate,
      arrangement_fee: application.amount * 0.05, // 5% of loan amount
      accrued_penalties: 0,
      grace_period_days: issuePolicy.gracePeriodDays,
      grace_period_end_date: gracePeriodEndDate.toISOString().split('T')[0],
      exposure_threshold_flag: false,
      final_notice_date: null,
      final_notice_expiry_date: null,
      status: 'pending',
      outstanding_principal: application.amount,
      outstanding_interest: baseTotalInterest,
      total_outstanding: Math.round(baseTotalAmount * 100) / 100,
      payments_remaining: application.term,
      approved_by_user_id: application.approved_by_user_id,
      notes: application.notes,
      internal_notes: application.internal_notes,
    };

    // Add name field if it exists in the loans table (for group loans)
    if (loanName) {
      loanData.name = loanName;
    }

    const { data: loan, error: loanError } = await supabase
      .from('loans')
      .insert(loanData)
      .select('*')
      .single();

    if (loanError || !loan) {
      return { data: null, error: loanError };
    }

    // 6. Use the same fixed schedule generation flow used by the
    // "Generate Repayment Schedule" action to avoid path drift.
    const { error: scheduleError } = await regenerateLoanRepaymentSchedule(loan.id);

    if (scheduleError) {
      // Rollback loan creation if schedules fail
      await supabase.from('loans').delete().eq('id', loan.id);
      return { data: null, error: scheduleError };
    }

    // 7. Create financial journal entry for disbursement (draft, not posted yet)
    const { error: journalError } = await createDisbursementJournal(
      loan.id,
      loan.principal_amount,
      'draft' // Will be posted when disbursed
    );

    if (journalError) {
      console.error('Failed to create disbursement journal:', journalError);
      // Don't fail the loan creation, but log the error
    }

    return { data: loan, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Record loan disbursement
 * Step 4 of lifecycle: Disbursement
 * Sets disbursement method, posts journal, activates loan
 */
export async function disburseLoan(
  loanId: string,
  disbursementMethod: 'bank_transfer' | 'cash' | 'cheque',
  disbursementAccount?: string,
  disbursementReference?: string,
  _processingFeePaidUpfront: boolean = true
): Promise<{ data: Loan | null; error: any }> {
  try {
    const businessDate = await getBusinessDate();
    const { user, error: userError } = await getCurrentUserNetworkAware();
    if (userError || !user) {
      return { data: null, error: { message: 'User not authenticated' } };
    }

    // 0. Best-effort pre-check for a clearer message when profile is available.
    // Do not hard-fail on profile lookup issues; writes are still protected by RLS.
    const { data: userProfile, error: profileError } = await supabase
      .from('users')
      .select('role')
      .eq('id', user.id)
      .is('deleted_at', null)
      .maybeSingle();

    if (
      userProfile &&
      userProfile.role !== 'admin' &&
      userProfile.role !== 'super_admin' &&
      userProfile.role !== 'head_of_credit'
    ) {
      return { data: null, error: { message: 'Only administrators and head of credit can disburse loans' } };
    }

    if (profileError) {
      console.warn('[loans.disburse] profile lookup failed, deferring auth to RLS', profileError);
    }

    // 1. Fetch loan to compute totals for disbursement rules
    const { data: loanData, error: loanFetchError } = await supabase
      .from('loans')
      .select('application_id, principal_amount, status, total_interest, processing_fee, term_months, interest_rate, interest_method, start_date, repayment_start_delay, grace_period_days')
      .eq('id', loanId)
      .single();

    if (loanFetchError || !loanData) {
      return { data: null, error: { message: 'Loan not found' } };
    }

    if (loanData.status !== 'pending') {
      return { data: null, error: { message: `Loan cannot be disbursed. Current status: ${loanData.status}` } };
    }

    const loadScheduleSnapshot = async (): Promise<{
      rows: any[];
      hasValidExistingScheduleSet: boolean;
      error: any;
    }> => {
      const { data: existingScheduleRows, error: existingScheduleError } = await supabase
        .from('repayment_schedules')
        .select('payment_number,due_date,total_amount,interest_amount,status')
        .eq('loan_id', loanId)
        .order('payment_number', { ascending: true });

      if (existingScheduleError) {
        return { rows: [], hasValidExistingScheduleSet: false, error: existingScheduleError };
      }

      const rows = existingScheduleRows || [];
      const scheduleMaxPaymentNumber = rows.reduce(
        (max, row: any) => Math.max(max, Number(row.payment_number || 0)),
        0
      );
      const scheduleMinPaymentNumber = rows.reduce(
        (min, row: any) => Math.min(min, Number(row.payment_number || 0)),
        Number.POSITIVE_INFINITY
      );
      const hasOnlyPendingLikeStatuses = rows.every((row: any) =>
        ['pending', 'overdue', 'partial'].includes(String(row.status || 'pending'))
      );
      const hasContiguousPaymentNumbers = rows.length > 0
        && scheduleMinPaymentNumber === 1
        && scheduleMaxPaymentNumber === rows.length;

      return {
        rows,
        hasValidExistingScheduleSet: hasOnlyPendingLikeStatuses && hasContiguousPaymentNumbers,
        error: null,
      };
    };

    let { rows: schedulesSnapshot, hasValidExistingScheduleSet, error: snapshotError } = await loadScheduleSnapshot();
    if (snapshotError) {
      return { data: null, error: snapshotError };
    }

    let applicationBackdatedDisbursement: string | null = null;
    if (loanData.application_id) {
      const { data: applicationRow, error: applicationError } = await supabase
        .from('loan_applications')
        .select('disbursement_date')
        .eq('id', loanData.application_id)
        .maybeSingle();

      if (applicationError) {
        return { data: null, error: { message: applicationError.message || 'Failed to read application disbursement date' } };
      }

      applicationBackdatedDisbursement = toDateOnly(applicationRow?.disbursement_date);
      if (applicationBackdatedDisbursement && applicationBackdatedDisbursement > businessDate) {
        return { data: null, error: { message: `Disbursement date cannot be in the future. Business date is ${businessDate}.` } };
      }
    }

    const effectiveDisbursementDate = applicationBackdatedDisbursement || businessDate;

    const disbursementPolicy = getIssueDateRepaymentPolicy(
      effectiveDisbursementDate,
      Number(loanData.repayment_start_delay || 0),
      Number(loanData.grace_period_days || 0)
    );

    // Force schedule alignment when disbursement date changes schedule anchor
    // or issuance policy must be enforced (issued after 25th => no grace + immediate first payment).
    if (applicationBackdatedDisbursement || disbursementPolicy.immediateFirstPayment) {
      const alignedDates = calculateLoanDates(
        effectiveDisbursementDate,
        Number(loanData.term_months || 0),
        disbursementPolicy.repaymentStartDelay,
        disbursementPolicy.immediateFirstPayment
      );
      const gracePeriodDaysForAlignment = disbursementPolicy.gracePeriodDays;
      const alignedGracePeriodEnd = new Date(`${alignedDates.maturityDate}T00:00:00`);
      alignedGracePeriodEnd.setDate(alignedGracePeriodEnd.getDate() + gracePeriodDaysForAlignment);
      const alignedGracePeriodEndDate = alignedGracePeriodEnd.toISOString().split('T')[0];
      const currentFirstDueDate = schedulesSnapshot.length > 0 ? String(schedulesSnapshot[0].due_date) : null;

      if (
        currentFirstDueDate !== alignedDates.nextPaymentDate
        || Math.max(0, Number(loanData.grace_period_days || 0)) !== gracePeriodDaysForAlignment
      ) {
        const { error: alignError } = await supabase
          .from('loans')
          .update({
            application_date: effectiveDisbursementDate,
            start_date: alignedDates.startDate,
            next_payment_date: alignedDates.nextPaymentDate,
            maturity_date: alignedDates.maturityDate,
            contractual_due_date: alignedDates.maturityDate,
            repayment_start_delay: disbursementPolicy.repaymentStartDelay,
            grace_period_days: gracePeriodDaysForAlignment,
            grace_period_end_date: alignedGracePeriodEndDate,
            updated_at: new Date().toISOString(),
          })
          .eq('id', loanId)
          .eq('status', 'pending');

        if (alignError) {
          return { data: null, error: alignError };
        }

        const { error: regenerateError } = await regenerateLoanRepaymentSchedule(loanId);
        if (regenerateError) {
          return { data: null, error: regenerateError };
        }

        const refreshedSnapshot = await loadScheduleSnapshot();
        if (refreshedSnapshot.error) {
          return { data: null, error: refreshedSnapshot.error };
        }
        schedulesSnapshot = refreshedSnapshot.rows;
        hasValidExistingScheduleSet = refreshedSnapshot.hasValidExistingScheduleSet;
      }
    }

    if (schedulesSnapshot.length === 0) {
      return { error: { message: 'No repayment schedule found. Generate repayment schedule before disbursement.' }, data: null };
    }

    if (!hasValidExistingScheduleSet) {
      return { error: { message: 'Current repayment schedule is inconsistent. Regenerate schedule before disbursement.' }, data: null };
    }

    // 1.5. Validate all collaterals are endorsed before disbursement
    if (loanData.application_id) {
      const { data: collaterals, error: collateralError } = await supabase
        .from('collaterals')
        .select('id, endorsed')
        .eq('application_id', loanData.application_id);

      if (collateralError) {
        return { data: null, error: { message: 'Failed to check collateral status' } };
      }

      if (collaterals && collaterals.length > 0) {
        const unendorsedCollaterals = collaterals.filter(c => !c.endorsed);
        if (unendorsedCollaterals.length > 0) {
          return { 
            data: null, 
            error: { 
              message: `Cannot disburse loan: ${unendorsedCollaterals.length} collateral(s) not yet endorsed. All collaterals must be endorsed before disbursement.` 
            } 
          };
        }
      }
    }

    const finalRows = schedulesSnapshot;
    const finalTermMonths = Math.max(
      Number(loanData.term_months || 0),
      finalRows.reduce((max, row: any) => Math.max(max, Number(row.payment_number || 0)), 0),
      finalRows.length
    );
    const finalTotalInterest = Math.round(
      finalRows.reduce((sum, row: any) => sum + Number(row.interest_amount || 0), 0) * 100
    ) / 100;
    const finalTotalAmount = Math.round(
      finalRows.reduce((sum, row: any) => sum + Number(row.total_amount || 0), 0) * 100
    ) / 100;
    const finalMonthlyPayment = Math.round(Number(finalRows[0]?.total_amount || 0) * 100) / 100;
    const unpaidRows = finalRows.filter((row: any) => String(row.status || 'pending') !== 'paid');
    const nextPaymentDate = unpaidRows.length > 0 ? String(unpaidRows[0].due_date) : (loanData.start_date || businessDate);
    const maturityDate = String(finalRows[finalRows.length - 1]?.due_date || nextPaymentDate);
    const gracePeriodDays = disbursementPolicy.gracePeriodDays;
    const gracePeriodEndObj = new Date(`${maturityDate}T00:00:00`);
    gracePeriodEndObj.setDate(gracePeriodEndObj.getDate() + gracePeriodDays);
    const gracePeriodEndDate = gracePeriodEndObj.toISOString().split('T')[0];

    // 2. Find or create the disbursement journal for this loan
    let journalId: string | null = null;

    // Try to find existing journal
    const { data: existingJournal, error: journalQueryError } = await supabase
      .from('financial_journal')
      .select('id')
      .eq('related_entity_type', 'loan')
      .eq('related_entity_id', loanId)
      .eq('journal_type', 'disbursement')
      .eq('posted', false)
      .maybeSingle();

    if (journalQueryError && journalQueryError.code !== 'PGRST116') {
      // PGRST116 is "not found" which is okay, we'll create it
      return { data: null, error: journalQueryError };
    }

    if (existingJournal) {
      journalId = existingJournal.id;
    } else {
      // Create the journal if it doesn't exist
      const { data: newJournal, error: createJournalError } = await createDisbursementJournal(
        loanId,
        loanData.principal_amount,
        'draft'
      );

      if (createJournalError || !newJournal) {
        return { data: null, error: createJournalError || { message: 'Failed to create disbursement journal' } };
      }

      journalId = newJournal.id;
    }

    if (!journalId) {
      return { data: null, error: { message: 'Failed to get or create disbursement journal' } };
    }

    // 3. Post the financial journal
    const { error: postError } = await postJournal(journalId);
    if (postError) {
      return { data: null, error: postError };
    }

    // 3. Update loan with disbursement details and activate
    const { data, error } = await supabase
      .from('loans')
      .update({
        disbursement_date: effectiveDisbursementDate,
        next_payment_date: nextPaymentDate,
        maturity_date: maturityDate,
        contractual_due_date: maturityDate,
        grace_period_end_date: gracePeriodEndDate,
        disbursement_method: disbursementMethod,
        disbursement_account: disbursementAccount || null,
        disbursement_reference: disbursementReference || null,
        total_interest: finalTotalInterest,
        total_amount: finalTotalAmount,
        monthly_payment: finalMonthlyPayment,
        term_months: finalTermMonths,
        repayment_start_delay: disbursementPolicy.repaymentStartDelay,
        grace_period_days: disbursementPolicy.gracePeriodDays,
        payments_remaining: unpaidRows.length,
        outstanding_interest: finalTotalInterest,
        total_outstanding: finalTotalAmount,
        disbursed_by_user_id: user.id,
        status: 'active',
        updated_at: new Date().toISOString(),
      })
      .eq('id', loanId)
      .select()
      .single();

    if (!error && data) {
      const isBackdated = effectiveDisbursementDate < businessDate;
      const oldValue = isBackdated ? { disbursement_date: businessDate } : null;
      const newValue = {
        disbursement_date: effectiveDisbursementDate,
        is_backdated: isBackdated,
        business_date: businessDate,
      };
      const description = isBackdated
        ? `Loan disbursed with backdated effective date ${effectiveDisbursementDate} (business date ${businessDate})`
        : `Loan disbursed on ${effectiveDisbursementDate}`;
      await logLoanEvent(loanId, 'disbursement', description, oldValue, newValue, user.id);
    }

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Regenerate unpaid repayment schedules for a loan.
 * Keeps paid schedules intact and rebuilds pending/overdue/partial rows.
 */
export async function regenerateLoanRepaymentSchedule(
  loanId: string
): Promise<{ error: any }> {
  try {
    const { data: loanData, error: loanError } = await supabase
      .from('loans')
      .select('id, principal_amount, term_months, interest_rate, interest_method, start_date, next_payment_date, status, payments_made, payments_remaining')
      .eq('id', loanId)
      .single();

    if (loanError || !loanData) {
      return { error: loanError || { message: 'Loan not found' } };
    }

    if (loanData.status === 'completed' || loanData.status === 'cancelled' || loanData.status === 'written_off') {
      return { error: { message: `Cannot regenerate schedules for loan in status: ${loanData.status}` } };
    }

    const { data: existingSchedules, error: existingError } = await supabase
      .from('repayment_schedules')
      .select('payment_number,status')
      .eq('loan_id', loanId)
      .order('payment_number', { ascending: true });

    if (existingError) {
      return { error: existingError };
    }

    const rows = existingSchedules || [];
    const paidCount = rows.filter((r: any) => r.status === 'paid').length;
    const lifecycleTerm = Number(loanData.payments_made || 0) + Number(loanData.payments_remaining || 0);
    const targetTerm = Math.max(
      1,
      Number(loanData.term_months || 0),
      lifecycleTerm,
      rows.reduce((max: number, r: any) => Math.max(max, Number(r.payment_number || 0)), 0)
    );
    const regenTerm = Math.max(1, targetTerm - paidCount);

    const { error: deleteError } = await supabase
      .from('repayment_schedules')
      .delete()
      .eq('loan_id', loanId)
      .in('status', ['pending', 'overdue', 'partial']);

    if (deleteError) {
      return { error: deleteError };
    }

    const startDate = loanData.start_date || (await getBusinessDate());
    const { error: generateError } = await generateRepaymentSchedules(
      loanId,
      Number(loanData.principal_amount || 0),
      regenTerm,
      Number(loanData.interest_rate || 0),
      loanData.next_payment_date || startDate,
      loanData.interest_method,
      {
        paymentNumberOffset: paidCount,
        replaceUnpaid: true,
      }
    );

    if (generateError) {
      return { error: generateError };
    }

    return { error: null };
  } catch (error) {
    return { error };
  }
}

/**
 * Manually mark a loan as defaulted (admin/super_admin only).
 */
export async function markLoanDefaulted(
  loanId: string,
  reason?: string
): Promise<{ data: Loan | null; error: any }> {
  try {
    const trimmedReason = reason?.trim();
    const { data, error } = await supabase.rpc('mark_loan_defaulted', {
      p_loan_id: loanId,
      p_reason: trimmedReason && trimmedReason.length > 0 ? trimmedReason : null,
    });

    return { data: (data as Loan) || null, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Update delinquency status for loans
 * Step 6 of lifecycle: Delinquency & default
 * Should be run periodically (daily cron job)
 */
export async function updateDelinquencyStatus(): Promise<{ error: any }> {
  try {
    const today = await getBusinessDate();

    // 1. Find overdue repayment schedules
    const { data: overdueSchedules, error: scheduleError } = await supabase
      .from('repayment_schedules')
      .select('loan_id, due_date, payment_number, id')
      .lt('due_date', today)
      .in('status', ['pending', 'overdue', 'partial']);

    if (scheduleError) {
      return { error: scheduleError };
    }

    // 2. Update schedules to overdue and calculate days_overdue for loans
    if (overdueSchedules && overdueSchedules.length > 0) {
      const loanIds = [...new Set(overdueSchedules.map(s => s.loan_id))];
      
      for (const loanId of loanIds) {
        const loanSchedules = overdueSchedules.filter(s => s.loan_id === loanId);
        const oldestOverdue = loanSchedules.sort((a, b) => 
          new Date(a.due_date).getTime() - new Date(b.due_date).getTime()
        )[0];

        if (oldestOverdue) {
          const daysOverdue = Math.floor(
            (new Date(today).getTime() - new Date(oldestOverdue.due_date).getTime()) / 
            (1000 * 60 * 60 * 24)
          );

          // Update loan days_overdue
          await supabase
            .from('loans')
            .update({
              days_overdue: daysOverdue,
              updated_at: new Date().toISOString(),
            })
            .eq('id', loanId);

          // Update schedules to overdue
          await supabase
            .from('repayment_schedules')
            .update({
              status: 'overdue',
              updated_at: new Date().toISOString(),
            })
            .in('id', loanSchedules.map(s => s.id));

          // Send notifications if overdue
          if (daysOverdue > 0) {
            await sendDelinquencyNotifications(loanId);
          }
        }
      }
    }

    return { error: null };
  } catch (error) {
    return { error };
  }
}

/**
 * Create loan extension request
 * Step 7 of lifecycle: Restructuring & extensions
 */
export async function createExtensionRequest(
  loanId: string,
  newTerm: number,
  reason: string
): Promise<{ data: any | null; error: any }> {
  try {
    const businessDate = await getBusinessDate();
    const { data: loan } = await supabase
      .from('loans')
      .select('term_months')
      .eq('id', loanId)
      .single();

    if (!loan) {
      return { data: null, error: { message: 'Loan not found' } };
    }

    const { data, error } = await supabase
      .from('loan_extension_requests')
      .insert({
        loan_id: loanId,
        original_term: loan.term_months,
        new_term: newTerm,
        reason,
        status: 'pending',
        requested_date: businessDate,
      })
      .select()
      .single();

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Approve extension and regenerate schedules
 * Step 7 of lifecycle: Restructuring & extensions
 */
export async function approveExtension(
  extensionRequestId: string
): Promise<{ data: Loan | null; error: any }> {
  try {
    const businessDate = await getBusinessDate();
    const { user, error: userError } = await getCurrentUserNetworkAware();
    if (userError || !user) {
      return { data: null, error: { message: 'User not authenticated' } };
    }

    // 1. Fetch extension request
    const { data: request } = await supabase
      .from('loan_extension_requests')
      .select('*')
      .eq('id', extensionRequestId)
      .eq('status', 'pending')
      .single();

    if (!request) {
      return { data: null, error: { message: 'Extension request not found' } };
    }

    // 2. Update extension request
    await supabase
      .from('loan_extension_requests')
      .update({
        status: 'approved',
        approved_date: businessDate,
        approved_by_user_id: user.id,
        updated_at: new Date().toISOString(),
      })
      .eq('id', extensionRequestId);

    // 3. Fetch loan
    const { data: loan } = await supabase
      .from('loans')
      .select('*')
      .eq('id', request.loan_id)
      .single();

    if (!loan) {
      return { data: null, error: { message: 'Loan not found' } };
    }

    // 4. Delete existing unpaid schedules
    await supabase
      .from('repayment_schedules')
      .delete()
      .eq('loan_id', loan.id)
      .in('status', ['pending', 'overdue']);

    // 5. Regenerate schedules with new term
    const remainingPayments = request.new_term - loan.payments_made;
    const { error: scheduleError } = await generateRepaymentSchedules(
      loan.id,
      loan.outstanding_principal,
      remainingPayments,
      loan.interest_rate,
      loan.next_payment_date || businessDate,
      loan.interest_method,
      {
        paymentNumberOffset: Number(loan.payments_made || 0),
      }
    );

    if (scheduleError) {
      return { data: null, error: scheduleError };
    }

    // 6. Update loan
    const newMaturityDate = new Date(loan.maturity_date || new Date());
    newMaturityDate.setMonth(newMaturityDate.getMonth() + (request.new_term - request.original_term));

    const { data: updatedLoan, error: updateError } = await supabase
      .from('loans')
      .update({
        term_months: request.new_term,
        maturity_date: newMaturityDate.toISOString().split('T')[0],
        payments_remaining: remainingPayments,
        updated_at: new Date().toISOString(),
      })
      .eq('id', loan.id)
      .select()
      .single();

    return { data: updatedLoan, error: updateError };
  } catch (error) {
    return { data: null, error };
  }
}
