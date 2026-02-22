import { supabase } from './supabase';
import type { LoanApplicationWithRelations } from './loanApplications';
import type { LoanWithRelations } from './loans';
import type { User } from './users';

export interface PendingApproval {
  application: LoanApplicationWithRelations;
  approved_at: string;
  approved_by: User | null;
}

export interface ReviewAssignment {
  application: LoanApplicationWithRelations;
  reviewer: User | null;
  reviewed_at: string | null;
}

export interface PendingDisbursement {
  loan: LoanWithRelations;
  approved_date: string | null;
  days_since_approval: number;
}

export interface OverdueLoan {
  loan: LoanWithRelations;
  days_overdue: number;
  next_payment_date: string | null;
}

export interface DelinquentAccount {
  loan: LoanWithRelations;
  days_overdue: number;
  total_outstanding: number;
  delinquency_severity: 'low' | 'medium' | 'high' | 'critical';
}

export interface ImportantStats {
  totalPendingApprovals: number;
  totalReviewAssignments: number;
  totalPendingDisbursements: number;
  totalOverdueLoans: number;
  totalDelinquentAccounts: number;
  totalPendingDisbursementAmount: number;
  totalOverdueAmount: number;
  totalDelinquentAmount: number;
  portfolioHealth: {
    activeLoans: number;
    totalPortfolio: number;
    averageDaysOverdue: number;
    collectionRate: number;
  };
}

/**
 * Fetch pending approvals - applications with status 'approved' that haven't been converted to loans
 */
