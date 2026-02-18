import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCircle2,
  CircleDollarSign,
  FileText,
  Landmark,
  Receipt,
  RefreshCw,
  Send,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import {
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { PageLoader } from '@/components/ui/PageLoader';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import { getAccessibleDashboardSections } from '@/lib/rbac';
import {
  fetchDashboardSnapshot,
  type DashboardAlert,
  type DashboardEvent,
  type DashboardKpi,
  type DashboardSnapshot,
  type HighRiskLoanRow,
} from '@/lib/dashboard';

function formatCurrency(value: number): string {
  return `MWK ${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)}`;
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(value);
}

function formatByType(value: number, type: DashboardKpi['format']): string {
  if (type === 'currency') return formatCurrency(value);
  if (type === 'percent') return `${value.toFixed(2)}%`;
  return formatNumber(value);
}

function severityClasses(alert: DashboardAlert): string {
  if (alert.severity === 'critical') return 'border-red-300 bg-red-50/70 dark:bg-red-950/30';
  if (alert.severity === 'warning') return 'border-amber-300 bg-amber-50/70 dark:bg-amber-950/30';
  return 'border-border bg-muted/30';
}

function riskCellClass(row: HighRiskLoanRow): string {
  if (row.severity === 'red') return 'text-red-600 font-semibold';
  if (row.severity === 'amber') return 'text-amber-600 font-semibold';
  return 'text-muted-foreground';
}

function activityIcon(eventType: DashboardEvent['type']) {
  switch (eventType) {
    case 'loan_approved':
      return FileText;
    case 'loan_disbursed':
      return CircleDollarSign;
    case 'penalty_applied':
      return ShieldAlert;
    case 'notice_issued':
      return AlertTriangle;
    case 'payment_received':
      return Receipt;
    case 'loan_closed':
      return CheckCircle2;
    default:
      return Bell;
  }
}

function KpiCard({ kpi }: { kpi: DashboardKpi }) {
  return (
    <Card className="border-slate-200/80 bg-gradient-to-br from-white to-slate-50 dark:from-background dark:to-background">
      <CardHeader className="pb-2">
        <CardDescription className="text-xs">{kpi.label}</CardDescription>
        <CardTitle className="text-base md:text-lg">{formatByType(kpi.value, kpi.format)}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex items-center gap-1 text-xs">
          <span className="text-muted-foreground">
            {kpi.changePct >= 0 ? '+' : ''}{kpi.changePct.toFixed(1)}%
          </span>
          <span className="text-muted-foreground">vs previous period</span>
        </div>
      </CardContent>
    </Card>
  );
}

export default function Dashboard() {
  const { user, userProfile } = useAuth();
  const sections = getAccessibleDashboardSections(userProfile?.role);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);

  useEffect(() => {
    let mounted = true;

    const load = async () => {
      setLoading(true);
      setError(null);
      const { data, error: dashboardError } = await fetchDashboardSnapshot(userProfile);
      if (!mounted) return;

      if (dashboardError) {
        setError(dashboardError.message || 'Failed to load dashboard data');
        setSnapshot(null);
      } else {
        setSnapshot(data);
      }
      setLoading(false);
    };

    load();
    return () => {
      mounted = false;
    };
  }, [userProfile]);

  const quickActions = useMemo(
    () => [
      { label: 'Create Loan', to: '/applications?status=approved', icon: FileText },
      { label: 'Record Payment', to: '/repayments', icon: Receipt },
      { label: 'Send Statement', to: '/communications', icon: Send },
      { label: 'Generate Report', to: '/reports', icon: Landmark },
    ],
    [],
  );

  const monthlyCollectionsComparison = useMemo(() => {
    if (!snapshot) {
      return {
        data: [] as Array<{
          day: string;
          expectedCumulative: number;
          actualCumulative: number;
        }>,
        expectedTotal: 0,
        actualTotal: 0,
      };
    }

    const latestDate = snapshot.collectionsSeries[snapshot.collectionsSeries.length - 1]?.date ?? new Date().toISOString().slice(0, 10);
    const monthKey = latestDate.slice(0, 7);
    const thisMonthSeries = snapshot.collectionsSeries.filter((row) => row.date.startsWith(monthKey));

    let expectedRunning = 0;
    let actualRunning = 0;

    const data = thisMonthSeries.map((row) => {
      expectedRunning += Number(row.expected || 0);
      actualRunning += Number(row.actual || 0);
      return {
        day: String(Number(row.date.slice(8, 10))),
        expectedCumulative: expectedRunning,
        actualCumulative: actualRunning,
      };
    });

    return {
      data,
      expectedTotal: expectedRunning,
      actualTotal: actualRunning,
    };
  }, [snapshot]);

  if (loading) {
    return <PageLoader />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight md:text-3xl">
            <Bell className="h-6 w-6 md:h-8 md:w-8" />
            Dashboard
          </h1>
          <p className="text-sm text-muted-foreground md:text-base">
            Executive, risk, and collections overview for day-to-day decisions
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {quickActions.map((action) => (
            <Link key={action.label} to={action.to}>
              <Button variant="outline" className="w-full justify-start gap-2">
                <action.icon className="h-4 w-4" />
                <span className="truncate">{action.label}</span>
              </Button>
            </Link>
          ))}
        </div>
      </div>

      {user && !userProfile && (
        <Card className="border-yellow-500 bg-yellow-50 dark:bg-yellow-950">
          <CardContent className="pt-6">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 text-yellow-600" />
              <div className="flex-1">
                <h3 className="text-sm font-semibold text-yellow-900 dark:text-yellow-100">User profile not loaded</h3>
                <p className="mt-1 text-sm text-yellow-800 dark:text-yellow-200">Role-scoped dashboard view may be incomplete.</p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {error && (
        <Card className="border-red-300 bg-red-50/80 dark:bg-red-950/20">
          <CardContent className="pt-6">
            <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
          </CardContent>
        </Card>
      )}

      {!snapshot || !sections.showKPIs ? null : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {snapshot.kpis
              .filter((kpi) => ![
                'loans_in_arrears',
                'par30',
                'cash_collected_today',
                'collections_this_month',
              ].includes(kpi.key))
              .map((kpi) => (
              <KpiCard key={kpi.key} kpi={kpi} />
            ))}
          </div>

          <div className="grid gap-4 xl:grid-cols-5">
            <Card className="xl:col-span-2">
              <CardHeader>
                <CardTitle>Risk Aging Buckets</CardTitle>
                <CardDescription>Grace and arrears distribution across active loans</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-[280px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={snapshot.agingBuckets as any}
                        dataKey="count"
                        nameKey="label"
                        innerRadius={60}
                        outerRadius={104}
                        paddingAngle={2}
                      >
                        {snapshot.agingBuckets.map((bucket) => (
                          <Cell key={bucket.label} fill={bucket.color} />
                        ))}
                      </Pie>
                      <RechartsTooltip formatter={(value: number, _name, item: any) => [`${value} loans`, item?.payload?.label || 'Bucket']} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {snapshot.agingBuckets.map((bucket) => (
                    <div key={bucket.label} className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
                      <div className="flex items-center gap-2">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: bucket.color }} />
                        <span>{bucket.label}</span>
                      </div>
                      <span className="font-medium">{bucket.count}</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card className="xl:col-span-3">
              <CardHeader>
                <CardTitle>Collections This Month: Expected vs Actual</CardTitle>
                <CardDescription>Cumulative month-to-date trend (easy target tracking)</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="mb-4 grid gap-2 sm:grid-cols-3">
                  <div className="rounded-md border bg-muted/20 px-3 py-2">
                    <p className="text-xs text-muted-foreground">Expected (MTD)</p>
                    <p className="text-sm font-semibold">{formatCurrency(monthlyCollectionsComparison.expectedTotal)}</p>
                  </div>
                  <div className="rounded-md border bg-muted/20 px-3 py-2">
                    <p className="text-xs text-muted-foreground">Actual (MTD)</p>
                    <p className="text-sm font-semibold">{formatCurrency(monthlyCollectionsComparison.actualTotal)}</p>
                  </div>
                  <div className="rounded-md border bg-muted/20 px-3 py-2">
                    <p className="text-xs text-muted-foreground">Gap</p>
                    <p className={cn(
                      'text-sm font-semibold',
                      monthlyCollectionsComparison.actualTotal >= monthlyCollectionsComparison.expectedTotal ? 'text-emerald-600' : 'text-red-600',
                    )}>
                      {formatCurrency(monthlyCollectionsComparison.actualTotal - monthlyCollectionsComparison.expectedTotal)}
                    </p>
                  </div>
                </div>
                <div className="h-[320px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={monthlyCollectionsComparison.data} margin={{ top: 12, right: 16, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="day" tickFormatter={(value) => `Day ${value}`} tickLine={false} axisLine={false} />
                      <YAxis tickLine={false} axisLine={false} />
                      <RechartsTooltip formatter={(value: number) => [formatCurrency(Number(value || 0)), 'Amount']} />
                      <Line type="monotone" dataKey="expectedCumulative" name="Expected (Cumulative)" stroke="#2563eb" strokeWidth={2.5} dot={false} />
                      <Line type="monotone" dataKey="actualCumulative" name="Actual (Cumulative)" stroke="#16a34a" strokeWidth={2.5} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 xl:grid-cols-5">
            <Card className="xl:col-span-3 flex w-full min-w-0 flex-col xl:h-[520px]">
              <CardHeader>
                <CardTitle>High-Risk Loans</CardTitle>
                <CardDescription>Risk % = (Outstanding + Penalties) / Collateral Value</CardDescription>
              </CardHeader>
              <CardContent className="min-h-0 xl:flex-1">
                <div className="w-full min-w-0 rounded-md border overflow-auto max-h-[55vh] xl:h-full xl:max-h-none">
                  <Table className="min-w-[760px]">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Client</TableHead>
                        <TableHead>Loan ID</TableHead>
                        <TableHead className="text-right">Days Overdue</TableHead>
                        <TableHead className="text-right">Outstanding</TableHead>
                        <TableHead className="text-right">Penalties</TableHead>
                        <TableHead className="text-right">Collateral</TableHead>
                        <TableHead className="text-right">Risk %</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {snapshot.highRiskLoans.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">No high-risk loans found</TableCell>
                        </TableRow>
                      ) : (
                        snapshot.highRiskLoans.map((loan) => (
                          <TableRow key={loan.loanId}>
                            <TableCell>{loan.clientName}</TableCell>
                            <TableCell>
                              <Link to={`/loans/${loan.loanId}`} className="text-primary hover:underline">
                                {loan.loanNumber}
                              </Link>
                            </TableCell>
                            <TableCell className="text-right">{loan.daysOverdue}</TableCell>
                            <TableCell className="text-right">{formatCurrency(loan.outstanding)}</TableCell>
                            <TableCell className="text-right">{formatCurrency(loan.penalties)}</TableCell>
                            <TableCell className="text-right">{formatCurrency(loan.collateralValue)}</TableCell>
                            <TableCell className={cn('text-right', riskCellClass(loan))}>{loan.riskPct.toFixed(1)}%</TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>

            <Card className="xl:col-span-2 flex w-full min-w-0 flex-col xl:h-[520px]">
              <CardHeader>
                <CardTitle>Loan Activity Feed</CardTitle>
                <CardDescription>Recent system events and automation actions</CardDescription>
              </CardHeader>
              <CardContent className="min-h-0 xl:flex-1">
                <div className="w-full min-w-0 space-y-2 overflow-y-auto pr-1 max-h-[55vh] xl:h-full xl:max-h-none">
                  {snapshot.activityFeed.length === 0 ? (
                    <div className="py-8 text-center text-muted-foreground">No recent events</div>
                  ) : (
                    snapshot.activityFeed.map((event) => {
                      const Icon = activityIcon(event.type);
                      const content = (
                        <div className="flex items-start gap-3 rounded-md border bg-muted/30 p-3">
                          <Icon className="mt-0.5 h-4 w-4 text-primary" />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium">{event.title}</p>
                            <p className="line-clamp-2 text-xs text-muted-foreground">{event.description}</p>
                            <p className="mt-1 text-xs text-muted-foreground">{event.relativeTime}</p>
                          </div>
                        </div>
                      );

                      return event.to ? (
                        <Link key={event.id} to={event.to}>{content}</Link>
                      ) : (
                        <div key={event.id}>{content}</div>
                      );
                    })
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 xl:grid-cols-5">
            <Card className="xl:col-span-2 flex w-full min-w-0 flex-col xl:h-[520px]">
              <CardHeader>
                <CardTitle>Tasks & Alerts</CardTitle>
                <CardDescription>Click any alert to open the related workflow</CardDescription>
              </CardHeader>
              <CardContent className="min-h-0 xl:flex-1">
                <div className="w-full min-w-0 space-y-2 overflow-y-auto pr-1 max-h-[55vh] xl:h-full xl:max-h-none">
                  {snapshot.alerts.map((alert) => (
                    <Link key={alert.key} to={alert.to}>
                      <div className={cn('rounded-md border px-3 py-3 transition-colors hover:bg-muted/40', severityClasses(alert))}>
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-medium">{alert.title}</p>
                          <span className="rounded-full bg-background px-2 py-0.5 text-xs font-semibold">{alert.count}</span>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">{alert.description}</p>
                      </div>
                    </Link>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card className="xl:col-span-3 flex w-full min-w-0 flex-col xl:h-[520px]">
              <CardHeader>
                <CardTitle>Collector Performance</CardTitle>
                <CardDescription>Daily and month-to-date collection performance by officer</CardDescription>
              </CardHeader>
              <CardContent className="min-h-0 xl:flex-1">
                <div className="w-full min-w-0 rounded-md border overflow-auto max-h-[55vh] xl:h-full xl:max-h-none">
                  <Table className="min-w-[680px]">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Officer</TableHead>
                        <TableHead className="text-right">Assigned Loans</TableHead>
                        <TableHead className="text-right">Collected Today</TableHead>
                        <TableHead className="text-right">Monthly Target</TableHead>
                        <TableHead className="text-right">Achievement %</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {snapshot.collectorPerformance.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">No collector performance data yet</TableCell>
                        </TableRow>
                      ) : (
                        snapshot.collectorPerformance.map((row) => (
                          <TableRow key={row.officerId}>
                            <TableCell>{row.officerName}</TableCell>
                            <TableCell className="text-right">{formatNumber(row.assignedLoans)}</TableCell>
                            <TableCell className="text-right">{formatCurrency(row.collectedToday)}</TableCell>
                            <TableCell className="text-right">{formatCurrency(row.monthlyTarget)}</TableCell>
                            <TableCell className={cn('text-right font-medium', row.achievementPct >= 100 ? 'text-emerald-600' : 'text-amber-600')}>
                              {row.achievementPct.toFixed(1)}%
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Cash Flow Overview</CardTitle>
              <CardDescription>Daily movement and month-level profitability estimate</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-lg border bg-gradient-to-br from-blue-50 to-white p-4 dark:from-blue-950/30 dark:to-background">
                  <p className="text-xs text-muted-foreground">Today's Disbursements</p>
                  <p className="mt-1 text-xl font-semibold">{formatCurrency(snapshot.cashFlow.todaysDisbursements)}</p>
                </div>
                <div className="rounded-lg border bg-gradient-to-br from-emerald-50 to-white p-4 dark:from-emerald-950/30 dark:to-background">
                  <p className="text-xs text-muted-foreground">Today's Collections</p>
                  <p className="mt-1 text-xl font-semibold">{formatCurrency(snapshot.cashFlow.todaysCollections)}</p>
                </div>
                <div className="rounded-lg border bg-gradient-to-br from-amber-50 to-white p-4 dark:from-amber-950/30 dark:to-background">
                  <p className="text-xs text-muted-foreground">Net Cash Movement</p>
                  <p className={cn('mt-1 text-xl font-semibold', snapshot.cashFlow.netCashMovementToday >= 0 ? 'text-emerald-600' : 'text-red-600')}>
                    {formatCurrency(snapshot.cashFlow.netCashMovementToday)}
                  </p>
                </div>
                <div className="rounded-lg border bg-gradient-to-br from-violet-50 to-white p-4 dark:from-violet-950/30 dark:to-background">
                  <p className="text-xs text-muted-foreground">Monthly Net Profit Estimate</p>
                  <p className={cn('mt-1 text-xl font-semibold', snapshot.cashFlow.monthlyNetProfitEstimate >= 0 ? 'text-emerald-600' : 'text-red-600')}>
                    {formatCurrency(snapshot.cashFlow.monthlyNetProfitEstimate)}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </>
      )}

      <div className="hidden items-center gap-2 text-xs text-muted-foreground md:flex">
        <CalendarClock className="h-3.5 w-3.5" />
        Dashboard updates are based on live loans, repayments, schedules, collateral, and audit streams.
        <RefreshCw className="h-3.5 w-3.5" />
      </div>

      <div className="md:hidden text-xs text-muted-foreground flex items-center gap-2">
        <Wallet className="h-3.5 w-3.5" />
        Optimized for mobile stacking with no horizontal scroll.
      </div>
    </div>
  );
}
