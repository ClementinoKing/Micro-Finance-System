import { useState, useMemo, useEffect } from 'react';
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
  RefreshCw,
  CheckCircle,
  AlertTriangle,
  Clock,
  Link as LinkIcon,
  Unlink,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { PageLoader } from '@/components/ui/PageLoader';
import {
  fetchPaymentReconciliations,
  type PaymentReconciliation,
} from '@/lib/paymentReconciliation';

type FilterStatus = 'all' | PaymentReconciliation['status'];

// Utility functions
function formatCurrency(value: number): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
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

function getStatusBadgeColor(status: PaymentReconciliation['status']): string {
  switch (status) {
    case 'reconciled':
      return 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200';
    case 'matched':
      return 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200';
    case 'auto_matched':
      return 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200';
    case 'manual_review':
      return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200';
    case 'unmatched':
      return 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200';
    default:
      return 'bg-gray-100 text-gray-800';
  }
}

function getStatusLabel(status: PaymentReconciliation['status']): string {
  switch (status) {
    case 'reconciled':
      return 'Reconciled';
    case 'matched':
      return 'Matched';
    case 'auto_matched':
      return 'Auto Matched';
    case 'manual_review':
      return 'Manual Review';
    case 'unmatched':
      return 'Unmatched';
    default:
      return status;
  }
}

