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

export interface BackdatedPenaltyProjectionRow {
  month_key: string;
  accrual_date: string;
  status: 'existing' | 'to_accrue' | 'not_due';
  expected_penalty: number;
  existing_penalty: number;
  outstanding_balance: number;
  penalty_rate: number;
  days_past_due: number;
}

export interface BackdatedPenaltyProjectionSummary {
  startMonth: string;
  endMonth: string;
  existingTotal: number;
  expectedAdditional: number;
  expectedGrandTotal: number;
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
 * Calculate monthly penalty for a specific date.
 * Uses maturity-based aging and principal+interest outstanding as penalty base.
 */
export async function calculatePenalty(
  loanId: string,
  date: string
): Promise<{ data: PenaltyCalculation | null; error: any }> {
  try {
    // Fetch loan-level values used by maturity-based penalty rules.
    const { data: loan, error: loanError } = await supabase
      .from('loans')
      .select('penalty_rate, grace_period_days, contractual_due_date, outstanding_principal, outstanding_interest, accrued_penalties, product_id')
      .eq('id', loanId)
      .single();

    if (loanError || !loan) {
      return { data: null, error: loanError || { message: 'Loan not found' } };
    }

    // Prefer product settings when available (same precedence as evaluator).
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
    const accruedPenalties = Math.max(
      0,
      Number(loan.accrued_penalties || 0),
      accruedFromHistory
    );
    const compoundedOutstanding = principalInterestOutstanding + accruedPenalties;
    const penaltyRate = Number.isFinite(productPenaltyRate)
      ? Number(productPenaltyRate)
      : Number(loan.penalty_rate || 5.0);
    const graceDays = Number.isFinite(productGraceDays)
      ? Number(productGraceDays)
      : Number(loan.grace_period_days || 5);

    const contractualDueDate = loan.contractual_due_date ? new Date(`${loan.contractual_due_date}T00:00:00`) : null;
    const daysPastDue = (compoundedOutstanding <= 0 || !contractualDueDate || asOfDate < loan.contractual_due_date)
      ? 0
      : Math.max(0, Math.floor((calcDate.getTime() - contractualDueDate.getTime()) / (1000 * 60 * 60 * 24)));

    // Grace starts on the contractual due date; monthly penalty compounds on accrued penalties.
    const monthlyPenalty = daysPastDue >= graceDays
      ? (compoundedOutstanding * penaltyRate / 100)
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

/**
 * Trigger daily loan evaluation so penalties/statuses are recalculated
 * up to the current business date.
 */
export async function calculatePenaltiesToCurrentBusinessDate(): Promise<{ data: any; error: any }> {
  try {
    const { data, error } = await supabase.rpc('evaluate_loans_daily');
    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

function toDateOnly(value: string): string {
  return value.includes('T') ? value.split('T')[0] : value;
}

function toMonthKey(value: string): string {
  const [year, month] = value.split('-');
  return `${year}-${month}`;
}

function toMonthStart(value: string): string {
  const [year, month] = value.split('-');
  return `${year}-${month}-01`;
}

function toMonthEnd(value: string): string {
  const [year, month] = value.split('-').map((part) => Number(part));
  const monthEnd = new Date(Date.UTC(year, month, 0));
  return monthEnd.toISOString().split('T')[0];
}

function addMonths(dateOnly: string, increment: number): string {
  const [year, month, day] = dateOnly.split('-').map((part) => Number(part));
  const next = new Date(Date.UTC(year, (month - 1) + increment, day || 1));
  return next.toISOString().split('T')[0];
}

/**
 * Preview month-by-month penalty projection for backdated loan calculation.
 */
export async function previewBackdatedLoanPenaltiesMonthly(
  loanId: string,
  businessDate: string,
  effectiveDate: string
): Promise<{
  data: {
    rows: BackdatedPenaltyProjectionRow[];
    summary: BackdatedPenaltyProjectionSummary;
  } | null;
  error: any;
}> {
  try {
    const normalizedBusinessDate = toDateOnly(businessDate);
    const normalizedEffectiveDate = toDateOnly(effectiveDate);
    const startMonth = toMonthStart(normalizedEffectiveDate);
    const endMonth = toMonthStart(normalizedBusinessDate);

    const defaultSummary: BackdatedPenaltyProjectionSummary = {
      startMonth,
      endMonth,
      existingTotal: 0,
      expectedAdditional: 0,
      expectedGrandTotal: 0,
    };

    if (startMonth > endMonth) {
      return { data: { rows: [], summary: defaultSummary }, error: null };
    }

    const { data: loan, error: loanError } = await supabase
      .from('loans')
      .select('interest_method, product_id, penalty_rate, grace_period_days, contractual_due_date, outstanding_principal, outstanding_interest, accrued_penalties, principal_amount, total_amount')
      .eq('id', loanId)
      .single();
    if (loanError || !loan) {
      return { data: null, error: loanError || { message: 'Loan not found' } };
    }

    let effectivePenaltyRate = Number(loan.penalty_rate || 5);
    let effectiveGraceDays = Number(loan.grace_period_days || 5);
    if (loan.product_id) {
      const { data: product } = await supabase
        .from('loan_products')
        .select('penalty_rate, grace_period_days')
        .eq('id', loan.product_id)
        .single();
      const productPenaltyRate = Number(product?.penalty_rate ?? NaN);
      const productGraceDays = Number(product?.grace_period_days ?? NaN);
      if (Number.isFinite(productPenaltyRate)) effectivePenaltyRate = productPenaltyRate;
      if (Number.isFinite(productGraceDays)) effectiveGraceDays = productGraceDays;
    }

    const { data: confirmedRepayments } = await supabase
      .from('repayments')
      .select('payment_date, principal_amount, interest_amount')
      .eq('loan_id', loanId)
      .eq('status', 'confirmed')
      .is('deleted_at', null)
      .lte('payment_date', normalizedBusinessDate);

    const { data: existingAccruals, error: accrualsError } = await supabase
      .from('penalty_accruals')
      .select('accrual_date, penalty_amount')
      .eq('loan_id', loanId)
      .lte('accrual_date', normalizedBusinessDate);

    if (accrualsError) {
      return { data: null, error: accrualsError };
    }

    const existingByMonth = new Map<string, number>();
    for (const row of existingAccruals || []) {
      const monthKey = toMonthKey(toDateOnly(row.accrual_date));
      const prev = Number(existingByMonth.get(monthKey) || 0);
      existingByMonth.set(monthKey, prev + Number(row.penalty_amount || 0));
    }

    const rows: BackdatedPenaltyProjectionRow[] = [];
    let cursor = startMonth;
    let existingTotal = 0;
    let expectedAdditional = 0;
    const accruedBeforeWindow = (existingAccruals || []).reduce((sum, row) => {
      const rowDate = toDateOnly(row.accrual_date);
      return rowDate < startMonth ? sum + Number(row.penalty_amount || 0) : sum;
    }, 0);
    let runningAccruedPenalties = Math.max(0, accruedBeforeWindow);
    const contractualDueDate = loan.contractual_due_date || null;
    const currentPrincipalInterest = Math.max(
      0,
      Number(loan.outstanding_principal || 0) + Number(loan.outstanding_interest || 0)
    );

    while (cursor <= endMonth) {
      const monthKey = toMonthKey(cursor);
      const monthEvalDate = monthKey === toMonthKey(normalizedBusinessDate)
        ? normalizedBusinessDate
        : toMonthEnd(cursor);
      const existingPenalty = Math.round((Number(existingByMonth.get(monthKey) || 0) + Number.EPSILON) * 100) / 100;
      const daysPastDue = (!contractualDueDate || monthEvalDate < contractualDueDate)
        ? 0
        : Math.max(0, Math.floor((new Date(`${monthEvalDate}T00:00:00`).getTime() - new Date(`${contractualDueDate}T00:00:00`).getTime()) / (1000 * 60 * 60 * 24)));

      let principalInterestOutstanding = currentPrincipalInterest;
      if (loan.interest_method === 'reducing_balance') {
        const repaymentsAfterMonth = (confirmedRepayments || []).reduce((sum, repayment) => {
          const repaymentDate = toDateOnly(String(repayment.payment_date));
          if (repaymentDate > monthEvalDate && repaymentDate <= normalizedBusinessDate) {
            return sum + Number(repayment.principal_amount || 0) + Number(repayment.interest_amount || 0);
          }
          return sum;
        }, 0);
        principalInterestOutstanding = Math.max(0, currentPrincipalInterest + repaymentsAfterMonth);
      }
      const outstandingBalance = Math.max(0, principalInterestOutstanding + runningAccruedPenalties);

      if (existingPenalty > 0) {
        existingTotal += existingPenalty;
        runningAccruedPenalties += existingPenalty;
        rows.push({
          month_key: monthKey,
          accrual_date: monthEvalDate,
          status: 'existing',
          expected_penalty: existingPenalty,
          existing_penalty: existingPenalty,
          outstanding_balance: Math.round((outstandingBalance + Number.EPSILON) * 100) / 100,
          penalty_rate: effectivePenaltyRate,
          days_past_due: daysPastDue,
        });
      } else {
        const expectedPenalty = (
          daysPastDue >= effectiveGraceDays && outstandingBalance > 0
            ? Math.round(((outstandingBalance * effectivePenaltyRate / 100) + Number.EPSILON) * 100) / 100
            : 0
        );
        const status: BackdatedPenaltyProjectionRow['status'] = expectedPenalty > 0 ? 'to_accrue' : 'not_due';
        if (expectedPenalty > 0) {
          expectedAdditional += expectedPenalty;
          runningAccruedPenalties += expectedPenalty;
        }

        rows.push({
          month_key: monthKey,
          accrual_date: monthEvalDate,
          status,
          expected_penalty: expectedPenalty,
          existing_penalty: 0,
          outstanding_balance: Math.round((outstandingBalance + Number.EPSILON) * 100) / 100,
          penalty_rate: effectivePenaltyRate,
          days_past_due: daysPastDue,
        });
      }

      cursor = addMonths(cursor, 1);
    }

    const roundedExisting = Math.round((existingTotal + Number.EPSILON) * 100) / 100;
    const roundedAdditional = Math.round((expectedAdditional + Number.EPSILON) * 100) / 100;
    const summary: BackdatedPenaltyProjectionSummary = {
      startMonth,
      endMonth,
      existingTotal: roundedExisting,
      expectedAdditional: roundedAdditional,
      expectedGrandTotal: Math.round((roundedExisting + roundedAdditional + Number.EPSILON) * 100) / 100,
    };

    return { data: { rows, summary }, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Backfill penalty accruals month-by-month for a single loan, up to business date.
 * Intended for backdated loan recalculation from Loan Detail.
 */
export async function calculateBackdatedLoanPenaltiesMonthly(
  loanId: string,
  businessDate: string,
  effectiveDate: string
): Promise<{
  data: {
    insertedCount: number;
    insertedTotal: number;
    startMonth: string;
    endMonth: string;
  } | null;
  error: any;
}> {
  try {
    const { data: projection, error: projectionError } = await previewBackdatedLoanPenaltiesMonthly(
      loanId,
      businessDate,
      effectiveDate
    );
    if (projectionError || !projection) {
      return { data: null, error: projectionError || { message: 'Failed to build monthly penalty projection' } };
    }

    const toAccrueRows = projection.rows.filter((row) => row.status === 'to_accrue' && row.expected_penalty > 0);
    let insertedCount = 0;
    let insertedTotal = 0;

    for (const row of toAccrueRows) {
      const { error: insertError } = await supabase
        .from('penalty_accruals')
        .insert({
          loan_id: loanId,
          accrual_date: row.accrual_date,
          outstanding_balance: row.outstanding_balance,
          penalty_rate: row.penalty_rate,
          penalty_amount: row.expected_penalty,
          days_past_due: row.days_past_due,
        });

      if (insertError) {
        return { data: null, error: insertError };
      }
      insertedCount += 1;
      insertedTotal += Number(row.expected_penalty || 0);
    }

    const { data: loanRow, error: loanError } = await supabase
      .from('loans')
      .select('interest_method, total_amount, outstanding_principal, outstanding_interest')
      .eq('id', loanId)
      .single();

    if (loanError || !loanRow) {
      return { data: null, error: loanError || { message: 'Loan not found' } };
    }

    const { data: penaltyRows, error: penaltyRowsError } = await supabase
      .from('penalty_accruals')
      .select('accrual_date, outstanding_balance, penalty_amount')
      .eq('loan_id', loanId)
      .lte('accrual_date', toDateOnly(businessDate));

    if (penaltyRowsError) {
      return { data: null, error: penaltyRowsError };
    }

    const accruedPenalties = (penaltyRows || []).reduce(
      (sum, row) => sum + Number(row.penalty_amount || 0),
      0
    );
    const roundedAccrued = Math.round((accruedPenalties + Number.EPSILON) * 100) / 100;

    const currentPrincipalOutstanding = Math.max(0, Number(loanRow.outstanding_principal || 0));
    const currentInterestOutstanding = Math.max(0, Number(loanRow.outstanding_interest || 0));
    const currentContractualOutstanding = currentPrincipalOutstanding + currentInterestOutstanding;

    let contractualOutstandingForTotal = currentContractualOutstanding;
    if (loanRow.interest_method === 'reducing_balance') {
      const { data: latestDueSchedule } = await supabase
        .from('repayment_schedules')
        .select('balance_after_payment')
        .eq('loan_id', loanId)
        .lte('due_date', toDateOnly(businessDate))
        .order('due_date', { ascending: false })
        .limit(1)
        .maybeSingle();

      contractualOutstandingForTotal = latestDueSchedule
        ? Math.max(0, Number(latestDueSchedule.balance_after_payment || 0))
        : Math.max(0, Number(loanRow.total_amount || currentContractualOutstanding));
    }

    const latestPenaltyRow = [...(penaltyRows || [])]
      .sort((a, b) => new Date(String(b.accrual_date)).getTime() - new Date(String(a.accrual_date)).getTime())[0];

    const penaltyOutstandingWithAccrued = latestPenaltyRow
      ? Math.max(0, Number(latestPenaltyRow.outstanding_balance || 0)) + roundedAccrued
      : (contractualOutstandingForTotal + roundedAccrued);

    const totalOutstanding = Math.round((penaltyOutstandingWithAccrued + Number.EPSILON) * 100) / 100;

    const principalWeight = currentContractualOutstanding > 0
      ? (currentPrincipalOutstanding / currentContractualOutstanding)
      : 1;
    const syncedPrincipalOutstanding = Math.round(
      ((contractualOutstandingForTotal * principalWeight) + Number.EPSILON) * 100
    ) / 100;
    const syncedInterestOutstanding = Math.round(
      ((Math.max(0, contractualOutstandingForTotal - syncedPrincipalOutstanding)) + Number.EPSILON) * 100
    ) / 100;

    const { error: updateError } = await supabase
      .from('loans')
      .update({
        outstanding_principal: syncedPrincipalOutstanding,
        outstanding_interest: syncedInterestOutstanding,
        accrued_penalties: roundedAccrued,
        total_outstanding: totalOutstanding,
        updated_at: new Date().toISOString(),
      })
      .eq('id', loanId);

    if (updateError) {
      return { data: null, error: updateError };
    }

    return {
      data: {
        insertedCount,
        insertedTotal: Math.round((insertedTotal + Number.EPSILON) * 100) / 100,
        startMonth: projection.summary.startMonth,
        endMonth: projection.summary.endMonth,
      },
      error: null,
    };
  } catch (error) {
    return { data: null, error };
  }
}
