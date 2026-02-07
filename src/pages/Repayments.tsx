import { useState, useMemo, useEffect, useCallback } from 'react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  exportToCSV,
  getNextSortDirection,
  type SortConfig,
} from '@/lib/utils';
import {
  Eye,
  Download,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  X,
  Plus,
  Check,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  fetchRepayments,
  fetchRepayment,
  createRepayment,
  confirmRepayment,
  type RepaymentWithRelations,
  type CreateRepaymentData,
} from '@/lib/repayments';
import { RepaymentFormModal } from '@/components/RepaymentFormModal';
import { ConfirmRepaymentModal } from '@/components/ConfirmRepaymentModal';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { PageLoader } from '@/components/ui/PageLoader';
import { toast } from '@/lib/toast';

type FilterStatus = 'all' | 'pending' | 'confirmed' | 'reversed' | 'failed';
type FilterPaymentMethod = 'all' | 'bank_transfer' | 'mobile_money' | 'cash' | 'cheque' | 'payroll_deduction';

// Utility functions
function formatCurrency(value: number): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

function formatNumber(value: number): string {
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

function getStatusBadgeColor(status: string): string {
  switch (status) {
    case 'pending':
      return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200';
    case 'confirmed':
      return 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200';
    case 'reversed':
      return 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200';
    case 'failed':
      return 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200';
    default:
      return 'bg-gray-100 text-gray-800';
  }
}

function getStatusLabel(status: string): string {
  switch (status) {
    case 'pending':
      return 'Pending';
    case 'confirmed':
      return 'Confirmed';
    case 'reversed':
      return 'Reversed';
    case 'failed':
      return 'Failed';
    default:
      return status;
  }
}

function getPaymentMethodLabel(method: string): string {
  switch (method) {
    case 'bank_transfer':
      return 'Bank Transfer';
    case 'mobile_money':
      return 'Mobile Money';
    case 'cash':
      return 'Cash';
    case 'cheque':
      return 'Cheque';
    case 'payroll_deduction':
      return 'Payroll Deduction';
    default:
      return method;
  }
}

// Get display name: group name for group loans, client name for individual loans
function getClientDisplayName(repayment: RepaymentWithRelations): string {
  // Check if it's a group loan (has application with group_name)
  if (repayment.loan.application?.group_name) {
    return repayment.loan.application.group_name;
  }
  // Otherwise, use client name
  if (repayment.loan.client) {
    return `${repayment.loan.client.first_name} ${repayment.loan.client.last_name}`;
  }
  return 'N/A';
}

export default function Repayments() {
  const { userProfile } = useAuth();
  const navigate = useNavigate();
  const [repayments, setRepayments] = useState<RepaymentWithRelations[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  // Filter state
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('all');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<FilterPaymentMethod>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Sorting state
  const [sortConfig, setSortConfig] = useState<SortConfig<RepaymentWithRelations> | null>(null);

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  // Modal state
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [viewingRepayment, setViewingRepayment] = useState<RepaymentWithRelations | null>(null);
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmingRepaymentId, setConfirmingRepaymentId] = useState<string | null>(null);
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [repaymentToConfirm, setRepaymentToConfirm] = useState<RepaymentWithRelations | null>(null);

  // Load data
  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const repaymentsResult = await fetchRepayments();

      if (repaymentsResult.error) {
        setError(repaymentsResult.error.message || 'Failed to fetch repayments');
        setRepayments([]);
      } else {
        setRepayments(repaymentsResult.data || []);
      }
    } catch (err: any) {
      setError(err.message || 'An error occurred');
      setRepayments([]);
    } finally {
      setLoading(false);
    }
  };

  // Filter repayments
  const filteredRepayments = useMemo(() => {
    let filtered = repayments;

    // Status filter
    if (statusFilter !== 'all') {
      filtered = filtered.filter((repayment) => repayment.status === statusFilter);
    }

    // Payment method filter
    if (paymentMethodFilter !== 'all') {
      filtered = filtered.filter((repayment) => repayment.payment_method === paymentMethodFilter);
    }

    // Search query
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (repayment) =>
          repayment.repayment_number.toLowerCase().includes(query) ||
          repayment.loan.loan_number.toLowerCase().includes(query) ||
          getClientDisplayName(repayment).toLowerCase().includes(query) ||
          (repayment.loan.client && repayment.loan.client.email.toLowerCase().includes(query)) ||
          (repayment.reference_number && repayment.reference_number.toLowerCase().includes(query))
      );
    }

    return filtered;
  }, [repayments, statusFilter, paymentMethodFilter, searchQuery]);

  // Custom sort function - memoized with useCallback to avoid unnecessary re-renders
  const sortRepayments = useCallback((
    data: RepaymentWithRelations[],
    config: SortConfig<RepaymentWithRelations> | null
  ): RepaymentWithRelations[] => {
    if (!config || !config.direction) return data;

    return [...data].sort((a, b) => {
      let aValue: unknown;
      let bValue: unknown;

      const keyStr = String(config.key);

      if (keyStr === 'repayment_number') {
        aValue = a.repayment_number;
        bValue = b.repayment_number;
      } else if (keyStr === 'loan_number') {
        aValue = a.loan.loan_number;
        bValue = b.loan.loan_number;
      } else if (keyStr === 'client_name') {
        aValue = `${a.loan.client?.first_name ?? ''} ${a.loan.client?.last_name ?? ''}`.trim();
        bValue = `${b.loan.client?.first_name ?? ''} ${b.loan.client?.last_name ?? ''}`.trim();
      } else if (keyStr === 'amount') {
        aValue = a.amount;
        bValue = b.amount;
      } else if (keyStr === 'due_date') {
        aValue = a.schedule?.due_date ?? '';
        bValue = b.schedule?.due_date ?? '';
      } else if (keyStr === 'payment_date') {
        aValue = a.payment_date || '';
        bValue = b.payment_date || '';
      } else if (keyStr === 'status') {
        aValue = a.status;
        bValue = b.status;
      } else if (keyStr === 'payment_method') {
        aValue = a.payment_method || '';
        bValue = b.payment_method || '';
      } else {
        aValue = (a as any)[config.key];
        bValue = (b as any)[config.key];
      }

      if (aValue === null || aValue === undefined || aValue === '') return 1;
      if (bValue === null || bValue === undefined || bValue === '') return -1;

      if (typeof aValue === 'string' && typeof bValue === 'string') {
        const comparison = aValue.localeCompare(bValue);
        return config.direction === 'asc' ? comparison : -comparison;
      }

      if (typeof aValue === 'number' && typeof bValue === 'number') {
        return config.direction === 'asc' ? aValue - bValue : bValue - aValue;
      }

      const aStr = String(aValue);
      const bStr = String(bValue);
      const comparison = aStr.localeCompare(bStr);
      return config.direction === 'asc' ? comparison : -comparison;
    });
  }, []);

  // Sort repayments
  const sortedRepayments = useMemo(() => {
    if (!sortConfig) return filteredRepayments;
    return sortRepayments(filteredRepayments, sortConfig);
  }, [filteredRepayments, sortConfig, sortRepayments]);

  // Paginate repayments
  const paginatedRepayments = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    return sortedRepayments.slice(startIndex, endIndex);
  }, [sortedRepayments, currentPage, itemsPerPage]);

  const totalPages = Math.ceil(sortedRepayments.length / itemsPerPage);

  // Handle sort
  const handleSort = (key: keyof RepaymentWithRelations | string) => {
    const currentKey = sortConfig?.key;
    const currentDirection = sortConfig?.direction;

    if (currentKey === key) {
      const nextDirection = getNextSortDirection(currentDirection ?? null);
      setSortConfig(nextDirection ? { key: key as keyof RepaymentWithRelations, direction: nextDirection } : null);
    } else {
      setSortConfig({ key: key as keyof RepaymentWithRelations, direction: 'asc' });
    }
  };

  // Clear filters
  const clearFilters = () => {
    setStatusFilter('all');
    setPaymentMethodFilter('all');
    setSearchQuery('');
  };

  // Handle export
  const handleExport = () => {
    const exportData = sortedRepayments.map((repayment) => ({
      'Repayment Number': repayment.repayment_number,
      'Loan Number': repayment.loan.loan_number,
      'Client Name': getClientDisplayName(repayment),
      'Client Email': repayment.loan.client?.email || '',
      'Payment Date': formatDate(repayment.payment_date),
      'Amount': formatNumber(repayment.amount),
      'Principal Amount': formatNumber(repayment.principal_amount),
      'Interest Amount': formatNumber(repayment.interest_amount),
      'Penalty Amount': formatNumber(repayment.penalty_amount),
      'Payment Method': getPaymentMethodLabel(repayment.payment_method),
      'Status': getStatusLabel(repayment.status),
      'Receipt Number': repayment.receipt_number || 'N/A',
      'Recorded By': repayment.recorded_by_user?.name || 'N/A',
      'Confirmed By': repayment.confirmed_by_user?.name || 'N/A',
      'Created Date': formatDate(repayment.created_at),
    }));

    exportToCSV(exportData, `repayments-${new Date().toISOString().split('T')[0]}.csv`);
  };

  // Handle view
  const handleView = async (repaymentId: string) => {
    const { data } = await fetchRepayment(repaymentId);
    if (data) {
      setViewingRepayment(data);
      setIsDetailModalOpen(true);
    }
  };

  // Handle form submit
  const handleFormSubmit = async (data: CreateRepaymentData) => {
    setIsSubmitting(true);
    try {
      const { error } = await createRepayment(data);
      if (error) {
        throw new Error(error.message || 'Failed to create repayment');
      }
      toast.success('Repayment recorded successfully');
      await loadData();
      setIsFormModalOpen(false);
    } catch (err: any) {
      toast.error(err.message || 'An error occurred');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle confirm repayment - open modal
  const handleConfirmClick = (repayment: RepaymentWithRelations) => {
    setRepaymentToConfirm(repayment);
    setIsConfirmModalOpen(true);
  };

  // Handle confirm repayment - execute confirmation
  const handleConfirmRepayment = async () => {
    if (!repaymentToConfirm) return;

    setConfirmingRepaymentId(repaymentToConfirm.id);
    try {
      const { error } = await confirmRepayment(repaymentToConfirm.id);
      if (error) {
        throw new Error(error.message || 'Failed to confirm repayment');
      }
      toast.success('Repayment confirmed successfully');
      await loadData();
    } catch (err: any) {
      toast.error(err.message || 'An error occurred');
      throw err; // Re-throw to let modal handle it
    } finally {
      setConfirmingRepaymentId(null);
    }
  };

  // Handle loan navigation
  const handleLoanClick = (_loanId: string) => {
    navigate(`/loans`);
    // Could scroll to loan or open loan detail modal
  };

  // Reset to first page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter, paymentMethodFilter, searchQuery]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <PageLoader />
      </div>
    );
  }

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">
            Repayments
          </h1>
          <p className="text-sm md:text-base text-muted-foreground">
            Track and manage loan repayment transactions
          </p>
        </div>
        <Button onClick={() => setIsFormModalOpen(true)}>
          <Plus className="h-4 w-4 mr-2" />
          Record Repayment
        </Button>
      </div>

      {error && (
        <Card className="border-destructive">
          <CardContent className="pt-6">
            <p className="text-destructive">{error}</p>
          </CardContent>
        </Card>
      )}

      {/* Filters and Actions Bar */}
      <div className="flex flex-col gap-3">
        {/* Filters Row */}
        <div className="flex flex-wrap items-end gap-3 p-4 bg-muted/30 rounded-lg border">
          <div className="flex-1 min-w-[200px]">
            <Input
              placeholder="Search repayments..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-9"
            />
          </div>
          <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as FilterStatus)}>
            <SelectTrigger className="w-[140px] h-9">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="confirmed">Confirmed</SelectItem>
              <SelectItem value="reversed">Reversed</SelectItem>
              <SelectItem value="failed">Failed</SelectItem>
            </SelectContent>
          </Select>
          <Select value={paymentMethodFilter} onValueChange={(value) => setPaymentMethodFilter(value as FilterPaymentMethod)}>
            <SelectTrigger className="w-[160px] h-9">
              <SelectValue placeholder="Payment Method" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Methods</SelectItem>
              <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
              <SelectItem value="mobile_money">Mobile Money</SelectItem>
              <SelectItem value="cash">Cash</SelectItem>
              <SelectItem value="cheque">Cheque</SelectItem>
              <SelectItem value="payroll_deduction">Payroll Deduction</SelectItem>
            </SelectContent>
          </Select>
          {(statusFilter !== 'all' || paymentMethodFilter !== 'all' || searchQuery) && (
            <Button variant="ghost" size="sm" onClick={clearFilters} className="h-9">
              <X className="h-4 w-4" />
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={handleExport} className="h-9">
            <Download className="h-4 w-4 mr-2" />
            Export
          </Button>
        </div>
      </div>

      {/* Table */}
      <Card>
        <CardHeader>
          <CardTitle>Repayments</CardTitle>
          <CardDescription>
            {sortedRepayments.length} repayment(s) found
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => handleSort('repayment_number')}
                  >
                    <div className="flex items-center gap-2">
                      Repayment #
                      <ArrowUpDown className="h-4 w-4" />
                    </div>
                  </TableHead>
                  <TableHead
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => handleSort('loan_number')}
                  >
                    <div className="flex items-center gap-2">
                      Loan #
                      <ArrowUpDown className="h-4 w-4" />
                    </div>
                  </TableHead>
                  <TableHead
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => handleSort('client_name')}
                  >
                    <div className="flex items-center gap-2">
                      Client
                      <ArrowUpDown className="h-4 w-4" />
                    </div>
                  </TableHead>
                  <TableHead
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => handleSort('payment_date')}
                  >
                    <div className="flex items-center gap-2">
                      Payment Date
                      <ArrowUpDown className="h-4 w-4" />
                    </div>
                  </TableHead>
                  <TableHead
                    className="cursor-pointer hover:bg-muted/50 text-right"
                    onClick={() => handleSort('amount')}
                  >
                    <div className="flex items-center justify-end gap-2">
                      Amount
                      <ArrowUpDown className="h-4 w-4" />
                    </div>
                  </TableHead>
                  <TableHead className="text-right">Principal</TableHead>
                  <TableHead className="text-right">Interest</TableHead>
                  <TableHead className="text-right">Penalty</TableHead>
                  <TableHead>Payment Method</TableHead>
                  <TableHead
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => handleSort('status')}
                  >
                    <div className="flex items-center gap-2">
                      Status
                      <ArrowUpDown className="h-4 w-4" />
                    </div>
                  </TableHead>
                  <TableHead>Recorded By</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedRepayments.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={12} className="text-center py-8 text-muted-foreground">
                      No repayments found
                    </TableCell>
                  </TableRow>
                ) : (
                  paginatedRepayments.map((repayment) => {
                    return (
                      <TableRow key={repayment.id}>
                        <TableCell className="font-medium">
                          <button
                            className="text-primary hover:underline"
                            onClick={() => handleView(repayment.id)}
                          >
                            {repayment.repayment_number}
                          </button>
                        </TableCell>
                        <TableCell>
                          <button
                            className="text-primary hover:underline"
                            onClick={() => handleLoanClick(repayment.loan_id)}
                          >
                            {repayment.loan.loan_number}
                          </button>
                        </TableCell>
                        <TableCell>
                          <div className="font-medium">
                            {getClientDisplayName(repayment)}
                          </div>
                        </TableCell>
                        <TableCell>
                          {formatDate(repayment.payment_date)}
                        </TableCell>
                        <TableCell className="text-right font-medium">
                          {formatNumber(repayment.amount)}
                        </TableCell>
                        <TableCell className="text-right">
                          {formatNumber(repayment.principal_amount)}
                        </TableCell>
                        <TableCell className="text-right">
                          {formatNumber(repayment.interest_amount)}
                        </TableCell>
                        <TableCell className="text-right">
                          {repayment.penalty_amount > 0 ? (
                            <span className="text-red-600">
                              {formatNumber(repayment.penalty_amount)}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">0</span>
                          )}
                        </TableCell>
                        <TableCell>
                          {getPaymentMethodLabel(repayment.payment_method)}
                        </TableCell>
                        <TableCell>
                          <span
                            className={cn(
                              'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
                              getStatusBadgeColor(repayment.status)
                            )}
                          >
                            {getStatusLabel(repayment.status)}
                          </span>
                        </TableCell>
                        <TableCell>
                          {repayment.recorded_by_user?.name || 'N/A'}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center justify-end gap-2">
                            {userProfile?.role === 'admin' && repayment.status === 'pending' && (
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleConfirmClick(repayment)}
                                title="Confirm Repayment"
                                disabled={confirmingRepaymentId === repayment.id}
                              >
                                <Check className="h-4 w-4 text-green-600" />
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleView(repayment.id)}
                              title="View Details"
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex flex-col md:flex-row items-center justify-between gap-4 mt-4">
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">Items per page:</span>
                <Select
                  value={itemsPerPage.toString()}
                  onValueChange={(value) => {
                    setItemsPerPage(Number(value));
                    setCurrentPage(1);
                  }}
                >
                  <SelectTrigger className="w-[80px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="10">10</SelectItem>
                    <SelectItem value="25">25</SelectItem>
                    <SelectItem value="50">50</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">
                  Page {currentPage} of {totalPages}
                </span>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Repayment Detail Modal - Placeholder for future implementation */}
      {isDetailModalOpen && viewingRepayment && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <Card className="w-full max-w-2xl max-h-[90vh] overflow-y-auto m-4">
            <CardHeader>
              <CardTitle>Repayment Details</CardTitle>
              <CardDescription>{viewingRepayment.repayment_number}</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Loan Number</p>
                  <p className="text-base">{viewingRepayment.loan.loan_number}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Client</p>
                  <p className="text-base">
                    {getClientDisplayName(viewingRepayment)}
                  </p>
                  <p className="text-sm text-muted-foreground">{viewingRepayment.loan.client?.email || 'N/A'}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Payment Date</p>
                  <p className="text-base">{formatDate(viewingRepayment.payment_date)}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Amount</p>
                  <p className="text-base">{formatCurrency(viewingRepayment.amount)}</p>
                </div>
                <div className="grid grid-cols-3 gap-4">
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Principal</p>
                    <p className="text-base">{formatCurrency(viewingRepayment.principal_amount)}</p>
                  </div>
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Interest</p>
                    <p className="text-base">{formatCurrency(viewingRepayment.interest_amount)}</p>
                  </div>
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Penalty</p>
                    <p className="text-base">{formatCurrency(viewingRepayment.penalty_amount)}</p>
                  </div>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Payment Method</p>
                  <p className="text-base">{getPaymentMethodLabel(viewingRepayment.payment_method)}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Status</p>
                  <span
                    className={cn(
                      'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
                      getStatusBadgeColor(viewingRepayment.status)
                    )}
                  >
                    {getStatusLabel(viewingRepayment.status)}
                  </span>
                </div>
                {viewingRepayment.reference_number && (
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Reference Number</p>
                    <p className="text-base">{viewingRepayment.reference_number}</p>
                  </div>
                )}
                {viewingRepayment.receipt_number && (
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Receipt Number</p>
                    <p className="text-base">{viewingRepayment.receipt_number}</p>
                  </div>
                )}
                {viewingRepayment.recorded_by_user && (
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Recorded By</p>
                    <p className="text-base">{viewingRepayment.recorded_by_user.name}</p>
                  </div>
                )}
                {viewingRepayment.confirmed_by_user && (
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Confirmed By</p>
                    <p className="text-base">{viewingRepayment.confirmed_by_user.name}</p>
                  </div>
                )}
                {viewingRepayment.notes && (
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Notes</p>
                    <p className="text-base">{viewingRepayment.notes}</p>
                  </div>
                )}
              </div>
            </CardContent>
            <div className="flex justify-end gap-2 p-6 border-t">
              <Button variant="outline" onClick={() => setIsDetailModalOpen(false)}>
                Close
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Repayment Form Modal */}
      <RepaymentFormModal
        isOpen={isFormModalOpen}
        onClose={() => setIsFormModalOpen(false)}
        onSubmit={handleFormSubmit}
        isLoading={isSubmitting}
      />

      {/* Confirm Repayment Modal */}
      <ConfirmRepaymentModal
        isOpen={isConfirmModalOpen}
        onClose={() => {
          setIsConfirmModalOpen(false);
          setRepaymentToConfirm(null);
        }}
        onConfirm={handleConfirmRepayment}
        repaymentNumber={repaymentToConfirm?.repayment_number}
        amount={repaymentToConfirm?.amount}
        isLoading={confirmingRepaymentId !== null}
      />
    </div>
  );
}

