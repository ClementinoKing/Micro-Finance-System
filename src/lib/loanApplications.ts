import { supabase } from './supabase';
import type { Client } from './clients';
import type { LoanProduct } from './loanProducts';

export interface LoanApplication {
  id: string;
  application_number: string;
  client_id: string;
  product_id: string;
  amount: number;
  term: number;
  interest_rate: number;
  processing_fee: number;
  monthly_payment: number;
  total_interest: number;
  total_amount: number;
  employee_number: string | null;
  national_id: string | null;
  psm_verified: boolean | null;
  payroll_deduction: boolean | null;
  employer_id: string | null;
  disbursement_destination: string | null;
  collateral_type: string | null;
  collateral_value: number | null;
  group_deposit: number | null;
  group_name: string | null;
  status: 'draft' | 'submitted' | 'under_review' | 'approved' | 'rejected' | 'cancelled';
  submitted_at: string | null;
  reviewed_at: string | null;
  approved_at: string | null;
  rejected_at: string | null;
  rejection_reason: string | null;
  submitted_by_user_id: string | null;
  created_by_user_id: string | null;
  reviewed_by_user_id: string | null;
  approved_by_user_id: string | null;
  rejected_by_user_id: string | null;
  notes: string | null;
  internal_notes: string | null;
  reviewed: boolean | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  cheque_number: string | null;
  administration_fee: number | null;
  crb_fee: number | null;
  psm_fee: number | null;
  disbursement_date: string | null;
  disbursement_method: 'cheque' | 'bank_transfer' | 'mobile_money' | 'cash' | null;
  financial_statements_frequency: number | null;
  received_by_user_id: string | null;
  issued_by_user_id: string | null;
  collateral_location: string | null;
  collateral_registration_number: string | null;
  agreeable_surety_value: number | null;
  repayment_start_date: string | null;
  repayment_end_date: string | null;
  // Joined data
  client?: Client;
  product?: LoanProduct;
}

export interface LoanApplicationWithRelations extends LoanApplication {
  client: Client;
  product: LoanProduct;
}

export interface CreateLoanApplicationData {
  client_id: string;
  product_id: string;
  amount: number;
  term: number;
  interest_rate: number;
  processing_fee: number;
  monthly_payment: number;
  total_interest: number;
  total_amount: number;
  employee_number?: string | null;
  national_id?: string | null;
  psm_verified?: boolean | null;
  payroll_deduction?: boolean | null;
  employer_id?: string | null;
  disbursement_destination?: string | null;
  collateral_type?: string | null;
  collateral_value?: number | null;
  group_deposit?: number | null;
  group_name?: string | null;
  status?: 'draft' | 'submitted' | 'under_review' | 'approved' | 'rejected' | 'cancelled';
  notes?: string | null;
  internal_notes?: string | null;
  cheque_number?: string | null;
  administration_fee?: number | null;
  crb_fee?: number | null;
  psm_fee?: number | null;
  disbursement_date?: string | null;
  disbursement_method?: 'cheque' | 'bank_transfer' | 'mobile_money' | 'cash' | null;
  financial_statements_frequency?: number | null;
  received_by_user_id?: string | null;
  issued_by_user_id?: string | null;
  collateral_location?: string | null;
  collateral_registration_number?: string | null;
  agreeable_surety_value?: number | null;
  repayment_start_date?: string | null;
  repayment_end_date?: string | null;
}

