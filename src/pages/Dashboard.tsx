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
  mockKPIData,
  formatCurrencyWithoutCode,
  formatNumber,
} from '@/data/mockDashboardData';
import {
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  CheckCircle,
  Clock,
  XCircle,
  Receipt,
  FileText,
  UserPlus,
  DollarSign,
  UserCheck,
  Bell,
  RefreshCw,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import { getAccessibleDashboardSections } from '@/lib/rbac';
import { PageLoader } from '@/components/ui/PageLoader';
import {
  fetchPendingApprovals,
  fetchReviewAssignments,
  fetchPendingDisbursements,
  fetchOverdueLoans,
  fetchDelinquentAccounts,
  fetchImportantStats,
  fetchRecentActivities,
  type PendingApproval,
  type ReviewAssignment,
  type PendingDisbursement,
  type OverdueLoan,
  type DelinquentAccount,
  type ImportantStats,
  type RecentActivity,
} from '@/lib/notifications';

// Utility functions (removed unused helpers)

export default function Dashboard() {
  const { userProfile, user } = useAuth();
  const sections = getAccessibleDashboardSections(userProfile?.role);
  
  // Notification state
  const [loadingNotifications, setLoadingNotifications] = useState(true);
  const [notificationError, setNotificationError] = useState<string | null>(null);
  const [pendingApprovals, setPendingApprovals] = useState<PendingApproval[]>([]);
  const [reviewAssignments, setReviewAssignments] = useState<ReviewAssignment[]>([]);
  const [pendingDisbursements, setPendingDisbursements] = useState<PendingDisbursement[]>([]);
  const [overdueLoans, setOverdueLoans] = useState<OverdueLoan[]>([]);
  const [delinquentAccounts, setDelinquentAccounts] = useState<DelinquentAccount[]>([]);
  const [importantStats, setImportantStats] = useState<ImportantStats | null>(null);
  
  // Recent activities state
  const [recentActivities, setRecentActivities] = useState<RecentActivity[]>([]);
  const [loadingActivities, setLoadingActivities] = useState(true);

  const loadNotifications = async () => {
    setLoadingNotifications(true);
    setNotificationError(null);

    try {
      const [
        approvalsResult,
        reviewsResult,
        disbursementsResult,
        overdueResult,
        delinquentResult,
        statsResult,
        activitiesResult,
      ] = await Promise.all([
        fetchPendingApprovals(),
        fetchReviewAssignments(),
        fetchPendingDisbursements(),
        fetchOverdueLoans(),
        fetchDelinquentAccounts(),
        fetchImportantStats(),
        fetchRecentActivities(10),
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
        setNotificationError('Failed to load some notification data');
      } else {
        setImportantStats(statsResult.data);
      }

      if (activitiesResult.error) {
        console.error('Error fetching recent activities:', activitiesResult.error);
      } else {
        setRecentActivities(activitiesResult.data || []);
      }
    } catch (err: any) {
      setNotificationError(err.message || 'Failed to load notifications');
    } finally {
      setLoadingNotifications(false);
      setLoadingActivities(false);
    }
  };

  useEffect(() => {
    loadNotifications();
  }, []);

  // Show full page loader on initial load (when both are loading and we have no data yet)
  const isInitialLoad = loadingNotifications && loadingActivities && importantStats === null && recentActivities.length === 0;

  if (isInitialLoad) {
    return <PageLoader />;
  }

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight flex items-center gap-2">
          <Bell className="h-6 w-6 md:h-8 md:w-8" />
          Dashboard
        </h1>
        <p className="text-sm md:text-base text-muted-foreground">
          Overview of your microfinance portfolio and important notifications
        </p>
      </div>

      {/* Profile Loading Warning */}
      {user && !userProfile && (
        <Card className="border-yellow-500 bg-yellow-50 dark:bg-yellow-950">
          <CardContent className="pt-6">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-yellow-600 mt-0.5" />
              <div className="flex-1">
                <h3 className="font-semibold text-sm text-yellow-900 dark:text-yellow-100">
                  User Profile Not Loaded
                </h3>
                <p className="text-sm text-yellow-800 dark:text-yellow-200 mt-1">
                  Role-based features are disabled. To enable them, run this SQL in your Supabase SQL Editor:
                </p>
                <code className="block mt-2 p-2 bg-yellow-100 dark:bg-yellow-900 rounded text-xs text-yellow-900 dark:text-yellow-100">
                  CREATE POLICY "Users can read own profile" ON users FOR SELECT USING (auth.uid() = id);
                </code>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Notification Summary Cards */}
      {importantStats && (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Card className={cn(pendingApprovals.length > 0 && "border-green-500 bg-green-50 dark:bg-green-950")}>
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

          <Card className={cn(reviewAssignments.length > 0 && "border-blue-500 bg-blue-50 dark:bg-blue-950")}>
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

          <Card className={cn(pendingDisbursements.length > 0 && "border-purple-500 bg-purple-50 dark:bg-purple-950")}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Pending Disbursements</CardTitle>
              <DollarSign className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-xl md:text-2xl font-bold">
                {importantStats.totalPendingDisbursements}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                MWK {formatCurrencyWithoutCode(importantStats.totalPendingDisbursementAmount)}
              </p>
            </CardContent>
          </Card>

          <Card className={cn(overdueLoans.length > 0 && "border-destructive bg-destructive/5")}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Overdue Loans</CardTitle>
              <AlertTriangle className="h-4 w-4 text-destructive" />
            </CardHeader>
            <CardContent>
              <div className="text-xl md:text-2xl font-bold text-destructive">
                {importantStats.totalOverdueLoans}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                MWK {formatCurrencyWithoutCode(importantStats.totalOverdueAmount)}
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Portfolio KPI Tiles */}
      {sections.showKPIs && importantStats && (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Portfolio</CardTitle>
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-xl md:text-2xl font-bold">
                MWK {formatCurrencyWithoutCode(importantStats.portfolioHealth.totalPortfolio)}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Total outstanding portfolio value
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Active Loans</CardTitle>
              <CheckCircle className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-xl md:text-2xl font-bold">
                {formatNumber(importantStats.portfolioHealth.activeLoans)}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Currently active loan accounts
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

      {/* Fallback to mock data if notifications not loaded */}
      {sections.showKPIs && !importantStats && (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Portfolio</CardTitle>
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-xl md:text-2xl font-bold">
                MWK {formatCurrencyWithoutCode(mockKPIData.totalPortfolio)}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Total outstanding portfolio value
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Active Loans</CardTitle>
              <CheckCircle className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-xl md:text-2xl font-bold">
                {formatNumber(mockKPIData.activeLoans)}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Currently active loan accounts
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Disbursed MTD</CardTitle>
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-xl md:text-2xl font-bold">
                MWK {formatCurrencyWithoutCode(mockKPIData.disbursedMTD)}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Month to date disbursements
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Repayments MTD</CardTitle>
              <TrendingDown className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-xl md:text-2xl font-bold">
                MWK {formatCurrencyWithoutCode(mockKPIData.repaymentsMTD)}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Month to date repayments
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Recent Activities and Alerts */}
      {(sections.showActivities || sections.showAlerts) && (
        <div className="grid gap-4 md:grid-cols-2">
          {/* Recent Activities */}
          {sections.showActivities && (
            <Card>
              <CardHeader>
                <CardTitle>Recent Activities</CardTitle>
                <CardDescription>Latest system activities and updates</CardDescription>
              </CardHeader>
              <CardContent>
                {loadingActivities ? (
                  <div className="flex items-center justify-center py-8">
                    <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" />
                  </div>
                ) : recentActivities.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <Clock className="h-12 w-12 mx-auto mb-2 opacity-50" />
                    <p>No recent activities</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {recentActivities.map((activity) => {
                      let Icon = Clock;
                      let iconColor = 'text-muted-foreground';
                      
                      switch (activity.type) {
                        case 'payment':
                          Icon = Receipt;
                          iconColor = 'text-green-600';
                          break;
                        case 'loan':
                        case 'disbursement':
                          Icon = DollarSign;
                          iconColor = 'text-primary';
                          break;
                        case 'application':
                          Icon = FileText;
                          iconColor = 'text-purple-600';
                          break;
                        case 'client':
                          Icon = UserPlus;
                          iconColor = 'text-orange-600';
                          break;
                      }

                      // Determine link based on entity type
                      let linkTo = '';
                      if (activity.entityType === 'repayment' && activity.entityId) {
                        linkTo = `/repayments?repayment=${activity.entityId}`;
                      } else if (activity.entityType === 'loan' && activity.entityId) {
                        linkTo = `/loans?loan=${activity.entityId}`;
                      } else if (activity.entityType === 'application' && activity.entityId) {
                        linkTo = `/applications?application=${activity.entityId}`;
                      } else if (activity.entityType === 'client' && activity.entityId) {
                        linkTo = `/clients?client=${activity.entityId}`;
                      }

                      const activityContent = (
                        <div className="flex items-start gap-3 p-3 rounded-lg border border-border bg-muted/50 hover:bg-muted transition-colors">
                          <div className={cn('mt-0.5', iconColor)}>
                            <Icon className="h-5 w-5" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <h4 className="font-semibold text-sm">{activity.title}</h4>
                            </div>
                            <p className="text-sm text-muted-foreground mt-1">
                              {activity.description}
                            </p>
                            <div className="flex items-center gap-2 mt-2">
                              <span className="text-xs text-muted-foreground">
                                {activity.relativeTime}
                              </span>
                              {activity.user && (
                                <>
                                  <span className="text-xs text-muted-foreground">•</span>
                                  <span className="text-xs text-muted-foreground">
                                    {activity.user}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      );

                      return linkTo ? (
                        <Link key={activity.id} to={linkTo}>
                          {activityContent}
                        </Link>
                      ) : (
                        <div key={activity.id}>
                          {activityContent}
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Alerts / Notifications */}
          {sections.showAlerts && (
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>Important Notifications</CardTitle>
                    <CardDescription>Items requiring immediate attention</CardDescription>
                  </div>
                  {(pendingApprovals.length > 0 || reviewAssignments.length > 0 || pendingDisbursements.length > 0 || overdueLoans.length > 0 || delinquentAccounts.length > 0) && (
                    <Link to="/notifications">
                      <Button variant="ghost" size="sm" className="text-xs">
                        View All
                      </Button>
                    </Link>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                {loadingNotifications ? (
                  <div className="flex items-center justify-center py-8">
                    <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" />
                  </div>
                ) : notificationError ? (
                  <div className="text-center py-4 text-sm text-muted-foreground">
                    {notificationError}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {/* Pending Approvals */}
                    {pendingApprovals.length > 0 && (
                      <div className="flex items-start gap-3 p-3 rounded-lg border border-green-500 bg-green-50 dark:bg-green-950">
                        <CheckCircle className="h-5 w-5 text-green-600 mt-0.5" />
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <h4 className="font-semibold text-sm">Pending Approvals</h4>
                            <span className="text-xs text-muted-foreground">
                              ({pendingApprovals.length})
                            </span>
                          </div>
                          <p className="text-sm text-muted-foreground mt-1">
                            {pendingApprovals.length} approved application{pendingApprovals.length !== 1 ? 's' : ''} need to be converted to loans
                          </p>
                          {pendingApprovals.length > 0 && (
                            <Link to="/applications?status=approved">
                              <Button variant="ghost" size="sm" className="mt-2 text-xs h-7">
                                View Applications →
                              </Button>
                            </Link>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Review Assignments */}
                    {reviewAssignments.length > 0 && (
                      <div className="flex items-start gap-3 p-3 rounded-lg border border-blue-500 bg-blue-50 dark:bg-blue-950">
                        <UserCheck className="h-5 w-5 text-blue-600 mt-0.5" />
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <h4 className="font-semibold text-sm">Review Assignments</h4>
                            <span className="text-xs text-muted-foreground">
                              ({reviewAssignments.length})
                            </span>
                          </div>
                          <p className="text-sm text-muted-foreground mt-1">
                            {reviewAssignments.length} application{reviewAssignments.length !== 1 ? 's' : ''} currently under review
                          </p>
                          <Link to="/applications?status=under_review">
                            <Button variant="ghost" size="sm" className="mt-2 text-xs h-7">
                              View Applications →
                            </Button>
                          </Link>
                        </div>
                      </div>
                    )}

                    {/* Pending Disbursements */}
                    {pendingDisbursements.length > 0 && (
                      <div className="flex items-start gap-3 p-3 rounded-lg border border-purple-500 bg-purple-50 dark:bg-purple-950">
                        <DollarSign className="h-5 w-5 text-purple-600 mt-0.5" />
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <h4 className="font-semibold text-sm">Pending Disbursements</h4>
                            <span className="text-xs text-muted-foreground">
                              ({pendingDisbursements.length})
                            </span>
                          </div>
                          <p className="text-sm text-muted-foreground mt-1">
                            {pendingDisbursements.length} approved loan{pendingDisbursements.length !== 1 ? 's' : ''} awaiting disbursement
                          </p>
                          <Link to="/loans?status=pending">
                            <Button variant="ghost" size="sm" className="mt-2 text-xs h-7">
                              View Loans →
                            </Button>
                          </Link>
                        </div>
                      </div>
                    )}

                    {/* Overdue Loans */}
                    {overdueLoans.length > 0 && (
                      <div className="flex items-start gap-3 p-3 rounded-lg border border-destructive bg-destructive/5">
                        <AlertTriangle className="h-5 w-5 text-destructive mt-0.5" />
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <h4 className="font-semibold text-sm text-destructive">Overdue Loans</h4>
                            <span className="text-xs text-muted-foreground">
                              ({overdueLoans.length})
                            </span>
                          </div>
                          <p className="text-sm text-muted-foreground mt-1">
                            {overdueLoans.length} active loan{overdueLoans.length !== 1 ? 's' : ''} with overdue payments requiring immediate attention
                          </p>
                          <Link to="/loans?overdue=true">
                            <Button variant="ghost" size="sm" className="mt-2 text-xs h-7">
                              View Loans →
                            </Button>
                          </Link>
                        </div>
                      </div>
                    )}

                    {/* Delinquent Accounts */}
                    {delinquentAccounts.filter(d => d.delinquency_severity === 'critical' || d.delinquency_severity === 'high').length > 0 && (
                      <div className="flex items-start gap-3 p-3 rounded-lg border border-red-500 bg-red-50 dark:bg-red-950">
                        <XCircle className="h-5 w-5 text-red-600 mt-0.5" />
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <h4 className="font-semibold text-sm text-red-600">Critical Delinquent Accounts</h4>
                            <span className="text-xs text-muted-foreground">
                              ({delinquentAccounts.filter(d => d.delinquency_severity === 'critical' || d.delinquency_severity === 'high').length})
                            </span>
                          </div>
                          <p className="text-sm text-muted-foreground mt-1">
                            {delinquentAccounts.filter(d => d.delinquency_severity === 'critical' || d.delinquency_severity === 'high').length} loan{delinquentAccounts.filter(d => d.delinquency_severity === 'critical' || d.delinquency_severity === 'high').length !== 1 ? 's' : ''} with high/critical delinquency (60+ days overdue)
                          </p>
                          <Link to="/loans?delinquent=true">
                            <Button variant="ghost" size="sm" className="mt-2 text-xs h-7">
                              View Loans →
                            </Button>
                          </Link>
                        </div>
                      </div>
                    )}

                    {/* No alerts */}
                    {pendingApprovals.length === 0 && 
                     reviewAssignments.length === 0 && 
                     pendingDisbursements.length === 0 && 
                     overdueLoans.length === 0 && 
                     delinquentAccounts.filter(d => d.delinquency_severity === 'critical' || d.delinquency_severity === 'high').length === 0 && (
                      <div className="text-center py-8 text-muted-foreground">
                        <CheckCircle className="h-12 w-12 mx-auto mb-2 opacity-50" />
                        <p>No urgent notifications</p>
                        <p className="text-xs mt-1">All systems operating normally</p>
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

