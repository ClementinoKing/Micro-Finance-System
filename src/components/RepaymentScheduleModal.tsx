import { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { X, Calendar, AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { lockBodyScroll, unlockBodyScroll } from '@/lib/scrollLock';
import { fetchRepaymentSchedules, type RepaymentScheduleWithRelations } from '@/lib/repayments';
import { PageLoader } from '@/components/ui/PageLoader';
import { TablePagination } from '@/components/ui/TablePagination';

interface RepaymentScheduleModalProps {
  isOpen: boolean;
  onClose: () => void;
  loanId: string;
  loanNumber: string;
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDate(dateString: string | null | undefined): string {
  if (!dateString) return 'N/A';
  const date = new Date(dateString);
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

function getStatusBadgeColor(status: string): string {
  switch (status) {
    case 'paid':
      return 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200';
    case 'overdue':
      return 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200';
    case 'pending':
      return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200';
    case 'partial':
      return 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200';
    case 'skipped':
      return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
    default:
      return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
  }
}

function getStatusLabel(status: string): string {
  switch (status) {
    case 'paid':
      return 'Paid';
    case 'overdue':
      return 'Overdue';
    case 'pending':
      return 'Pending';
    case 'partial':
      return 'Partial';
    case 'skipped':
      return 'Skipped';
    default:
      return status;
  }
}

function calculateDaysOverdue(dueDate: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(dueDate);
  due.setHours(0, 0, 0, 0);
  const diffTime = today.getTime() - due.getTime();
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
  return Math.max(0, diffDays);
}

export function RepaymentScheduleModal({
  isOpen,
  onClose,
  loanId,
  loanNumber,
}: RepaymentScheduleModalProps) {
  const [schedules, setSchedules] = useState<RepaymentScheduleWithRelations[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [overdueCurrentPage, setOverdueCurrentPage] = useState(1);
  const [allCurrentPage, setAllCurrentPage] = useState(1);
  const tableItemsPerPage = 10;

  useEffect(() => {
    if (isOpen && loanId) {
      loadSchedules();
    }
  }, [isOpen, loanId]);

  useEffect(() => {
    if (isOpen) {
      setOverdueCurrentPage(1);
      setAllCurrentPage(1);
    }
  }, [isOpen, loanId]);

  useEffect(() => {
    if (isOpen) {
      lockBodyScroll();
      return () => {
        unlockBodyScroll();
      };
    }
  }, [isOpen]);

  // Handle Escape key to close
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener('keydown', handleEscape);
      return () => {
        document.removeEventListener('keydown', handleEscape);
      };
    }
  }, [isOpen, onClose]);

  const loadSchedules = async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: fetchError } = await fetchRepaymentSchedules(loanId);
      if (fetchError) {
        setError(fetchError.message || 'Failed to load repayment schedules');
        setSchedules([]);
      } else {
        setSchedules(data || []);
      }
    } catch (err: any) {
      setError(err.message || 'An error occurred');
      setSchedules([]);
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  // Filter overdue schedules
  const overdueSchedules = schedules.filter(schedule => {
    const daysOverdue = calculateDaysOverdue(schedule.due_date);
    return schedule.status === 'overdue' || 
           (schedule.status === 'pending' && daysOverdue > 0) ||
           schedule.status === 'partial';
  });

  const allSchedules = [...schedules].sort((a, b) => 
    new Date(a.due_date).getTime() - new Date(b.due_date).getTime()
  );

  const overdueTotalPages = Math.ceil(overdueSchedules.length / tableItemsPerPage);
  const paginatedOverdueSchedules = useMemo(() => {
    const start = (overdueCurrentPage - 1) * tableItemsPerPage;
    return overdueSchedules.slice(start, start + tableItemsPerPage);
  }, [overdueSchedules, overdueCurrentPage]);

  const allTotalPages = Math.ceil(allSchedules.length / tableItemsPerPage);
  const paginatedAllSchedules = useMemo(() => {
    const start = (allCurrentPage - 1) * tableItemsPerPage;
    return allSchedules.slice(start, start + tableItemsPerPage);
  }, [allSchedules, allCurrentPage]);

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-2 sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <Card className="w-[calc(100vw-1rem)] max-w-4xl max-h-[95dvh] overflow-hidden flex flex-col sm:max-h-[90vh]">
        <CardHeader className="flex-shrink-0">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Repayment Schedule</CardTitle>
              <CardDescription>
                Loan {loanNumber} - {overdueSchedules.length} overdue payment{overdueSchedules.length !== 1 ? 's' : ''}
              </CardDescription>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={onClose}
              className="h-8 w-8"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <PageLoader />
            </div>
          ) : error ? (
            <div className="text-center py-12 text-destructive">
              <AlertCircle className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>{error}</p>
            </div>
          ) : allSchedules.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <Calendar className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>No repayment schedules found</p>
            </div>
          ) : (
            <div className="space-y-4">
              {overdueSchedules.length > 0 && (
                <div>
                  <h3 className="text-lg font-semibold mb-3 text-red-600">
                    Overdue Payments ({overdueSchedules.length})
                  </h3>
                  <div className="rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Payment #</TableHead>
                        <TableHead>Due Date</TableHead>
                        <TableHead className="text-right">Principal</TableHead>
                        <TableHead className="text-right">Interest</TableHead>
                        <TableHead className="text-right">Total Amount</TableHead>
                        <TableHead className="text-right">Paid Amount</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Days Overdue</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedOverdueSchedules.map((schedule) => {
                        const daysOverdue = calculateDaysOverdue(schedule.due_date);
                        return (
                          <TableRow key={schedule.id}>
                            <TableCell className="font-medium">
                              {schedule.payment_number}
                            </TableCell>
                            <TableCell>{formatDate(schedule.due_date)}</TableCell>
                            <TableCell className="text-right">
                              MWK {formatCurrency(schedule.principal_amount)}
                            </TableCell>
                            <TableCell className="text-right">
                              MWK {formatCurrency(schedule.interest_amount)}
                            </TableCell>
                            <TableCell className="text-right font-medium">
                              MWK {formatCurrency(schedule.total_amount)}
                            </TableCell>
                            <TableCell className="text-right">
                              {schedule.paid_amount > 0 ? (
                                <span className="text-green-600">
                                  MWK {formatCurrency(schedule.paid_amount)}
                                </span>
                              ) : (
                                <span className="text-muted-foreground">-</span>
                              )}
                            </TableCell>
                            <TableCell>
                              <span
                                className={cn(
                                  'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
                                  getStatusBadgeColor(schedule.status)
                                )}
                              >
                                {getStatusLabel(schedule.status)}
                              </span>
                            </TableCell>
                            <TableCell className="text-right">
                              <span className={cn(
                                'font-medium',
                                daysOverdue > 60 ? 'text-red-600' :
                                daysOverdue > 30 ? 'text-orange-600' :
                                'text-yellow-600'
                              )}>
                                {daysOverdue}
                              </span>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                  </div>
                  <TablePagination
                    currentPage={overdueCurrentPage}
                    totalPages={overdueTotalPages}
                    totalItems={overdueSchedules.length}
                    itemsPerPage={tableItemsPerPage}
                    onPageChange={setOverdueCurrentPage}
                  />
                </div>
              )}

              <div>
                <h3 className="text-lg font-semibold mb-3">All Payments</h3>
                <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Payment #</TableHead>
                      <TableHead>Due Date</TableHead>
                      <TableHead className="text-right">Principal</TableHead>
                      <TableHead className="text-right">Interest</TableHead>
                      <TableHead className="text-right">Total Amount</TableHead>
                      <TableHead className="text-right">Paid Amount</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Paid Date</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginatedAllSchedules.map((schedule) => (
                      <TableRow key={schedule.id}>
                        <TableCell className="font-medium">
                          {schedule.payment_number}
                        </TableCell>
                        <TableCell>{formatDate(schedule.due_date)}</TableCell>
                        <TableCell className="text-right">
                          MWK {formatCurrency(schedule.principal_amount)}
                        </TableCell>
                        <TableCell className="text-right">
                          MWK {formatCurrency(schedule.interest_amount)}
                        </TableCell>
                        <TableCell className="text-right font-medium">
                          MWK {formatCurrency(schedule.total_amount)}
                        </TableCell>
                        <TableCell className="text-right">
                          {schedule.paid_amount > 0 ? (
                            <span className="text-green-600">
                              MWK {formatCurrency(schedule.paid_amount)}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">-</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <span
                            className={cn(
                              'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
                              getStatusBadgeColor(schedule.status)
                            )}
                          >
                            {getStatusLabel(schedule.status)}
                          </span>
                        </TableCell>
                        <TableCell>{formatDate(schedule.paid_date)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                </div>
                <TablePagination
                  currentPage={allCurrentPage}
                  totalPages={allTotalPages}
                  totalItems={allSchedules.length}
                  itemsPerPage={tableItemsPerPage}
                  onPageChange={setAllCurrentPage}
                />
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>,
    document.body
  );
}
