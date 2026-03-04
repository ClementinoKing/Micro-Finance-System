import { getCurrentUserNetworkAware, supabase } from './supabase';
import type { CollectionItem } from '@/data/mockCollectionsData';
import type { RepaymentSchedule } from './repaymentSchedules';
import type { Loan } from './loans';
import type { Client } from './clients';
import { getBusinessDateObject } from './businessDate';
import {
  getPortfolioScopeContext,
  isCreditOfficerPortfolioScoped,
  type PortfolioScopeContext,
} from './portfolioScope';

interface CollectionCaseState {
  loan_id: string;
  collection_month: string;
  status: 'open' | 'resolved';
  reminders_sent_count: number;
  last_reminder_sent_at: string | null;
}

export type CollectionStatusFilter =
  | 'all'
  | 'overdue'
  | 'delinquent'
  | 'in_collections'
  | 'resolved'
  | 'upcoming'
  | 'collected';

export interface FetchCollectionsOptions {
  page?: number;
  pageSize?: number;
  status?: CollectionStatusFilter;
  search?: string;
  sortBy?: keyof CollectionItem;
  sortDirection?: 'asc' | 'desc';
}

interface FetchCollectionsSummary {
  overdue: number;
  upcoming: number;
  collected: number;
  totalAmount: number;
  totalMonthly: number;
  collectedAmount: number;
}

function toDateKeyLocal(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
}

function getLoanProductType(loan: any): string | null {
  if (!loan?.product) return null;
  if (Array.isArray(loan.product)) {
    return loan.product[0]?.type ?? null;
  }
  return loan.product.type ?? null;
}

/**
 * Normalize a month filter (YYYY-MM) to the first day of month (YYYY-MM-01)
 */
export function toCollectionMonthDate(monthYear?: string, baseDate?: Date): string {
  if (monthYear) {
    const [yearRaw, monthRaw] = monthYear.split('-');
    const year = Number(yearRaw);
    const month = Number(monthRaw);
    if (Number.isFinite(year) && Number.isFinite(month) && month >= 1 && month <= 12) {
      return `${year}-${String(month).padStart(2, '0')}-01`;
    }
  }

  const now = baseDate ?? new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
}

