import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  Bell,
  CheckCircle,
  Clock,
  AlertTriangle,
  DollarSign,
  FileText,
  CreditCard,
  TrendingUp,
  TrendingDown,
  UserCheck,
  XCircle,
  RefreshCw,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { PageLoader } from '@/components/ui/PageLoader';
import {
  fetchPendingApprovals,
  fetchReviewAssignments,
  fetchPendingDisbursements,
  fetchOverdueLoans,
  fetchDelinquentAccounts,
  fetchImportantStats,
  type PendingApproval,
  type ReviewAssignment,
  type PendingDisbursement,
  type OverdueLoan,
  type DelinquentAccount,
  type ImportantStats,
} from '@/lib/notifications';

// Utility functions
function formatCurrency(value: number): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

function formatDate(dateString: string | undefined | null): string {
  if (!dateString) return 'N/A';
  const date = new Date(dateString);
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

function getDelinquencyColor(severity: 'low' | 'medium' | 'high' | 'critical'): string {
  switch (severity) {
    case 'critical':
      return 'text-red-600 dark:text-red-400';
    case 'high':
      return 'text-orange-600 dark:text-orange-400';
    case 'medium':
      return 'text-yellow-600 dark:text-yellow-400';
    case 'low':
      return 'text-blue-600 dark:text-blue-400';
    default:
      return 'text-muted-foreground';
  }
}

function getDelinquencyBadgeColor(severity: 'low' | 'medium' | 'high' | 'critical'): string {
  switch (severity) {
    case 'critical':
      return 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200';
    case 'high':
      return 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200';
    case 'medium':
      return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200';
    case 'low':
      return 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200';
    default:
      return 'bg-gray-100 text-gray-800';
  }
}

export default function Notifications() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingApprovals, setPendingApprovals] = useState<PendingApproval[]>([]);
  const [reviewAssignments, setReviewAssignments] = useState<ReviewAssignment[]>([]);
  const [pendingDisbursements, setPendingDisbursements] = useState<PendingDisbursement[]>([]);
  const [overdueLoans, setOverdueLoans] = useState<OverdueLoan[]>([]);
  const [delinquentAccounts, setDelinquentAccounts] = useState<DelinquentAccount[]>([]);
  const [importantStats, setImportantStats] = useState<ImportantStats | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);

    try {
      const [
        approvalsResult,
        reviewsResult,
        disbursementsResult,
        overdueResult,
        delinquentResult,
        statsResult,
      ] = await Promise.all([
        fetchPendingApprovals(),
        fetchReviewAssignments(),
        fetchPendingDisbursements(),
        fetchOverdueLoans(),
        fetchDelinquentAccounts(),
        fetchImportantStats(),
      ]);

      if (approvalsResult.error) {
        console.error('Error fetching pending approvals:', approvalsResult.error);
      } else {
        setPendingApprovals(approvalsResult.data || []);
      }

      if (reviewsResult.error) {
        console.error('Error fetching review assignments:', reviewsResult.error);
      } else {
        setReviewAssignments(reviewsResult.data || []);
      }

      if (disbursementsResult.error) {
        console.error('Error fetching pending disbursements:', disbursementsResult.error);
      } else {
        setPendingDisbursements(disbursementsResult.data || []);
      }

      if (overdueResult.error) {
        console.error('Error fetching overdue loans:', overdueResult.error);
      } else {
        setOverdueLoans(overdueResult.data || []);
      }

      if (delinquentResult.error) {
        console.error('Error fetching delinquent accounts:', delinquentResult.error);
      } else {
        setDelinquentAccounts(delinquentResult.data || []);
      }

      if (statsResult.error) {
        console.error('Error fetching important stats:', statsResult.error);
        setError('Failed to load some notification data');
      } else {
        setImportantStats(statsResult.data);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load notifications');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  if (loading) {
    return <PageLoader />;
  }

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight flex items-center gap-2">
            <Bell className="h-6 w-6 md:h-8 md:w-8" />
            Notifications
          </h1>
          <p className="text-sm md:text-base text-muted-foreground mt-1">
            Important messages, pending approvals, and portfolio statistics
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={loadData} className="gap-2">
          <RefreshCw className="h-4 w-4" />
          Refresh
        </Button>
      </div>

      {error && (
        <Card className="border-destructive bg-destructive/5">
          <CardContent className="pt-6">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-destructive mt-0.5" />
              <div>
                <h3 className="font-semibold text-sm text-destructive">Error</h3>
                <p className="text-sm text-muted-foreground mt-1">{error}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Important Stats Summary */}
      {importantStats && (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Pending Approvals</CardTitle>
              <CheckCircle className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-xl md:text-2xl font-bold">
                {importantStats.totalPendingApprovals}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Applications awaiting loan creation
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Review Assignments</CardTitle>
              <UserCheck className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-xl md:text-2xl font-bold">
                {importantStats.totalReviewAssignments}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Applications under review
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Pending Disbursements</CardTitle>
              <DollarSign className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-xl md:text-2xl font-bold">
                {importantStats.totalPendingDisbursements}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                MWK {formatCurrency(importantStats.totalPendingDisbursementAmount)}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Overdue Loans</CardTitle>
              <AlertTriangle className="h-4 w-4 text-destructive" />
            </CardHeader>
            <CardContent>
              <div className="text-xl md:text-2xl font-bold text-destructive">
                {importantStats.totalOverdueLoans}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                MWK {formatCurrency(importantStats.totalOverdueAmount)}
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Portfolio Health Stats */}
      {importantStats && (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Active Loans</CardTitle>
              <CreditCard className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-xl md:text-2xl font-bold">
                {importantStats.portfolioHealth.activeLoans}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Currently active loan accounts
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Portfolio</CardTitle>
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-xl md:text-2xl font-bold">
                MWK {formatCurrency(importantStats.portfolioHealth.totalPortfolio)}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Total outstanding portfolio value
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Avg. Days Overdue</CardTitle>
              <Clock className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-xl md:text-2xl font-bold">
                {importantStats.portfolioHealth.averageDaysOverdue}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Average days overdue for active loans
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Collection Rate</CardTitle>
              <TrendingDown className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-xl md:text-2xl font-bold">
                {importantStats.portfolioHealth.collectionRate}%
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Total paid vs. total amount
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Pending Approvals */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <CheckCircle className="h-5 w-5 text-green-600" />
                Pending Approvals
              </CardTitle>
              <CardDescription>
                Approved applications that need to be converted to loans
              </CardDescription>
            </div>
            {pendingApprovals.length > 0 && (
              <span className="text-sm font-medium text-muted-foreground">
                {pendingApprovals.length} pending
              </span>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {pendingApprovals.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <CheckCircle className="h-12 w-12 mx-auto mb-2 opacity-50" />
              <p>No pending approvals</p>
            </div>
          ) : (
            <div className="space-y-3">
              {pendingApprovals.slice(0, 10).map((item) => (
                <div
                  key={item.application.id}
                  className="flex items-start gap-3 p-3 rounded-lg border border-border bg-muted/50 hover:bg-muted transition-colors"
                >
                  <FileText className="h-5 w-5 text-green-600 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <Link
                        to={`/applications?application=${item.application.id}`}
                        className="font-semibold text-sm hover:underline"
                      >
                        {item.application.application_number}
                      </Link>
                      <span className="text-xs text-muted-foreground">
                        • {item.application.client.first_name} {item.application.client.last_name}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground mt-1">
                      Amount: MWK {formatCurrency(item.application.amount)} • Approved:{' '}
                      {formatDate(item.approved_at)}
                      {item.approved_by && ` by ${item.approved_by.name}`}
                    </p>
                  </div>
                </div>
              ))}
              {pendingApprovals.length > 10 && (
                <div className="text-center pt-2">
                  <Link to="/applications?status=approved">
                    <Button variant="ghost" size="sm">
                      View all {pendingApprovals.length} pending approvals
                    </Button>
                  </Link>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Review Assignments */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <UserCheck className="h-5 w-5 text-blue-600" />
                Review Assignments
              </CardTitle>
              <CardDescription>
                Applications currently under review
              </CardDescription>
            </div>
            {reviewAssignments.length > 0 && (
              <span className="text-sm font-medium text-muted-foreground">
                {reviewAssignments.length} assigned
              </span>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {reviewAssignments.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <UserCheck className="h-12 w-12 mx-auto mb-2 opacity-50" />
              <p>No review assignments</p>
            </div>
          ) : (
            <div className="space-y-3">
              {reviewAssignments.slice(0, 10).map((item) => (
                <div
                  key={item.application.id}
                  className="flex items-start gap-3 p-3 rounded-lg border border-border bg-muted/50 hover:bg-muted transition-colors"
                >
                  <FileText className="h-5 w-5 text-blue-600 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <Link
                        to={`/applications?application=${item.application.id}`}
                        className="font-semibold text-sm hover:underline"
                      >
                        {item.application.application_number}
                      </Link>
                      <span className="text-xs text-muted-foreground">
                        • {item.application.client.first_name} {item.application.client.last_name}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground mt-1">
                      Amount: MWK {formatCurrency(item.application.amount)} • Reviewer:{' '}
                      {item.reviewer ? item.reviewer.name : 'Unassigned'}
                      {item.reviewed_at && ` • Started: ${formatDate(item.reviewed_at)}`}
                    </p>
                  </div>
                </div>
              ))}
              {reviewAssignments.length > 10 && (
                <div className="text-center pt-2">
                  <Link to="/applications?status=under_review">
                    <Button variant="ghost" size="sm">
                      View all {reviewAssignments.length} review assignments
                    </Button>
                  </Link>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Pending Disbursements */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <DollarSign className="h-5 w-5 text-purple-600" />
                Pending Disbursements
              </CardTitle>
              <CardDescription>
                Approved loans awaiting disbursement
              </CardDescription>
            </div>
            {pendingDisbursements.length > 0 && (
              <span className="text-sm font-medium text-muted-foreground">
                {pendingDisbursements.length} pending
              </span>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {pendingDisbursements.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <DollarSign className="h-12 w-12 mx-auto mb-2 opacity-50" />
              <p>No pending disbursements</p>
            </div>
          ) : (
            <div className="space-y-3">
              {pendingDisbursements.slice(0, 10).map((item) => (
                <div
                  key={item.loan.id}
                  className="flex items-start gap-3 p-3 rounded-lg border border-border bg-muted/50 hover:bg-muted transition-colors"
                >
                  <CreditCard className="h-5 w-5 text-purple-600 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <Link
                        to={`/loans?loan=${item.loan.id}`}
                        className="font-semibold text-sm hover:underline"
                      >
                        {item.loan.loan_number}
                      </Link>
                      <span className="text-xs text-muted-foreground">
                        • {item.loan.client.first_name} {item.loan.client.last_name}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground mt-1">
                      Amount: MWK {formatCurrency(item.loan.principal_amount)} • Approved:{' '}
                      {formatDate(item.approved_date)} • Waiting {item.days_since_approval} days
                    </p>
                  </div>
                </div>
              ))}
              {pendingDisbursements.length > 10 && (
                <div className="text-center pt-2">
                  <Link to="/loans?status=pending">
                    <Button variant="ghost" size="sm">
                      View all {pendingDisbursements.length} pending disbursements
                    </Button>
                  </Link>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Overdue Loans */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-destructive" />
                Overdue Loans
              </CardTitle>
              <CardDescription>
                Active loans with overdue payments
              </CardDescription>
            </div>
            {overdueLoans.length > 0 && (
              <span className="text-sm font-medium text-destructive">
                {overdueLoans.length} overdue
              </span>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {overdueLoans.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <CheckCircle className="h-12 w-12 mx-auto mb-2 opacity-50" />
              <p>No overdue loans</p>
            </div>
          ) : (
            <div className="space-y-3">
              {overdueLoans.slice(0, 10).map((item) => (
                <div
                  key={item.loan.id}
                  className="flex items-start gap-3 p-3 rounded-lg border border-destructive/20 bg-destructive/5 hover:bg-destructive/10 transition-colors"
                >
                  <AlertTriangle className="h-5 w-5 text-destructive mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <Link
                        to={`/loans?loan=${item.loan.id}`}
                        className="font-semibold text-sm hover:underline text-destructive"
                      >
                        {item.loan.loan_number}
                      </Link>
                      <span className="text-xs text-muted-foreground">
                        • {item.loan.client.first_name} {item.loan.client.last_name}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground mt-1">
                      Outstanding: MWK {formatCurrency(item.loan.total_outstanding)} •{' '}
                      {item.days_overdue} days overdue • Next payment:{' '}
                      {formatDate(item.next_payment_date)}
                    </p>
                  </div>
                </div>
              ))}
              {overdueLoans.length > 10 && (
                <div className="text-center pt-2">
                  <Link to="/loans?overdue=true">
                    <Button variant="ghost" size="sm">
                      View all {overdueLoans.length} overdue loans
                    </Button>
                  </Link>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Delinquent Accounts */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <XCircle className="h-5 w-5 text-red-600" />
                Delinquent Accounts
              </CardTitle>
              <CardDescription>
                Loans with significant delinquency (30+ days overdue)
              </CardDescription>
            </div>
            {delinquentAccounts.length > 0 && (
              <span className="text-sm font-medium text-destructive">
                {delinquentAccounts.length} delinquent
              </span>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {delinquentAccounts.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <CheckCircle className="h-12 w-12 mx-auto mb-2 opacity-50" />
              <p>No delinquent accounts</p>
            </div>
          ) : (
            <div className="space-y-3">
              {delinquentAccounts.slice(0, 10).map((item) => (
                <div
                  key={item.loan.id}
                  className={cn(
                    'flex items-start gap-3 p-3 rounded-lg border hover:bg-muted transition-colors',
                    item.delinquency_severity === 'critical'
                      ? 'border-red-500 bg-red-50 dark:bg-red-950'
                      : item.delinquency_severity === 'high'
                      ? 'border-orange-500 bg-orange-50 dark:bg-orange-950'
                      : item.delinquency_severity === 'medium'
                      ? 'border-yellow-500 bg-yellow-50 dark:bg-yellow-950'
                      : 'border-blue-500 bg-blue-50 dark:bg-blue-950'
                  )}
                >
                  <XCircle
                    className={cn('h-5 w-5 mt-0.5', getDelinquencyColor(item.delinquency_severity))}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <Link
                        to={`/loans?loan=${item.loan.id}`}
                        className={cn(
                          'font-semibold text-sm hover:underline',
                          getDelinquencyColor(item.delinquency_severity)
                        )}
                      >
                        {item.loan.loan_number}
                      </Link>
                      <span className="text-xs text-muted-foreground">
                        • {item.loan.client.first_name} {item.loan.client.last_name}
                      </span>
                      <span
                        className={cn(
                          'text-xs px-2 py-0.5 rounded',
                          getDelinquencyBadgeColor(item.delinquency_severity)
                        )}
                      >
                        {item.delinquency_severity.toUpperCase()}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground mt-1">
                      Outstanding: MWK {formatCurrency(item.total_outstanding)} •{' '}
                      {item.days_overdue} days overdue
                    </p>
                  </div>
                </div>
              ))}
              {delinquentAccounts.length > 10 && (
                <div className="text-center pt-2">
                  <Link to="/loans?delinquent=true">
                    <Button variant="ghost" size="sm">
                      View all {delinquentAccounts.length} delinquent accounts
                    </Button>
                  </Link>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

