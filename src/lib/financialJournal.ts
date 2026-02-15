import { getCurrentUserNetworkAware, supabase } from './supabase';

export interface FinancialJournal {
  id: string;
  journal_number: string;
  journal_type: 'disbursement' | 'repayment' | 'fee' | 'penalty' | 'reversal' | 
                'commission' | 'settlement' | 'other';
  related_entity_type: 'loan' | 'repayment' | 'application' | 'client' | 'commission' | null;
  related_entity_id: string | null;
  amount: number;
  currency: string;
  debit_account: string;
  credit_account: string;
  posted: boolean;
  posted_at: string | null;
  created_by_user_id: string | null;
  created_at: string;
  metadata: Record<string, any> | null;
}

export interface FinancialJournalEntry {
  id: string;
  journal_id: string;
  entry_type: 'debit' | 'credit';
  account: string;
  amount: number;
  created_at: string;
}

/**
 * Generate journal number (format: JRN-YYYY-NNNN)
 */
async function generateJournalNumber(): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `JRN-${year}-`;
  
  const { data, error } = await supabase
    .from('financial_journal')
    .select('journal_number')
    .like('journal_number', `${prefix}%`)
    .order('journal_number', { ascending: false })
    .limit(1);

  if (error || !data || data.length === 0) {
    return `${prefix}0001`;
  }

  const lastNumber = data[0].journal_number;
  const lastSequence = parseInt(lastNumber.split('-')[2] || '0', 10);
  const nextSequence = (lastSequence + 1).toString().padStart(4, '0');

  return `${prefix}${nextSequence}`;
}

/**
 * Create journal entry for loan disbursement
 * Step 3 of lifecycle: Creates financial_journal entry for disbursement
 * Debit: Loan Receivable (asset increases - we're owed money)
 * Credit: Cash (asset decreases - we're paying out money)
 */
