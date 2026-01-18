import { supabase } from './supabase';

export interface PaymentReconciliation {
  id: string;
  provider_event_id: string;
  payment_provider_event_id: string | null;
  matched_financial_journal_id: string | null;
  matched_repayment_id: string | null;
  match_score: number | null;
  status: 'unmatched' | 'auto_matched' | 'manual_review' | 'matched' | 'reconciled';
  matched_at: string | null;
  created_at: string;
  // Related data (joined)
  financial_journal?: {
    id: string;
    transaction_type: string;
    amount: number;
    description: string;
    transaction_date: string;
  } | null;
  repayment?: {
    id: string;
    repayment_number: string;
    amount: number;
    payment_date: string;
    loan_id: string;
  } | null;
}

/**
 * Fetch all payment reconciliation records
 */
export async function fetchPaymentReconciliations(): Promise<{
  data: PaymentReconciliation[] | null;
  error: any;
}> {
  try {
    // First, fetch all payment reconciliation records
    const { data: reconciliations, error: reconciliationError } = await supabase
      .from('payment_reconciliation')
      .select('*')
      .order('created_at', { ascending: false });

    if (reconciliationError) {
      return { data: null, error: reconciliationError };
    }

    if (!reconciliations || reconciliations.length === 0) {
      return { data: [], error: null };
    }

    // Fetch related financial journal entries
    const financialJournalIds = reconciliations
      .map(r => r.matched_financial_journal_id)
      .filter((id): id is string => id !== null);
    
    let financialJournals: Record<string, any> = {};
    if (financialJournalIds.length > 0) {
      const { data: journals, error: journalError } = await supabase
        .from('financial_journal')
        .select('id, transaction_type, amount, description, transaction_date')
        .in('id', financialJournalIds);
      
      if (!journalError && journals) {
        journals.forEach(journal => {
          financialJournals[journal.id] = journal;
        });
      }
    }

    // Fetch related repayments
    const repaymentIds = reconciliations
      .map(r => r.matched_repayment_id)
      .filter((id): id is string => id !== null);
    
    let repayments: Record<string, any> = {};
    if (repaymentIds.length > 0) {
      const { data: repaymentData, error: repaymentError } = await supabase
        .from('repayments')
        .select('id, repayment_number, amount, payment_date, loan_id')
        .in('id', repaymentIds);
      
      if (!repaymentError && repaymentData) {
        repaymentData.forEach(repayment => {
          repayments[repayment.id] = repayment;
        });
      }
    }

    // Combine the data
    const enrichedData: PaymentReconciliation[] = reconciliations.map(rec => ({
      ...rec,
      financial_journal: rec.matched_financial_journal_id 
        ? financialJournals[rec.matched_financial_journal_id] || null
        : null,
      repayment: rec.matched_repayment_id
        ? repayments[rec.matched_repayment_id] || null
        : null,
    }));

    return { data: enrichedData, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch payment reconciliation records filtered by status
 */
export async function fetchPaymentReconciliationsByStatus(
  status: PaymentReconciliation['status']
): Promise<{
  data: PaymentReconciliation[] | null;
  error: any;
}> {
  try {
    // First, fetch payment reconciliation records filtered by status
    const { data: reconciliations, error: reconciliationError } = await supabase
      .from('payment_reconciliation')
      .select('*')
      .eq('status', status)
      .order('created_at', { ascending: false });

    if (reconciliationError) {
      return { data: null, error: reconciliationError };
    }

    if (!reconciliations || reconciliations.length === 0) {
      return { data: [], error: null };
    }

    // Fetch related financial journal entries
    const financialJournalIds = reconciliations
      .map(r => r.matched_financial_journal_id)
      .filter((id): id is string => id !== null);
    
    let financialJournals: Record<string, any> = {};
    if (financialJournalIds.length > 0) {
      const { data: journals, error: journalError } = await supabase
        .from('financial_journal')
        .select('id, transaction_type, amount, description, transaction_date')
        .in('id', financialJournalIds);
      
      if (!journalError && journals) {
        journals.forEach(journal => {
          financialJournals[journal.id] = journal;
        });
      }
    }

    // Fetch related repayments
    const repaymentIds = reconciliations
      .map(r => r.matched_repayment_id)
      .filter((id): id is string => id !== null);
    
    let repayments: Record<string, any> = {};
    if (repaymentIds.length > 0) {
      const { data: repaymentData, error: repaymentError } = await supabase
        .from('repayments')
        .select('id, repayment_number, amount, payment_date, loan_id')
        .in('id', repaymentIds);
      
      if (!repaymentError && repaymentData) {
        repaymentData.forEach(repayment => {
          repayments[repayment.id] = repayment;
        });
      }
    }

    // Combine the data
    const enrichedData: PaymentReconciliation[] = reconciliations.map(rec => ({
      ...rec,
      financial_journal: rec.matched_financial_journal_id 
        ? financialJournals[rec.matched_financial_journal_id] || null
        : null,
      repayment: rec.matched_repayment_id
        ? repayments[rec.matched_repayment_id] || null
        : null,
    }));

    return { data: enrichedData, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Update payment reconciliation status
 */
export async function updatePaymentReconciliationStatus(
  id: string,
  status: PaymentReconciliation['status']
): Promise<{
  data: PaymentReconciliation | null;
  error: any;
}> {
  try {
    const updateData: any = {
      status,
    };

    if (status === 'matched' || status === 'reconciled') {
      updateData.matched_at = new Date().toISOString();
    }

    const { data, error } = await supabase
      .from('payment_reconciliation')
      .update(updateData)
      .eq('id', id)
      .select('*')
      .single();

    if (error) {
      return { data: null, error };
    }

    // Fetch related data
    let financialJournal = null;
    if (data.matched_financial_journal_id) {
      const { data: journal } = await supabase
        .from('financial_journal')
        .select('id, transaction_type, amount, description, transaction_date')
        .eq('id', data.matched_financial_journal_id)
        .single();
      financialJournal = journal;
    }

    let repayment = null;
    if (data.matched_repayment_id) {
      const { data: repaymentData } = await supabase
        .from('repayments')
        .select('id, repayment_number, amount, payment_date, loan_id')
        .eq('id', data.matched_repayment_id)
        .single();
      repayment = repaymentData;
    }

    return { 
      data: {
        ...data,
        financial_journal: financialJournal,
        repayment: repayment,
      } as PaymentReconciliation, 
      error: null 
    };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Manually match a payment reconciliation record
 */
export async function manuallyMatchPaymentReconciliation(
  id: string,
  matchedFinancialJournalId: string | null,
  matchedRepaymentId: string | null
): Promise<{
  data: PaymentReconciliation | null;
  error: any;
}> {
  try {
    const { data, error } = await supabase
      .from('payment_reconciliation')
      .update({
        matched_financial_journal_id: matchedFinancialJournalId,
        matched_repayment_id: matchedRepaymentId,
        status: 'matched',
        matched_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select('*')
      .single();

    if (error) {
      return { data: null, error };
    }

    // Fetch related data
    let financialJournal = null;
    if (matchedFinancialJournalId) {
      const { data: journal } = await supabase
        .from('financial_journal')
        .select('id, transaction_type, amount, description, transaction_date')
        .eq('id', matchedFinancialJournalId)
        .single();
      financialJournal = journal;
    }

    let repayment = null;
    if (matchedRepaymentId) {
      const { data: repaymentData } = await supabase
        .from('repayments')
        .select('id, repayment_number, amount, payment_date, loan_id')
        .eq('id', matchedRepaymentId)
        .single();
      repayment = repaymentData;
    }

    return { 
      data: {
        ...data,
        financial_journal: financialJournal,
        repayment: repayment,
      } as PaymentReconciliation, 
      error: null 
    };
  } catch (error) {
    return { data: null, error };
  }
}
