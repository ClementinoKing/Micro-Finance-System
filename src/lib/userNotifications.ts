import { supabase } from './supabase';
import type { UserProfile } from '@/contexts/AuthContext';
import {
  fetchPendingApprovals,
  fetchPendingDisbursements,
  fetchOverdueLoans,
  fetchDelinquentAccounts,
} from './notifications';
import { fetchUnreviewedApplicationsCount } from './loanApplications';

export type NotificationType = 'info' | 'warning' | 'success' | 'error';

export interface UserNotification {
  id: string;
  title: string;
  message: string;
  time: string;
  relativeTime: string;
  read: boolean;
  type: NotificationType;
  url?: string;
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
 * Get read status from localStorage
 */
function getReadStatus(notificationId: string): boolean {
  try {
    const readNotifications = JSON.parse(
      localStorage.getItem('read_notifications') || '[]'
    ) as string[];
    return readNotifications.includes(notificationId);
  } catch {
    return false;
  }
}

/**
 * Mark notification as read in localStorage
 */
export function markNotificationAsRead(notificationId: string): void {
  try {
    const readNotifications = JSON.parse(
      localStorage.getItem('read_notifications') || '[]'
    ) as string[];
    if (!readNotifications.includes(notificationId)) {
      readNotifications.push(notificationId);
      localStorage.setItem('read_notifications', JSON.stringify(readNotifications));
    }
  } catch (error) {
    console.error('Error marking notification as read:', error);
  }
}

/**
 * Mark all notifications as read
 */
export function markAllNotificationsAsRead(notificationIds: string[]): void {
  try {
    const readNotifications = JSON.parse(
      localStorage.getItem('read_notifications') || '[]'
    ) as string[];
    const updated = [...new Set([...readNotifications, ...notificationIds])];
    localStorage.setItem('read_notifications', JSON.stringify(updated));
  } catch (error) {
    console.error('Error marking all notifications as read:', error);
  }
}

/**
 * Fetch notifications for the current user based on their role and assignments
 * Optimized to fetch data in parallel and reduce queries
 */
export async function fetchUserNotifications(
  userProfile: UserProfile | null
): Promise<{ data: UserNotification[] | null; error: any }> {
  if (!userProfile) {
    return { data: [], error: null };
  }

  try {
    const notifications: UserNotification[] = [];
    const userId = userProfile.id;
    const isAdmin = userProfile.role === 'admin' || userProfile.role === 'super_admin';
    const creditOfficerLoanType = userProfile.credit_officer_loan_type;

    // Fetch all data in parallel for better performance
    const [
      unreviewedCountResult,
      pendingApprovalsResult,
      pendingDisbursementsResult,
      overdueLoansResult,
      delinquentAccountsResult,
    ] = await Promise.all([
      !isAdmin ? fetchUnreviewedApplicationsCount() : Promise.resolve({ data: null }),
      isAdmin ? fetchPendingApprovals() : Promise.resolve({ data: null }),
      fetchPendingDisbursements(),
      fetchOverdueLoans(),
      fetchDelinquentAccounts(),
    ]);

    // 1. Review Assignments - Only for assigned reviewers
    if (!isAdmin && unreviewedCountResult.data && unreviewedCountResult.data > 0) {
      const notificationId = `review-assignments-${userId}`;
      notifications.push({
        id: notificationId,
        title: 'Applications Pending Review',
        message: `${unreviewedCountResult.data} application${unreviewedCountResult.data !== 1 ? 's' : ''} ${unreviewedCountResult.data !== 1 ? 'are' : 'is'} assigned to you for review`,
        time: new Date().toISOString(),
        relativeTime: 'just now',
        read: getReadStatus(notificationId),
        type: 'warning',
        url: '/my-reviews',
        entityType: 'application',
      });
    }

    // 2. Pending Approvals - Only for admins
    if (isAdmin && pendingApprovalsResult.data && pendingApprovalsResult.data.length > 0) {
      const notificationId = `pending-approvals-${userId}`;
      notifications.push({
        id: notificationId,
        title: 'Pending Loan Approvals',
        message: `${pendingApprovalsResult.data.length} approved application${pendingApprovalsResult.data.length !== 1 ? 's' : ''} ${pendingApprovalsResult.data.length !== 1 ? 'need' : 'needs'} to be converted to loans`,
        time: pendingApprovalsResult.data[0]?.approved_at || new Date().toISOString(),
        relativeTime: formatRelativeTime(
          pendingApprovalsResult.data[0]?.approved_at || new Date().toISOString()
        ),
        read: getReadStatus(notificationId),
        type: 'info',
        url: '/applications',
        entityType: 'application',
      });
    }

    // 3. Pending Disbursements - For admins and credit officers (filtered by loan type)
    if (pendingDisbursementsResult.data && pendingDisbursementsResult.data.length > 0) {
      // Filter by loan type for credit officers
      const filteredDisbursements = isAdmin
        ? pendingDisbursementsResult.data
        : pendingDisbursementsResult.data.filter(
            (d) => d.loan.product?.type === creditOfficerLoanType
          );

      if (filteredDisbursements.length > 0) {
        const oldestDisbursement = filteredDisbursements.sort(
          (a, b) =>
            new Date(a.approved_date || a.loan.created_at).getTime() -
            new Date(b.approved_date || b.loan.created_at).getTime()
        )[0];

        const notificationId = `pending-disbursements-${userId}`;
        notifications.push({
          id: notificationId,
          title: 'Pending Disbursements',
          message: `${filteredDisbursements.length} loan${filteredDisbursements.length !== 1 ? 's' : ''} ${filteredDisbursements.length !== 1 ? 'are' : 'is'} pending disbursement`,
          time: oldestDisbursement.approved_date || oldestDisbursement.loan.created_at,
          relativeTime: formatRelativeTime(
            oldestDisbursement.approved_date || oldestDisbursement.loan.created_at
          ),
          read: getReadStatus(notificationId),
          type: 'warning',
          url: '/loans',
          entityType: 'loan',
        });
      }
    }

    // 4. Overdue Loans - For admins and credit officers (filtered by loan type)
    if (overdueLoansResult.data && overdueLoansResult.data.length > 0) {
      // Filter by loan type for credit officers
      const filteredOverdue = isAdmin
        ? overdueLoansResult.data
        : overdueLoansResult.data.filter((l) => l.loan.product?.type === creditOfficerLoanType);

      if (filteredOverdue.length > 0) {
        const criticalOverdue = filteredOverdue.filter((l) => l.days_overdue >= 30);
        const notificationId = `overdue-loans-${userId}`;
        
        if (criticalOverdue.length > 0) {
          notifications.push({
            id: notificationId,
            title: 'Overdue Loans',
            message: `${criticalOverdue.length} loan${criticalOverdue.length !== 1 ? 's' : ''} ${criticalOverdue.length !== 1 ? 'are' : 'is'} overdue by 30+ days`,
            time: new Date().toISOString(),
            relativeTime: 'just now',
            read: getReadStatus(notificationId),
            type: 'error',
            url: '/collections',
            entityType: 'loan',
          });
        } else if (filteredOverdue.length > 0) {
          notifications.push({
            id: notificationId,
            title: 'Overdue Loans',
            message: `${filteredOverdue.length} loan${filteredOverdue.length !== 1 ? 's' : ''} ${filteredOverdue.length !== 1 ? 'have' : 'has'} overdue payments`,
            time: new Date().toISOString(),
            relativeTime: 'just now',
            read: getReadStatus(notificationId),
            type: 'warning',
            url: '/collections',
            entityType: 'loan',
          });
        }
      }
    }

    // 5. Delinquent Accounts - For admins and credit officers (filtered by loan type)
    if (delinquentAccountsResult.data && delinquentAccountsResult.data.length > 0) {
      // Filter by loan type for credit officers
      const filteredDelinquent = isAdmin
        ? delinquentAccountsResult.data
        : delinquentAccountsResult.data.filter(
            (d) => d.loan.product?.type === creditOfficerLoanType
          );

      const criticalDelinquent = filteredDelinquent.filter(
        (d) => d.delinquency_severity === 'critical' || d.delinquency_severity === 'high'
      );

      if (criticalDelinquent.length > 0) {
        const notificationId = `delinquent-accounts-${userId}`;
        notifications.push({
          id: notificationId,
          title: 'Critical Delinquent Accounts',
          message: `${criticalDelinquent.length} account${criticalDelinquent.length !== 1 ? 's' : ''} ${criticalDelinquent.length !== 1 ? 'require' : 'requires'} immediate attention`,
          time: new Date().toISOString(),
          relativeTime: 'just now',
          read: getReadStatus(notificationId),
          type: 'error',
          url: '/collections',
          entityType: 'loan',
        });
      }
    }

    // 6. Recent repayments - Show recent payment confirmations
    const { data: recentRepayments } = await supabase
      .from('repayments')
      .select(`
        id,
        repayment_number,
        amount,
        payment_date,
        created_at,
        loan:loans(
          loan_number,
          product:loan_products(type),
          client:clients(first_name, last_name)
        )
      `)
      .eq('status', 'confirmed')
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(5);

    if (recentRepayments && recentRepayments.length > 0) {
      // Filter by loan type for credit officers
      const filteredRepayments = isAdmin
        ? recentRepayments
        : recentRepayments.filter(
            (r: any) => r.loan?.product?.type === creditOfficerLoanType
          );

      filteredRepayments.forEach((repayment: any, index: number) => {
        if (index < 3) {
          // Only show 3 most recent
          const notificationId = `repayment-${repayment.id}`;
          
          notifications.push({
            id: notificationId,
            title: 'Payment Received',
            message: `${formatCurrency(repayment.amount)} payment received for loan ${repayment.loan?.loan_number || 'N/A'}`,
            time: repayment.created_at,
            relativeTime: formatRelativeTime(repayment.created_at),
            read: getReadStatus(notificationId),
            type: 'success',
            url: '/repayments',
            entityId: repayment.id,
            entityType: 'repayment',
          });
        }
      });
    }

    // Sort notifications by time (newest first)
    notifications.sort(
      (a, b) => new Date(b.time).getTime() - new Date(a.time).getTime()
    );

    return { data: notifications, error: null };
  } catch (error) {
    console.error('Error fetching user notifications:', error);
    return { data: null, error };
  }
}
