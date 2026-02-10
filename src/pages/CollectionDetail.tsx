import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { fetchCollections } from '@/lib/collections';
import { type CollectionItem } from '@/data/mockCollectionsData';
import { fetchRepaymentSchedules, type RepaymentSchedule } from '@/lib/repaymentSchedules';
import { PageLoader } from '@/components/ui/PageLoader';
import { toast } from '@/lib/toast';
import {
  ArrowLeft,
  Mail,
  Calendar,
  ExternalLink,
  AlertTriangle,
  CheckCircle,
  Clock3,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { RepaymentScheduleModal } from '@/components/RepaymentScheduleModal';

function formatCurrency(value: number): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

function formatDate(dateString: string | null | undefined): string {
  if (!dateString) return 'N/A';
  return new Date(dateString).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function getStatusBadgeColor(status: string, daysOverdue: number = 0): string {
  switch (status) {
    case 'overdue':
      return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200';
    case 'delinquent':
      return 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200';
    case 'in_collections':
      return 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200';
    case 'collected':
      return 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200';
    case 'resolved':
      return daysOverdue === 0
        ? 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200'
        : 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200';
    default:
      return 'bg-gray-100 text-gray-800';
  }
}

function getStatusLabel(status: string): string {
  switch (status) {
    case 'overdue':
      return 'Overdue';
    case 'delinquent':
      return 'Delinquent';
    case 'in_collections':
      return 'In Collections';
    case 'collected':
      return 'Collected';
    case 'resolved':
      return 'Upcoming';
    default:
      return status;
  }
}

export default function CollectionDetail() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const month = searchParams.get('month') || undefined;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [item, setItem] = useState<CollectionItem | null>(null);
  const [schedules, setSchedules] = useState<RepaymentSchedule[]>([]);
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);

  useEffect(() => {
    if (id) {
      loadData(id);
    }
  }, [id, month]);

  const loadData = async (loanId: string) => {
    setLoading(true);
    setError(null);
    try {
      const [{ data: collections, error: collectionsError }, { data: repaymentSchedules, error: scheduleError }] =
        await Promise.all([
          fetchCollections(month),
          fetchRepaymentSchedules(loanId),
        ]);

      if (collectionsError) {
        setError(collectionsError.message || 'Failed to load collection case');
        return;
      }

      if (scheduleError) {
        toast.error(scheduleError.message || 'Failed to load repayment schedule');
      }

      const found = (collections || []).find((c) => c.loan_id === loanId);
      if (!found) {
        setError('Collection case not found for the selected month');
        return;
      }

      setItem(found);
      setSchedules(repaymentSchedules || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load collection case');
    } finally {
      setLoading(false);
    }
  };

  const scheduleSummary = useMemo(() => {
    const paid = schedules.filter((s) => s.status === 'paid').length;
    const overdue = schedules.filter((s) => s.status === 'overdue').length;
    const pending = schedules.filter((s) => s.status === 'pending').length;
    return { paid, overdue, pending };
  }, [schedules]);

  const handleSendReminder = () => {
    if (!item) return;
    toast.info(`Reminder sent to ${item.client_name} for loan ${item.loan_number}`);
  };

  const handleMarkResolved = () => {
    if (!item) return;
    toast.success(`Collection case for ${item.loan_number} marked as resolved`);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <PageLoader />
      </div>
    );
  }

  if (error || !item) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" onClick={() => navigate('/collections')}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back to Collections
        </Button>
        <Card className="border-destructive">
          <CardContent className="pt-6">
            <p className="text-destructive">{error || 'Collection case not found'}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="space-y-1">
          <Button variant="ghost" className="-ml-3 w-fit" onClick={() => navigate('/collections')}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Collections
          </Button>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Collection Case</h1>
          <p className="text-sm text-muted-foreground">
            {item.loan_number} • {item.client_name}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="outline" onClick={() => navigate(`/loans/${item.loan_id}`)}>
            <ExternalLink className="h-4 w-4 mr-2" />
            Loan Details
          </Button>
          <Button variant="outline" onClick={() => setScheduleModalOpen(true)}>
            <Calendar className="h-4 w-4 mr-2" />
            Repayment Schedule
          </Button>
          <Button variant="outline" onClick={handleSendReminder}>
            <Mail className="h-4 w-4 mr-2" />
            Send Reminder
          </Button>
          {item.status !== 'resolved' && item.status !== 'collected' && (
            <Button onClick={handleMarkResolved}>
              <CheckCircle className="h-4 w-4 mr-2" />
              Mark Resolved
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Outstanding Amount</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold">MWK {formatCurrency(item.outstanding_amount)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Monthly Payment</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold">MWK {formatCurrency(item.monthly_payment)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Collections Status</CardTitle>
          </CardHeader>
          <CardContent>
            <span
              className={cn(
                'inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium',
                getStatusBadgeColor(item.status, item.days_overdue)
              )}
            >
              {getStatusLabel(item.status)}
            </span>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Days Overdue</CardTitle>
          </CardHeader>
          <CardContent>
            <div className={cn('text-2xl font-semibold', item.days_overdue > 0 ? 'text-red-600' : 'text-green-600')}>
              {item.days_overdue}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Client Information</CardTitle>
            <CardDescription>Primary contact for this case</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between gap-4">
              <span className="text-muted-foreground">Client</span>
              <span className="font-medium">{item.client_name}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-muted-foreground">Email</span>
              <span className="font-medium">{item.client_email}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-muted-foreground">Last Payment</span>
              <span className="font-medium">{formatDate(item.last_payment_date)}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-muted-foreground">Next Due Date</span>
              <span className="font-medium">{formatDate(item.next_payment_date)}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Schedule Snapshot</CardTitle>
            <CardDescription>Current repayment schedule breakdown</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between gap-4">
              <span className="text-muted-foreground">Paid Installments</span>
              <span className="font-semibold text-green-600">{scheduleSummary.paid}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-muted-foreground">Pending Installments</span>
              <span className="font-semibold text-yellow-600">{scheduleSummary.pending}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-muted-foreground">Overdue Installments</span>
              <span className="font-semibold text-red-600">{scheduleSummary.overdue}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-muted-foreground">Total Schedules</span>
              <span className="font-medium">{schedules.length}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Repayment Schedule Preview</CardTitle>
          <CardDescription>Recent installments for quick collections review</CardDescription>
        </CardHeader>
        <CardContent>
          {schedules.length === 0 ? (
            <div className="py-10 text-center text-muted-foreground">
              <Clock3 className="h-10 w-10 mx-auto mb-2 opacity-50" />
              No repayment schedules found for this loan.
            </div>
          ) : (
            <div className="rounded-md border overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Installment</TableHead>
                    <TableHead>Due Date</TableHead>
                    <TableHead className="text-right">Total Amount</TableHead>
                    <TableHead className="text-right">Paid Amount</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {schedules.slice(0, 10).map((schedule) => (
                    <TableRow key={schedule.id}>
                      <TableCell className="font-medium">#{schedule.payment_number}</TableCell>
                      <TableCell>{formatDate(schedule.due_date)}</TableCell>
                      <TableCell className="text-right">MWK {formatCurrency(schedule.total_amount)}</TableCell>
                      <TableCell className="text-right">MWK {formatCurrency(schedule.paid_amount || 0)}</TableCell>
                      <TableCell>
                        <span
                          className={cn(
                            'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium',
                            schedule.status === 'paid' && 'bg-green-100 text-green-700',
                            schedule.status === 'overdue' && 'bg-red-100 text-red-700',
                            schedule.status === 'partial' && 'bg-orange-100 text-orange-700',
                            schedule.status === 'pending' && 'bg-yellow-100 text-yellow-700',
                            schedule.status === 'skipped' && 'bg-gray-100 text-gray-700'
                          )}
                        >
                          {schedule.status}
                        </span>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {item.days_overdue > 0 && (
        <Card className="border-red-200 bg-red-50/40 dark:bg-red-950/20 dark:border-red-900">
          <CardContent className="pt-6">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-red-600 mt-0.5" />
              <div>
                <p className="font-semibold text-red-700 dark:text-red-200">Collections Attention Required</p>
                <p className="text-sm text-red-700/90 dark:text-red-300 mt-1">
                  This loan is currently {item.days_overdue} day{item.days_overdue !== 1 ? 's' : ''} overdue.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <RepaymentScheduleModal
        isOpen={scheduleModalOpen}
        onClose={() => setScheduleModalOpen(false)}
        loanId={item.loan_id}
        loanNumber={item.loan_number}
      />
    </div>
  );
}
