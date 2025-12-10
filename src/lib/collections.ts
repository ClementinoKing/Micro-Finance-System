import { supabase } from './supabase';
import type { CollectionItem } from '@/data/mockCollectionsData';
import type { RepaymentSchedule } from './repaymentSchedules';
import type { Loan } from './loans';
import type { Client } from './clients';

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
 * Queries overdue repayment schedules, groups by loan, and calculates collection metrics
 */
export async function fetchCollections(): Promise<{
  data: CollectionItem[] | null;
  error: any;
}> {
  try {
    const today = new Date().toISOString().split('T')[0];

    // Query overdue repayment schedules with loan and client info
    // Get schedules that are overdue, partial, or pending with due_date < today
    const { data: schedules, error: scheduleError } = await supabase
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
      .lt('due_date', today)
      .order('due_date', { ascending: true });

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
      // Find oldest overdue schedule
      const oldestSchedule = loanSchedules
        .filter(s => {
          const dueDate = new Date(s.due_date);
          const todayDate = new Date(today);
          return dueDate < todayDate && (s.status === 'overdue' || s.status === 'pending' || s.status === 'partial');
        })
        .sort((a, b) => new Date(a.due_date).getTime() - new Date(b.due_date).getTime())[0];

      if (!oldestSchedule) {
        continue; // Skip if no overdue schedules
      }

      // Calculate days overdue from oldest overdue payment
      const daysOverdue = Math.floor(
        (new Date(today).getTime() - new Date(oldestSchedule.due_date).getTime()) /
        (1000 * 60 * 60 * 24)
      );

      // Calculate outstanding amount from unpaid schedules
      const outstandingAmount = loanSchedules
        .filter(s => s.status !== 'paid')
        .reduce((sum, s) => {
          if (s.status === 'partial') {
            return sum + (s.total_amount - (s.paid_amount || 0));
          }
          return sum + s.total_amount;
        }, 0);

      // Get next payment date (first pending schedule)
      const nextSchedule = loanSchedules
        .filter(s => s.status === 'pending')
        .sort((a, b) => new Date(a.due_date).getTime() - new Date(b.due_date).getTime())[0];

      const client = loan.client;
      // Use group name for group loans, otherwise use client name
      const clientName = (loan as any).application?.group_name 
        ? (loan as any).application.group_name 
        : `${client.first_name} ${client.last_name}`.trim();

      const collectionItem: CollectionItem = {
        id: `collection-${loanId}`,
        loan_id: loanId,
        loan_number: loan.loan_number,
        client_id: loan.client_id,
        client_name: clientName,
        client_email: client.email,
        principal_amount: loan.principal_amount,
        outstanding_amount: outstandingAmount,
        days_overdue: daysOverdue,
        last_payment_date: loan.last_payment_date,
        next_payment_date: nextSchedule?.due_date || null,
        status: calculateStatus(daysOverdue),
        collection_priority: calculatePriority(daysOverdue, outstandingAmount),
        assigned_to: null, // Can be added later if assignment tracking is needed
        notes: null, // Can be added later if notes tracking is needed
        created_at: oldestSchedule.created_at,
        updated_at: new Date().toISOString(),
      };

      collections.push(collectionItem);
    }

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
    const { data: { user }, error: userError } = await supabase.auth.getUser();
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

