import { getCurrentUserNetworkAware, supabase } from './supabase';
import type { Client } from './clients';
import type { LoanProduct } from './loanProducts';
import { createLoanFromApplication } from './loans';
import {
  applyLoanTypeFilter,
  getPortfolioScopeContext,
  isCreditOfficerPortfolioScoped,
} from './portfolioScope';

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
  review_assignment_status?: 'active' | 'completed' | 'reassigned' | 'cancelled';
  review_assigned_at?: string | null;
  review_completed_at?: string | null;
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

export interface FetchMyReviewApplicationsOptions {
  page?: number;
  pageSize?: number;
  status?: 'all' | LoanApplication['status'];
  reviewStatus?: 'all' | 'reviewed' | 'needs_review';
  search?: string;
}

type ApplicationCrudRole = 'super_admin' | 'admin' | 'credit_officer' | 'head_of_credit';

async function resolveApplicationCrudActor(): Promise<{
  userId: string | null;
  role: ApplicationCrudRole | null;
  error: any;
}> {
  const { user, error: userError } = await getCurrentUserNetworkAware();

  if (userError || !user) {
    return {
      userId: null,
      role: null,
      error: { message: 'User not authenticated' },
    };
  }

  const { data: actorProfile, error: actorError } = await supabase
    .from('users')
    .select('role, status')
    .eq('id', user.id)
    .is('deleted_at', null)
    .maybeSingle();

  if (actorError || !actorProfile) {
    return {
      userId: null,
      role: null,
      error: { message: actorError?.message || 'Unable to verify user role for applications' },
    };
  }

  const allowedRoles: ApplicationCrudRole[] = ['super_admin', 'admin', 'credit_officer', 'head_of_credit'];
  if (actorProfile.status !== 'active' || !allowedRoles.includes(actorProfile.role as ApplicationCrudRole)) {
    return {
      userId: null,
      role: null,
      error: { message: 'Only super admin, admin, head of credit, and credit officers can manage applications' },
    };
  }

  return {
    userId: user.id,
    role: actorProfile.role as ApplicationCrudRole,
    error: null,
  };
}

async function createReviewAssignment(
  applicationId: string,
  reviewerUserId: string,
  assignedByUserId: string | null
): Promise<{ error: any }> {
  const now = new Date().toISOString();

  const { data: existingActive, error: existingError } = await supabase
    .from('review_assignments')
    .select('id, reviewer_user_id')
    .eq('application_id', applicationId)
    .eq('status', 'active')
    .maybeSingle();

  if (existingError) {
    return { error: existingError };
  }

  if (existingActive && existingActive.reviewer_user_id === reviewerUserId) {
    return { error: null };
  }

  if (existingActive) {
    const { error: reassignError } = await supabase
      .from('review_assignments')
      .update({
        status: 'reassigned',
        completed_at: now,
        updated_at: now,
      })
      .eq('id', existingActive.id);

    if (reassignError) {
      return { error: reassignError };
    }
  }

  const { error: insertError } = await supabase.from('review_assignments').insert({
    application_id: applicationId,
    reviewer_user_id: reviewerUserId,
    assigned_by_user_id: assignedByUserId,
    status: 'active',
    assigned_at: now,
  });

  return { error: insertError };
}

async function completeActiveReviewAssignment(
  applicationId: string,
  status: 'completed' | 'cancelled'
): Promise<{ error: any }> {
  const now = new Date().toISOString();
  const { error } = await supabase
    .from('review_assignments')
    .update({
      status,
      completed_at: now,
      updated_at: now,
    })
    .eq('application_id', applicationId)
    .eq('status', 'active');

  return { error };
}

/**
 * Generate a unique application number (format: APP-YYYY-NNNN)
 */
async function generateApplicationNumberFallback(): Promise<string> {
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

async function generateApplicationNumber(): Promise<string> {
  const { data, error } = await supabase.rpc('next_application_number');
  if (!error && typeof data === 'string' && data.trim().length > 0) {
    return data.trim();
  }

  return generateApplicationNumberFallback();
}

function isApplicationNumberConflict(error: any): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const details = String(error.details || '').toLowerCase();
  const message = String(error.message || '').toLowerCase();

  if (code !== '23505') return false;
  return details.includes('application_number') || message.includes('application_number');
}

