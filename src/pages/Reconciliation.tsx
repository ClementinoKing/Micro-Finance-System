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
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { PageLoader } from '@/components/ui/PageLoader';
import { toast } from '@/lib/toast';
import { mockReconciliations, type ReconciliationRecord } from '@/data/mockReconciliationData';
import { ConfirmModal } from '@/components/ConfirmModal';

type FilterStatus = 'all' | ReconciliationRecord['status'];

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

function getStatusBadgeColor(status: string): string {
  switch (status) {
    case 'completed':
      return 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200';
    case 'pending':
      return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200';
    case 'discrepancies':
      return 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200';
    default:
      return 'bg-gray-100 text-gray-800';
  }
}

function getStatusLabel(status: string): string {
  switch (status) {
    case 'completed':
      return 'Completed';
    case 'pending':
      return 'Pending';
    case 'discrepancies':
      return 'Discrepancies';
    default:
      return status;
  }
}

export default function Reconciliation() {
  const [reconciliations, setReconciliations] = useState<ReconciliationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filter state
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('all');
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Sorting state
  const [sortConfig, setSortConfig] = useState<SortConfig<ReconciliationRecord> | null>(null);

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage] = useState(10);

  // Modal state
  const [isRunReconciliationModalOpen, setIsRunReconciliationModalOpen] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [viewingReconciliation, setViewingReconciliation] = useState<ReconciliationRecord | null>(null);

  // Load data
  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      // Simulate API call with mock data
      await new Promise(resolve => setTimeout(resolve, 500));
      setReconciliations(mockReconciliations);
    } catch (err: any) {
      setError(err.message || 'An error occurred');
      setReconciliations([]);
    } finally {
      setLoading(false);
    }
  };

  // Get unique accounts
  const uniqueAccounts = useMemo(() => {
    const accounts = new Set(reconciliations.map(r => r.account));
    return Array.from(accounts).sort();
  }, [reconciliations]);

  // Filter reconciliations
  const filteredReconciliations = useMemo(() => {
    let filtered = reconciliations;

    // Status filter
    if (statusFilter !== 'all') {
      filtered = filtered.filter((item) => item.status === statusFilter);
    }

    // Account filter
    if (accountFilter !== 'all') {
      filtered = filtered.filter((item) => item.account === accountFilter);
    }

    // Search query
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (item) =>
          item.reconciliation_number.toLowerCase().includes(query) ||
          item.account.toLowerCase().includes(query)
      );
    }

    return filtered;
  }, [reconciliations, statusFilter, accountFilter, searchQuery]);

  // Sort reconciliations
  const sortedReconciliations = useMemo(() => {
    if (!sortConfig) return filteredReconciliations;

    return [...filteredReconciliations].sort((a, b) => {
      let aValue: any = a[sortConfig.key as keyof ReconciliationRecord];
      let bValue: any = b[sortConfig.key as keyof ReconciliationRecord];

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

      return 0;
    });
  }, [filteredReconciliations, sortConfig]);

  // Pagination
  const totalPages = Math.ceil(sortedReconciliations.length / itemsPerPage);
  const paginatedReconciliations = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return sortedReconciliations.slice(startIndex, startIndex + itemsPerPage);
  }, [sortedReconciliations, currentPage, itemsPerPage]);

  const handleSort = (key: keyof ReconciliationRecord) => {
    const newDirection = getNextSortDirection(sortConfig?.direction ?? null);
    setSortConfig(newDirection ? { key, direction: newDirection } : null);
  };

  const handleExport = () => {
    const exportData = paginatedReconciliations.map((item) => ({
      'Reconciliation Number': item.reconciliation_number,
      'Account': item.account,
      'Date': formatDate(item.reconciliation_date),
      'Opening Balance': item.opening_balance,
      'Transactions': item.transactions_count,
      'Total Debits': item.total_debits,
      'Total Credits': item.total_credits,
      'Closing Balance': item.closing_balance,
      'Status': getStatusLabel(item.status),
      'Discrepancies': item.discrepancies,
    }));

    exportToCSV(exportData, `reconciliations-${new Date().toISOString().split('T')[0]}.csv`);
  };

  const handleRunReconciliation = async () => {
    setIsRunning(true);
    try {
      // Simulate reconciliation process
      await new Promise(resolve => setTimeout(resolve, 2000));
      toast.success('Reconciliation completed successfully');
      setIsRunReconciliationModalOpen(false);
      loadData();
    } catch (error) {
      toast.error('Failed to run reconciliation');
    } finally {
      setIsRunning(false);
    }
  };

  const clearFilters = () => {
    setStatusFilter('all');
    setAccountFilter('all');
    setSearchQuery('');
  };

  // Reset to first page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter, accountFilter, searchQuery]);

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
            Reconciliation
          </h1>
          <p className="text-sm md:text-base text-muted-foreground">
            Manage account reconciliations and verify balances
          </p>
        </div>
        <Button onClick={() => setIsRunReconciliationModalOpen(true)}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Run Reconciliation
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
            placeholder="Search by reconciliation number or account..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-9"
          />
        </div>
        <Select value={accountFilter} onValueChange={setAccountFilter}>
          <SelectTrigger className="w-[180px] h-9">
            <SelectValue placeholder="Account" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Accounts</SelectItem>
            {uniqueAccounts.map((account) => (
              <SelectItem key={account} value={account}>
                {account}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as FilterStatus)}>
          <SelectTrigger className="w-[180px] h-9">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="completed">Completed</SelectItem>
            <SelectItem value="discrepancies">Discrepancies</SelectItem>
          </SelectContent>
        </Select>
        {(statusFilter !== 'all' || accountFilter !== 'all' || searchQuery) && (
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
          <CardTitle>Reconciliation Records</CardTitle>
          <CardDescription>
            {sortedReconciliations.length} record{sortedReconciliations.length !== 1 ? 's' : ''} found
          </CardDescription>
        </CardHeader>
        <CardContent>
          {paginatedReconciliations.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <AlertTriangle className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>No reconciliation records found</p>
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
                        onClick={() => handleSort('reconciliation_number')}
                        className="h-8 -ml-3"
                      >
                        Reconciliation Number
                        <ArrowUpDown className="ml-2 h-3 w-3" />
                      </Button>
                    </TableHead>
                    <TableHead>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleSort('account')}
                        className="h-8 -ml-3"
                      >
                        Account
                        <ArrowUpDown className="ml-2 h-3 w-3" />
                      </Button>
                    </TableHead>
                    <TableHead>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleSort('reconciliation_date')}
                        className="h-8 -ml-3"
                      >
                        Date
                        <ArrowUpDown className="ml-2 h-3 w-3" />
                      </Button>
                    </TableHead>
                    <TableHead className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleSort('opening_balance')}
                        className="h-8 -ml-3"
                      >
                        Opening Balance
                        <ArrowUpDown className="ml-2 h-3 w-3" />
                      </Button>
                    </TableHead>
                    <TableHead className="text-right">Transactions</TableHead>
                    <TableHead className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleSort('closing_balance')}
                        className="h-8 -ml-3"
                      >
                        Closing Balance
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
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedReconciliations.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="font-medium">
                        {item.reconciliation_number}
                      </TableCell>
                      <TableCell>{item.account}</TableCell>
                      <TableCell>{formatDate(item.reconciliation_date)}</TableCell>
                      <TableCell className="text-right">
                        MWK {formatCurrency(item.opening_balance)}
                      </TableCell>
                      <TableCell className="text-right">
                        {item.transactions_count}
                      </TableCell>
                      <TableCell className="text-right font-medium">
                        MWK {formatCurrency(item.closing_balance)}
                      </TableCell>
                      <TableCell>
                        <span
                          className={cn(
                            'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
                            getStatusBadgeColor(item.status)
                          )}
                        >
                          {item.status === 'completed' && <CheckCircle className="h-3 w-3 mr-1" />}
                          {item.status === 'pending' && <Clock className="h-3 w-3 mr-1" />}
                          {item.status === 'discrepancies' && <AlertTriangle className="h-3 w-3 mr-1" />}
                          {getStatusLabel(item.status)}
                        </span>
                        {item.discrepancies > 0 && (
                          <div className="text-xs text-red-600 mt-1">
                            {item.discrepancies} discrepancy{item.discrepancies !== 1 ? 'ies' : 'y'}
                          </div>
                        )}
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

      {/* Run Reconciliation Modal */}
      <ConfirmModal
        isOpen={isRunReconciliationModalOpen}
        onClose={() => setIsRunReconciliationModalOpen(false)}
        onConfirm={handleRunReconciliation}
        title="Run Reconciliation"
        message="This will run reconciliation for all accounts. This process may take a few minutes. Continue?"
        confirmText="Run Reconciliation"
        cancelText="Cancel"
        variant="default"
        isLoading={isRunning}
      />

      {/* View Reconciliation Detail Modal */}
      {viewingReconciliation && (
        <Card className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <Card className="relative z-50 w-full max-w-2xl mx-4 max-h-[90vh] overflow-y-auto">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Reconciliation Details</CardTitle>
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
                  <p className="text-sm font-medium text-muted-foreground">Reconciliation Number</p>
                  <p className="text-base font-medium">{viewingReconciliation.reconciliation_number}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Account</p>
                  <p className="text-base">{viewingReconciliation.account}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Date</p>
                  <p className="text-base">{formatDate(viewingReconciliation.reconciliation_date)}</p>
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
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Opening Balance</p>
                  <p className="text-base font-medium">
                    MWK {formatCurrency(viewingReconciliation.opening_balance)}
                  </p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Closing Balance</p>
                  <p className="text-base font-medium">
                    MWK {formatCurrency(viewingReconciliation.closing_balance)}
                  </p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Transactions</p>
                  <p className="text-base">{viewingReconciliation.transactions_count}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Total Debits</p>
                  <p className="text-base">MWK {formatCurrency(viewingReconciliation.total_debits)}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Total Credits</p>
                  <p className="text-base">MWK {formatCurrency(viewingReconciliation.total_credits)}</p>
                </div>
                {viewingReconciliation.discrepancies > 0 && (
                  <>
                    <div>
                      <p className="text-sm font-medium text-muted-foreground">Discrepancies</p>
                      <p className="text-base text-red-600">{viewingReconciliation.discrepancies}</p>
                    </div>
                    {viewingReconciliation.discrepancy_amount && (
                      <div>
                        <p className="text-sm font-medium text-muted-foreground">Discrepancy Amount</p>
                        <p className="text-base text-red-600 font-medium">
                          MWK {formatCurrency(viewingReconciliation.discrepancy_amount)}
                        </p>
                      </div>
                    )}
                  </>
                )}
              </div>
              {viewingReconciliation.notes && (
                <div>
                  <p className="text-sm font-medium text-muted-foreground mb-2">Notes</p>
                  <p className="text-base">{viewingReconciliation.notes}</p>
                </div>
              )}
            </CardContent>
          </Card>
        </Card>
      )}
    </div>
  );
}

