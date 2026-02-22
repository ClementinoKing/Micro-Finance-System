import { supabase } from '@/lib/supabase';
import type { LoanApplicationWithRelations } from '@/lib/loanApplications';
import type { RepaymentWithRelations } from '@/lib/repayments';
import type { LoanWithRelations } from '@/lib/loans';
import type { User } from '@/lib/users';

export interface SubmittedApplicationActionItem {
  application: LoanApplicationWithRelations;
  submitted_at: string | null;
  assigned_reviewer: User | null;
}

export interface UnderReviewApplicationActionItem {
  application: LoanApplicationWithRelations;
  reviewed_at: string | null;
}

export interface PendingRepaymentActionItem {
  repayment: RepaymentWithRelations;
}

export interface PendingDisbursementActionItem {
  loan: LoanWithRelations;
  approved_date: string | null;
  days_since_approval: number;
}

export interface AdminActionQueueSummary {
  submittedApplications: number;
  underReviewDecisions: number;
  pendingRepayments: number;
  pendingDisbursements: number;
  total: number;
}

function calculateDaysSince(dateString: string | null | undefined): number {
  const base = dateString ? new Date(dateString) : new Date();
  const now = new Date();
  return Math.max(0, Math.floor((now.getTime() - base.getTime()) / (1000 * 60 * 60 * 24)));
}

