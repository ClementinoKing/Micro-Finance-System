import { supabase } from './supabase';
import type { UserProfile } from '@/contexts/AuthContext';
import { getBusinessDate, getBusinessDateObject } from './businessDate';

export interface DashboardKpi {
  key:
    | 'portfolio_outstanding_principal'
    | 'interest_receivable'
    | 'penalties_accrued'
    | 'active_loans'
    | 'loans_in_arrears'
    | 'par30'
    | 'cash_collected_today'
    | 'collections_this_month';
  label: string;
  value: number;
  previousValue: number;
  changePct: number;
  sparkline: number[];
  format: 'currency' | 'number' | 'percent';
}

export interface AgingBucket {
  label: '0-5 days' | '6-30 days' | '31-60 days' | '61-90 days' | '90+ days';
  count: number;
  amount: number;
  color: string;
}

export interface HighRiskLoanRow {
  loanId: string;
  loanNumber: string;
  clientName: string;
  daysOverdue: number;
  outstanding: number;
  penalties: number;
  collateralValue: number;
  riskPct: number;
  severity: 'normal' | 'amber' | 'red';
}

export interface DailyCollectionPoint {
  date: string;
  expected: number;
  actual: number;
}

export interface CollectorPerformanceRow {
  officerId: string;
  officerName: string;
  assignedLoans: number;
  collectedToday: number;
  monthlyTarget: number;
  achievementPct: number;
}

export interface DashboardAlert {
  key: 'past_grace' | 'collateral_threshold' | 'expired_statement_links' | 'upcoming_repayments';
  title: string;
  description: string;
  count: number;
  to: string;
  severity: 'info' | 'warning' | 'critical';
}

export interface DashboardEvent {
  id: string;
  type: 'loan_approved' | 'loan_disbursed' | 'penalty_applied' | 'notice_issued' | 'payment_received' | 'loan_closed';
  title: string;
  description: string;
  timestamp: string;
  relativeTime: string;
  to?: string;
}

export interface CashFlowOverview {
  todaysDisbursements: number;
  todaysCollections: number;
  netCashMovementToday: number;
  monthlyNetProfitEstimate: number;
}

export interface DashboardSnapshot {
  kpis: DashboardKpi[];
  agingBuckets: AgingBucket[];
  highRiskLoans: HighRiskLoanRow[];
  collectionsSeries: DailyCollectionPoint[];
  collectorPerformance: CollectorPerformanceRow[];
  activityFeed: DashboardEvent[];
  alerts: DashboardAlert[];
  cashFlow: CashFlowOverview;
}

type LoanLite = {
  id: string;
  loan_number: string;
  application_id: string | null;
  principal_amount: number | null;
  total_interest: number | null;
  outstanding_principal: number | null;
  outstanding_interest: number | null;
  total_outstanding: number | null;
  accrued_penalties: number | null;
  days_overdue: number | null;
  grace_period_days: number | null;
  status: string;
  disbursement_date: string | null;
  created_at: string;
  product?: { type?: string | null } | null;
  client?: { first_name?: string | null; last_name?: string | null } | null;
};

type RepaymentLite = {
  id: string;
  loan_id: string;
  amount: number | null;
  principal_amount: number | null;
  interest_amount: number | null;
  penalty_amount: number | null;
  payment_date: string;
  created_at: string;
  status: string;
  recorded_by_user_id: string | null;
  confirmed_by_user_id: string | null;
};

type ScheduleLite = {
  id: string;
  loan_id: string;
  due_date: string;
  total_amount: number | null;
  status: string;
};

function toDateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function startOfDay(d: Date): Date {
  const copy = new Date(d);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function addDays(d: Date, days: number): Date {
  const copy = new Date(d);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

function daysInMonth(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
}

export function calculatePercentageChange(current: number, previous: number): number {
  if (previous === 0) {
    if (current === 0) return 0;
    return 100;
  }
  return ((current - previous) / Math.abs(previous)) * 100;
}

export function calculateRiskPct(outstanding: number, penalties: number, collateralValue: number): number {
  if (collateralValue <= 0) return 0;
  return ((outstanding + penalties) / collateralValue) * 100;
}

export function classifyRiskSeverity(riskPct: number): 'normal' | 'amber' | 'red' {
  if (riskPct >= 80) return 'red';
  if (riskPct >= 70) return 'amber';
  return 'normal';
}

function formatRelativeTime(timestamp: string): string {
  const then = new Date(timestamp).getTime();
  const now = Date.now();
  const seconds = Math.max(1, Math.floor((now - then) / 1000));

  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

function sumByDateRange<T>(rows: T[], getterDate: (row: T) => string | null | undefined, getterValue: (row: T) => number, from: Date, to: Date): number {
  const fromKey = toDateKey(from);
  const toKey = toDateKey(to);
  return rows.reduce((sum, row) => {
    const date = getterDate(row);
    if (!date) return sum;
    if (date >= fromKey && date <= toKey) {
      return sum + getterValue(row);
    }
    return sum;
  }, 0);
}

function emptySeries(days: number): number[] {
  return Array.from({ length: days }, () => 0);
}

function addToSeriesMap(map: Record<string, number>, key: string, value: number) {
  map[key] = (map[key] || 0) + value;
}

function buildLastNDates(n: number, endDate: Date): string[] {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i -= 1) {
    out.push(toDateKey(addDays(endDate, -i)));
  }
  return out;
}

function applyCreditOfficerScope<T extends { product?: { type?: string | null } | null }>(
  rows: T[],
  userProfile: UserProfile | null
): T[] {
  if (userProfile?.role !== 'credit_officer') return rows;
  if (!userProfile.credit_officer_loan_type) return rows;
  return rows.filter((row) => row.product?.type === userProfile.credit_officer_loan_type);
}

export async function fetchDashboardSnapshot(userProfile: UserProfile | null): Promise<{ data: DashboardSnapshot | null; error: any }> {
  try {
    const businessDate = await getBusinessDate();
    const today = startOfDay(await getBusinessDateObject());
    const yesterday = addDays(today, -1);
    const monthStart = startOfMonth(today);
    const currentDayOfMonth = today.getDate();
    const prevMonthStart = startOfMonth(addDays(monthStart, -1));
    const prevMonthComparableEnd = addDays(prevMonthStart, Math.min(currentDayOfMonth, daysInMonth(prevMonthStart)) - 1);

    const in3Days = addDays(today, 3);

    const [
      loansResult,
      repaymentsResult,
      schedulesResult,
      collateralsResult,
      penaltyAccrualsResult,
      par30Result,
      loanAuditResult,
      statementLinksResult,
      usersResult,
    ] = await Promise.all([
      supabase
        .from('loans')
        .select('id,loan_number,application_id,principal_amount,total_interest,outstanding_principal,outstanding_interest,total_outstanding,accrued_penalties,days_overdue,grace_period_days,status,disbursement_date,created_at,product:loan_products(type),client:clients(first_name,last_name)')
        .is('deleted_at', null),
      supabase
        .from('repayments')
        .select('id,loan_id,amount,principal_amount,interest_amount,penalty_amount,payment_date,created_at,status,recorded_by_user_id,confirmed_by_user_id')
        .eq('status', 'confirmed')
        .is('deleted_at', null)
        .gte('payment_date', toDateKey(addDays(today, -90))),
      supabase
        .from('repayment_schedules')
        .select('id,loan_id,due_date,total_amount,status')
        .gte('due_date', toDateKey(addDays(today, -90)))
        .lte('due_date', toDateKey(in3Days)),
      supabase
        .from('collaterals')
        .select('id,application_id,assessed_value'),
      supabase
        .from('penalty_accruals')
        .select('loan_id,accrual_date,penalty_amount')
        .gte('accrual_date', toDateKey(addDays(today, -90))),
      supabase
        .from('vw_par30_secure')
        .select('loan_id,past_due_amount'),
      supabase
        .from('loan_audit_logs')
        .select('id,loan_id,event_type,event_description,created_at')
        .order('created_at', { ascending: false })
        .limit(80),
      supabase
        .from('amortization_statement_links')
        .select('id,expires_at,revoked_at')
        .is('revoked_at', null),
      supabase
        .from('users')
        .select('id,name,role,status')
        .is('deleted_at', null),
    ]);

    if (loansResult.error) return { data: null, error: loansResult.error };
    if (repaymentsResult.error) return { data: null, error: repaymentsResult.error };
    if (schedulesResult.error) return { data: null, error: schedulesResult.error };
    if (collateralsResult.error) return { data: null, error: collateralsResult.error };
    if (penaltyAccrualsResult.error) return { data: null, error: penaltyAccrualsResult.error };
    if (par30Result.error) return { data: null, error: par30Result.error };
    if (loanAuditResult.error) return { data: null, error: loanAuditResult.error };
    if (statementLinksResult.error) return { data: null, error: statementLinksResult.error };

    const allLoans = (loansResult.data || []) as LoanLite[];
    const loans = applyCreditOfficerScope(allLoans, userProfile);
    const allowedLoanIds = new Set(loans.map((loan) => loan.id));

    const repayments = ((repaymentsResult.data || []) as RepaymentLite[]).filter((r) => allowedLoanIds.has(r.loan_id));
    const schedules = ((schedulesResult.data || []) as ScheduleLite[]).filter((s) => allowedLoanIds.has(s.loan_id));
    const penaltyAccruals = (penaltyAccrualsResult.data || []) as { loan_id: string; accrual_date: string; penalty_amount: number | null }[];
    const filteredPenaltyAccruals = penaltyAccruals.filter((p) => allowedLoanIds.has(p.loan_id));
    const parRows = (par30Result.data || []) as { loan_id: string; past_due_amount: number | null }[];
    const filteredParRows = parRows.filter((row) => allowedLoanIds.has(row.loan_id));

    const activeLikeStatuses = new Set(['active', 'grace_period', 'penalized', 'defaulted']);
    const activeLikeLoans = loans.filter((loan) => activeLikeStatuses.has(loan.status));

    const portfolioOutstandingPrincipal = activeLikeLoans.reduce((sum, loan) => sum + Number(loan.outstanding_principal || 0), 0);
    const interestReceivable = activeLikeLoans.reduce((sum, loan) => sum + Number(loan.outstanding_interest || 0), 0);
    const penaltiesAccrued = activeLikeLoans.reduce((sum, loan) => sum + Number(loan.accrued_penalties || 0), 0);
    const activeLoansCount = activeLikeLoans.length;
    const arrearsLoansCount = activeLikeLoans.filter((loan) => Number(loan.days_overdue || 0) > 0).length;

    const parPastDue = filteredParRows.reduce((sum, row) => sum + Number(row.past_due_amount || 0), 0);
    const parDenominator = Math.max(1, activeLikeLoans.reduce((sum, loan) => sum + Number(loan.total_outstanding || 0), 0));
    const par30 = (parPastDue / parDenominator) * 100;

    const collectionsToday = sumByDateRange(
      repayments,
      (r) => r.payment_date,
      (r) => Number(r.amount || 0),
      today,
      today,
    );

    const collectionsYesterday = sumByDateRange(
      repayments,
      (r) => r.payment_date,
      (r) => Number(r.amount || 0),
      yesterday,
      yesterday,
    );

    const collectionsMtd = sumByDateRange(
      repayments,
      (r) => r.payment_date,
      (r) => Number(r.amount || 0),
      monthStart,
      today,
    );

    const collectionsPrevMtd = sumByDateRange(
      repayments,
      (r) => r.payment_date,
      (r) => Number(r.amount || 0),
      prevMonthStart,
      prevMonthComparableEnd,
    );

    const principalCollectedToday = sumByDateRange(
      repayments,
      (r) => r.payment_date,
      (r) => Number(r.principal_amount || 0),
      today,
      today,
    );

    const interestCollectedToday = sumByDateRange(
      repayments,
      (r) => r.payment_date,
      (r) => Number(r.interest_amount || 0),
      today,
      today,
    );

    const penaltyCollectedToday = sumByDateRange(
      repayments,
      (r) => r.payment_date,
      (r) => Number(r.penalty_amount || 0),
      today,
      today,
    );

    const disbursedPrincipalToday = loans
      .filter((loan) => loan.disbursement_date === toDateKey(today))
      .reduce((sum, loan) => sum + Number(loan.principal_amount || 0), 0);

    const penaltiesAccruedToday = filteredPenaltyAccruals
      .filter((p) => p.accrual_date === toDateKey(today))
      .reduce((sum, p) => sum + Number(p.penalty_amount || 0), 0);

    const previousPortfolioOutstandingPrincipal = Math.max(0, portfolioOutstandingPrincipal + principalCollectedToday - disbursedPrincipalToday);
    const previousInterestReceivable = Math.max(0, interestReceivable + interestCollectedToday);
    const previousPenaltiesAccrued = Math.max(0, penaltiesAccrued + penaltyCollectedToday - penaltiesAccruedToday);

    const last7Dates = buildLastNDates(7, today);
    const dailyPrincipalFlows: Record<string, number> = {};
    const dailyInterestCollections: Record<string, number> = {};
    const dailyPenaltyFlows: Record<string, number> = {};
    const dailyCollections: Record<string, number> = {};

    for (const repayment of repayments) {
      const dateKey = repayment.payment_date;
      addToSeriesMap(dailyPrincipalFlows, dateKey, -Number(repayment.principal_amount || 0));
      addToSeriesMap(dailyInterestCollections, dateKey, -Number(repayment.interest_amount || 0));
      addToSeriesMap(dailyPenaltyFlows, dateKey, -Number(repayment.penalty_amount || 0));
      addToSeriesMap(dailyCollections, dateKey, Number(repayment.amount || 0));
    }

    for (const loan of loans) {
      if (loan.disbursement_date) {
        addToSeriesMap(dailyPrincipalFlows, loan.disbursement_date, Number(loan.principal_amount || 0));
        addToSeriesMap(dailyInterestCollections, loan.disbursement_date, Number(loan.total_interest || 0));
      }
    }

    for (const accrual of filteredPenaltyAccruals) {
      addToSeriesMap(dailyPenaltyFlows, accrual.accrual_date, Number(accrual.penalty_amount || 0));
    }

    const cumulativeSeriesFromCurrent = (currentValue: number, deltaMap: Record<string, number>, dates: string[]): number[] => {
      const out = new Array<number>(dates.length).fill(0);
      let running = currentValue;
      out[dates.length - 1] = Math.max(0, running);
      for (let i = dates.length - 2; i >= 0; i -= 1) {
        const nextDate = dates[i + 1];
        running -= deltaMap[nextDate] || 0;
        out[i] = Math.max(0, running);
      }
      return out;
    };

    const portfolioSparkline = cumulativeSeriesFromCurrent(portfolioOutstandingPrincipal, dailyPrincipalFlows, last7Dates);
    const interestSparkline = cumulativeSeriesFromCurrent(interestReceivable, dailyInterestCollections, last7Dates);
    const penaltiesSparkline = cumulativeSeriesFromCurrent(penaltiesAccrued, dailyPenaltyFlows, last7Dates);

    const activeLoansSparkline = emptySeries(7).map(() => activeLoansCount);
    const arrearsSparkline = emptySeries(7).map(() => arrearsLoansCount);
    const par30Sparkline = emptySeries(7).map(() => par30);
    const cashTodaySparkline = last7Dates.map((date) => Number(dailyCollections[date] || 0));

    const last30Dates = buildLastNDates(30, today);
    const collectionsMonthSparkline = last30Dates.map((date) => Number(dailyCollections[date] || 0));

    const kpis: DashboardKpi[] = [
      {
        key: 'portfolio_outstanding_principal',
        label: 'Total Loan Portfolio',
        value: portfolioOutstandingPrincipal,
        previousValue: previousPortfolioOutstandingPrincipal,
        changePct: calculatePercentageChange(portfolioOutstandingPrincipal, previousPortfolioOutstandingPrincipal),
        sparkline: portfolioSparkline,
        format: 'currency',
      },
      {
        key: 'interest_receivable',
        label: 'Total Interest Receivable',
        value: interestReceivable,
        previousValue: previousInterestReceivable,
        changePct: calculatePercentageChange(interestReceivable, previousInterestReceivable),
        sparkline: interestSparkline,
        format: 'currency',
      },
      {
        key: 'penalties_accrued',
        label: 'Total Penalties Accrued',
        value: penaltiesAccrued,
        previousValue: previousPenaltiesAccrued,
        changePct: calculatePercentageChange(penaltiesAccrued, previousPenaltiesAccrued),
        sparkline: penaltiesSparkline,
        format: 'currency',
      },
      {
        key: 'active_loans',
        label: 'Active Loans',
        value: activeLoansCount,
        previousValue: activeLoansCount,
        changePct: 0,
        sparkline: activeLoansSparkline,
        format: 'number',
      },
      {
        key: 'loans_in_arrears',
        label: 'Loans in Arrears',
        value: arrearsLoansCount,
        previousValue: arrearsLoansCount,
        changePct: 0,
        sparkline: arrearsSparkline,
        format: 'number',
      },
      {
        key: 'par30',
        label: 'Portfolio at Risk (PAR 30)',
        value: par30,
        previousValue: par30,
        changePct: 0,
        sparkline: par30Sparkline,
        format: 'percent',
      },
      {
        key: 'cash_collected_today',
        label: 'Cash Collected Today',
        value: collectionsToday,
        previousValue: collectionsYesterday,
        changePct: calculatePercentageChange(collectionsToday, collectionsYesterday),
        sparkline: cashTodaySparkline,
        format: 'currency',
      },
      {
        key: 'collections_this_month',
        label: 'Collections This Month',
        value: collectionsMtd,
        previousValue: collectionsPrevMtd,
        changePct: calculatePercentageChange(collectionsMtd, collectionsPrevMtd),
        sparkline: collectionsMonthSparkline,
        format: 'currency',
      },
    ];

    const agingBuckets: AgingBucket[] = [
      { label: '0-5 days', count: 0, amount: 0, color: '#22c55e' },
      { label: '6-30 days', count: 0, amount: 0, color: '#eab308' },
      { label: '31-60 days', count: 0, amount: 0, color: '#f97316' },
      { label: '61-90 days', count: 0, amount: 0, color: '#ef4444' },
      { label: '90+ days', count: 0, amount: 0, color: '#991b1b' },
    ];

    for (const loan of activeLikeLoans) {
      const overdue = Number(loan.days_overdue || 0);
      const amount = Number(loan.total_outstanding || 0);
      if (overdue <= 5) {
        agingBuckets[0].count += 1;
        agingBuckets[0].amount += amount;
      } else if (overdue <= 30) {
        agingBuckets[1].count += 1;
        agingBuckets[1].amount += amount;
      } else if (overdue <= 60) {
        agingBuckets[2].count += 1;
        agingBuckets[2].amount += amount;
      } else if (overdue <= 90) {
        agingBuckets[3].count += 1;
        agingBuckets[3].amount += amount;
      } else {
        agingBuckets[4].count += 1;
        agingBuckets[4].amount += amount;
      }
    }

    const collateralByApplication = new Map<string, number>();
    for (const item of collateralsResult.data || []) {
      const appId = (item as any).application_id as string | null;
      if (!appId) continue;
      collateralByApplication.set(appId, (collateralByApplication.get(appId) || 0) + Number((item as any).assessed_value || 0));
    }

    const highRiskLoans: HighRiskLoanRow[] = activeLikeLoans
      .map((loan) => {
        const baseOutstanding = Number(loan.outstanding_principal || 0) + Number(loan.outstanding_interest || 0);
        const penalties = Number(loan.accrued_penalties || 0);
        const collateralValue = Number(collateralByApplication.get(loan.application_id || '') || 0);
        const riskPct = calculateRiskPct(baseOutstanding, penalties, collateralValue);
        const severity: HighRiskLoanRow['severity'] = classifyRiskSeverity(riskPct);
        const clientName = `${loan.client?.first_name || ''} ${loan.client?.last_name || ''}`.trim() || 'N/A';

        return {
          loanId: loan.id,
          loanNumber: loan.loan_number,
          clientName,
          daysOverdue: Number(loan.days_overdue || 0),
          outstanding: baseOutstanding,
          penalties,
          collateralValue,
          riskPct,
          severity,
        };
      })
      .sort((a, b) => b.riskPct - a.riskPct)
      .slice(0, 10);

    const expectedByDate: Record<string, number> = {};
    for (const schedule of schedules) {
      addToSeriesMap(expectedByDate, schedule.due_date, Number(schedule.total_amount || 0));
    }

    const actualByDate: Record<string, number> = {};
    for (const repayment of repayments) {
      addToSeriesMap(actualByDate, repayment.payment_date, Number(repayment.amount || 0));
    }

    const last30DateKeys = buildLastNDates(30, today);
    const collectionsSeries: DailyCollectionPoint[] = last30DateKeys.map((dateKey) => ({
      date: dateKey,
      expected: Number(expectedByDate[dateKey] || 0),
      actual: Number(actualByDate[dateKey] || 0),
    }));

    const usersMap = new Map<string, { name: string }>();
    for (const user of usersResult.data || []) {
      usersMap.set((user as any).id, { name: (user as any).name || 'Unknown' });
    }

    const collectorStats = new Map<string, { collectedToday: number; collectedMtd: number; loanIds: Set<string>; actualLast30: number }>();
    for (const repayment of repayments) {
      const officerId = repayment.confirmed_by_user_id || repayment.recorded_by_user_id;
      if (!officerId) continue;

      const row = collectorStats.get(officerId) || {
        collectedToday: 0,
        collectedMtd: 0,
        loanIds: new Set<string>(),
        actualLast30: 0,
      };

      row.loanIds.add(repayment.loan_id);
      const amount = Number(repayment.amount || 0);
      row.actualLast30 += amount;

      if (repayment.payment_date === toDateKey(today)) {
        row.collectedToday += amount;
      }
      if (repayment.payment_date >= toDateKey(monthStart) && repayment.payment_date <= toDateKey(today)) {
        row.collectedMtd += amount;
      }

      collectorStats.set(officerId, row);
    }

    const monthDays = daysInMonth(today);
    const collectorPerformance: CollectorPerformanceRow[] = Array.from(collectorStats.entries())
      .map(([officerId, stats]) => {
        // Derived target (Phase 1 default): rolling 30-day daily average * month length * 1.1 uplift.
        const monthlyTarget = ((stats.actualLast30 / 30) * monthDays) * 1.1;
        const achievementPct = monthlyTarget > 0 ? (stats.collectedMtd / monthlyTarget) * 100 : 0;

        return {
          officerId,
          officerName: usersMap.get(officerId)?.name || 'Unknown Officer',
          assignedLoans: stats.loanIds.size,
          collectedToday: stats.collectedToday,
          monthlyTarget,
          achievementPct,
        };
      })
      .sort((a, b) => b.achievementPct - a.achievementPct)
      .slice(0, 8);

    const loanMap = new Map(loans.map((loan) => [loan.id, loan]));

    const activityFeed: DashboardEvent[] = [];

    for (const repayment of repayments.slice(0, 20)) {
      const loan = loanMap.get(repayment.loan_id);
      activityFeed.push({
        id: `repayment-${repayment.id}`,
        type: 'payment_received',
        title: 'Payment received',
        description: `${loan?.loan_number || 'Loan'} payment of MWK ${Number(repayment.amount || 0).toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`,
        timestamp: repayment.created_at,
        relativeTime: formatRelativeTime(repayment.created_at),
        to: '/repayments',
      });
    }

    for (const log of loanAuditResult.data || []) {
      const entry = log as any;
      const loan = loanMap.get(entry.loan_id);
      const eventType = String(entry.event_type || '');
      const desc = String(entry.event_description || '');

      let mapped: DashboardEvent['type'] | null = null;
      let title = 'Loan update';

      if (eventType === 'penalty_accrual') {
        mapped = 'penalty_applied';
        title = 'Penalty applied';
      } else if (eventType === 'notice_issued') {
        mapped = 'notice_issued';
        title = 'Notice of sale issued';
      } else if (eventType === 'status_change' && /to completed/i.test(desc)) {
        mapped = 'loan_closed';
        title = 'Loan closed';
      } else if (eventType === 'status_change' && /to active/i.test(desc)) {
        mapped = 'loan_disbursed';
        title = 'Loan disbursed';
      } else if (eventType === 'status_change' && /to pending/i.test(desc)) {
        mapped = 'loan_approved';
        title = 'Loan approved';
      }

      if (mapped) {
        activityFeed.push({
          id: `audit-${entry.id}`,
          type: mapped,
          title,
          description: `${loan?.loan_number || 'Loan'}: ${desc}`,
          timestamp: entry.created_at,
          relativeTime: formatRelativeTime(entry.created_at),
          to: '/loans',
        });
      }
    }

    activityFeed.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    const expiredStatementLinks = (statementLinksResult.data || []).filter((row: any) => {
      const expiryDate = String(row.expires_at || '').slice(0, 10);
      return expiryDate !== '' && expiryDate < businessDate && !row.revoked_at;
    }).length;

    const pastGraceCount = activeLikeLoans.filter((loan) => Number(loan.days_overdue || 0) > Number(loan.grace_period_days || 5)).length;
    const thresholdCount = highRiskLoans.filter((loan) => loan.riskPct >= 80).length;
    const upcomingRepayments = schedules.filter((schedule) => {
      return (
        schedule.due_date > toDateKey(today)
        && schedule.due_date <= toDateKey(in3Days)
        && ['pending', 'overdue', 'partial'].includes(schedule.status)
      );
    }).length;

    const alerts: DashboardAlert[] = [
      {
        key: 'past_grace',
        title: 'Loans past grace period',
        description: 'Accounts that moved beyond grace and need collection follow-up.',
        count: pastGraceCount,
        to: '/collections?status=delinquent',
        severity: pastGraceCount > 0 ? 'critical' : 'info',
      },
      {
        key: 'collateral_threshold',
        title: 'Collateral threshold >= 80%',
        description: 'High-risk exposures nearing Notice of Sale trigger.',
        count: thresholdCount,
        to: '/loans?delinquent=true',
        severity: thresholdCount > 0 ? 'critical' : 'info',
      },
      {
        key: 'expired_statement_links',
        title: 'Expired amortization links',
        description: 'Expired public statement links requiring regeneration.',
        count: expiredStatementLinks,
        to: '/communications',
        severity: expiredStatementLinks > 0 ? 'warning' : 'info',
      },
      {
        key: 'upcoming_repayments',
        title: 'Upcoming repayments (next 3 days)',
        description: 'Due schedules requiring reminders or pre-collection action.',
        count: upcomingRepayments,
        to: '/collections',
        severity: upcomingRepayments > 0 ? 'warning' : 'info',
      },
    ];

    const disbursementsToday = loans
      .filter((loan) => loan.disbursement_date === toDateKey(today))
      .reduce((sum, loan) => sum + Number(loan.principal_amount || 0), 0);

    const collectionsTodayAmount = collectionsToday;

    const disbursementsMtd = loans
      .filter((loan) => loan.disbursement_date && loan.disbursement_date >= toDateKey(monthStart) && loan.disbursement_date <= toDateKey(today))
      .reduce((sum, loan) => sum + Number(loan.principal_amount || 0), 0);

    const interestPaidMtd = sumByDateRange(
      repayments,
      (r) => r.payment_date,
      (r) => Number(r.interest_amount || 0),
      monthStart,
      today,
    );

    const penaltyPaidMtd = sumByDateRange(
      repayments,
      (r) => r.payment_date,
      (r) => Number(r.penalty_amount || 0),
      monthStart,
      today,
    );

    // Phase 1 default estimate: realized interest + penalty minus a 2% financing cost proxy on disbursements.
    const monthlyNetProfitEstimate = (interestPaidMtd + penaltyPaidMtd) - (disbursementsMtd * 0.02);

    const cashFlow: CashFlowOverview = {
      todaysDisbursements: disbursementsToday,
      todaysCollections: collectionsTodayAmount,
      netCashMovementToday: collectionsTodayAmount - disbursementsToday,
      monthlyNetProfitEstimate,
    };

    return {
      data: {
        kpis,
        agingBuckets,
        highRiskLoans,
        collectionsSeries,
        collectorPerformance,
        activityFeed: activityFeed.slice(0, 12),
        alerts,
        cashFlow,
      },
      error: null,
    };
  } catch (error) {
    return { data: null, error };
  }
}
