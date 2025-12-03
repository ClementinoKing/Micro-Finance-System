import { supabase } from './supabase';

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

