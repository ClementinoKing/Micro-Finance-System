import { getCurrentUserNetworkAware, supabase } from './supabase';
import type { User } from './users';

export interface LoanNotice {
  id: string;
  loan_id: string;
  notice_type: 'initial' | 'final_7day';
  notice_date: string;
  delivery_status: 'pending' | 'delivered' | 'failed';
  delivery_date: string | null;
  delivery_method: string | null;
  notes: string | null;
  created_by_user_id: string | null;
  created_at: string;
  updated_at: string;
  // Joined data
  created_by_user?: User;
}

export interface LoanNoticeWithRelations extends LoanNotice {
  created_by_user: User;
}

export interface CreateNoticeData {
  loan_id: string;
  notice_type: 'initial' | 'final_7day';
  notice_date: string;
  delivery_status?: 'pending' | 'delivered' | 'failed';
  delivery_date?: string | null;
  delivery_method?: string | null;
  notes?: string | null;
}

export interface UpdateNoticeDeliveryData {
  delivery_status: 'pending' | 'delivered' | 'failed';
  delivery_date?: string | null;
  delivery_method?: string | null;
}

/**
 * Fetch all notices for a loan
 */
export async function fetchLoanNotices(
  loanId: string
): Promise<{ data: LoanNoticeWithRelations[] | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('loan_notices')
      .select(`
        *,
        created_by_user:users!loan_notices_created_by_user_id_fkey(*)
      `)
      .eq('loan_id', loanId)
      .order('notice_date', { ascending: false });

    if (error) {
      return { data: null, error };
    }

    const typedData = (data || []).map((item: any) => ({
      ...item,
      created_by_user: item.created_by_user as User,
    })) as LoanNoticeWithRelations[];

    return { data: typedData, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch a single notice by ID
 */
export async function fetchNotice(
  id: string
): Promise<{ data: LoanNoticeWithRelations | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('loan_notices')
      .select(`
        *,
        created_by_user:users!loan_notices_created_by_user_id_fkey(*)
      `)
      .eq('id', id)
      .single();

    if (error) {
      return { data: null, error };
    }

    const typedData = {
      ...data,
      created_by_user: data.created_by_user as User,
    } as LoanNoticeWithRelations;

    return { data: typedData, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Create a notice record
 */
export async function createNotice(
  data: CreateNoticeData
): Promise<{ data: LoanNotice | null; error: any }> {
  try {
    const { user, error: userError } = await getCurrentUserNetworkAware();

    if (userError || !user) {
      return {
        data: null,
        error: { message: 'User not authenticated' },
      };
    }

    const { data: notice, error } = await supabase
      .from('loan_notices')
      .insert({
        ...data,
        delivery_status: data.delivery_status || 'pending',
        created_by_user_id: user.id,
      })
      .select()
      .single();

    if (error) {
      return { data: null, error };
    }

    return { data: notice, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Update notice delivery status
 */
export async function updateNoticeDelivery(
  id: string,
  data: UpdateNoticeDeliveryData
): Promise<{ data: LoanNotice | null; error: any }> {
  try {
    const { user, error: userError } = await getCurrentUserNetworkAware();

    if (userError || !user) {
      return {
        data: null,
        error: { message: 'User not authenticated' },
      };
    }

    const { data: notice, error } = await supabase
      .from('loan_notices')
      .update({
        ...data,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select()
      .single();

    if (error) {
      return { data: null, error };
    }

    return { data: notice, error: null };
  } catch (error) {
    return { data: null, error };
  }
}