export async function fetchSubmittedApplicationsNeedingAssignment(): Promise<{
  data: SubmittedApplicationActionItem[] | null;
  error: any;
}> {
  try {
    const { data: applications, error: applicationsError } = await supabase
      .from('loan_applications')
      .select(`
        *,
        client:clients(*),
        product:loan_products(*)
      `)
      .eq('status', 'submitted')
      .is('deleted_at', null)
      .order('submitted_at', { ascending: true });

    if (applicationsError) {
      return { data: null, error: applicationsError };
    }

    const typedApplications = (applications || []) as LoanApplicationWithRelations[];
    if (!typedApplications.length) {
      return { data: [], error: null };
    }

    const applicationIds = typedApplications.map((app) => app.id);

    const { data: assignments, error: assignmentError } = await supabase
      .from('review_assignments')
      .select('application_id, reviewer_user_id, assigned_at')
      .in('application_id', applicationIds)
      .eq('status', 'active')
      .order('assigned_at', { ascending: false });

    if (assignmentError) {
      return { data: null, error: assignmentError };
    }

    const latestAssignmentByAppId = new Map<string, { reviewer_user_id: string }>();
    for (const assignment of assignments || []) {
      const appId = assignment.application_id as string;
      if (!latestAssignmentByAppId.has(appId)) {
        latestAssignmentByAppId.set(appId, {
          reviewer_user_id: assignment.reviewer_user_id as string,
        });
      }
    }

    const reviewerIds = Array.from(
      new Set(
        Array.from(latestAssignmentByAppId.values())
          .map((assignment) => assignment.reviewer_user_id)
          .filter(Boolean)
      )
    );

    let reviewerMap = new Map<string, User>();
    if (reviewerIds.length > 0) {
      const { data: reviewers, error: reviewersError } = await supabase
        .from('users')
        .select('*')
        .in('id', reviewerIds)
        .is('deleted_at', null);

      if (reviewersError) {
        return { data: null, error: reviewersError };
      }

      reviewerMap = new Map(((reviewers || []) as User[]).map((reviewer) => [reviewer.id, reviewer]));
    }

    const result: SubmittedApplicationActionItem[] = typedApplications.map((application) => {
      const assignment = latestAssignmentByAppId.get(application.id);
      return {
        application,
        submitted_at: application.submitted_at,
        assigned_reviewer: assignment ? reviewerMap.get(assignment.reviewer_user_id) || null : null,
      };
    });

    return { data: result, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

export async function fetchUnderReviewApplicationsNeedingDecision(): Promise<{
  data: UnderReviewApplicationActionItem[] | null;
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
      .eq('status', 'under_review')
      .eq('reviewed', true)
      .is('deleted_at', null)
      .order('reviewed_at', { ascending: true });

    if (error) {
      return { data: null, error };
    }

    const result: UnderReviewApplicationActionItem[] = ((data || []) as LoanApplicationWithRelations[]).map(
      (application) => ({
        application,
        reviewed_at: application.reviewed_at,
      })
    );

    return { data: result, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

export async function fetchPendingRepaymentApprovals(): Promise<{
  data: PendingRepaymentActionItem[] | null;
  error: any;
}> {
  try {
    const { data, error } = await supabase
      .from('repayments')
      .select(`
        *,
        loan:loans(
          *,
          client:clients(*),
          product:loan_products(*),
          application:loan_applications(*)
        ),
        schedule:repayment_schedules(*),
        recorded_by_user:users!repayments_recorded_by_user_id_fkey(*),
        confirmed_by_user:users!repayments_confirmed_by_user_id_fkey(*)
      `)
      .eq('status', 'pending')
      .is('deleted_at', null)
      .order('payment_date', { ascending: true });

    if (error) {
      return { data: null, error };
    }

    const result: PendingRepaymentActionItem[] = ((data || []) as RepaymentWithRelations[]).map((repayment) => ({
      repayment,
    }));

    return { data: result, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

export async function fetchPendingLoanDisbursements(): Promise<{
  data: PendingDisbursementActionItem[] | null;
  error: any;
}> {
  try {
    const { data, error } = await supabase
      .from('loans')
      .select(`
        *,
        client:clients(*),
        product:loan_products(*),
        application:loan_applications(*)
      `)
      .eq('status', 'pending')
      .is('deleted_at', null)
      .order('approved_date', { ascending: true });

    if (error) {
      return { data: null, error };
    }

    const result: PendingDisbursementActionItem[] = ((data || []) as LoanWithRelations[]).map((loan) => ({
      loan,
      approved_date: loan.approved_date,
      days_since_approval: calculateDaysSince(loan.approved_date || loan.created_at),
    }));

    return { data: result, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

export async function fetchAdminActionsQueues(): Promise<{
  data:
    | {
        submittedApplications: SubmittedApplicationActionItem[];
        underReviewApplications: UnderReviewApplicationActionItem[];
        pendingRepayments: PendingRepaymentActionItem[];
        pendingDisbursements: PendingDisbursementActionItem[];
        summary: AdminActionQueueSummary;
      }
    | null;
  error: any;
}> {
  try {
    const [submittedRes, reviewRes, repaymentRes, disbursementRes] = await Promise.all([
      fetchSubmittedApplicationsNeedingAssignment(),
      fetchUnderReviewApplicationsNeedingDecision(),
      fetchPendingRepaymentApprovals(),
      fetchPendingLoanDisbursements(),
    ]);

    const firstError = submittedRes.error || reviewRes.error || repaymentRes.error || disbursementRes.error;
    if (firstError) {
      return { data: null, error: firstError };
    }

    const submittedApplications = submittedRes.data || [];
    const underReviewApplications = reviewRes.data || [];
    const pendingRepayments = repaymentRes.data || [];
    const pendingDisbursements = disbursementRes.data || [];

    const summary: AdminActionQueueSummary = {
      submittedApplications: submittedApplications.length,
      underReviewDecisions: underReviewApplications.length,
      pendingRepayments: pendingRepayments.length,
      pendingDisbursements: pendingDisbursements.length,
      total:
        submittedApplications.length +
        underReviewApplications.length +
        pendingRepayments.length +
        pendingDisbursements.length,
    };

    return {
      data: {
        submittedApplications,
        underReviewApplications,
        pendingRepayments,
        pendingDisbursements,
        summary,
      },
      error: null,
    };
  } catch (error) {
    return { data: null, error };
  }
}
