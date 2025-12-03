import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  mockKPIData,
  mockDisbursementsData,
  mockRepaymentsData,
  mockAlerts,
  mockRecentActivities,
  formatCurrency,
  formatCurrencyWithoutCode,
  formatNumber,
} from '@/data/mockDashboardData';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import {
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  CheckCircle,
  Clock,
  XCircle,
  CreditCard,
  Receipt,
  FileText,
  UserPlus,
  DollarSign,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { FloatingActionButton } from '@/components/FloatingActionButton';
import { useAuth } from '@/contexts/AuthContext';
import { getAccessibleDashboardSections } from '@/lib/rbac';

export default function Dashboard() {
  const { userProfile, user } = useAuth();
  const sections = getAccessibleDashboardSections(userProfile?.role);

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Dashboard</h1>
        <p className="text-sm md:text-base text-muted-foreground">
          Overview of your microfinance portfolio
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

      {/* KPI Tiles */}
      {sections.showKPIs && (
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

      {/* Charts Section */}
      {sections.showCharts && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Disbursements Trend</CardTitle>
              <CardDescription>Monthly disbursement amounts</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="h-[250px] md:h-[300px] min-h-[250px] w-full">
                <ResponsiveContainer width="100%" height={300} minHeight={250}>
                  <LineChart data={mockDisbursementsData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 10 }}
                      angle={-45}
                      textAnchor="end"
                      height={60}
                    />
                    <YAxis
                      tick={{ fontSize: 10 }}
                      tickFormatter={(value) => `${(value / 1000000).toFixed(1)}M`}
                    />
                    <Tooltip
                      formatter={(value: number) => formatCurrency(value)}
                      labelStyle={{ color: '#000' }}
                    />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="value"
                      stroke="hsl(var(--primary))"
                      strokeWidth={2}
                      name="Disbursements"
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Repayments Trend</CardTitle>
              <CardDescription>Monthly repayment amounts</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="h-[250px] md:h-[300px] min-h-[250px] w-full">
                <ResponsiveContainer width="100%" height={300} minHeight={250}>
                  <LineChart data={mockRepaymentsData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 10 }}
                      angle={-45}
                      textAnchor="end"
                      height={60}
                    />
                    <YAxis
                      tick={{ fontSize: 10 }}
                      tickFormatter={(value) => `${(value / 1000000).toFixed(1)}M`}
                    />
                  <Tooltip
                    formatter={(value: number) => formatCurrency(value)}
                    labelStyle={{ color: '#000' }}
                  />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="value"
                    stroke="hsl(var(--secondary))"
                    strokeWidth={2}
                    name="Repayments"
                  />
                </LineChart>
                </ResponsiveContainer>
              </div>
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
                <div className="space-y-3">
                  {mockRecentActivities.map((activity) => {
                    let Icon = Clock;
                    let iconColor = 'text-muted-foreground';
                    
                    switch (activity.type) {
                      case 'payment':
                        Icon = Receipt;
                        iconColor = 'text-green-600';
                        break;
                      case 'loan':
                        Icon = CreditCard;
                        iconColor = 'text-blue-600';
                        break;
                      case 'application':
                        Icon = FileText;
                        iconColor = 'text-purple-600';
                        break;
                      case 'client':
                        Icon = UserPlus;
                        iconColor = 'text-orange-600';
                        break;
                      case 'disbursement':
                        Icon = DollarSign;
                        iconColor = 'text-primary';
                        break;
                    }

                    return (
                      <div
                        key={activity.id}
                        className="flex items-start gap-3 p-3 rounded-lg border border-border bg-muted/50"
                      >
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
                              {activity.timestamp}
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
                  })}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Alerts */}
          {sections.showAlerts && (
            <Card>
              <CardHeader>
                <CardTitle>Alerts</CardTitle>
                <CardDescription>Items requiring attention</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {mockAlerts.map((alert) => (
                    <div
                      key={alert.id}
                      className={cn(
                        'flex items-start gap-3 p-3 rounded-lg border',
                        alert.priority === 'high'
                          ? 'border-destructive bg-destructive/5'
                          : alert.priority === 'medium'
                          ? 'border-secondary bg-secondary/5'
                          : 'border-border bg-muted/50'
                      )}
                    >
                      <div className="mt-0.5">
                        {alert.type === 'overdue' && (
                          <AlertTriangle
                            className={cn(
                              'h-5 w-5',
                              alert.priority === 'high'
                                ? 'text-destructive'
                                : 'text-secondary'
                            )}
                          />
                        )}
                        {alert.type === 'reconciliation' && (
                          <XCircle className="h-5 w-5 text-destructive" />
                        )}
                        {alert.type === 'approval' && (
                          <Clock className="h-5 w-5 text-secondary" />
                        )}
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <h4 className="font-semibold text-sm">{alert.title}</h4>
                          {alert.count && (
                            <span className="text-xs text-muted-foreground">
                              ({alert.count})
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-muted-foreground mt-1">
                          {alert.description}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Floating Action Button */}
      <FloatingActionButton />
    </div>
  );
}