export async function recordCollectionReminderSent(
  loanId: string,
  monthYear?: string,
  channel: string = 'email',
  notes?: string
): Promise<{ data: any[] | null; error: any }> {
  try {
    const businessDate = await getBusinessDateObject();
    const collectionMonth = toCollectionMonthDate(monthYear, businessDate);
    const { data, error } = await supabase.rpc('record_collection_reminder_sent', {
      p_loan_id: loanId,
      p_collection_month: collectionMonth,
      p_channel: channel,
      p_notes: notes ?? null,
    });

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

export async function markCollectionCaseResolved(
  loanId: string,
  monthYear?: string,
  notes?: string
): Promise<{ data: any[] | null; error: any }> {
  try {
    const businessDate = await getBusinessDateObject();
    const collectionMonth = toCollectionMonthDate(monthYear, businessDate);
    const { data, error } = await supabase.rpc('mark_collection_case_resolved', {
      p_loan_id: loanId,
      p_collection_month: collectionMonth,
      p_resolution_notes: notes ?? null,
    });

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Calculate collection priority based on days overdue and outstanding amount
 */
function calculatePriority(
  daysOverdue: number,
  outstandingAmount: number
): 'low' | 'medium' | 'high' | 'critical' {
  if (daysOverdue > 90 || outstandingAmount > 5000000) {
    return 'critical';
  }
  if (daysOverdue > 60 || outstandingAmount > 2000000) {
    return 'high';
  }
  if (daysOverdue > 30) {
    return 'medium';
  }
  return 'low';
}

/**
 * Calculate collection status based on days overdue
 */
function calculateStatus(daysOverdue: number): 'overdue' | 'delinquent' | 'in_collections' | 'resolved' {
  if (daysOverdue > 60) {
    return 'in_collections';
  }
  if (daysOverdue > 30) {
    return 'delinquent';
  }
  if (daysOverdue > 0) {
    return 'overdue';
  }
  return 'resolved';
}

function calculateDaysUntilDue(dueDate: string | null, referenceDate: Date): number | null {
  if (!dueDate) return null;
  const today = new Date(referenceDate);
  today.setHours(0, 0, 0, 0);
  const due = new Date(dueDate);
  due.setHours(0, 0, 0, 0);
  const diffTime = due.getTime() - today.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  return diffDays >= 0 ? diffDays : null;
}

function buildCollectionsSummary(items: CollectionItem[], businessDate: Date): FetchCollectionsSummary {
  const overdue = items.filter((item) => item.days_overdue > 0).length;
  const upcoming = items.filter((item) => {
    const daysUntilDue = calculateDaysUntilDue(item.next_payment_date, businessDate);
    return daysUntilDue !== null && daysUntilDue >= 0 && item.days_overdue === 0 && item.status !== 'collected';
  }).length;
  const collected = items.filter((item) => item.status === 'collected').length;
  const totalAmount = items.reduce((sum, item) => sum + item.outstanding_amount, 0);
  const totalMonthly = items.reduce((sum, item) => sum + item.monthly_payment, 0);
  const collectedAmount = items
    .filter((item) => item.status === 'collected')
    .reduce((sum, item) => sum + item.monthly_payment, 0);

  return { overdue, upcoming, collected, totalAmount, totalMonthly, collectedAmount };
}

function normalizeText(value: string | null | undefined): string {
  return (value || '').toLowerCase();
}

async function fetchCollectionsPaginated(
  monthYear: string | undefined,
  options: FetchCollectionsOptions,
  scopeContext: PortfolioScopeContext
): Promise<{
  data: CollectionItem[] | null;
  error: any;
  total: number;
  summary: FetchCollectionsSummary;
}> {
  const isPortfolioScoped = isCreditOfficerPortfolioScoped(scopeContext);
  const portfolioLoanType = scopeContext.creditOfficerLoanType;
  if (isPortfolioScoped && !portfolioLoanType) {
    return {
      data: [],
      error: null,
      total: 0,
      summary: { overdue: 0, upcoming: 0, collected: 0, totalAmount: 0, totalMonthly: 0, collectedAmount: 0 },
    };
  }

  const page = Math.max(1, options.page || 1);
  const pageSize = Math.max(1, Math.min(100, options.pageSize || 10));
  const statusFilter = options.status || 'all';
  const searchQuery = (options.search || '').trim().toLowerCase();
  const sortBy = options.sortBy;
  const sortDirection = options.sortDirection || 'asc';

  const today = await getBusinessDateObject();
  let targetDate = today;
  const collectionMonth = toCollectionMonthDate(monthYear, today);

  if (monthYear) {
    const [year, month] = monthYear.split('-').map(Number);
    targetDate = new Date(year, month - 1, 1);
  }

  const todayStr = toDateKeyLocal(today);
  const startOfMonth = new Date(targetDate.getFullYear(), targetDate.getMonth(), 1);
  const endOfMonth = new Date(targetDate.getFullYear(), targetDate.getMonth() + 1, 0);
  const startOfMonthStr = startOfMonth.toISOString().split('T')[0];
  const endOfMonthStr = endOfMonth.toISOString().split('T')[0];

  const sevenDaysBefore = new Date(targetDate);
  sevenDaysBefore.setDate(sevenDaysBefore.getDate() - 7);
  const sevenDaysBeforeStr = sevenDaysBefore.toISOString().split('T')[0];

  const isCurrentMonth =
    targetDate.getMonth() === today.getMonth() && targetDate.getFullYear() === today.getFullYear();
  const isPastMonth = targetDate < new Date(today.getFullYear(), today.getMonth(), 1);

  let schedulesOverdue: any[] = [];
  let schedulesUpcoming: any[] = [];
  let schedulesPaid: any[] = [];
  let errorOverdue: any = null;
  let errorUpcoming: any = null;
  let errorPaid: any = null;

  if (isPastMonth || isCurrentMonth) {
    if (isPastMonth) {
      const { data, error } = await supabase
        .from('repayment_schedules')
        .select('id,loan_id,payment_number,due_date,total_amount,paid_amount,paid_date,status,created_at')
        .in('status', ['overdue', 'partial', 'pending'])
        .gte('due_date', startOfMonthStr)
        .lte('due_date', endOfMonthStr);
      schedulesOverdue = data || [];
      errorOverdue = error;
    } else {
      const { data, error } = await supabase
        .from('repayment_schedules')
        .select('id,loan_id,payment_number,due_date,total_amount,paid_amount,paid_date,status,created_at')
        .in('status', ['overdue', 'partial', 'pending'])
        .lt('due_date', todayStr);
      schedulesOverdue = data || [];
      errorOverdue = error;
    }
  }

  if (isCurrentMonth || !isPastMonth) {
    const startDate = isCurrentMonth ? sevenDaysBeforeStr : startOfMonthStr;
    const { data, error } = await supabase
      .from('repayment_schedules')
      .select('id,loan_id,payment_number,due_date,total_amount,paid_amount,paid_date,status,created_at')
      .eq('status', 'pending')
      .gte('due_date', startDate)
      .lte('due_date', endOfMonthStr);
    schedulesUpcoming = data || [];
    errorUpcoming = error;
  }

  if (isPastMonth || isCurrentMonth) {
    const { data, error } = await supabase
      .from('collections')
      .select('id,loan_id,collection_date,amount,created_at')
      .is('deleted_at', null)
      .gte('collection_date', startOfMonthStr)
      .lte('collection_date', endOfMonthStr);

    schedulesPaid = (data || []).map((row: any) => ({
      id: `collection-${row.id}`,
      loan_id: row.loan_id,
      due_date: row.collection_date,
      total_amount: Number(row.amount || 0),
      paid_amount: Number(row.amount || 0),
      paid_date: row.collection_date,
      payment_number: 0,
      status: 'paid',
      created_at: row.created_at,
    }));
    errorPaid = error;
  }

  const scheduleError = errorOverdue || errorUpcoming || errorPaid;
  if (scheduleError) {
    return {
      data: null,
      error: scheduleError,
      total: 0,
      summary: { overdue: 0, upcoming: 0, collected: 0, totalAmount: 0, totalMonthly: 0, collectedAmount: 0 },
    };
  }

  const schedules = [...schedulesOverdue, ...schedulesUpcoming, ...schedulesPaid];
  if (schedules.length === 0) {
    return {
      data: [],
      error: null,
      total: 0,
      summary: { overdue: 0, upcoming: 0, collected: 0, totalAmount: 0, totalMonthly: 0, collectedAmount: 0 },
    };
  }

  const loanScheduleMap = new Map<string, any[]>();
  for (const schedule of schedules) {
    if (!loanScheduleMap.has(schedule.loan_id)) loanScheduleMap.set(schedule.loan_id, []);
    loanScheduleMap.get(schedule.loan_id)!.push(schedule);
  }
  const loanIds = Array.from(loanScheduleMap.keys());

  const { data: loansData, error: loansError } = await supabase
    .from('loans')
    .select(`
      id,
      loan_number,
      client_id,
      principal_amount,
      last_payment_date,
      product:loan_products(type),
      client:clients(id,first_name,last_name,email),
      application:loan_applications(group_name)
    `)
    .in('id', loanIds);

  if (loansError) {
    return {
      data: null,
      error: loansError,
      total: 0,
      summary: { overdue: 0, upcoming: 0, collected: 0, totalAmount: 0, totalMonthly: 0, collectedAmount: 0 },
    };
  }

  const { data: statesData, error: statesError } = await supabase
    .from('collection_case_states')
    .select('loan_id, collection_month, status, reminders_sent_count, last_reminder_sent_at')
    .eq('collection_month', collectionMonth)
    .in('loan_id', loanIds);

  if (statesError) {
    return {
      data: null,
      error: statesError,
      total: 0,
      summary: { overdue: 0, upcoming: 0, collected: 0, totalAmount: 0, totalMonthly: 0, collectedAmount: 0 },
    };
  }

  const loanById = new Map<string, any>();
  for (const loan of loansData || []) {
    if (isPortfolioScoped && getLoanProductType(loan) !== portfolioLoanType) {
      continue;
    }
    loanById.set(loan.id, loan);
  }
  const stateByLoanId = new Map<string, CollectionCaseState>();
  for (const state of statesData || []) {
    stateByLoanId.set((state as any).loan_id, state as CollectionCaseState);
  }

  const allCollections: CollectionItem[] = [];
  const todayDate = new Date(todayStr);
  for (const [loanId, loanSchedules] of loanScheduleMap.entries()) {
    const loan = loanById.get(loanId);
    if (!loan?.client) continue;

    let oldestOverdue: any = null;
    let nextUpcoming: any = null;
    let mostRecentPaid: any = null;
    let firstInstallmentNumber = Number.POSITIVE_INFINITY;
    let monthlyPayment = 0;

    for (const schedule of loanSchedules) {
      const dueTime = new Date(schedule.due_date).getTime();
      const dueDate = new Date(schedule.due_date);

      if (schedule.payment_number > 0 && schedule.payment_number < firstInstallmentNumber) {
        firstInstallmentNumber = schedule.payment_number;
        monthlyPayment = Number(schedule.total_amount || 0);
      }

      if (schedule.status === 'paid') {
        if (!mostRecentPaid || dueTime > new Date(mostRecentPaid.due_date).getTime()) {
          mostRecentPaid = schedule;
        }
        continue;
      }

      if (dueDate < todayDate && ['overdue', 'pending', 'partial'].includes(String(schedule.status))) {
        if (!oldestOverdue || dueTime < new Date(oldestOverdue.due_date).getTime()) {
          oldestOverdue = schedule;
        }
        continue;
      }

      if (schedule.status === 'pending' && dueDate >= todayDate) {
        if (!nextUpcoming || dueTime < new Date(nextUpcoming.due_date).getTime()) {
          nextUpcoming = schedule;
        }
      }
    }

    const primarySchedule = oldestOverdue || nextUpcoming || mostRecentPaid;
    if (!primarySchedule) continue;

    const isPaid = primarySchedule.status === 'paid';
    const daysOverdue = isPaid
      ? 0
      : Math.floor((todayDate.getTime() - new Date(primarySchedule.due_date).getTime()) / (1000 * 60 * 60 * 24));

    const outstandingAmount = isPaid
      ? 0
      : loanSchedules
          .filter((s) => s.status !== 'paid')
          .reduce((sum, s) => {
            if (s.status === 'partial') {
              return sum + (Number(s.total_amount || 0) - Number(s.paid_amount || 0));
            }
            return sum + Number(s.total_amount || 0);
          }, 0);

    if (monthlyPayment <= 0 && loanSchedules.length > 0) {
      const total = loanSchedules.reduce((sum, s) => sum + Number(s.total_amount || 0), 0);
      monthlyPayment = total / loanSchedules.length;
    }

    let status: CollectionItem['status'];
    if (isPaid) status = 'collected';
    else if (daysOverdue > 0) status = calculateStatus(daysOverdue);
    else status = 'resolved';

    const clientName = loan.application?.group_name
      ? loan.application.group_name
      : `${loan.client.first_name} ${loan.client.last_name}`.trim();

    const item: CollectionItem = {
      id: `collection-${loanId}`,
      loan_id: loanId,
      loan_number: loan.loan_number,
      client_id: loan.client_id,
      client_name: clientName,
      client_email: loan.client.email,
      principal_amount: Number(loan.principal_amount || 0),
      outstanding_amount: outstandingAmount,
      monthly_payment: monthlyPayment,
      days_overdue: Math.max(0, daysOverdue),
      last_payment_date: primarySchedule.paid_date || loan.last_payment_date,
      next_payment_date: primarySchedule.due_date,
      status,
      collection_priority: daysOverdue > 0 ? calculatePriority(daysOverdue, outstandingAmount) : 'low',
      assigned_to: null,
      notes: null,
      created_at: primarySchedule.created_at,
      updated_at: new Date().toISOString(),
    };

    const state = stateByLoanId.get(loanId);
    if (state) {
      item.reminders_sent_count = state.reminders_sent_count ?? 0;
      item.last_reminder_sent_at = state.last_reminder_sent_at ?? null;
      if (state.status === 'resolved') {
        item.status = 'resolved';
        item.collection_priority = 'low';
        item.is_persisted_resolved = true;
      }
    }

    allCollections.push(item);
  }

  let filtered = allCollections;

  if (statusFilter !== 'all') {
    if (statusFilter === 'upcoming') {
      filtered = filtered.filter((item) => {
        const daysUntilDue = calculateDaysUntilDue(item.next_payment_date, today);
        return daysUntilDue !== null && daysUntilDue >= 0 && item.days_overdue === 0 && item.status !== 'collected';
      });
    } else {
      filtered = filtered.filter((item) => item.status === statusFilter);
    }
  }

  if (searchQuery) {
    filtered = filtered.filter((item) => {
      return (
        normalizeText(item.loan_number).includes(searchQuery) ||
        normalizeText(item.client_name).includes(searchQuery) ||
        normalizeText(item.client_email).includes(searchQuery)
      );
    });
  }

  if (sortBy) {
    filtered.sort((a, b) => {
      const aValue = a[sortBy];
      const bValue = b[sortBy];

      if (aValue === null || aValue === undefined) return 1;
      if (bValue === null || bValue === undefined) return -1;

      if (typeof aValue === 'number' && typeof bValue === 'number') {
        return sortDirection === 'asc' ? aValue - bValue : bValue - aValue;
      }

      const comparison = String(aValue).localeCompare(String(bValue));
      return sortDirection === 'asc' ? comparison : -comparison;
    });
  } else {
    filtered.sort((a, b) => {
      if (!a.next_payment_date && !b.next_payment_date) {
        return b.days_overdue - a.days_overdue;
      }
      if (!a.next_payment_date) return 1;
      if (!b.next_payment_date) return -1;
      const dateCompare = new Date(a.next_payment_date).getTime() - new Date(b.next_payment_date).getTime();
      if (dateCompare !== 0) return dateCompare;
      return b.days_overdue - a.days_overdue;
    });
  }

  const total = filtered.length;
  const summary = buildCollectionsSummary(filtered, today);
  const start = (page - 1) * pageSize;
  const pageRows = filtered.slice(start, start + pageSize);

  return { data: pageRows, error: null, total, summary };
}

/**
 * Fetch collections data from repayment schedules
 * Queries overdue repayment schedules AND upcoming payments due in the specified month
 * Groups by loan and calculates collection metrics
 * @param monthYear - Optional string in format "YYYY-MM" to filter by specific month. Defaults to current month.
 */
export async function fetchCollections(
  monthYear?: string,
  options?: FetchCollectionsOptions
): Promise<{
  data: CollectionItem[] | null;
  error: any;
  total: number;
  summary: FetchCollectionsSummary;
}> {
  try {
    const { data: scopeContext, error: scopeError } = await getPortfolioScopeContext();
    if (scopeError || !scopeContext) {
      return {
        data: null,
        error: scopeError ?? { message: 'Unable to resolve user scope' },
        total: 0,
        summary: { overdue: 0, upcoming: 0, collected: 0, totalAmount: 0, totalMonthly: 0, collectedAmount: 0 },
      };
    }

    const isPortfolioScoped = isCreditOfficerPortfolioScoped(scopeContext);
    const portfolioLoanType = scopeContext.creditOfficerLoanType;

    if (options) {
      return await fetchCollectionsPaginated(monthYear, options, scopeContext);
    }

    if (isPortfolioScoped && !portfolioLoanType) {
      return {
        data: [],
        error: null,
        total: 0,
        summary: { overdue: 0, upcoming: 0, collected: 0, totalAmount: 0, totalMonthly: 0, collectedAmount: 0 },
      };
    }

    const today = await getBusinessDateObject();
    let targetDate = today;
    const collectionMonth = toCollectionMonthDate(monthYear, today);
    
    // Parse monthYear if provided (format: "YYYY-MM")
    if (monthYear) {
      const [year, month] = monthYear.split('-').map(Number);
      targetDate = new Date(year, month - 1, 1);
    }
    
    const todayStr = toDateKeyLocal(today);
    
    // Calculate start and end of target month
    const startOfMonth = new Date(targetDate.getFullYear(), targetDate.getMonth(), 1);
    const endOfMonth = new Date(targetDate.getFullYear(), targetDate.getMonth() + 1, 0);
    const startOfMonthStr = startOfMonth.toISOString().split('T')[0];
    const endOfMonthStr = endOfMonth.toISOString().split('T')[0];
    
    // Show payments 7 days before due date (as per description)
    // For past months, show all payments in that month
    // For current/future months, show payments 7 days before
    const sevenDaysBefore = new Date(targetDate);
    sevenDaysBefore.setDate(sevenDaysBefore.getDate() - 7);
    const sevenDaysBeforeStr = sevenDaysBefore.toISOString().split('T')[0];
    
    // Determine if we're looking at current month, past month, or future month
    const isCurrentMonth = targetDate.getMonth() === today.getMonth() && 
                          targetDate.getFullYear() === today.getFullYear();
    const isPastMonth = targetDate < new Date(today.getFullYear(), today.getMonth(), 1);

    // Query repayment schedules based on month type:
    // Include all statuses: overdue, partial, pending, AND paid (collected)
    // For past months: Show all payments due in that month (including paid)
    // For current month: Show overdue + upcoming (7 days before) + paid
    // For future months: Show upcoming payments (7 days before)
    let schedulesOverdue: any[] = [];
    let schedulesUpcoming: any[] = [];
    let schedulesPaid: any[] = [];
    let errorOverdue: any = null;
    let errorUpcoming: any = null;
    let errorPaid: any = null;
    
    if (isPastMonth || isCurrentMonth) {
      // Get overdue/partial/pending payments for the target month
      // For past months: Show all payments due in that month
      // For current month: Show overdue payments (due_date < today)
      if (isPastMonth) {
        // Past month: show all overdue/partial/pending payments due in that month
        const { data, error } = await supabase
          .from('repayment_schedules')
          .select(`
            id,
            loan_id,
            payment_number,
            due_date,
            total_amount,
            paid_amount,
            paid_date,
            status,
            created_at,
            loan:loans(
              id,
              loan_number,
              client_id,
              principal_amount,
              last_payment_date,
              product:loan_products(type),
              client:clients(id,first_name,last_name,email),
              application:loan_applications(group_name)
            )
          `)
          .in('status', ['overdue', 'partial', 'pending'])
          .gte('due_date', startOfMonthStr)
          .lte('due_date', endOfMonthStr)
          .order('due_date', { ascending: true });
        
        schedulesOverdue = data || [];
        errorOverdue = error;
      } else {
        // Current month: show overdue payments (due_date < today)
        const { data, error } = await supabase
          .from('repayment_schedules')
          .select(`
            id,
            loan_id,
            payment_number,
            due_date,
            total_amount,
            paid_amount,
            paid_date,
            status,
            created_at,
            loan:loans(
              id,
              loan_number,
              client_id,
              principal_amount,
              last_payment_date,
              product:loan_products(type),
              client:clients(id,first_name,last_name,email),
              application:loan_applications(group_name)
            )
          `)
          .in('status', ['overdue', 'partial', 'pending'])
          .lt('due_date', todayStr)
          .order('due_date', { ascending: true });
        
        schedulesOverdue = data || [];
        errorOverdue = error;
      }
    }
    
    if (isCurrentMonth || !isPastMonth) {
      // Get upcoming payments for current/future months
      const startDate = isCurrentMonth ? sevenDaysBeforeStr : startOfMonthStr;
      const { data, error } = await supabase
        .from('repayment_schedules')
        .select(`
          id,
          loan_id,
          payment_number,
          due_date,
          total_amount,
          paid_amount,
          paid_date,
          status,
          created_at,
          loan:loans(
            id,
            loan_number,
            client_id,
            principal_amount,
            last_payment_date,
            product:loan_products(type),
            client:clients(id,first_name,last_name,email),
            application:loan_applications(group_name)
          )
        `)
        .eq('status', 'pending')
        .gte('due_date', startDate)
        .lte('due_date', endOfMonthStr)
        .order('due_date', { ascending: true });
      
      schedulesUpcoming = data || [];
      errorUpcoming = error;
    }
    
    // Get paid (collected) history for the target month from dedicated collections table
    if (isPastMonth || isCurrentMonth) {
      // Show collected rows in the selected month.
      const { data, error } = await supabase
        .from('collections')
        .select(`
          id,
          loan_id,
          collection_date,
          amount,
          created_at,
          loan:loans(
            id,
            loan_number,
            client_id,
            principal_amount,
            last_payment_date,
            product:loan_products(type),
            client:clients(id,first_name,last_name,email),
            application:loan_applications(group_name)
          )
        `)
        .is('deleted_at', null)
        .gte('collection_date', startOfMonthStr)
        .lte('collection_date', endOfMonthStr)
        .order('collection_date', { ascending: true });

      schedulesPaid = (data || []).map((row: any) => ({
        id: `collection-${row.id}`,
        loan_id: row.loan_id,
        due_date: row.collection_date,
        total_amount: Number(row.amount || 0),
        paid_amount: Number(row.amount || 0),
        paid_date: row.collection_date,
        payment_number: 0,
        status: 'paid',
        created_at: row.created_at,
        loan: row.loan,
      }));
      errorPaid = error;
    }
    
    const scheduleError = errorOverdue || errorUpcoming || errorPaid;
    const schedules = [
      ...(schedulesOverdue || []), 
      ...(schedulesUpcoming || []), 
      ...(schedulesPaid || [])
    ];
    const scopedSchedules = isPortfolioScoped
      ? schedules.filter((schedule: any) => getLoanProductType(schedule?.loan) === portfolioLoanType)
      : schedules;

    if (scheduleError) {
      return {
        data: null,
        error: scheduleError,
        total: 0,
        summary: { overdue: 0, upcoming: 0, collected: 0, totalAmount: 0, totalMonthly: 0, collectedAmount: 0 },
      };
    }

    if (!scopedSchedules || scopedSchedules.length === 0) {
      return {
        data: [],
        error: null,
        total: 0,
        summary: { overdue: 0, upcoming: 0, collected: 0, totalAmount: 0, totalMonthly: 0, collectedAmount: 0 },
      };
    }

    // Group schedules by loan_id
    const loanMap = new Map<string, {
      loan: Loan & { client: Client };
      schedules: (RepaymentSchedule & { loan: Loan & { client: Client } })[];
    }>();

    for (const schedule of scopedSchedules as any[]) {
      const loanId = schedule.loan_id;
      const loan = schedule.loan as Loan & { client: Client };

      if (!loan || !loan.client) {
        continue; // Skip if loan or client data is missing
      }

      if (!loanMap.has(loanId)) {
        loanMap.set(loanId, {
          loan,
          schedules: [],
        });
      }

      loanMap.get(loanId)!.schedules.push(schedule);
    }

    // Convert to CollectionItem array
    const collections: CollectionItem[] = [];

    for (const [loanId, { loan, schedules: loanSchedules }] of loanMap.entries()) {
      // Find oldest overdue schedule, next upcoming schedule, or most recent paid schedule in one pass.
      const todayDate = new Date(todayStr);
      let oldestOverdue: (RepaymentSchedule & { loan: Loan & { client: Client } }) | null = null;
      let nextUpcoming: (RepaymentSchedule & { loan: Loan & { client: Client } }) | null = null;
      let mostRecentPaid: (RepaymentSchedule & { loan: Loan & { client: Client } }) | null = null;
      let firstInstallmentAmount = Number.POSITIVE_INFINITY;
      let monthlyPayment = 0;

      for (const schedule of loanSchedules) {
        const dueTime = new Date(schedule.due_date).getTime();
        const dueDate = new Date(schedule.due_date);

        if (schedule.payment_number > 0 && schedule.payment_number < firstInstallmentAmount) {
          firstInstallmentAmount = schedule.payment_number;
          monthlyPayment = Number(schedule.total_amount || 0);
        }

        if (schedule.status === 'paid') {
          if (!mostRecentPaid || dueTime > new Date(mostRecentPaid.due_date).getTime()) {
            mostRecentPaid = schedule;
          }
          continue;
        }

        if (dueDate < todayDate && ['overdue', 'pending', 'partial'].includes(String(schedule.status))) {
          if (!oldestOverdue || dueTime < new Date(oldestOverdue.due_date).getTime()) {
            oldestOverdue = schedule;
          }
          continue;
        }

        if (schedule.status === 'pending' && dueDate >= todayDate) {
          if (!nextUpcoming || dueTime < new Date(nextUpcoming.due_date).getTime()) {
            nextUpcoming = schedule;
          }
        }
      }
      
      const primarySchedule = oldestOverdue || nextUpcoming || mostRecentPaid;
      
      if (!primarySchedule) {
        continue; // Skip if no relevant schedules
      }

      // Calculate days overdue (0 if paid or upcoming)
      const isPaid = primarySchedule.status === 'paid';
      const daysOverdue = isPaid ? 0 : Math.floor(
        (todayDate.getTime() - new Date(primarySchedule.due_date).getTime()) /
        (1000 * 60 * 60 * 24)
      );

      // Calculate outstanding amount from unpaid schedules
      // For paid loans, outstanding amount is 0
      const outstandingAmount = isPaid ? 0 : loanSchedules
        .filter(s => s.status !== 'paid')
        .reduce((sum, s) => {
          if (s.status === 'partial') {
            return sum + (s.total_amount - (s.paid_amount || 0));
          }
          return sum + s.total_amount;
        }, 0);

      // Fallback monthly payment to average where installment numbers are unavailable.
      if (monthlyPayment <= 0 && loanSchedules.length > 0) {
        // Fallback: calculate average from all schedules
        const total = loanSchedules.reduce((sum, s) => sum + s.total_amount, 0);
        monthlyPayment = total / loanSchedules.length;
      }

      const client = loan.client;
      // Use group name for group loans, otherwise use client name
      const clientName = (loan as any).application?.group_name 
        ? (loan as any).application.group_name 
        : `${client.first_name} ${client.last_name}`.trim();

      // Use the primary schedule's due date for next_payment_date
      const nextPaymentDate = primarySchedule.due_date;
      
      // Determine status: if paid, use 'collected', otherwise use calculated status
      let collectionStatus: 'overdue' | 'delinquent' | 'in_collections' | 'resolved' | 'collected';
      if (isPaid) {
        collectionStatus = 'collected';
      } else if (daysOverdue > 0) {
        collectionStatus = calculateStatus(daysOverdue);
      } else {
        collectionStatus = 'resolved';
      }
      
      const collectionItem: CollectionItem = {
        id: `collection-${loanId}`,
        loan_id: loanId,
        loan_number: loan.loan_number,
        client_id: loan.client_id,
        client_name: clientName,
        client_email: client.email,
        principal_amount: loan.principal_amount,
        outstanding_amount: outstandingAmount,
        monthly_payment: monthlyPayment,
        days_overdue: Math.max(0, daysOverdue), // Only show positive days overdue
        last_payment_date: primarySchedule.paid_date || loan.last_payment_date,
        next_payment_date: nextPaymentDate,
        status: collectionStatus,
        collection_priority: daysOverdue > 0 ? calculatePriority(daysOverdue, outstandingAmount) : 'low',
        assigned_to: null, // Can be added later if assignment tracking is needed
        notes: null, // Can be added later if notes tracking is needed
        created_at: primarySchedule.created_at,
        updated_at: new Date().toISOString(),
      };

      collections.push(collectionItem);
    }

    // Sort collections by next_payment_date (ascending), then by days_overdue (descending)
    if (collections.length > 0) {
      const loanIds = [...new Set(collections.map((item) => item.loan_id))];
      const { data: statesData, error: statesError } = await supabase
        .from('collection_case_states')
        .select('loan_id, collection_month, status, reminders_sent_count, last_reminder_sent_at')
        .eq('collection_month', collectionMonth)
        .in('loan_id', loanIds);

      if (statesError) {
        return {
          data: null,
          error: statesError,
          total: 0,
          summary: { overdue: 0, upcoming: 0, collected: 0, totalAmount: 0, totalMonthly: 0, collectedAmount: 0 },
        };
      }

      const stateByLoanId = new Map<string, CollectionCaseState>();
      (statesData || []).forEach((state) => {
        stateByLoanId.set(state.loan_id, state as CollectionCaseState);
      });

      collections.forEach((item) => {
        const state = stateByLoanId.get(item.loan_id);
        if (!state) return;

        item.reminders_sent_count = state.reminders_sent_count ?? 0;
        item.last_reminder_sent_at = state.last_reminder_sent_at ?? null;

        if (state.status === 'resolved') {
          item.status = 'resolved';
          item.collection_priority = 'low';
          item.is_persisted_resolved = true;
        }
      });
    }

    // Sort collections by next_payment_date (ascending), then by days_overdue (descending)
    collections.sort((a, b) => {
      // Handle null dates
      if (!a.next_payment_date && !b.next_payment_date) {
        return b.days_overdue - a.days_overdue; // Most overdue first
      }
      if (!a.next_payment_date) return 1; // Nulls at end
      if (!b.next_payment_date) return -1;
      
      // Sort by date first
      const dateCompare = new Date(a.next_payment_date).getTime() - new Date(b.next_payment_date).getTime();
      if (dateCompare !== 0) return dateCompare;
      
      // Then by days overdue (descending)
      return b.days_overdue - a.days_overdue;
    });

    return {
      data: collections,
      error: null,
      total: collections.length,
      summary: buildCollectionsSummary(collections, today),
    };
  } catch (error) {
    return {
      data: null,
      error,
      total: 0,
      summary: { overdue: 0, upcoming: 0, collected: 0, totalAmount: 0, totalMonthly: 0, collectedAmount: 0 },
    };
  }
}

/**
 * Send delinquency notifications
 * Step 6 of lifecycle: Collections workflows notify via notifications and client_communications
 */
export async function sendDelinquencyNotifications(
  loanId: string
): Promise<{ error: any }> {
  try {
    const { data: loan } = await supabase
      .from('loans')
      .select('client_id, loan_number, days_overdue')
      .eq('id', loanId)
      .single();

    if (!loan) {
      return { error: { message: 'Loan not found' } };
    }

    // Create notification for credit officers
    const { data: creditOfficers } = await supabase
      .from('users')
      .select('id')
      .eq('role', 'credit_officer')
      .eq('status', 'active')
      .is('deleted_at', null);

    if (creditOfficers && creditOfficers.length > 0) {
      const notifications = creditOfficers.map(officer => ({
        user_id: officer.id,
        notification_type: 'payment_overdue',
        title: `Loan ${loan.loan_number} is Overdue`,
        message: `Loan ${loan.loan_number} is ${loan.days_overdue} days overdue. Action required.`,
        entity_type: 'loan',
        entity_id: loanId,
        is_read: false,
      }));

      await supabase.from('notifications').insert(notifications);
    }

    // Create client communication record
    await supabase.from('client_communications').insert({
      client_id: loan.client_id,
      loan_id: loanId,
      communication_type: 'sms',
      subject: 'Payment Overdue Reminder',
      message: `Your loan ${loan.loan_number} payment is ${loan.days_overdue} days overdue. Please make payment immediately.`,
      direction: 'outbound',
      sent_at: new Date().toISOString(),
    });

    return { error: null };
  } catch (error) {
    return { error };
  }
}

/**
 * Create a client communication record
 */
export async function createClientCommunication(
  clientId: string,
  loanId: string | null,
  communicationType: 'email' | 'sms' | 'phone' | 'in_person' | 'letter',
  subject: string | null,
  message: string,
  direction: 'inbound' | 'outbound'
): Promise<{ data: any | null; error: any }> {
  try {
    const { user, error: userError } = await getCurrentUserNetworkAware();
    if (userError || !user) {
      return { data: null, error: { message: 'User not authenticated' } };
    }

    const { data, error } = await supabase
      .from('client_communications')
      .insert({
        client_id: clientId,
        loan_id: loanId,
        communication_type: communicationType,
        subject,
        message,
        direction,
        sent_at: direction === 'outbound' ? new Date().toISOString() : null,
        created_by_user_id: user.id,
      })
      .select()
      .single();

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch client communications
 */
export async function fetchClientCommunications(
  clientId: string,
  loanId?: string | null
): Promise<{ data: any[] | null; error: any }> {
  try {
    let query = supabase
      .from('client_communications')
      .select('*')
      .eq('client_id', clientId)
      .order('created_at', { ascending: false });

    if (loanId) {
      query = query.eq('loan_id', loanId);
    }

    const { data, error } = await query;

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}