export async function createDisbursementJournal(
  loanId: string,
  amount: number,
  status: 'draft' | 'posted' = 'draft'
): Promise<{ data: FinancialJournal | null; error: any }> {
  try {
    const { user, error: userError } = await getCurrentUserNetworkAware();
    if (userError || !user) {
      return { data: null, error: { message: 'User not authenticated' } };
    }

    const journal_number = await generateJournalNumber();

    // Create journal
    const { data: journal, error: journalError } = await supabase
      .from('financial_journal')
      .insert({
        journal_number,
        journal_type: 'disbursement',
        related_entity_type: 'loan',
        related_entity_id: loanId,
        amount: Math.round(amount * 100) / 100, // Ensure 2 decimal places
        currency: 'MWK',
        debit_account: 'loan_receivable',
        credit_account: 'cash',
        posted: status === 'posted',
        posted_at: status === 'posted' ? new Date().toISOString() : null,
        created_by_user_id: user.id,
      })
      .select()
      .single();

    if (journalError || !journal) {
      return { data: null, error: journalError };
    }

    // Create journal entries
    // Debit: Loan Receivable (asset increases - money owed to us)
    // Credit: Cash (asset decreases - money paid out)
    const entries = [
      {
        journal_id: journal.id,
        entry_type: 'debit' as const,
        account: 'loan_receivable',
        amount: Math.round(amount * 100) / 100,
      },
      {
        journal_id: journal.id,
        entry_type: 'credit' as const,
        account: 'cash',
        amount: Math.round(amount * 100) / 100,
      },
    ];

    const { error: entriesError } = await supabase
      .from('financial_journal_entries')
      .insert(entries);

    if (entriesError) {
      // Rollback journal creation
      await supabase.from('financial_journal').delete().eq('id', journal.id);
      return { data: null, error: entriesError };
    }

    return { data: journal, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Create journal entry for repayment
 * Step 5 of lifecycle: Creates financial_journal with corresponding entries
 * Credit: Cash, Debit: Loan Receivable (principal), Debit: Interest Income (interest)
 */
export async function createRepaymentJournal(
  repaymentId: string,
  _loanId: string,
  principalAmount: number,
  interestAmount: number,
  penaltyAmount: number = 0
): Promise<{ data: FinancialJournal | null; error: any }> {
  try {
    const { user, error: userError } = await getCurrentUserNetworkAware();
    if (userError || !user) {
      return { data: null, error: { message: 'User not authenticated' } };
    }

    const journal_number = await generateJournalNumber();
    const totalAmount = principalAmount + interestAmount + penaltyAmount;

    // Create journal
    // For repayment: Cash increases (debit), Loan Receivable decreases (credit), Interest Income increases (credit)
    const { data: journal, error: journalError } = await supabase
      .from('financial_journal')
      .insert({
        journal_number,
        journal_type: 'repayment',
        related_entity_type: 'repayment',
        related_entity_id: repaymentId,
        amount: Math.round(totalAmount * 100) / 100, // Ensure 2 decimal places
        currency: 'MWK',
        debit_account: 'cash',
        credit_account: 'loan_receivable',
        posted: true, // Repayments are posted immediately
        posted_at: new Date().toISOString(),
        created_by_user_id: user.id,
      })
      .select()
      .single();

    if (journalError || !journal) {
      return { data: null, error: journalError };
    }

    // Create journal entries
    // Debit: Cash (asset increases - money received)
    // Credit: Loan Receivable (asset decreases - principal paid)
    // Credit: Interest Income (revenue increases - interest earned)
    // Credit: Penalty Income (revenue increases - penalties collected)
    const entries = [
      {
        journal_id: journal.id,
        entry_type: 'debit' as const,
        account: 'cash',
        amount: Math.round(totalAmount * 100) / 100,
      },
      {
        journal_id: journal.id,
        entry_type: 'credit' as const,
        account: 'loan_receivable',
        amount: Math.round(principalAmount * 100) / 100,
      },
      {
        journal_id: journal.id,
        entry_type: 'credit' as const,
        account: 'interest_income',
        amount: Math.round(interestAmount * 100) / 100,
      },
    ];

    if (penaltyAmount > 0) {
      entries.push({
        journal_id: journal.id,
        entry_type: 'credit' as const,
        account: 'penalty_income',
        amount: Math.round(penaltyAmount * 100) / 100,
      });
    }

    const { error: entriesError } = await supabase
      .from('financial_journal_entries')
      .insert(entries);

    if (entriesError) {
      await supabase.from('financial_journal').delete().eq('id', journal.id);
      return { data: null, error: entriesError };
    }

    return { data: journal, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Post a journal entry (change from draft to posted)
 * Step 4 of lifecycle: financial_journal is posted when disbursed
 */
export async function postJournal(
  journalId: string
): Promise<{ error: any }> {
  try {
    const { user, error: userError } = await getCurrentUserNetworkAware();
    if (userError || !user) {
      return { error: { message: 'User not authenticated' } };
    }

    const { error } = await supabase
      .from('financial_journal')
      .update({
        posted: true,
        posted_at: new Date().toISOString(),
      })
      .eq('id', journalId)
      .eq('posted', false);

    return { error };
  } catch (error) {
    return { error };
  }
}

/**
 * Fetch journals for an entity
 */
export async function fetchJournals(
  relatedEntityType: 'loan' | 'repayment' | 'application' | 'client' | 'commission',
  relatedEntityId: string
): Promise<{ data: FinancialJournal[] | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('financial_journal')
      .select('*')
      .eq('related_entity_type', relatedEntityType)
      .eq('related_entity_id', relatedEntityId)
      .order('created_at', { ascending: false });

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch journal entries for a journal
 */
export async function fetchJournalEntries(
  journalId: string
): Promise<{ data: FinancialJournalEntry[] | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('financial_journal_entries')
      .select('*')
      .eq('journal_id', journalId)
      .order('created_at', { ascending: true });

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch all financial journal entries
 * Returns all journals ordered by creation date (newest first)
 */
export async function fetchAllJournals(): Promise<{ data: FinancialJournal[] | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('financial_journal')
      .select('*')
      .order('created_at', { ascending: false });

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}