export default function Reconciliation() {
  const [reconciliations, setReconciliations] = useState<PaymentReconciliation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filter state
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Sorting state
  const [sortConfig, setSortConfig] = useState<SortConfig<PaymentReconciliation> | null>(null);

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage] = useState(10);

  // Modal state
  const [viewingReconciliation, setViewingReconciliation] = useState<PaymentReconciliation | null>(null);

  // Load data
  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error } = await fetchPaymentReconciliations();
      if (error) {
        setError(error.message || 'Failed to load payment reconciliation data');
        setReconciliations([]);
      } else {
        setReconciliations(data || []);
      }
    } catch (err: any) {
      setError(err.message || 'An error occurred');
      setReconciliations([]);
    } finally {
      setLoading(false);
    }
  };

  // Filter reconciliations
  const filteredReconciliations = useMemo(() => {
    let filtered = reconciliations;

    // Status filter
    if (statusFilter !== 'all') {
      filtered = filtered.filter((item) => item.status === statusFilter);
    }

    // Search query
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (item) =>
          item.provider_event_id.toLowerCase().includes(query) ||
          (item.financial_journal?.description?.toLowerCase().includes(query) ?? false) ||
          (item.repayment?.repayment_number?.toLowerCase().includes(query) ?? false)
      );
    }

    return filtered;
  }, [reconciliations, statusFilter, searchQuery]);

  // Sort reconciliations
  const sortedReconciliations = useMemo(() => {
    if (!sortConfig) {
      // Default sort: created_at descending
      return [...filteredReconciliations].sort((a, b) => {
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
    }

    return [...filteredReconciliations].sort((a, b) => {
      let aValue: any = a[sortConfig.key as keyof PaymentReconciliation];
      let bValue: any = b[sortConfig.key as keyof PaymentReconciliation];

      if (aValue === null || aValue === undefined) return 1;
      if (bValue === null || bValue === undefined) return -1;

      if (typeof aValue === 'string' && typeof bValue === 'string') {
        const comparison = aValue.localeCompare(bValue);
        return sortConfig.direction === 'asc' ? comparison : -comparison;
      }

      if (typeof aValue === 'number' && typeof bValue === 'number') {
        const comparison = aValue - bValue;
        return sortConfig.direction === 'asc' ? comparison : -comparison;
      }

      // Handle dates
      if (aValue instanceof Date || typeof aValue === 'string') {
        const aDate = new Date(aValue).getTime();
        const bDate = new Date(bValue).getTime();
        const comparison = aDate - bDate;
        return sortConfig.direction === 'asc' ? comparison : -comparison;
      }

      return 0;
    });
  }, [filteredReconciliations, sortConfig]);

  // Pagination
  const totalPages = Math.ceil(sortedReconciliations.length / itemsPerPage);
  const paginatedReconciliations = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return sortedReconciliations.slice(startIndex, startIndex + itemsPerPage);
  }, [sortedReconciliations, currentPage, itemsPerPage]);

  const handleSort = (key: keyof PaymentReconciliation) => {
    const newDirection = getNextSortDirection(sortConfig?.direction ?? null);
    setSortConfig(newDirection ? { key, direction: newDirection } : null);
  };

  const handleExport = () => {
    const exportData = paginatedReconciliations.map((item) => ({
      'Provider Event ID': item.provider_event_id,
      'Status': getStatusLabel(item.status),
      'Match Score': item.match_score ? `${(item.match_score * 100).toFixed(2)}%` : 'N/A',
      'Financial Journal': item.financial_journal?.description || 'N/A',
      'Repayment': item.repayment?.repayment_number || 'N/A',
      'Matched At': formatDate(item.matched_at),
      'Created At': formatDate(item.created_at),
    }));

    exportToCSV(exportData, `payment-reconciliations-${new Date().toISOString().split('T')[0]}.csv`);
  };

  const clearFilters = () => {
    setStatusFilter('all');
    setSearchQuery('');
  };

  // Reset to first page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter, searchQuery]);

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
            Payment Reconciliation
          </h1>
          <p className="text-sm md:text-base text-muted-foreground">
            Match payment provider events with financial journal entries and repayments
          </p>
        </div>
        <Button onClick={loadData} variant="outline">
          <RefreshCw className="h-4 w-4 mr-2" />
          Refresh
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
      <div className="flex flex-col md:flex-row gap-3">
        <div className="flex-1">
          <Input
            placeholder="Search by provider event ID, description, or repayment number..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-9"
          />
        </div>
        <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as FilterStatus)}>
          <SelectTrigger className="w-[180px] h-9">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="unmatched">Unmatched</SelectItem>
            <SelectItem value="auto_matched">Auto Matched</SelectItem>
            <SelectItem value="manual_review">Manual Review</SelectItem>
            <SelectItem value="matched">Matched</SelectItem>
            <SelectItem value="reconciled">Reconciled</SelectItem>
          </SelectContent>
        </Select>
        {(statusFilter !== 'all' || searchQuery) && (
          <Button variant="ghost" size="sm" onClick={clearFilters} className="h-9">
            <X className="h-4 w-4" />
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={handleExport} className="h-9">
          <Download className="h-4 w-4 mr-2" />
          Export
        </Button>
      </div>

      {/* Reconciliations Table */}
      <Card>
        <CardHeader>
          <CardTitle>Payment Reconciliation Records</CardTitle>
          <CardDescription>
            {sortedReconciliations.length} record{sortedReconciliations.length !== 1 ? 's' : ''} found
          </CardDescription>
        </CardHeader>
        <CardContent>
          {paginatedReconciliations.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <AlertTriangle className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>No payment reconciliation records found</p>
            </div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleSort('provider_event_id')}
                        className="h-8 -ml-3"
                      >
                        Provider Event ID
                        <ArrowUpDown className="ml-2 h-3 w-3" />
                      </Button>
                    </TableHead>
                    <TableHead>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleSort('status')}
                        className="h-8 -ml-3"
                      >
                        Status
                        <ArrowUpDown className="ml-2 h-3 w-3" />
                      </Button>
                    </TableHead>
                    <TableHead className="text-right">Match Score</TableHead>
                    <TableHead>Financial Journal</TableHead>
                    <TableHead>Repayment</TableHead>
                    <TableHead>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleSort('matched_at')}
                        className="h-8 -ml-3"
                      >
                        Matched At
                        <ArrowUpDown className="ml-2 h-3 w-3" />
                      </Button>
                    </TableHead>
                    <TableHead>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleSort('created_at')}
                        className="h-8 -ml-3"
                      >
                        Created At
                        <ArrowUpDown className="ml-2 h-3 w-3" />
                      </Button>
                    </TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedReconciliations.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="font-medium font-mono text-sm">
                        {item.provider_event_id}
                      </TableCell>
                      <TableCell>
                        <span
                          className={cn(
                            'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
                            getStatusBadgeColor(item.status)
                          )}
                        >
                          {item.status === 'reconciled' && <CheckCircle className="h-3 w-3 mr-1" />}
                          {item.status === 'matched' && <LinkIcon className="h-3 w-3 mr-1" />}
                          {item.status === 'auto_matched' && <CheckCircle className="h-3 w-3 mr-1" />}
                          {item.status === 'manual_review' && <Clock className="h-3 w-3 mr-1" />}
                          {item.status === 'unmatched' && <Unlink className="h-3 w-3 mr-1" />}
                          {getStatusLabel(item.status)}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        {item.match_score !== null ? (
                          <span className={cn(
                            'text-sm font-medium',
                            item.match_score >= 0.9 ? 'text-green-600' :
                            item.match_score >= 0.7 ? 'text-yellow-600' :
                            'text-red-600'
                          )}>
                            {(item.match_score * 100).toFixed(1)}%
                          </span>
                        ) : (
                          <span className="text-muted-foreground text-sm">-</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {item.financial_journal ? (
                          <div className="text-sm">
                            <div className="font-medium">{item.financial_journal.description}</div>
                            <div className="text-muted-foreground">
                              {formatCurrency(item.financial_journal.amount)}
                            </div>
                          </div>
                        ) : (
                          <span className="text-muted-foreground text-sm">Not matched</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {item.repayment ? (
                          <div className="text-sm">
                            <div className="font-medium">{item.repayment.repayment_number}</div>
                            <div className="text-muted-foreground">
                              {formatCurrency(item.repayment.amount)}
                            </div>
                          </div>
                        ) : (
                          <span className="text-muted-foreground text-sm">Not matched</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {formatDate(item.matched_at)}
                      </TableCell>
                      <TableCell>
                        {formatDate(item.created_at)}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setViewingReconciliation(item)}
                            title="View Details"
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between mt-4">
                  <div className="text-sm text-muted-foreground">
                    Showing {(currentPage - 1) * itemsPerPage + 1} to{' '}
                    {Math.min(currentPage * itemsPerPage, sortedReconciliations.length)} of{' '}
                    {sortedReconciliations.length} records
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                      disabled={currentPage === 1}
                    >
                      <ChevronLeft className="h-4 w-4" />
                      Previous
                    </Button>
                    <div className="text-sm">
                      Page {currentPage} of {totalPages}
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
                      disabled={currentPage === totalPages}
                    >
                      Next
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* View Reconciliation Detail Modal */}
      {viewingReconciliation && (
        <Card className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <Card className="relative z-50 w-full max-w-2xl mx-4 max-h-[90vh] overflow-y-auto">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Payment Reconciliation Details</CardTitle>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setViewingReconciliation(null)}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Provider Event ID</p>
                  <p className="text-base font-medium font-mono">{viewingReconciliation.provider_event_id}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Status</p>
                  <span
                    className={cn(
                      'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
                      getStatusBadgeColor(viewingReconciliation.status)
                    )}
                  >
                    {getStatusLabel(viewingReconciliation.status)}
                  </span>
                </div>
                {viewingReconciliation.match_score !== null && (
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Match Score</p>
                    <p className={cn(
                      'text-base font-medium',
                      viewingReconciliation.match_score >= 0.9 ? 'text-green-600' :
                      viewingReconciliation.match_score >= 0.7 ? 'text-yellow-600' :
                      'text-red-600'
                    )}>
                      {(viewingReconciliation.match_score * 100).toFixed(2)}%
                    </p>
                  </div>
                )}
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Created At</p>
                  <p className="text-base">{formatDate(viewingReconciliation.created_at)}</p>
                </div>
                {viewingReconciliation.matched_at && (
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Matched At</p>
                    <p className="text-base">{formatDate(viewingReconciliation.matched_at)}</p>
                  </div>
                )}
              </div>
              
              {viewingReconciliation.financial_journal && (
                <div className="border-t pt-4">
                  <h3 className="text-sm font-semibold mb-2">Matched Financial Journal Entry</h3>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-sm font-medium text-muted-foreground">Description</p>
                      <p className="text-base">{viewingReconciliation.financial_journal.description}</p>
                    </div>
                    <div>
                      <p className="text-sm font-medium text-muted-foreground">Amount</p>
                      <p className="text-base font-medium">
                        MWK {formatCurrency(viewingReconciliation.financial_journal.amount)}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm font-medium text-muted-foreground">Transaction Type</p>
                      <p className="text-base">{viewingReconciliation.financial_journal.transaction_type}</p>
                    </div>
                    <div>
                      <p className="text-sm font-medium text-muted-foreground">Transaction Date</p>
                      <p className="text-base">{formatDate(viewingReconciliation.financial_journal.transaction_date)}</p>
                    </div>
                  </div>
                </div>
              )}

              {viewingReconciliation.repayment && (
                <div className="border-t pt-4">
                  <h3 className="text-sm font-semibold mb-2">Matched Repayment</h3>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-sm font-medium text-muted-foreground">Repayment Number</p>
                      <p className="text-base font-medium">{viewingReconciliation.repayment.repayment_number}</p>
                    </div>
                    <div>
                      <p className="text-sm font-medium text-muted-foreground">Amount</p>
                      <p className="text-base font-medium">
                        MWK {formatCurrency(viewingReconciliation.repayment.amount)}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm font-medium text-muted-foreground">Payment Date</p>
                      <p className="text-base">{formatDate(viewingReconciliation.repayment.payment_date)}</p>
                    </div>
                    <div>
                      <p className="text-sm font-medium text-muted-foreground">Loan ID</p>
                      <p className="text-base font-mono text-sm">{viewingReconciliation.repayment.loan_id}</p>
                    </div>
                  </div>
                </div>
              )}

              {!viewingReconciliation.financial_journal && !viewingReconciliation.repayment && (
                <div className="border-t pt-4">
                  <p className="text-sm text-muted-foreground">No matches found for this payment event.</p>
                </div>
              )}
            </CardContent>
          </Card>
        </Card>
      )}
    </div>
  );
}

