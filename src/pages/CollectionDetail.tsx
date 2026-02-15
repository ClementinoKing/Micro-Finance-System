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
import {
  fetchCollections,
  markCollectionCaseResolved,
  recordCollectionReminderSent,
} from '@/lib/collections';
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
import { TablePagination } from '@/components/ui/TablePagination';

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

function getStatusBadgeColor(status: string, isPersistedResolved: boolean = false): string {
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
      return isPersistedResolved
        ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200'
        : 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200';
    default:
      return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
  }
}

function getStatusLabel(status: string, isPersistedResolved: boolean = false): string {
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
      return isPersistedResolved ? 'Resolved' : 'Upcoming';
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
  const [sendingReminder, setSendingReminder] = useState(false);
  const [resolvingCase, setResolvingCase] = useState(false);
  const [scheduleCurrentPage, setScheduleCurrentPage] = useState(1);
  const scheduleItemsPerPage = 10;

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

  const scheduleTotalPages = Math.ceil(schedules.length / scheduleItemsPerPage);
  const paginatedSchedules = useMemo(() => {
    const start = (scheduleCurrentPage - 1) * scheduleItemsPerPage;
    return schedules.slice(start, start + scheduleItemsPerPage);
  }, [schedules, scheduleCurrentPage]);

  useEffect(() => {
    setScheduleCurrentPage(1);
  }, [schedules.length, item?.loan_id]);

  const pageContainerClass = 'relative mx-auto max-w-6xl space-y-8 px-4 pb-10 pt-1 sm:px-6 lg:px-8';
  const panelCardClass = 'border border-border/60 shadow-sm';
  const metricCardClass = 'border border-border/60 shadow-sm';

  const handleSendReminder = async () => {
    if (!item) return;
    if (sendingReminder) return;

    setSendingReminder(true);
    try {
      const { data, error } = await recordCollectionReminderSent(
        item.loan_id,
        month,
        'email',
        `Manual reminder from collection detail for ${item.loan_number}`
      );

      if (error) {
        toast.error(error.message || `Failed to send reminder for ${item.loan_number}`);
        return;
      }

      const count = Array.isArray(data) ? data[0]?.reminders_sent_count : undefined;
      if (typeof count === 'number') {
        toast.success(`Reminder logged for ${item.loan_number} (total reminders: ${count})`);
      } else {
        toast.success(`Reminder logged for ${item.loan_number}`);
      }

      await loadData(item.loan_id);
    } catch (error: any) {
      toast.error(error.message || `Failed to send reminder for ${item.loan_number}`);
    } finally {
      setSendingReminder(false);
    }
  };

  const handleMarkResolved = async () => {
    if (!item) return;
    if (resolvingCase) return;

    setResolvingCase(true);
    try {
      const { error } = await markCollectionCaseResolved(item.loan_id, month, undefined);
      if (error) {
        toast.error(error.message || `Failed to resolve ${item.loan_number}`);
        return;
      }

      toast.success(`Collection case for ${item.loan_number} marked as resolved`);
      await loadData(item.loan_id);
    } catch (error: any) {
      toast.error(error.message || `Failed to resolve ${item.loan_number}`);
    } finally {
      setResolvingCase(false);
    }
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
    <div className={pageContainerClass}>
      <Card className={panelCardClass}>
        <CardContent className="p-4 sm:p-6">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex items-start gap-4">
              <Button
                variant="outline"
                size="icon"
                onClick={() => navigate('/collections')}
                className="mt-0.5 h-9 w-9 shrink-0"
              >
                <ArrowLeft className="h-4 w-4" />
              </Button>
              <div className="flex-1">
                <h1 className="text-2xl md:text-3xl font-semibold tracking-tight">Collection Case</h1>
                <p className="mt-1.5 text-sm text-muted-foreground">
                  {item.loan_number} • {item.client_name}
                </p>
              </div>
            </div>
            <div className="flex w-full flex-wrap items-center justify-end gap-2 lg:w-auto lg:ml-auto">
              <Button variant="outline" onClick={() => navigate(`/loans/${item.loan_id}`)}>
                <ExternalLink className="h-4 w-4 mr-2" />
                Loan Details
              </Button>
              <Button variant="outline" onClick={() => setScheduleModalOpen(true)}>
                <Calendar className="h-4 w-4 mr-2" />
                Repayment Schedule
              </Button>
              <Button variant="outline" onClick={handleSendReminder} disabled={sendingReminder}>
                <Mail className="h-4 w-4 mr-2" />
                {sendingReminder ? 'Sending...' : 'Send Reminder'}
              </Button>
              {item.status !== 'resolved' && item.status !== 'collected' && (
                <Button onClick={handleMarkResolved} disabled={resolvingCase}>
                  <CheckCircle className="h-4 w-4 mr-2" />
                  {resolvingCase ? 'Resolving...' : 'Mark Resolved'}
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
      {item.is_persisted_resolved && (
        <Card className="border-green-200 bg-green-50/40 dark:bg-green-950/20 dark:border-green-900">
          <CardContent className="pt-4">
            <p className="text-sm text-green-800 dark:text-green-200">
              Case resolved for this month.
            </p>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card className={metricCardClass}>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Outstanding Amount</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold">MWK {formatCurrency(item.outstanding_amount)}</div>
          </CardContent>
        </Card>
        <Card className={metricCardClass}>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Monthly Payment</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold">MWK {formatCurrency(item.monthly_payment)}</div>
          </CardContent>
        </Card>
        <Card className={metricCardClass}>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Collections Status</CardTitle>
          </CardHeader>
          <CardContent>
            <span
              className={cn(
                'inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium',
                getStatusBadgeColor(item.status, !!item.is_persisted_resolved)
              )}
            >
              {getStatusLabel(item.status, !!item.is_persisted_resolved)}
            </span>
          </CardContent>
        </Card>
        <Card className={metricCardClass}>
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
        <Card className={panelCardClass}>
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

        <Card className={panelCardClass}>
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

      <Card className={panelCardClass}>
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
                  {paginatedSchedules.map((schedule) => (
                    <TableRow key={schedule.id}>
                      <TableCell className="font-medium">#{schedule.payment_number}</TableCell>
                      <TableCell>{formatDate(schedule.due_date)}</TableCell>
                      <TableCell className="text-right">MWK {formatCurrency(schedule.total_amount)}</TableCell>
                      <TableCell className="text-right">MWK {formatCurrency(schedule.paid_amount || 0)}</TableCell>
                      <TableCell>
                        <span
                          className={cn(
                            'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium',
                            schedule.status === 'paid' && 'bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-200',
                            schedule.status === 'overdue' && 'bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-200',
                            schedule.status === 'partial' && 'bg-orange-100 text-orange-700 dark:bg-orange-900 dark:text-orange-200',
                            schedule.status === 'pending' && 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900 dark:text-yellow-200',
                            schedule.status === 'skipped' && 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200'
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
          <TablePagination
            currentPage={scheduleCurrentPage}
            totalPages={scheduleTotalPages}
            totalItems={schedules.length}
            itemsPerPage={scheduleItemsPerPage}
            onPageChange={setScheduleCurrentPage}
          />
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
