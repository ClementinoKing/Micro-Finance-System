import { supabase } from './supabase';

export interface LoanProduct {
  id: string;
  type: 'civil' | 'business' | 'contract' | 'private_employee' | 'group';
  name: string;
  code: string;
  interest_rate: number;
  processing_fee: number;
  interest_method: 'simple_compound' | 'true_compound' | 'reducing_balance';
  min_amount: number;
  max_amount: number;
  min_term: number;
  max_term: number;
  repayment_start_delay: number;
  penalty_rate: number;
  grace_period_days: number;
  status: 'active' | 'inactive';
  requires_employee_number: boolean;
  requires_psm_verification: boolean;
  requires_business_certificate: boolean;
  requires_mou: boolean;
  requires_collateral: boolean;
  collateral_threshold: number | null;
  requires_group: boolean;
  min_group_size: number | null;
  max_group_size: number | null;
  requires_deposit: boolean;
  deposit_percentage: number | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CreateLoanProductData {
  type: 'civil' | 'business' | 'contract' | 'private_employee' | 'group';
  name: string;
  code: string;
  interest_rate: number;
  processing_fee: number;
  interest_method: 'simple_compound' | 'true_compound' | 'reducing_balance';
  min_amount: number;
  max_amount: number;
  min_term: number;
  max_term: number;
  repayment_start_delay?: number;
  penalty_rate?: number;
  grace_period_days?: number;
  status?: 'active' | 'inactive';
  requires_employee_number?: boolean;
  requires_psm_verification?: boolean;
  requires_business_certificate?: boolean;
  requires_mou?: boolean;
  requires_collateral?: boolean;
  collateral_threshold?: number | null;
  requires_group?: boolean;
  min_group_size?: number | null;
  max_group_size?: number | null;
  requires_deposit?: boolean;
  deposit_percentage?: number | null;
}

export interface UpdateLoanProductData {
  type?: 'civil' | 'business' | 'contract' | 'private_employee' | 'group';
  name?: string;
  code?: string;
  interest_rate?: number;
  processing_fee?: number;
  interest_method?: 'simple_compound' | 'true_compound' | 'reducing_balance';
  min_amount?: number;
  max_amount?: number;
  min_term?: number;
  max_term?: number;
  repayment_start_delay?: number;
  penalty_rate?: number;
  grace_period_days?: number;
  status?: 'active' | 'inactive';
  requires_employee_number?: boolean;
  requires_psm_verification?: boolean;
  requires_business_certificate?: boolean;
  requires_mou?: boolean;
  requires_collateral?: boolean;
  collateral_threshold?: number | null;
  requires_group?: boolean;
  min_group_size?: number | null;
  max_group_size?: number | null;
  requires_deposit?: boolean;
  deposit_percentage?: number | null;
}

/**
 * Fetch all loan products (excluding soft-deleted)
 * Optionally filter by status
 */
export async function fetchLoanProducts(
  options?: { status?: 'active' | 'inactive' | 'all' }
): Promise<{ data: LoanProduct[] | null; error: any }> {
  try {
    let query = supabase
      .from('loan_products')
      .select('*')
      .is('deleted_at', null)
      .order('name', { ascending: true });

    if (options?.status && options.status !== 'all') {
      query = query.eq('status', options.status);
    }

    const { data, error } = await query;

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch a single loan product by ID
 */
export async function fetchLoanProduct(
  id: string
): Promise<{ data: LoanProduct | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('loan_products')
      .select('*')
      .eq('id', id)
      .is('deleted_at', null)
      .single();

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Create a new loan product
 * Uses regular supabase client - RLS policies handle permissions
 */
export async function createLoanProduct(
  productData: CreateLoanProductData
): Promise<{ data: LoanProduct | null; error: any }> {
  try {
    // Validate required fields
    if (!productData.max_amount || productData.max_amount <= 0) {
      return {
        data: null,
        error: { message: 'Max amount is required and must be greater than 0' },
      };
    }

    if (!productData.min_amount || productData.min_amount <= 0) {
      return {
        data: null,
        error: { message: 'Min amount is required and must be greater than 0' },
      };
    }

    if (productData.max_amount < productData.min_amount) {
      return {
        data: null,
        error: { message: 'Max amount must be greater than or equal to min amount' },
      };
    }

    if (!productData.max_term || productData.max_term <= 0) {
      return {
        data: null,
        error: { message: 'Max term is required and must be greater than 0' },
      };
    }

    if (!productData.min_term || productData.min_term <= 0) {
      return {
        data: null,
        error: { message: 'Min term is required and must be greater than 0' },
      };
    }

    if (productData.max_term < productData.min_term) {
      return {
        data: null,
        error: { message: 'Max term must be greater than or equal to min term' },
      };
    }

    const { data, error } = await supabase
      .from('loan_products')
      .insert({
        ...productData,
        repayment_start_delay: productData.repayment_start_delay ?? 1,
        penalty_rate: productData.penalty_rate ?? 5,
        grace_period_days: productData.grace_period_days ?? 5,
        status: productData.status || 'active',
        requires_employee_number: productData.requires_employee_number ?? false,
        requires_psm_verification: productData.requires_psm_verification ?? false,
        requires_business_certificate: productData.requires_business_certificate ?? false,
        requires_mou: productData.requires_mou ?? false,
        requires_collateral: productData.requires_collateral ?? false,
        requires_group: productData.requires_group ?? false,
        requires_deposit: productData.requires_deposit ?? false,
      })
      .select()
      .single();

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Update a loan product
 * Uses regular supabase client - RLS policies handle permissions
 */
export async function updateLoanProduct(
  id: string,
  productData: UpdateLoanProductData
): Promise<{ data: LoanProduct | null; error: any }> {
  try {
    // Filter out undefined values
    const updateData: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

    Object.keys(productData).forEach((key) => {
      const value = (productData as any)[key];
      if (value !== undefined) {
        updateData[key] = value;
      }
    });

    const { data, error } = await supabase
      .from('loan_products')
      .update(updateData)
      .eq('id', id)
      .is('deleted_at', null)
      .select()
      .single();

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Soft delete a loan product (set deleted_at)
 * Uses regular supabase client - RLS policies handle permissions
 */
export async function deleteLoanProduct(id: string): Promise<{ error: any }> {
  try {
    const { error } = await supabase
      .from('loan_products')
      .update({
        deleted_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .is('deleted_at', null);

    return { error };
  } catch (error) {
    return { error };
  }
}