/**
 * Fetch all loan applications with client and product data (excluding soft-deleted)
 */
export async function fetchLoanApplications(): Promise<{
  data: LoanApplicationWithRelations[] | null;
  error: any;
}> {
  try {
    const { data: scopeContext, error: scopeError } = await getPortfolioScopeContext();
    if (scopeError || !scopeContext) {
      return { data: null, error: scopeError ?? { message: 'Unable to resolve user scope' } };
    }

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

    if (!isCreditOfficerPortfolioScoped(scopeContext)) {
      return { data: typedData, error: null };
    }

    const filtered = applyLoanTypeFilter(
      typedData,
      (item) => item.product?.type ?? null,
      scopeContext.creditOfficerLoanType
    );

    return { data: filtered, error: null };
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
    const { data: scopeContext, error: scopeError } = await getPortfolioScopeContext();
    if (scopeError || !scopeContext) {
      return { data: null, error: scopeError ?? { message: 'Unable to resolve user scope' } };
    }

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

    if (!isCreditOfficerPortfolioScoped(scopeContext)) {
      return { data: typedData, error: null };
    }

    if (!scopeContext.creditOfficerLoanType || typedData.product?.type !== scopeContext.creditOfficerLoanType) {
      return { data: null, error: { message: 'Application not found' } };
    }

    return { data: typedData, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch loan applications assigned to the current user for review
 */
export async function fetchMyReviewApplications(
  options?: FetchMyReviewApplicationsOptions
): Promise<{
  data: LoanApplicationWithRelations[] | null;
  error: any;
  total: number;
}> {
  try {
    const page = Math.max(1, options?.page || 1);
    const pageSize = Math.max(1, Math.min(100, options?.pageSize || 10));
    const statusFilter = options?.status || 'all';
    const reviewStatusFilter = options?.reviewStatus || 'all';
    const searchQuery = (options?.search || '').trim();

    // Get the current authenticated user
    const { user, error: userError } = await getCurrentUserNetworkAware();

    if (userError || !user) {
      return {
        data: null,
        error: { message: 'User not authenticated' },
        total: 0,
      };
    }

    const { data: actorProfile, error: actorError } = await supabase
      .from('users')
      .select('role, status')
      .eq('id', user.id)
      .is('deleted_at', null)
      .maybeSingle();

    if (actorError || !actorProfile) {
      return { data: null, error: { message: actorError?.message || 'Unable to verify user role for reviews' }, total: 0 };
    }

    if (actorProfile.status !== 'active' || actorProfile.role !== 'head_of_credit') {
      return { data: [], error: null, total: 0 };
    }

    const { data: assignments, error: assignmentsError } = await supabase
      .from('review_assignments')
      .select('application_id, assigned_at, completed_at, status')
      .eq('reviewer_user_id', user.id)
      .order('assigned_at', { ascending: false });

    if (assignmentsError) {
      return { data: null, error: assignmentsError, total: 0 };
    }

    const latestAssignmentByAppId = new Map<
      string,
      { assigned_at: string; completed_at: string | null; status: 'active' | 'completed' | 'reassigned' | 'cancelled' }
    >();

    // Assignments are already ordered descending by assigned_at.
    // First seen per application is the latest assignment.
    for (const assignment of assignments || []) {
      if (latestAssignmentByAppId.has(assignment.application_id)) continue;
      latestAssignmentByAppId.set(assignment.application_id, {
        assigned_at: assignment.assigned_at,
        completed_at: assignment.completed_at || null,
        status: assignment.status,
      });
    }

    const applicationIds = Array.from(latestAssignmentByAppId.keys());
    if (applicationIds.length === 0) {
      return { data: [], error: null, total: 0 };
    }

    let countQuery = supabase
      .from('loan_applications')
      .select('id', { count: 'exact', head: true })
      .in('id', applicationIds)
      .is('deleted_at', null);

    let dataQuery = supabase
      .from('loan_applications')
      .select(`
        id,
        application_number,
        group_name,
        amount,
        term,
        status,
        reviewed,
        submitted_at,
        created_at,
        client:clients(id,first_name,last_name,email,main_phone),
        product:loan_products(id,name,requires_group)
      `)
      .in('id', applicationIds)
      .is('deleted_at', null);

    if (statusFilter !== 'all') {
      countQuery = countQuery.eq('status', statusFilter);
      dataQuery = dataQuery.eq('status', statusFilter);
    }

    if (reviewStatusFilter === 'reviewed') {
      countQuery = countQuery.eq('reviewed', true);
      dataQuery = dataQuery.eq('reviewed', true);
    } else if (reviewStatusFilter === 'needs_review') {
      countQuery = countQuery.or('reviewed.is.null,reviewed.eq.false');
      dataQuery = dataQuery.or('reviewed.is.null,reviewed.eq.false');
    }

    if (searchQuery) {
      const searchPattern = `%${searchQuery}%`;
      const { data: matchedClients, error: matchedClientsError } = await supabase
        .from('clients')
        .select('id')
        .or(
          `first_name.ilike.${searchPattern},last_name.ilike.${searchPattern},email.ilike.${searchPattern},main_phone.ilike.${searchPattern}`
        );

      if (matchedClientsError) {
        return { data: null, error: matchedClientsError, total: 0 };
      }

      const clientIds = (matchedClients || []).map((client) => client.id);
      if (clientIds.length > 0) {
        const quotedIds = clientIds.map((id) => `"${id}"`).join(',');
        const searchFilter = `application_number.ilike.${searchPattern},group_name.ilike.${searchPattern},client_id.in.(${quotedIds})`;
        countQuery = countQuery.or(searchFilter);
        dataQuery = dataQuery.or(searchFilter);
      } else {
        const searchFilter = `application_number.ilike.${searchPattern},group_name.ilike.${searchPattern}`;
        countQuery = countQuery.or(searchFilter);
        dataQuery = dataQuery.or(searchFilter);
      }
    }

    const { count, error: countError } = await countQuery;
    if (countError) {
      return { data: null, error: countError, total: 0 };
    }

    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    const { data, error } = await dataQuery
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      return { data: null, error, total: 0 };
    }

    // Type the data properly
    const typedData = (data || []).map((item: any) => ({
      ...item,
      client: item.client as Client,
      product: item.product as LoanProduct,
      review_assignment_status: latestAssignmentByAppId.get(item.id)?.status || undefined,
      review_assigned_at: latestAssignmentByAppId.get(item.id)?.assigned_at || null,
      review_completed_at: latestAssignmentByAppId.get(item.id)?.completed_at || null,
    })) as LoanApplicationWithRelations[];

    typedData.sort((a, b) => {
      const aTime = a.review_assigned_at ? new Date(a.review_assigned_at).getTime() : 0;
      const bTime = b.review_assigned_at ? new Date(b.review_assigned_at).getTime() : 0;
      return bTime - aTime;
    });

    return { data: typedData, error: null, total: count || 0 };
  } catch (error) {
    return { data: null, error, total: 0 };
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
    const { user, error: userError } = await getCurrentUserNetworkAware();

    if (userError || !user) {
      return {
        data: null,
        error: { message: 'User not authenticated' },
      };
    }

    const { data: actorProfile, error: actorError } = await supabase
      .from('users')
      .select('role, status')
      .eq('id', user.id)
      .is('deleted_at', null)
      .maybeSingle();

    if (actorError || !actorProfile) {
      return { data: null, error: { message: actorError?.message || 'Unable to verify user role for reviews' } };
    }

    if (actorProfile.status !== 'active' || actorProfile.role !== 'head_of_credit') {
      return { data: 0, error: null };
    }

    const { data: assignments, error: assignmentsError } = await supabase
      .from('review_assignments')
      .select('application_id')
      .eq('reviewer_user_id', user.id)
      .eq('status', 'active');

    if (assignmentsError) {
      return { data: null, error: assignmentsError };
    }

    const applicationIds = Array.from(new Set((assignments || []).map((item) => item.application_id)));
    if (applicationIds.length === 0) {
      return { data: 0, error: null };
    }

    const { count, error } = await supabase
      .from('loan_applications')
      .select('*', { count: 'exact', head: true })
      .in('id', applicationIds)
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
    const { userId, error: actorError } = await resolveApplicationCrudActor();
    if (actorError || !userId) {
      return { data: null, error: actorError };
    }

    let data: LoanApplication | null = null;
    let error: any = null;

    // Retry a few times for rare unique conflicts in high-concurrency scenarios.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const application_number = await generateApplicationNumber();

      const result = await supabase
        .from('loan_applications')
        .insert({
          ...applicationData,
          application_number,
          status: applicationData.status || 'draft',
          // Set created_by_user_id to track who created the application
          // submitted_by_user_id will remain null until the application is submitted
          created_by_user_id: userId,
        })
        .select()
        .single();

      data = result.data;
      error = result.error;

      if (!error) break;
      if (!isApplicationNumberConflict(error)) break;
    }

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
      await createStatusHistory(data.id, 'draft', userId, 'Application created');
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
    const { error: actorError } = await resolveApplicationCrudActor();
    if (actorError) {
      return { data: null, error: actorError };
    }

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
 * Edit and resubmit a rejected application (rejected -> submitted)
 * Clears rejection/review fields so it can be reassigned for review.
 */
export async function resubmitRejectedApplication(
  id: string,
  applicationData: UpdateLoanApplicationData
): Promise<{ data: LoanApplication | null; error: any }> {
  try {
    const { userId, role: actorRole, error: actorError } = await resolveApplicationCrudActor();
    if (actorError || !userId || !actorRole) {
      return { data: null, error: actorError };
    }

    const { data: currentApplication, error: currentAppError } = await supabase
      .from('loan_applications')
      .select('id, status, created_by_user_id')
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();

    if (currentAppError || !currentApplication) {
      return { data: null, error: { message: currentAppError?.message || 'Application not found' } };
    }

    if (currentApplication.status !== 'rejected') {
      return { data: null, error: { message: 'Only rejected applications can be resubmitted' } };
    }

    const canResubmit = currentApplication.created_by_user_id === userId;

    if (!canResubmit) {
      return { data: null, error: { message: 'Only the creator can resubmit this application' } };
    }

    const updateData: Record<string, any> = {
      status: 'submitted',
      submitted_at: new Date().toISOString(),
      submitted_by_user_id: userId,
      rejection_reason: null,
      rejected_at: null,
      rejected_by_user_id: null,
      reviewed: false,
      reviewed_at: null,
      reviewed_by_user_id: null,
      updated_at: new Date().toISOString(),
    };

    const immutableKeys = new Set([
      'status',
      'submitted_at',
      'submitted_by_user_id',
      'rejected_at',
      'rejected_by_user_id',
      'rejection_reason',
      'reviewed',
      'reviewed_at',
      'reviewed_by_user_id',
      'approved_at',
      'approved_by_user_id',
    ]);

    Object.keys(applicationData).forEach((key) => {
      if (immutableKeys.has(key)) return;
      const value = (applicationData as any)[key];
      if (value !== undefined) {
        updateData[key] = value;
      }
    });

    const { data, error } = await supabase
      .from('loan_applications')
      .update(updateData)
      .eq('id', id)
      .eq('status', 'rejected')
      .is('deleted_at', null)
      .select()
      .single();

    if (error) {
      return { data: null, error };
    }

    if (data) {
      await createStatusHistory(data.id, 'submitted', userId, 'Rejected application edited and resubmitted');
    }

    return { data, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Soft delete a loan application
 */
export async function deleteLoanApplication(id: string): Promise<{ error: any }> {
  try {
    const { error: actorError } = await resolveApplicationCrudActor();
    if (actorError) {
      return { error: actorError };
    }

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
    const { userId, role: actorRole, error: actorError } = await resolveApplicationCrudActor();
    if (actorError || !userId || !actorRole) {
      return { data: null, error: actorError };
    }

    const { data: currentApplication, error: currentAppError } = await supabase
      .from('loan_applications')
      .select('id, status, created_by_user_id')
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();

    if (currentAppError || !currentApplication) {
      return { data: null, error: { message: currentAppError?.message || 'Application not found' } };
    }

    const canSubmitApplication =
      currentApplication.created_by_user_id === userId ||
      actorRole === 'super_admin' ||
      actorRole === 'admin' ||
      actorRole === 'head_of_credit';
    if (!canSubmitApplication) {
      return { data: null, error: { message: 'Only the creator, super admin, admin, or head of credit can submit this application' } };
    }

    if (currentApplication.status !== 'draft') {
      return { data: null, error: { message: 'Only draft applications can be submitted' } };
    }

    // Update application status
    const { data, error } = await supabase
      .from('loan_applications')
      .update({
        status: 'submitted',
        submitted_at: new Date().toISOString(),
        submitted_by_user_id: userId,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('status', 'draft')
      .is('deleted_at', null)
      .select()
      .single();

    if (error) {
      return { data: null, error };
    }

    // Create status history
    if (data) {
      await createStatusHistory(data.id, 'submitted', userId, 'Application submitted');
      
      // Auto-assign to reviewer if enabled
      if (autoAssignReviewer && data.product_id) {
        // Reviews are handled by head of credit only.
        const { data: reviewer } = await supabase
          .from('users')
          .select('id')
          .eq('role', 'head_of_credit')
          .eq('status', 'active')
          .is('deleted_at', null)
          .limit(1)
          .single();

        if (reviewer) {
          await reviewApplication(data.id, reviewer.id);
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
    const { user, error: userError } = await getCurrentUserNetworkAware();

    if (userError || !user) {
      return {
        data: null,
        error: { message: 'User not authenticated' },
      };
    }

    const { data: actorProfile, error: actorError } = await supabase
      .from('users')
      .select('role, status')
      .eq('id', user.id)
      .is('deleted_at', null)
      .maybeSingle();

    if (actorError || !actorProfile) {
      return {
        data: null,
        error: { message: actorError?.message || 'Unable to verify user role for reviewer assignment' },
      };
    }

    if (actorProfile.status !== 'active' || !['super_admin', 'admin', 'credit_officer', 'head_of_credit'].includes(actorProfile.role)) {
      return {
        data: null,
        error: { message: 'You do not have permission to assign reviewers' },
      };
    }

    const { data: currentApplication, error: currentAppError } = await supabase
      .from('loan_applications')
      .select('id, status, created_by_user_id')
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();

    if (currentAppError || !currentApplication) {
      return { data: null, error: { message: currentAppError?.message || 'Application not found' } };
    }

    const canAssignReviewerOnApplication =
      currentApplication.created_by_user_id === user.id ||
      actorProfile.role === 'super_admin' ||
      actorProfile.role === 'admin' ||
      actorProfile.role === 'head_of_credit';
    if (!canAssignReviewerOnApplication) {
      return { data: null, error: { message: 'Only the creator, super admin, admin, or head of credit can assign a reviewer' } };
    }

    if (currentApplication.status !== 'submitted') {
      return { data: null, error: { message: 'Only submitted applications can be assigned for review' } };
    }

    // Prefer direct validation to avoid runtime dependency on RPC schema cache/migration drift.
    // If validation query is blocked by RLS in some environments, proceed with assignment
    // because reviewer choices are already constrained by the UI list.
    const { data: selectedReviewer, error: reviewerLookupError } = await supabase
      .from('users')
      .select('id, role, status')
      .eq('id', reviewer_id)
      .is('deleted_at', null)
      .maybeSingle();

    if (!reviewerLookupError && selectedReviewer) {
      if (selectedReviewer.status !== 'active' || selectedReviewer.role !== 'head_of_credit') {
        return {
          data: null,
          error: { message: 'Only head of credit users can be assigned as reviewers' },
        };
      }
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
      .eq('status', 'submitted')
      .is('deleted_at', null)
      .select()
      .single();

    if (error) {
      return { data: null, error };
    }

    // Persist assignment first; only write status history after full success.
    if (data) {
      const { error: assignmentError } = await createReviewAssignment(data.id, reviewer_id, user.id);
      if (assignmentError) {
        // Keep state consistent: if assignment persistence fails, revert application to submitted.
        await supabase
          .from('loan_applications')
          .update({
            status: 'submitted',
            reviewed_at: null,
            reviewed_by_user_id: null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', data.id)
          .is('deleted_at', null);

        return { data: null, error: assignmentError };
      }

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
    const { user, error: userError } = await getCurrentUserNetworkAware();
    if (userError || !user) {
      return {
        data: null,
        error: { message: 'User not authenticated' },
      };
    }

    const { data: actorProfile, error: actorError } = await supabase
      .from('users')
      .select('role, status')
      .eq('id', user.id)
      .is('deleted_at', null)
      .maybeSingle();

    if (actorError || !actorProfile) {
      return {
        data: null,
        error: { message: actorError?.message || 'Unable to verify user role for approval' },
      };
    }

    if (actorProfile.status !== 'active' || !['super_admin', 'admin'].includes(actorProfile.role)) {
      return {
        data: null,
        error: { message: 'Only super admins and admins can approve applications' },
      };
    }

    const { data: appToApprove, error: appFetchError } = await supabase
      .from('loan_applications')
      .select('id, status, reviewed')
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();

    if (appFetchError || !appToApprove) {
      return {
        data: null,
        error: { message: appFetchError?.message || 'Application not found' },
      };
    }

    if (appToApprove.status !== 'under_review') {
      return {
        data: null,
        error: { message: 'Only applications under review can be approved' },
      };
    }

    if (appToApprove.reviewed !== true) {
      return {
        data: null,
        error: { message: 'Application must be reviewed before approval' },
      };
    }

    const { error } = await supabase
      .from('loan_applications')
      .update({
        status: 'approved',
        approved_at: new Date().toISOString(),
        approved_by_user_id: user.id,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('status', 'under_review')
      .eq('reviewed', true)
      .is('deleted_at', null);

    if (error) {
      return { data: null, error };
    }

    // Create loan + schedules via the single DB schedule creator flow.
    const { error: createLoanError } = await createLoanFromApplication(id);
    if (createLoanError) {
      return { data: null, error: createLoanError };
    }

    await createStatusHistory(id, 'approved', user.id, 'Application approved');
    await completeActiveReviewAssignment(id, 'completed');

    // Return fresh record with relations for downstream screens.
    const { data: refreshed, error: refreshError } = await fetchLoanApplication(id);
    if (refreshError || !refreshed) {
      return { data: null, error: refreshError || { message: 'Approved application could not be reloaded' } };
    }

    return { data: refreshed, error: null };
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
    const { user, error: userError } = await getCurrentUserNetworkAware();

    if (userError || !user) {
      return {
        data: null,
        error: { message: 'User not authenticated' },
      };
    }

    const { data: actorProfile, error: actorError } = await supabase
      .from('users')
      .select('role, status')
      .eq('id', user.id)
      .is('deleted_at', null)
      .maybeSingle();

    if (actorError || !actorProfile) {
      return {
        data: null,
        error: { message: actorError?.message || 'Unable to verify user role for rejection' },
      };
    }

    if (actorProfile.status !== 'active' || !['super_admin', 'admin'].includes(actorProfile.role)) {
      return {
        data: null,
        error: { message: 'Only super admins and admins can reject applications' },
      };
    }

    const { data: currentApplication, error: currentAppError } = await supabase
      .from('loan_applications')
      .select('id, status')
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();

    if (currentAppError || !currentApplication) {
      return {
        data: null,
        error: { message: currentAppError?.message || 'Application not found' },
      };
    }

    if (currentApplication.status !== 'under_review') {
      return {
        data: null,
        error: { message: 'Only applications under review can be rejected' },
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
      .eq('status', 'under_review')
      .is('deleted_at', null)
      .select()
      .single();

    if (error) {
      return { data: null, error };
    }

    // Create status history + close assignment
    if (data) {
      await createStatusHistory(data.id, 'rejected', user.id, `Application rejected: ${rejection_reason}`);
      await completeActiveReviewAssignment(data.id, 'completed');

      // Notify creator/submitter that application was rejected, including reason.
      try {
        const { error: notifyError } = await supabase.functions.invoke('notify-application-rejected', {
          body: { application_id: data.id },
        });

        if (notifyError) {
          console.warn('Failed to send application rejection notifications:', notifyError);
        }
      } catch (notificationError) {
        console.warn('Failed to send application rejection notifications:', notificationError);
      }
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
    const { userId, error: actorError } = await resolveApplicationCrudActor();
    if (actorError || !userId) {
      return { data: null, error: actorError };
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

    // Create status history + close assignment
    if (data) {
      await createStatusHistory(data.id, 'cancelled', userId, reason || 'Application cancelled');
      await completeActiveReviewAssignment(data.id, 'cancelled');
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
    const { user, error: userError } = await getCurrentUserNetworkAware();

    if (userError || !user) {
      return {
        data: null,
        error: { message: 'User not authenticated' },
      };
    }

    const { data: actorProfile, error: actorError } = await supabase
      .from('users')
      .select('role, status')
      .eq('id', user.id)
      .is('deleted_at', null)
      .maybeSingle();

    if (actorError || !actorProfile) {
      return {
        data: null,
        error: { message: actorError?.message || 'Unable to verify user role for reviews' },
      };
    }

    if (actorProfile.status !== 'active' || actorProfile.role !== 'head_of_credit') {
      return {
        data: null,
        error: { message: 'Only head of credit can complete application reviews' },
      };
    }

    // Update application reviewed flag (status remains 'under_review')
    const { data, error } = await supabase
      .from('loan_applications')
      .update({
        reviewed: true,
        reviewed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .is('deleted_at', null)
      .select()
      .single();

    if (error) {
      return { data: null, error };
    }

    if (data) {
      await completeActiveReviewAssignment(data.id, 'completed');
      // Notify admin and super admin users that a reviewed application is ready for actions.
      try {
        const { error: notifyError } = await supabase.functions.invoke('notify-review-completed', {
          body: { application_id: data.id },
        });

        if (notifyError) {
          console.warn('Failed to send review completion notifications to admins:', notifyError);
        }
      } catch (notificationError) {
        console.warn('Failed to send review completion notifications to admins:', notificationError);
      }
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
  _processing_fee: number,
  interest_method: 'simple_compound' | 'true_compound' | 'reducing_balance' = 'simple_compound'
): {
  monthly_payment: number;
  total_interest: number;
  total_amount: number;
} {
  if (term <= 0) {
    return { monthly_payment: 0, total_interest: 0, total_amount: Math.round(amount * 100) / 100 };
  }

  const monthlyRate = interest_rate / 100;
  const method = (interest_method || 'simple_compound').toLowerCase();

  let monthly_payment = 0;
  let total_interest = 0;

  if (method === 'true_compound' || method === 'reducing_balance') {
    if (monthlyRate <= 0) {
      monthly_payment = amount / term;
      total_interest = 0;
    } else {
      const factor = Math.pow(1 + monthlyRate, term);
      monthly_payment = amount * ((monthlyRate * factor) / (factor - 1));
      total_interest = monthly_payment * term - amount;
    }
  } else {
    // Flat/simple method: interest is charged on original principal every month.
    const monthly_interest = amount * monthlyRate;
    total_interest = monthly_interest * term;
    monthly_payment = (amount + total_interest) / term;
  }

  const total_amount = amount + total_interest;

  return {
    monthly_payment: Math.round(monthly_payment * 100) / 100,
    total_interest: Math.round(total_interest * 100) / 100,
    total_amount: Math.round(total_amount * 100) / 100,
  };
}
