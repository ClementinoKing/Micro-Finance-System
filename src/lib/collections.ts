import { getCurrentUserNetworkAware, supabase } from './supabase';
import type { CollectionItem } from '@/data/mockCollectionsData';
import type { RepaymentSchedule } from './repaymentSchedules';
import type { Loan } from './loans';
import type { Client } from './clients';
import { getBusinessDate, getBusinessDateObject } from './businessDate';

interface CollectionCaseState {
  loan_id: string;
  collection_month: string;
  status: 'open' | 'resolved';
  reminders_sent_count: number;
  last_reminder_sent_at: string | null;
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

/**
 * Fetch collections data from repayment schedules
 * Queries overdue repayment schedules AND upcoming payments due in the specified month
 * Groups by loan and calculates collection metrics
 * @param monthYear - Optional string in format "YYYY-MM" to filter by specific month. Defaults to current month.
 */
export async function fetchCollections(monthYear?: string): Promise<{
  data: CollectionItem[] | null;
  error: any;
}> {
  try {
    const todayIso = await getBusinessDate();
    const today = await getBusinessDateObject();
    let targetDate = today;
    const collectionMonth = toCollectionMonthDate(monthYear, today);
    
    // Parse monthYear if provided (format: "YYYY-MM")
    if (monthYear) {
      const [year, month] = monthYear.split('-').map(Number);
      targetDate = new Date(year, month - 1, 1);
    }
    
    const todayStr = todayIso;
    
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
            *,
            loan:loans(
              *,
              client:clients(*),
              application:loan_applications(*)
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
            *,
            loan:loans(
              *,
              client:clients(*),
              application:loan_applications(*)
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
          *,
          loan:loans(
            *,
            client:clients(*),
            application:loan_applications(*)
          )
        `)
        .eq('status', 'pending')
        .gte('due_date', startDate)
        .lte('due_date', endOfMonthStr)
        .order('due_date', { ascending: true });
      
      schedulesUpcoming = data || [];
      errorUpcoming = error;
    }
    
    // Get paid (collected) schedules for the target month
    if (isPastMonth || isCurrentMonth) {
      // Show paid schedules that were due in the target month
      const { data, error } = await supabase
        .from('repayment_schedules')
        .select(`
          *,
          loan:loans(
            *,
            client:clients(*),
            application:loan_applications(*)
          )
        `)
        .eq('status', 'paid')
        .gte('due_date', startOfMonthStr)
        .lte('due_date', endOfMonthStr)
        .order('due_date', { ascending: true });
      
      schedulesPaid = data || [];
      errorPaid = error;
    }
    
    const scheduleError = errorOverdue || errorUpcoming || errorPaid;
    const schedules = [
      ...(schedulesOverdue || []), 
      ...(schedulesUpcoming || []), 
      ...(schedulesPaid || [])
    ];

    if (scheduleError) {
      return { data: null, error: scheduleError };
    }

    if (!schedules || schedules.length === 0) {
      return { data: [], error: null };
    }

    // Group schedules by loan_id
    const loanMap = new Map<string, {
      loan: Loan & { client: Client };
      schedules: (RepaymentSchedule & { loan: Loan & { client: Client } })[];
    }>();

    for (const schedule of schedules as any[]) {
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
      // Find oldest overdue schedule, next upcoming schedule, or paid schedule
      const todayDate = new Date(todayStr);
      
      const overdueSchedules = loanSchedules.filter(s => {
        const dueDate = new Date(s.due_date);
        return dueDate < todayDate && (s.status === 'overdue' || s.status === 'pending' || s.status === 'partial');
      });
      
      const upcomingSchedules = loanSchedules.filter(s => {
        const dueDate = new Date(s.due_date);
        return dueDate >= todayDate && s.status === 'pending';
      });
      
      const paidSchedules = loanSchedules.filter(s => s.status === 'paid');
      
      // Use oldest overdue schedule if exists, otherwise use next upcoming schedule, otherwise use paid schedule
      const oldestSchedule = overdueSchedules
        .sort((a, b) => new Date(a.due_date).getTime() - new Date(b.due_date).getTime())[0];
      
      const nextUpcomingSchedule = upcomingSchedules
        .sort((a, b) => new Date(a.due_date).getTime() - new Date(b.due_date).getTime())[0];
      
      // Get most recent paid schedule for the month
      const mostRecentPaidSchedule = paidSchedules
        .sort((a, b) => new Date(b.due_date).getTime() - new Date(a.due_date).getTime())[0];
      
      const primarySchedule = oldestSchedule || nextUpcomingSchedule || mostRecentPaidSchedule;
      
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

      // Calculate monthly payment amount
      // Try to get the first repayment schedule (payment_number = 1) total_amount
      const firstSchedule = loanSchedules
        .sort((a, b) => a.payment_number - b.payment_number)[0];
      
      let monthlyPayment = 0;
      if (firstSchedule) {
        monthlyPayment = firstSchedule.total_amount;
      } else if (loanSchedules.length > 0) {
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
        return { data: null, error: statesError };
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

    return { data: collections, error: null };
  } catch (error) {
    return { data: null, error };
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