export interface UpdateLoanApplicationData {
  client_id?: string;
  product_id?: string;
  amount?: number;
  term?: number;
  interest_rate?: number;
  processing_fee?: number;
  monthly_payment?: number;
  total_interest?: number;
  total_amount?: number;
  employee_number?: string | null;
  national_id?: string | null;
  psm_verified?: boolean | null;
  payroll_deduction?: boolean | null;
  employer_id?: string | null;
  disbursement_destination?: string | null;
  collateral_type?: string | null;
  collateral_value?: number | null;
  group_deposit?: number | null;
  group_name?: string | null;
  status?: 'draft' | 'submitted' | 'under_review' | 'approved' | 'rejected' | 'cancelled';
  notes?: string | null;
  internal_notes?: string | null;
  rejection_reason?: string | null;
  reviewed?: boolean | null;
  cheque_number?: string | null;
  administration_fee?: number | null;
  crb_fee?: number | null;
  psm_fee?: number | null;
  disbursement_date?: string | null;
  disbursement_method?: 'cheque' | 'bank_transfer' | 'mobile_money' | 'cash' | null;
  financial_statements_frequency?: number | null;
  received_by_user_id?: string | null;
  issued_by_user_id?: string | null;
  collateral_location?: string | null;
  collateral_registration_number?: string | null;
  agreeable_surety_value?: number | null;
  repayment_start_date?: string | null;
  repayment_end_date?: string | null;
}

export interface GroupMember {
  id: string;
  application_id: string;
  name: string;
  national_id: string;
  amount: number;
  created_at: string;
}

export interface LoanApplicationStatusHistory {
  id: string;
  application_id: string;
  status: 'draft' | 'submitted' | 'under_review' | 'approved' | 'rejected' | 'cancelled';
  changed_by_user_id: string | null;
  notes: string | null;
  created_at: string;
}

/**
 * Generate a unique application number (format: APP-YYYY-NNNN)
 */
async function generateApplicationNumber(): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `APP-${year}-`;
  
  // Get the latest application number for this year
  const { data, error } = await supabase
    .from('loan_applications')
    .select('application_number')
    .like('application_number', `${prefix}%`)
    .order('application_number', { ascending: false })
    .limit(1);

  if (error || !data || data.length === 0) {
    return `${prefix}0001`;
  }

  const lastNumber = data[0].application_number;
  const lastSequence = parseInt(lastNumber.split('-')[2] || '0', 10);
  const nextSequence = (lastSequence + 1).toString().padStart(4, '0');

  return `${prefix}${nextSequence}`;
}

/**
 * Fetch all loan applications with client and product data (excluding soft-deleted)
 */