export async function fetchPendingApprovals(): Promise<{
  data: PendingApproval[] | null;
  error: any;
}> {
  try {
    // Get approved applications
    const { data: applications, error: appError } = await supabase
      .from('loan_applications')
      .select(`
        *,
        client:clients(*),
        product:loan_products(*)
      `)
      .eq('status', 'approved')
      .is('deleted_at', null)
      .order('approved_at', { ascending: false });

    if (appError) {
      return { data: null, error: appError };
    }

    if (!applications || applications.length === 0) {
      return { data: [], error: null };
    }

    // Get all loan application_ids to filter out applications that already have loans
    const { data: loans, error: loansError } = await supabase
      .from('loans')
      .select('application_id')
      .is('deleted_at', null);

    if (loansError) {
      return { data: null, error: loansError };
    }

    const loanApplicationIds = new Set((loans || []).map((loan) => loan.application_id));

    // Filter out applications that already have loans
    const pendingApplications = applications.filter(
      (app) => !loanApplicationIds.has(app.id)
    ) as LoanApplicationWithRelations[];

    // Fetch approved_by user info
    const approvedByUserIds = [
      ...new Set(pendingApplications.map((app) => app.approved_by_user_id).filter(Boolean)),
    ];

    let approvedByUsers: User[] = [];
    if (approvedByUserIds.length > 0) {
      const { data: users } = await supabase
        .from('users')
        .select('*')
        .in('id', approvedByUserIds)
        .is('deleted_at', null);

      approvedByUsers = (users || []) as User[];
    }

    const userMap = new Map(approvedByUsers.map((user) => [user.id, user]));

    const result: PendingApproval[] = pendingApplications.map((app) => ({
      application: app,
      approved_at: app.approved_at || app.updated_at,
      approved_by: app.approved_by_user_id ? userMap.get(app.approved_by_user_id) || null : null,
    }));

    return { data: result, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch review assignments - applications with status 'under_review' and their assigned reviewers
 */
export async function fetchReviewAssignments(): Promise<{
  data: ReviewAssignment[] | null;
  error: any;
}> {
  try {
    const { data: assignments, error: assignmentsError } = await supabase
      .from('review_assignments')
      .select('application_id, reviewer_user_id, assigned_at')
      .eq('status', 'active')
      .order('assigned_at', { ascending: false });

    if (assignmentsError) {
      return { data: null, error: assignmentsError };
    }

    if (!assignments || assignments.length === 0) {
      return { data: [], error: null };
    }

    const applicationIds = Array.from(new Set(assignments.map((a) => a.application_id)));
    const reviewerIds = Array.from(new Set(assignments.map((a) => a.reviewer_user_id)));

    const { data: applications, error: appError } = await supabase
      .from('loan_applications')
      .select(`
        *,
        client:clients(*),
        product:loan_products(*)
      `)
      .in('id', applicationIds)
      .is('deleted_at', null);

    if (appError) {
      return { data: null, error: appError };
    }

    let reviewers: User[] = [];
    if (reviewerIds.length > 0) {
      const { data: users } = await supabase
        .from('users')
        .select('*')
        .in('id', reviewerIds)
        .is('deleted_at', null);

      reviewers = (users || []) as User[];
    }

    const userMap = new Map(reviewers.map((user) => [user.id, user]));
    const appMap = new Map((applications || []).map((app: any) => [app.id, app as LoanApplicationWithRelations]));

    const result: ReviewAssignment[] = assignments
      .map((assignment) => {
        const app = appMap.get(assignment.application_id);
        if (!app) return null;

        return {
          application: app,
          reviewer: userMap.get(assignment.reviewer_user_id) || null,
          reviewed_at: assignment.assigned_at,
        } as ReviewAssignment;
      })
      .filter((item): item is ReviewAssignment => item !== null);

    return { data: result, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch pending disbursements - loans with status 'pending' (awaiting disbursement)
 */
export async function fetchPendingDisbursements(): Promise<{
  data: PendingDisbursement[] | null;
  error: any;
}> {
  try {
    const { data: loans, error: loansError } = await supabase
      .from('loans')
      .select(`
        *,
        client:clients(*),
        product:loan_products(*),
        application:loan_applications(*)
      `)
      .eq('status', 'pending')
      .is('deleted_at', null)
      .order('approved_date', { ascending: false });

    if (loansError) {
      return { data: null, error: loansError };
    }

    if (!loans || loans.length === 0) {
      return { data: [], error: null };
    }

    const now = new Date();
    const result: PendingDisbursement[] = loans.map((loan: any) => {
      const approvedDate = loan.approved_date ? new Date(loan.approved_date) : new Date(loan.created_at);
      const daysSinceApproval = Math.floor(
        (now.getTime() - approvedDate.getTime()) / (1000 * 60 * 60 * 24)
      );

      return {
        loan: loan as LoanWithRelations,
        approved_date: loan.approved_date,
        days_since_approval: daysSinceApproval,
      };
    });

    return { data: result, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch overdue loans - active loans where days_overdue > 0
 */
export async function fetchOverdueLoans(): Promise<{
  data: OverdueLoan[] | null;
  error: any;
}> {
  try {
    const { data: loans, error: loansError } = await supabase
      .from('loans')
      .select(`
        *,
        client:clients(*),
        product:loan_products(*),
        application:loan_applications(*)
      `)
      .in('status', ['active', 'grace_period', 'penalized', 'defaulted'])
      .gt('days_overdue', 0)
      .is('deleted_at', null)
      .order('days_overdue', { ascending: false });

    if (loansError) {
      return { data: null, error: loansError };
    }

    if (!loans || loans.length === 0) {
      return { data: [], error: null };
    }

    const result: OverdueLoan[] = loans.map((loan: any) => ({
      loan: loan as LoanWithRelations,
      days_overdue: loan.days_overdue || 0,
      next_payment_date: loan.next_payment_date,
    }));

    return { data: result, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch delinquent accounts - loans with significant delinquency
 * Threshold: days_overdue >= 30 for high severity
 */
export async function fetchDelinquentAccounts(): Promise<{
  data: DelinquentAccount[] | null;
  error: any;
}> {
  try {
    const { data: loans, error: loansError } = await supabase
      .from('loans')
      .select(`
        *,
        client:clients(*),
        product:loan_products(*),
        application:loan_applications(*)
      `)
      .in('status', ['active', 'grace_period', 'penalized', 'defaulted'])
      .gt('days_overdue', 0)
      .is('deleted_at', null)
      .order('days_overdue', { ascending: false });

    if (loansError) {
      return { data: null, error: loansError };
    }

    if (!loans || loans.length === 0) {
      return { data: [], error: null };
    }

    const result: DelinquentAccount[] = loans.map((loan: any) => {
      const daysOverdue = loan.days_overdue || 0;
      let severity: 'low' | 'medium' | 'high' | 'critical';

      if (daysOverdue >= 90) {
        severity = 'critical';
      } else if (daysOverdue >= 60) {
        severity = 'high';
      } else if (daysOverdue >= 30) {
        severity = 'medium';
      } else {
        severity = 'low';
      }

      return {
        loan: loan as LoanWithRelations,
        days_overdue: daysOverdue,
        total_outstanding: loan.total_outstanding || 0,
        delinquency_severity: severity,
      };
    });

    return { data: result, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch important stats - aggregated metrics for portfolio health
 */
export async function fetchImportantStats(): Promise<{
  data: ImportantStats | null;
  error: any;
}> {
  try {
    // Fetch all required data in parallel
    const [
      pendingApprovalsResult,
      reviewAssignmentsResult,
      pendingDisbursementsResult,
      overdueLoansResult,
      delinquentAccountsResult,
      allLoansResult,
    ] = await Promise.all([
      fetchPendingApprovals(),
      fetchReviewAssignments(),
      fetchPendingDisbursements(),
      fetchOverdueLoans(),
      fetchDelinquentAccounts(),
      supabase
        .from('loans')
        .select('*')
        .is('deleted_at', null),
    ]);

    if (allLoansResult.error) {
      return { data: null, error: allLoansResult.error };
    }

    const allLoans = (allLoansResult.data || []) as any[];

    // Calculate portfolio health metrics
    const activeLoans = allLoans.filter((loan) => loan.status === 'active');
    const totalPortfolio = activeLoans.reduce(
      (sum, loan) => sum + (loan.total_outstanding || 0),
      0
    );

    const overdueLoans = activeLoans.filter((loan) => (loan.days_overdue || 0) > 0);
    const totalOverdueDays = overdueLoans.reduce(
      (sum, loan) => sum + (loan.days_overdue || 0),
      0
    );
    const averageDaysOverdue =
      overdueLoans.length > 0 ? totalOverdueDays / overdueLoans.length : 0;

    // Calculate collection rate (simplified - total paid / total amount)
    const totalPaid = activeLoans.reduce((sum, loan) => sum + (loan.total_paid || 0), 0);
    const totalAmount = activeLoans.reduce((sum, loan) => sum + (loan.total_amount || 0), 0);
    const collectionRate = totalAmount > 0 ? (totalPaid / totalAmount) * 100 : 0;

    // Calculate totals
    const totalPendingDisbursementAmount =
      pendingDisbursementsResult.data?.reduce(
        (sum, item) => sum + (item.loan.principal_amount || 0),
        0
      ) || 0;

    const totalOverdueAmount =
      overdueLoansResult.data?.reduce(
        (sum, item) => sum + (item.loan.total_outstanding || 0),
        0
      ) || 0;

    const totalDelinquentAmount =
      delinquentAccountsResult.data?.reduce(
        (sum, item) => sum + (item.total_outstanding || 0),
        0
      ) || 0;

    const stats: ImportantStats = {
      totalPendingApprovals: pendingApprovalsResult.data?.length || 0,
      totalReviewAssignments: reviewAssignmentsResult.data?.length || 0,
      totalPendingDisbursements: pendingDisbursementsResult.data?.length || 0,
      totalOverdueLoans: overdueLoansResult.data?.length || 0,
      totalDelinquentAccounts: delinquentAccountsResult.data?.length || 0,
      totalPendingDisbursementAmount,
      totalOverdueAmount,
      totalDelinquentAmount,
      portfolioHealth: {
        activeLoans: activeLoans.length,
        totalPortfolio,
        averageDaysOverdue: Math.round(averageDaysOverdue * 10) / 10,
        collectionRate: Math.round(collectionRate * 10) / 10,
      },
    };

    return { data: stats, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

export interface RecentActivity {
  id: string;
  type: 'loan' | 'payment' | 'application' | 'client' | 'disbursement';
  title: string;
  description: string;
  timestamp: string;
  relativeTime: string;
  user?: string;
  entityId?: string;
  entityType?: string;
}

/**
 * Format relative time (e.g., "2 minutes ago", "1 hour ago")
 */
function formatRelativeTime(dateString: string): string {
  const date = new Date(dateString);
  const now = new Date();
  const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (diffInSeconds < 60) {
    return 'just now';
  }

  const diffInMinutes = Math.floor(diffInSeconds / 60);
  if (diffInMinutes < 60) {
    return `${diffInMinutes} minute${diffInMinutes !== 1 ? 's' : ''} ago`;
  }

  const diffInHours = Math.floor(diffInMinutes / 60);
  if (diffInHours < 24) {
    return `${diffInHours} hour${diffInHours !== 1 ? 's' : ''} ago`;
  }

  const diffInDays = Math.floor(diffInHours / 24);
  if (diffInDays < 7) {
    return `${diffInDays} day${diffInDays !== 1 ? 's' : ''} ago`;
  }

  const diffInWeeks = Math.floor(diffInDays / 7);
  if (diffInWeeks < 4) {
    return `${diffInWeeks} week${diffInWeeks !== 1 ? 's' : ''} ago`;
  }

  const diffInMonths = Math.floor(diffInDays / 30);
  return `${diffInMonths} month${diffInMonths !== 1 ? 's' : ''} ago`;
}

/**
 * Format currency for display
 */
function formatCurrency(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'MWK',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

/**
 * Fetch recent activities from various sources
 * Combines activities from repayments, loans, applications, and clients
 */
export async function fetchRecentActivities(
  limit: number = 20
): Promise<{ data: RecentActivity[] | null; error: any }> {
  try {
    const activities: RecentActivity[] = [];

    // Fetch recent repayments (confirmed status)
    const { data: repayments, error: repaymentsError } = await supabase
      .from('repayments')
      .select(`
        id,
        repayment_number,
        amount,
        payment_date,
        created_at,
        loan:loans(
          loan_number,
          client:clients(first_name, last_name)
        ),
        recorded_by_user:users!repayments_recorded_by_user_id_fkey(name)
      `)
      .eq('status', 'confirmed')
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (!repaymentsError && repayments) {
      repayments.forEach((repayment: any) => {
        activities.push({
          id: `repayment-${repayment.id}`,
          type: 'payment',
          title: 'Payment Received',
          description: `Loan ${repayment.loan?.loan_number || 'N/A'} - ${formatCurrency(repayment.amount)} payment received`,
          timestamp: repayment.created_at,
          relativeTime: formatRelativeTime(repayment.created_at),
          user: repayment.recorded_by_user?.name,
          entityId: repayment.id,
          entityType: 'repayment',
        });
      });
    }

    // Fetch recent loan disbursements
    const { data: disbursedLoans, error: loansError } = await supabase
      .from('loans')
      .select(`
        id,
        loan_number,
        principal_amount,
        disbursement_date,
        created_at,
        updated_at,
        client:clients(first_name, last_name),
        disbursed_by_user:users!loans_disbursed_by_user_id_fkey(name)
      `)
      .not('disbursement_date', 'is', null)
      .is('deleted_at', null)
      .order('disbursement_date', { ascending: false })
      .limit(limit);

    if (!loansError && disbursedLoans) {
      disbursedLoans.forEach((loan: any) => {
        // Use updated_at for timestamp since it contains the full datetime when loan was disbursed
        // disbursement_date is just a date field (no time), which causes incorrect relative time calculations
        const timestamp = loan.updated_at || loan.created_at;
        activities.push({
          id: `disbursement-${loan.id}`,
          type: 'disbursement',
          title: 'Loan Disbursed',
          description: `Loan ${loan.loan_number} - ${formatCurrency(loan.principal_amount)} disbursed to ${loan.client?.first_name || ''} ${loan.client?.last_name || ''}`.trim(),
          timestamp: timestamp,
          relativeTime: formatRelativeTime(timestamp),
          user: loan.disbursed_by_user?.name,
          entityId: loan.id,
          entityType: 'loan',
        });
      });
    }

    // Fetch recent application submissions and approvals
    const { data: applications, error: applicationsError } = await supabase
      .from('loan_applications')
      .select(`
        id,
        application_number,
        amount,
        status,
        submitted_at,
        approved_at,
        created_at,
        client:clients(first_name, last_name),
        submitted_by_user:users!loan_applications_submitted_by_user_id_fkey(name),
        approved_by_user:users!loan_applications_approved_by_user_id_fkey(name)
      `)
      .in('status', ['submitted', 'approved'])
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (!applicationsError && applications) {
      applications.forEach((app: any) => {
        if (app.status === 'submitted' && app.submitted_at) {
          activities.push({
            id: `application-submitted-${app.id}`,
            type: 'application',
            title: 'Application Submitted',
            description: `Application ${app.application_number} - ${formatCurrency(app.amount)} submitted by ${app.client?.first_name || ''} ${app.client?.last_name || ''}`.trim(),
            timestamp: app.submitted_at,
            relativeTime: formatRelativeTime(app.submitted_at),
            user: app.submitted_by_user?.name,
            entityId: app.id,
            entityType: 'application',
          });
        }
        if (app.status === 'approved' && app.approved_at) {
          activities.push({
            id: `application-approved-${app.id}`,
            type: 'application',
            title: 'Application Approved',
            description: `Application ${app.application_number} - ${formatCurrency(app.amount)} approved`,
            timestamp: app.approved_at,
            relativeTime: formatRelativeTime(app.approved_at),
            user: app.approved_by_user?.name,
            entityId: app.id,
            entityType: 'application',
          });
        }
      });
    }

    // Fetch recent client creations
    const { data: clients, error: clientsError } = await supabase
      .from('clients')
      .select(`
        id,
        first_name,
        last_name,
        created_at,
        created_by_user:users!clients_created_by_user_id_fkey(name)
      `)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (!clientsError && clients) {
      clients.forEach((client: any) => {
        activities.push({
          id: `client-${client.id}`,
          type: 'client',
          title: 'Client Created',
          description: `New client profile created - ${client.first_name} ${client.last_name}`,
          timestamp: client.created_at,
          relativeTime: formatRelativeTime(client.created_at),
          user: client.created_by_user?.name,
          entityId: client.id,
          entityType: 'client',
        });
      });
    }

    // Sort all activities by timestamp (newest first) and limit
    activities.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    const limitedActivities = activities.slice(0, limit);

    return { data: limitedActivities, error: null };
  } catch (error) {
    return { data: null, error };
  }
}
