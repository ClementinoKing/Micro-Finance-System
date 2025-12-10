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
  CheckCircle,
  Clock,
  RefreshCw,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { PageLoader } from '@/components/ui/PageLoader';
import { fetchAllJournals, fetchJournalEntries, type FinancialJournal, type FinancialJournalEntry } from '@/lib/financialJournal';

type FilterJournalType = 'all' | FinancialJournal['journal_type'];
type FilterPosted = 'all' | 'posted' | 'unposted';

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
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function getJournalTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    disbursement: 'Disbursement',
    repayment: 'Repayment',
    fee: 'Processing Fee',
    penalty: 'Penalty',
    reversal: 'Reversal',
    commission: 'Commission',
    settlement: 'Settlement',
    other: 'Other',
  };
  return labels[type] || type;
}

function getJournalTypeBadgeColor(type: string): string {
  const colors: Record<string, string> = {
    disbursement: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',
    repayment: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
    fee: 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200',
    penalty: 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200',
    reversal: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
    commission: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200',
    settlement: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900 dark:text-indigo-200',
    other: 'bg-gray-100 text-gray-800',
  };
  return colors[type] || 'bg-gray-100 text-gray-800';
}

export default function Accounting() {
  const [entries, setEntries] = useState<FinancialJournal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filter state
  const [journalTypeFilter, setJournalTypeFilter] = useState<FilterJournalType>('all');
  const [postedFilter, setPostedFilter] = useState<FilterPosted>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Sorting state
  const [sortConfig, setSortConfig] = useState<SortConfig<FinancialJournal> | null>(null);

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage] = useState(10);

  // View detail state
  const [viewingEntry, setViewingEntry] = useState<FinancialJournal | null>(null);
  const [viewingEntryDetails, setViewingEntryDetails] = useState<FinancialJournalEntry[]>([]);
  const [loadingEntryDetails, setLoadingEntryDetails] = useState(false);

  // Load data
  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: fetchError } = await fetchAllJournals();
      if (fetchError) {
        setError(fetchError.message || 'Failed to fetch journal entries');
        setEntries([]);
      } else {
        setEntries(data || []);
      }
    } catch (err: any) {
      setError(err.message || 'An error occurred');
      setEntries([]);
    } finally {
      setLoading(false);
    }
  };

  // Filter entries
  const filteredEntries = useMemo(() => {
    let filtered = entries;

    // Journal type filter
    if (journalTypeFilter !== 'all') {
      filtered = filtered.filter((entry) => entry.journal_type === journalTypeFilter);
    }

    // Posted filter
    if (postedFilter === 'posted') {
      filtered = filtered.filter((entry) => entry.posted);
    } else if (postedFilter === 'unposted') {
      filtered = filtered.filter((entry) => !entry.posted);
    }

    // Search query
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (entry) =>
          entry.journal_number.toLowerCase().includes(query) ||
          entry.debit_account.toLowerCase().includes(query) ||
          entry.credit_account.toLowerCase().includes(query) ||
          (entry.metadata?.loan_number && entry.metadata.loan_number.toLowerCase().includes(query))
      );
    }

    return filtered;
  }, [entries, journalTypeFilter, postedFilter, searchQuery]);

  // Sort entries
  const sortedEntries = useMemo(() => {
    if (!sortConfig) return filteredEntries;

    return [...filteredEntries].sort((a, b) => {
      let aValue: any = a[sortConfig.key as keyof FinancialJournal];
      let bValue: any = b[sortConfig.key as keyof FinancialJournal];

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

      if (aValue instanceof Date && bValue instanceof Date) {
        const comparison = aValue.getTime() - bValue.getTime();
        return sortConfig.direction === 'asc' ? comparison : -comparison;
      }

      return 0;
    });
  }, [filteredEntries, sortConfig]);

  // Pagination
  const totalPages = Math.ceil(sortedEntries.length / itemsPerPage);
  const paginatedEntries = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return sortedEntries.slice(startIndex, startIndex + itemsPerPage);
  }, [sortedEntries, currentPage, itemsPerPage]);

  const handleSort = (key: keyof FinancialJournal) => {
    const newDirection = getNextSortDirection(sortConfig?.direction ?? null);
    setSortConfig(newDirection ? { key, direction: newDirection } : null);
  };

  const handleViewEntry = async (entry: FinancialJournal) => {
    setViewingEntry(entry);
    setLoadingEntryDetails(true);
    setViewingEntryDetails([]);
    
    try {
      const { data, error } = await fetchJournalEntries(entry.id);
      if (!error && data) {
        setViewingEntryDetails(data);
      }
    } catch (err) {
      console.error('Failed to fetch journal entry details:', err);
    } finally {
      setLoadingEntryDetails(false);
    }
  };

  const handleExport = () => {
    const exportData = paginatedEntries.map((entry) => ({
      'Journal Number': entry.journal_number,
      'Type': getJournalTypeLabel(entry.journal_type),
      'Date': formatDate(entry.created_at),
      'Debit Account': entry.debit_account,
      'Credit Account': entry.credit_account,
      'Amount': entry.amount,
      'Currency': entry.currency,
      'Posted': entry.posted ? 'Yes' : 'No',
      'Posted At': formatDate(entry.posted_at),
    }));

    exportToCSV(exportData, `journal-entries-${new Date().toISOString().split('T')[0]}.csv`);
  };

  const clearFilters = () => {
    setJournalTypeFilter('all');
    setPostedFilter('all');
    setSearchQuery('');
  };

  // Reset to first page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [journalTypeFilter, postedFilter, searchQuery]);
  
  // Reset to first page when sorting changes
  useEffect(() => {
    if (sortConfig) {
      setCurrentPage(1);
    }
  }, [sortConfig?.key, sortConfig?.direction]);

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
            Accounting
          </h1>
          <p className="text-sm md:text-base text-muted-foreground">
            View and manage financial journal entries
          </p>
        </div>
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
            placeholder="Search by journal number, account, or loan number..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-9"
          />
        </div>
        <Select value={journalTypeFilter} onValueChange={(value) => setJournalTypeFilter(value as FilterJournalType)}>
          <SelectTrigger className="w-[180px] h-9">
            <SelectValue placeholder="Journal Type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            <SelectItem value="disbursement">Disbursement</SelectItem>
            <SelectItem value="repayment">Repayment</SelectItem>
            <SelectItem value="fee">Processing Fee</SelectItem>
            <SelectItem value="penalty">Penalty</SelectItem>
            <SelectItem value="reversal">Reversal</SelectItem>
            <SelectItem value="commission">Commission</SelectItem>
            <SelectItem value="settlement">Settlement</SelectItem>
            <SelectItem value="other">Other</SelectItem>
          </SelectContent>
        </Select>
        <Select value={postedFilter} onValueChange={(value) => setPostedFilter(value as FilterPosted)}>
          <SelectTrigger className="w-[180px] h-9">
            <SelectValue placeholder="Posted Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="posted">Posted</SelectItem>
            <SelectItem value="unposted">Unposted</SelectItem>
          </SelectContent>
        </Select>
        {(journalTypeFilter !== 'all' || postedFilter !== 'all' || searchQuery) && (
          <Button variant="ghost" size="sm" onClick={clearFilters} className="h-9">
            <X className="h-4 w-4" />
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={handleExport} className="h-9">
          <Download className="h-4 w-4 mr-2" />
          Export
        </Button>
      </div>

      {/* Journal Entries Table */}
      <Card>
        <CardHeader>
          <CardTitle>Journal Entries</CardTitle>
          <CardDescription>
            {sortedEntries.length} entr{sortedEntries.length !== 1 ? 'ies' : 'y'} found
          </CardDescription>
        </CardHeader>
        <CardContent>
          {paginatedEntries.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <p>No journal entries found</p>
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
                        onClick={() => handleSort('journal_number')}
                        className="h-8 -ml-3"
                      >
                        Journal Number
                        <ArrowUpDown className="ml-2 h-3 w-3" />
                      </Button>
                    </TableHead>
                    <TableHead>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleSort('journal_type')}
                        className="h-8 -ml-3"
                      >
                        Type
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
                        Date
                        <ArrowUpDown className="ml-2 h-3 w-3" />
                      </Button>
                    </TableHead>
                    <TableHead>Debit Account</TableHead>
                    <TableHead>Credit Account</TableHead>
                    <TableHead className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleSort('amount')}
                        className="h-8 -ml-3"
                      >
                        Amount
                        <ArrowUpDown className="ml-2 h-3 w-3" />
                      </Button>
                    </TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedEntries.map((entry) => (
                    <TableRow key={entry.id}>
                      <TableCell className="font-medium">
                        {entry.journal_number}
                      </TableCell>
                      <TableCell>
                        <span
                          className={cn(
                            'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
                            getJournalTypeBadgeColor(entry.journal_type)
                          )}
                        >
                          {getJournalTypeLabel(entry.journal_type)}
                        </span>
                      </TableCell>
                      <TableCell>
                        {formatDate(entry.created_at)}
                      </TableCell>
                      <TableCell>{entry.debit_account}</TableCell>
                      <TableCell>{entry.credit_account}</TableCell>
                      <TableCell className="text-right font-medium">
                        {entry.currency} {formatCurrency(entry.amount)}
                      </TableCell>
                      <TableCell>
                        {entry.posted ? (
                          <span className="inline-flex items-center gap-1 text-green-600 dark:text-green-400">
                            <CheckCircle className="h-4 w-4" />
                            Posted
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-yellow-600 dark:text-yellow-400">
                            <Clock className="h-4 w-4" />
                            Pending
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleViewEntry(entry)}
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
                    {Math.min(currentPage * itemsPerPage, sortedEntries.length)} of{' '}
                    {sortedEntries.length} entries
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

      {/* View Entry Detail Modal */}
      {viewingEntry && (
        <Card className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <Card className="relative z-50 w-full max-w-2xl mx-4 max-h-[90vh] overflow-y-auto">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Journal Entry Details</CardTitle>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setViewingEntry(null)}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Journal Number</p>
                  <p className="text-base font-medium">{viewingEntry.journal_number}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Type</p>
                  <span
                    className={cn(
                      'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
                      getJournalTypeBadgeColor(viewingEntry.journal_type)
                    )}
                  >
                    {getJournalTypeLabel(viewingEntry.journal_type)}
                  </span>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Date</p>
                  <p className="text-base">{formatDate(viewingEntry.created_at)}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Amount</p>
                  <p className="text-base font-medium">
                    {viewingEntry.currency} {formatCurrency(viewingEntry.amount)}
                  </p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Debit Account</p>
                  <p className="text-base">{viewingEntry.debit_account}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Credit Account</p>
                  <p className="text-base">{viewingEntry.credit_account}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Status</p>
                  {viewingEntry.posted ? (
                    <span className="inline-flex items-center gap-1 text-green-600 dark:text-green-400">
                      <CheckCircle className="h-4 w-4" />
                      Posted
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-yellow-600 dark:text-yellow-400">
                      <Clock className="h-4 w-4" />
                      Pending
                    </span>
                  )}
                </div>
                {viewingEntry.posted_at && (
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Posted At</p>
                    <p className="text-base">{formatDate(viewingEntry.posted_at)}</p>
                  </div>
                )}
              </div>
              {viewingEntry.metadata && Object.keys(viewingEntry.metadata).length > 0 && (
                <div>
                  <p className="text-sm font-medium text-muted-foreground mb-2">Metadata</p>
                  <pre className="bg-muted p-3 rounded-md text-sm overflow-x-auto">
                    {JSON.stringify(viewingEntry.metadata, null, 2)}
                  </pre>
                </div>
              )}
              
              {/* Journal Entries Breakdown */}
              <div>
                <p className="text-sm font-medium text-muted-foreground mb-2">Journal Entries</p>
                {loadingEntryDetails ? (
                  <div className="text-center py-4 text-muted-foreground">
                    <RefreshCw className="h-4 w-4 animate-spin mx-auto mb-2" />
                    <p className="text-sm">Loading entries...</p>
                  </div>
                ) : viewingEntryDetails.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No entries found</p>
                ) : (
                  <div className="rounded-md border overflow-hidden">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Type</TableHead>
                          <TableHead>Account</TableHead>
                          <TableHead className="text-right">Amount</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {viewingEntryDetails.map((entry) => (
                          <TableRow key={entry.id}>
                            <TableCell>
                              <span
                                className={cn(
                                  'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium',
                                  entry.entry_type === 'debit'
                                    ? 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200'
                                    : 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200'
                                )}
                              >
                                {entry.entry_type === 'debit' ? 'Debit' : 'Credit'}
                              </span>
                            </TableCell>
                            <TableCell className="font-medium">{entry.account}</TableCell>
                            <TableCell className="text-right font-medium">
                              {viewingEntry.currency} {formatCurrency(entry.amount)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </Card>
      )}
    </div>
  );
}