export async function fetchLoanApplications(): Promise<{
  data: LoanApplicationWithRelations[] | null;
  error: any;
}> {
  try {
    const { data, error } = await supabase
      .from('loan_applications')
      .select(`
        *,
        client:clients(*),
        product:loan_products(*)
      `)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (error) {
      return { data: null, error };
    }

    // Type the data properly
    const typedData = (data || []).map((item: any) => ({
      ...item,
      client: item.client as Client,
      product: item.product as LoanProduct,
    })) as LoanApplicationWithRelations[];

    return { data: typedData, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch a single loan application by ID with all relations
 */
export async function fetchLoanApplication(
  id: string
): Promise<{ data: LoanApplicationWithRelations | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('loan_applications')
      .select(`
        *,
        client:clients(*),
        product:loan_products(*)
      `)
      .eq('id', id)
      .is('deleted_at', null)
      .single();

    if (error) {
      return { data: null, error };
    }

    const typedData = {
      ...data,
      client: data.client as Client,
      product: data.product as LoanProduct,
    } as LoanApplicationWithRelations;

    return { data: typedData, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch loan applications assigned to the current user for review
 */
export async function fetchMyReviewApplications(): Promise<{
  data: LoanApplicationWithRelations[] | null;
  error: any;
}> {
  try {
    // Get the current authenticated user
    const { data: { user }, error: userError } = await supabase.auth.getUser();

    if (userError || !user) {
      return {
        data: null,
        error: { message: 'User not authenticated' },
      };
    }

    const { data, error } = await supabase
      .from('loan_applications')
      .select(`
        *,
        client:clients(*),
        product:loan_products(*)
      `)
      .eq('reviewed_by_user_id', user.id)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (error) {
      return { data: null, error };
    }

    // Type the data properly
    const typedData = (data || []).map((item: any) => ({
      ...item,
      client: item.client as Client,
      product: item.product as LoanProduct,
    })) as LoanApplicationWithRelations[];

    return { data: typedData, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch count of unreviewed applications assigned to the current user
 */
export async function fetchUnreviewedApplicationsCount(): Promise<{
  data: number | null;
  error: any;
}> {
  try {
    // Get the current authenticated user
    const { data: { user }, error: userError } = await supabase.auth.getUser();

    if (userError || !user) {
      return {
        data: null,
        error: { message: 'User not authenticated' },
      };
    }

    const { count, error } = await supabase
      .from('loan_applications')
      .select('*', { count: 'exact', head: true })
      .eq('reviewed_by_user_id', user.id)
      .eq('status', 'under_review')
      .or('reviewed.is.null,reviewed.eq.false')
      .is('deleted_at', null);

    if (error) {
      return { data: null, error };
    }

    return { data: count || 0, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Create a new loan application
 * Auto-generates application_number and sets status to draft
 * Optionally creates group members if provided
 */
export async function createLoanApplication(
  applicationData: CreateLoanApplicationData,
  groupMembers?: Array<{ name: string; national_id: string; amount: number }>
): Promise<{ data: LoanApplication | null; error: any }> {
  try {
    // Get the current authenticated user
    const { data: { user }, error: userError } = await supabase.auth.getUser();

    if (userError || !user) {
      return {
        data: null,
        error: { message: 'User not authenticated' },
      };
    }

    // Generate application number
    const application_number = await generateApplicationNumber();

    const { data, error } = await supabase
      .from('loan_applications')
      .insert({
        ...applicationData,
        application_number,
        status: applicationData.status || 'draft',
        // Set created_by_user_id to track who created the application
        // submitted_by_user_id will remain null until the application is submitted
        created_by_user_id: user.id,
      })
      .select()
      .single();

    if (error) {
      return { data: null, error };
    }

    // Create group members if provided
    if (data && groupMembers && groupMembers.length > 0) {
      const { error: membersError } = await createGroupMembers(data.id, groupMembers);
      if (membersError) {
        // Rollback application creation if group members fail
        await supabase.from('loan_applications').delete().eq('id', data.id);
        return { data: null, error: membersError };
      }
    }

    // Create initial status history entry
    if (data) {
      await createStatusHistory(data.id, 'draft', user.id, 'Application created');
    }

    return { data, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Update a loan application
 */
export async function updateLoanApplication(
  id: string,
  applicationData: UpdateLoanApplicationData
): Promise<{ data: LoanApplication | null; error: any }> {
  try {
    // Filter out undefined values
    const updateData: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

    Object.keys(applicationData).forEach((key) => {
      const value = (applicationData as any)[key];
      if (value !== undefined) {
        updateData[key] = value;
      }
    });

    const { data, error } = await supabase
      .from('loan_applications')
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
 * Soft delete a loan application
 */
export async function deleteLoanApplication(id: string): Promise<{ error: any }> {
  try {
    const { error } = await supabase
      .from('loan_applications')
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

/**
 * Create a status history entry
 */
export async function createStatusHistory(
  application_id: string,
  status: 'draft' | 'submitted' | 'under_review' | 'approved' | 'rejected' | 'cancelled',
  changed_by_user_id: string | null,
  notes?: string | null
): Promise<{ data: LoanApplicationStatusHistory | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('loan_application_status_history')
      .insert({
        application_id,
        status,
        changed_by_user_id,
        notes: notes || null,
      })
      .select()
      .single();

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Submit an application (draft -> submitted)
 * Step 2 of lifecycle: loan_application status moves (submitted → under_review)
 * Optionally auto-assigns to a credit officer based on loan type
 */
export async function submitApplication(
  id: string,
  autoAssignReviewer: boolean = false
): Promise<{ data: LoanApplication | null; error: any }> {
  try {
    const { data: { user }, error: userError } = await supabase.auth.getUser();

    if (userError || !user) {
      return {
        data: null,
        error: { message: 'User not authenticated' },
      };
    }

    // Update application status
    const { data, error } = await supabase
      .from('loan_applications')
      .update({
        status: 'submitted',
        submitted_at: new Date().toISOString(),
        submitted_by_user_id: user.id,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .is('deleted_at', null)
      .select()
      .single();

    if (error) {
      return { data: null, error };
    }

    // Create status history
    if (data) {
      await createStatusHistory(data.id, 'submitted', user.id, 'Application submitted');
      
      // Auto-assign to reviewer if enabled
      if (autoAssignReviewer && data.product_id) {
        // Fetch product to get loan type
        const { data: product } = await supabase
          .from('loan_products')
          .select('type')
          .eq('id', data.product_id)
          .single();
        
        if (product) {
          // Find available credit officer for this loan type
          const { data: reviewer } = await supabase
            .from('users')
            .select('id')
            .eq('role', 'credit_officer')
            .eq('credit_officer_loan_type', product.type)
            .eq('status', 'active')
            .is('deleted_at', null)
            .limit(1)
            .single();
          
          if (reviewer) {
            await reviewApplication(data.id, reviewer.id);
          }
        }
      }
    }

    return { data, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Assign reviewer and move to under_review (submitted -> under_review)
 */
export async function reviewApplication(
  id: string,
  reviewer_id: string
): Promise<{ data: LoanApplication | null; error: any }> {
  try {
    const { data: { user }, error: userError } = await supabase.auth.getUser();

    if (userError || !user) {
      return {
        data: null,
        error: { message: 'User not authenticated' },
      };
    }

    // Update application status
    const { data, error } = await supabase
      .from('loan_applications')
      .update({
        status: 'under_review',
        reviewed_at: new Date().toISOString(),
        reviewed_by_user_id: reviewer_id,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .is('deleted_at', null)
      .select()
      .single();

    if (error) {
      return { data: null, error };
    }

    // Create status history
    if (data) {
      await createStatusHistory(data.id, 'under_review', reviewer_id, 'Application under review');
    }

    return { data, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Approve an application (under_review -> approved)
 */
export async function approveApplication(
  id: string
): Promise<{ data: LoanApplication | null; error: any }> {
  try {
    const { data: { user }, error: userError } = await supabase.auth.getUser();

    if (userError || !user) {
      return {
        data: null,
        error: { message: 'User not authenticated' },
      };
    }

    // Update application status (explicitly select only needed fields to avoid referencing non-existent columns)
    const { data, error } = await supabase
      .from('loan_applications')
      .update({
        status: 'approved',
        approved_at: new Date().toISOString(),
        approved_by_user_id: user.id,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .is('deleted_at', null)
      .select(`
        id,
        application_number,
        client_id,
        product_id,
        amount,
        term,
        interest_rate,
        processing_fee,
        monthly_payment,
        total_interest,
        total_amount,
        employee_number,
        national_id,
        psm_verified,
        payroll_deduction,
        employer_id,
        disbursement_destination,
        collateral_type,
        collateral_value,
        group_deposit,
        group_name,
        status,
        submitted_at,
        reviewed_at,
        approved_at,
        rejected_at,
        rejection_reason,
        submitted_by_user_id,
        created_by_user_id,
        reviewed_by_user_id,
        approved_by_user_id,
        rejected_by_user_id,
        reviewed,
        notes,
        internal_notes,
        created_at,
        updated_at,
        deleted_at
      `)
      .single();

    if (error) {
      return { data: null, error };
    }

    // Create status history
    if (data) {
      await createStatusHistory(data.id, 'approved', user.id, 'Application approved');
    }

    return { data: data as LoanApplication, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Reject an application (under_review -> rejected)
 */
export async function rejectApplication(
  id: string,
  rejection_reason: string
): Promise<{ data: LoanApplication | null; error: any }> {
  try {
    const { data: { user }, error: userError } = await supabase.auth.getUser();

    if (userError || !user) {
      return {
        data: null,
        error: { message: 'User not authenticated' },
      };
    }

    // Update application status
    const { data, error } = await supabase
      .from('loan_applications')
      .update({
        status: 'rejected',
        rejected_at: new Date().toISOString(),
        rejected_by_user_id: user.id,
        rejection_reason,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .is('deleted_at', null)
      .select()
      .single();

    if (error) {
      return { data: null, error };
    }

    // Create status history
    if (data) {
      await createStatusHistory(data.id, 'rejected', user.id, `Application rejected: ${rejection_reason}`);
    }

    return { data, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Cancel an application (any status -> cancelled)
 */
export async function cancelApplication(
  id: string,
  reason?: string
): Promise<{ data: LoanApplication | null; error: any }> {
  try {
    const { data: { user }, error: userError } = await supabase.auth.getUser();

    if (userError || !user) {
      return {
        data: null,
        error: { message: 'User not authenticated' },
      };
    }

    // Update application status
    const { data, error } = await supabase
      .from('loan_applications')
      .update({
        status: 'cancelled',
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .is('deleted_at', null)
      .select()
      .single();

    if (error) {
      return { data: null, error };
    }

    // Create status history
    if (data) {
      await createStatusHistory(data.id, 'cancelled', user.id, reason || 'Application cancelled');
    }

    return { data, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Mark an application as reviewed (sets reviewed=true without changing status)
 */
export async function markAsReviewed(
  id: string
): Promise<{ data: LoanApplication | null; error: any }> {
  try {
    const { data: { user }, error: userError } = await supabase.auth.getUser();

    if (userError || !user) {
      return {
        data: null,
        error: { message: 'User not authenticated' },
      };
    }

    // Update application reviewed flag (status remains 'under_review')
    const { data, error } = await supabase
      .from('loan_applications')
      .update({
        reviewed: true,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .is('deleted_at', null)
      .select()
      .single();

    if (error) {
      return { data: null, error };
    }

    return { data, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch status history for an application
 */
export async function fetchApplicationStatusHistory(
  application_id: string
): Promise<{ data: LoanApplicationStatusHistory[] | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('loan_application_status_history')
      .select('*')
      .eq('application_id', application_id)
      .order('created_at', { ascending: true });

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch group members for an application
 */
export async function fetchGroupMembers(
  applicationId: string
): Promise<{ data: GroupMember[] | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('group_members')
      .select('*')
      .eq('application_id', applicationId)
      .order('created_at', { ascending: true });

    if (error) {
      return { data: null, error };
    }

    return { data: data || [], error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Create group members for an application
 */
export async function createGroupMembers(
  applicationId: string,
  members: Array<{ name: string; national_id: string; amount: number }>
): Promise<{ data: GroupMember[] | null; error: any }> {
  try {
    const membersToInsert = members.map((member) => ({
      application_id: applicationId,
      name: member.name,
      national_id: member.national_id,
      amount: member.amount,
    }));

    const { data, error } = await supabase
      .from('group_members')
      .insert(membersToInsert)
      .select();

    if (error) {
      return { data: null, error };
    }

    return { data: data || [], error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Calculate loan terms (monthly payment, total interest, total amount)
 * Using flat-rate interest calculation method
 * Flat-rate charges interest on the original principal only for the entire duration
 */
export function calculateLoanTerms(
  amount: number,
  term: number,
  interest_rate: number,
  processing_fee: number
): {
  monthly_payment: number;
  total_interest: number;
  total_amount: number;
} {
  // Flat-rate interest calculation:
  // P = Principal, R = Monthly flat rate (decimal), M = Number of months
  // monthly_interest = P * R
  // total_interest = monthly_interest * M
  // total_repayment = P + total_interest
  // monthly_payment = total_repayment / M
  const monthlyFlatRate = interest_rate / 100; // Convert percentage to decimal (e.g., 9.5% = 0.095)
  const monthly_interest = amount * monthlyFlatRate;
  const total_interest = monthly_interest * term;
  const total_repayment = amount + total_interest;
  const total_amount = total_repayment + processing_fee;
  const monthly_payment = total_amount / term;

  return {
    monthly_payment: Math.round(monthly_payment * 100) / 100,
    total_interest: Math.round(total_interest * 100) / 100,
    total_amount: Math.round(total_amount * 100) / 100,
  };
}

