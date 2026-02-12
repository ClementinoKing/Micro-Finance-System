import { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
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
  Download,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ArrowUpDown,
  X,
  Mail,
  CheckCircle,
  AlertTriangle,
  Calendar,
  AlertCircle,
  DollarSign,
  Receipt,
  MoreVertical,
  ExternalLink,
  Eye,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { PageLoader } from '@/components/ui/PageLoader';
import { toast } from '@/lib/toast';
import { type CollectionItem } from '@/data/mockCollectionsData';
import {
  fetchCollections,
  markCollectionCaseResolved,
  recordCollectionReminderSent,
} from '@/lib/collections';
import { RepaymentScheduleModal } from '@/components/RepaymentScheduleModal';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

type FilterStatus = 'all' | 'overdue' | 'delinquent' | 'in_collections' | 'resolved' | 'upcoming' | 'collected';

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

function formatDateTime(dateString: string | null | undefined): string {
  if (!dateString) return 'Never';
  const date = new Date(dateString);
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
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
      return 'bg-gray-100 text-gray-800';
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

function calculateDaysUntilDue(dueDate: string | null): number | null {
  if (!dueDate) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(dueDate);
  due.setHours(0, 0, 0, 0);
  const diffTime = due.getTime() - today.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  return diffDays >= 0 ? diffDays : null;
}

function getPriorityBadgeColor(priority: string): string {
  switch (priority) {
    case 'low':
      return 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200';
    case 'medium':
      return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200';
    case 'high':
      return 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200';
    case 'critical':
      return 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200';
    default:
      return 'bg-gray-100 text-gray-800';
  }
}

function getPriorityLabel(priority: string): string {
  switch (priority) {
    case 'low':
      return 'Low';
    case 'medium':
      return 'Medium';
    case 'high':
      return 'High';
    case 'critical':
      return 'Critical';
    default:
      return priority;
  }
}

export default function Collections() {
  const navigate = useNavigate();
  const [collections, setCollections] = useState<CollectionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filter state
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    // Default to current month in YYYY-MM format
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });

  // Sorting state
  const [sortConfig, setSortConfig] = useState<SortConfig<CollectionItem> | null>(null);

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  // Repayment schedule modal state
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [selectedLoanId, setSelectedLoanId] = useState<string>('');
  const [selectedLoanNumber, setSelectedLoanNumber] = useState<string>('');
  const [sendingReminderByLoan, setSendingReminderByLoan] = useState<Record<string, boolean>>({});
  const [resolvingByLoan, setResolvingByLoan] = useState<Record<string, boolean>>({});

  // Generate month options (last 12 months + current + next 3 months)
  const monthOptions = useMemo(() => {
    const options: { value: string; label: string }[] = [];
    const today = new Date();
    
    // Add past 12 months
    for (let i = 12; i >= 1; i--) {
      const date = new Date(today.getFullYear(), today.getMonth() - i, 1);
      const value = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      const label = date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      options.push({ value, label });
    }
    
    // Add current month
    const currentValue = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    const currentLabel = today.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    options.push({ value: currentValue, label: `${currentLabel} (Current)` });
    
    // Add next 3 months
    for (let i = 1; i <= 3; i++) {
      const date = new Date(today.getFullYear(), today.getMonth() + i, 1);
      const value = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      const label = date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      options.push({ value, label });
    }
    
    return options;
  }, []);

  // Load data
  useEffect(() => {
    loadData();
  }, [selectedMonth]);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error } = await fetchCollections(selectedMonth);
      if (error) {
        setError(error.message || 'Failed to load collections data');
        setCollections([]);
      } else {
        setCollections(data || []);
      }
    } catch (err: any) {
      setError(err.message || 'An error occurred');
      setCollections([]);
    } finally {
      setLoading(false);
    }
  };

  // Calculate summary statistics
  const summaryStats = useMemo(() => {
    const overdue = collections.filter(item => item.days_overdue > 0).length;
    const upcoming = collections.filter(item => {
      const daysUntilDue = calculateDaysUntilDue(item.next_payment_date);
      return daysUntilDue !== null && daysUntilDue >= 0 && item.days_overdue === 0 && item.status !== 'collected';
    }).length;
    const collected = collections.filter(item => item.status === 'collected').length;
    const totalAmount = collections.reduce((sum, item) => sum + item.outstanding_amount, 0);
    const totalMonthly = collections.reduce((sum, item) => sum + item.monthly_payment, 0);
    const collectedAmount = collections
      .filter(item => item.status === 'collected')
      .reduce((sum, item) => sum + item.monthly_payment, 0);
    return { overdue, upcoming, collected, totalAmount, totalMonthly, collectedAmount };
  }, [collections]);

  // Filter collections
  const filteredCollections = useMemo(() => {
    let filtered = collections;

    // Status filter
    if (statusFilter !== 'all') {
      if (statusFilter === 'upcoming') {
        // Filter for upcoming payments (not overdue)
        filtered = filtered.filter((item) => {
          const daysUntilDue = calculateDaysUntilDue(item.next_payment_date);
          return daysUntilDue !== null && daysUntilDue >= 0 && item.days_overdue === 0 && item.status !== 'collected';
        });
      } else {
        filtered = filtered.filter((item) => item.status === statusFilter);
      }
    }

    // Search query
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (item) =>
          item.loan_number.toLowerCase().includes(query) ||
          item.client_name.toLowerCase().includes(query) ||
          item.client_email.toLowerCase().includes(query)
      );
    }

    return filtered;
  }, [collections, statusFilter, searchQuery]);

  // Sort collections
  const sortedCollections = useMemo(() => {
    let sorted = [...filteredCollections];

    if (!sortConfig) {
      // Default sort: next_payment_date ascending, then days_overdue descending
      sorted.sort((a, b) => {
        // Handle null dates
        if (!a.next_payment_date && !b.next_payment_date) {
          return b.days_overdue - a.days_overdue; // Most overdue first
        }
        if (!a.next_payment_date) return 1; // Nulls at end
        if (!b.next_payment_date) return -1;
        
        // Sort by date first
        const dateCompare = new Date(a.next_payment_date).getTime() - new Date(b.next_payment_date).getTime();
        if (dateCompare !== 0) return dateCompare;
        
        // Then by days overdue (descending)
        return b.days_overdue - a.days_overdue;
      });
      return sorted;
    }

    // User-specified sort
    return sorted.sort((a, b) => {
      let aValue: any = a[sortConfig.key as keyof CollectionItem];
      let bValue: any = b[sortConfig.key as keyof CollectionItem];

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
  }, [filteredCollections, sortConfig]);

  // Pagination
  const totalPages = Math.ceil(sortedCollections.length / itemsPerPage);
  const startItemIndex = sortedCollections.length === 0 ? 0 : (currentPage - 1) * itemsPerPage + 1;
  const endItemIndex = Math.min(currentPage * itemsPerPage, sortedCollections.length);
  const paginatedCollections = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return sortedCollections.slice(startIndex, startIndex + itemsPerPage);
  }, [sortedCollections, currentPage, itemsPerPage]);

  const visiblePageNumbers = useMemo(() => {
    const maxVisible = 5;
    if (totalPages <= maxVisible) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }

    const half = Math.floor(maxVisible / 2);
    let start = Math.max(1, currentPage - half);
    let end = Math.min(totalPages, start + maxVisible - 1);

    if (end - start < maxVisible - 1) {
      start = Math.max(1, end - maxVisible + 1);
    }

    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  }, [currentPage, totalPages]);

  const handleSort = (key: keyof CollectionItem) => {
    const newDirection = getNextSortDirection(sortConfig?.direction ?? null);
    setSortConfig(newDirection ? { key, direction: newDirection } : null);
  };

  const handleExport = () => {
    const exportData = paginatedCollections.map((item) => ({
      'Loan Number': item.loan_number,
      'Client Name': item.client_name,
      'Client Email': item.client_email,
      'Outstanding Amount': item.outstanding_amount,
      'Monthly Payment': item.monthly_payment,
      'Days Overdue': item.days_overdue,
      'Status': getStatusLabel(item.status),
      'Priority': getPriorityLabel(item.collection_priority),
      'Last Payment Date': formatDate(item.last_payment_date),
    }));

    exportToCSV(exportData, `collections-${new Date().toISOString().split('T')[0]}.csv`);
  };

  const handleSendReminder = async (item: CollectionItem) => {
    if (sendingReminderByLoan[item.loan_id]) return;

    setSendingReminderByLoan((prev) => ({ ...prev, [item.loan_id]: true }));
    try {
      const { data, error } = await recordCollectionReminderSent(
        item.loan_id,
        selectedMonth,
        'email',
        `Manual reminder from collections table for ${item.loan_number}`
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

      await loadData();
    } catch (error: any) {
      toast.error(error.message || `Failed to send reminder for ${item.loan_number}`);
    } finally {
      setSendingReminderByLoan((prev) => ({ ...prev, [item.loan_id]: false }));
    }
  };

  const handleMarkResolved = async (item: CollectionItem) => {
    if (resolvingByLoan[item.loan_id]) return;

    setResolvingByLoan((prev) => ({ ...prev, [item.loan_id]: true }));
    try {
      const { error } = await markCollectionCaseResolved(
        item.loan_id,
        selectedMonth,
        undefined
      );

      if (error) {
        toast.error(error.message || `Failed to resolve ${item.loan_number}`);
        return;
      }

      toast.success(`Collection case for ${item.loan_number} marked as resolved`);
      await loadData();
    } catch (error: any) {
      toast.error(error.message || `Failed to resolve ${item.loan_number}`);
    } finally {
      setResolvingByLoan((prev) => ({ ...prev, [item.loan_id]: false }));
    }
  };

  const handleViewSchedule = (item: CollectionItem) => {
    setSelectedLoanId(item.loan_id);
    setSelectedLoanNumber(item.loan_number);
    setScheduleModalOpen(true);
  };

  const handleViewCase = (item: CollectionItem) => {
    navigate(`/collections/${item.loan_id}?month=${selectedMonth}`);
  };

  const clearFilters = () => {
    setStatusFilter('all');
    setSearchQuery('');
    // Reset to current month
    const now = new Date();
    setSelectedMonth(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
  };

  // Reset to first page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter, searchQuery, selectedMonth]);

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
            Collections
          </h1>
          <p className="text-sm md:text-base text-muted-foreground">
            {(() => {
              const [year, month] = selectedMonth.split('-').map(Number);
              const monthName = new Date(year, month - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
              return `Overdue collections and upcoming repayments for ${monthName} (shown 7 days before due date)`;
            })()}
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

      {/* Summary Statistics */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Overdue Cases</CardTitle>
            <AlertTriangle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-600">{summaryStats.overdue}</div>
            <p className="text-xs text-muted-foreground">Requires immediate attention</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Upcoming Payments</CardTitle>
            <Calendar className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-600">{summaryStats.upcoming}</div>
            <p className="text-xs text-muted-foreground">Due this month</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Collected</CardTitle>
            <CheckCircle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">{summaryStats.collected}</div>
            <p className="text-xs text-muted-foreground">Successfully collected</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Outstanding</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">MWK {formatCurrency(summaryStats.totalAmount)}</div>
            <p className="text-xs text-muted-foreground">Unpaid amounts</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Collected Amount</CardTitle>
            <Receipt className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">MWK {formatCurrency(summaryStats.collectedAmount)}</div>
            <p className="text-xs text-muted-foreground">Paid this month</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters and Actions Bar */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="flex-1">
            <Input
              placeholder="Search by loan number, client name, or email..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-9"
            />
          </div>
          <Select value={selectedMonth} onValueChange={setSelectedMonth}>
            <SelectTrigger className="w-[200px] h-9">
              <SelectValue placeholder="Select Month" />
            </SelectTrigger>
            <SelectContent>
              {monthOptions.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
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
              <SelectItem value="overdue">Overdue</SelectItem>
              <SelectItem value="delinquent">Delinquent</SelectItem>
              <SelectItem value="in_collections">In Collections</SelectItem>
              <SelectItem value="upcoming">Upcoming</SelectItem>
              <SelectItem value="collected">Collected</SelectItem>
              <SelectItem value="resolved">Resolved</SelectItem>
            </SelectContent>
          </Select>
          {(() => {
            const now = new Date();
            const currentMonthValue = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
            const hasFilters = statusFilter !== 'all' || searchQuery || selectedMonth !== currentMonthValue;
            return hasFilters && (
              <Button variant="ghost" size="sm" onClick={clearFilters} className="h-9">
                <X className="h-4 w-4" />
              </Button>
            );
          })()}
          <Button variant="outline" size="sm" onClick={handleExport} className="h-9">
            <Download className="h-4 w-4 mr-2" />
            Export
          </Button>
        </div>
      </div>

      {/* Collections Table */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div>
              <CardTitle>Collection Cases</CardTitle>
              <CardDescription>
                {sortedCollections.length} case{sortedCollections.length !== 1 ? 's' : ''} found
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">Rows</span>
              <Select
                value={String(itemsPerPage)}
                onValueChange={(value) => {
                  setItemsPerPage(Number(value));
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger className="h-8 w-[88px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="10">10</SelectItem>
                  <SelectItem value="20">20</SelectItem>
                  <SelectItem value="50">50</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {paginatedCollections.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <AlertTriangle className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>No collection cases found</p>
            </div>
          ) : (
            <>
              <div className="rounded-md border overflow-hidden">
              <Table className="table-auto [&_th]:h-9 [&_th]:px-2 [&_td]:px-2 [&_td]:py-2">
                <TableHeader className="bg-muted/30">
                  <TableRow>
                    <TableHead>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleSort('loan_number')}
                        className="h-7 -ml-2"
                      >
                        Loan Number
                        <ArrowUpDown className="ml-2 h-3 w-3" />
                      </Button>
                    </TableHead>
                    <TableHead>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleSort('client_name')}
                        className="h-7 -ml-2"
                      >
                        Client
                        <ArrowUpDown className="ml-2 h-3 w-3" />
                      </Button>
                    </TableHead>
                    <TableHead className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleSort('outstanding_amount')}
                        className="h-7 -ml-2"
                      >
                        Outstanding Amount
                        <ArrowUpDown className="ml-2 h-3 w-3" />
                      </Button>
                    </TableHead>
                    <TableHead>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleSort('next_payment_date')}
                        className="h-7 -ml-2"
                      >
                        Due Date
                        <ArrowUpDown className="ml-2 h-3 w-3" />
                      </Button>
                    </TableHead>
                    <TableHead className="text-left">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleSort('days_overdue')}
                        className="h-7 -ml-2"
                      >
                        Days
                        <ArrowUpDown className="ml-2 h-3 w-3" />
                      </Button>
                    </TableHead>
                    <TableHead>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleSort('status')}
                        className="h-7 -ml-2"
                      >
                        Status / Priority
                        <ArrowUpDown className="ml-2 h-3 w-3" />
                      </Button>
                    </TableHead>
                    <TableHead className="whitespace-nowrap">Reminders</TableHead>
                    <TableHead className="whitespace-nowrap">Last Reminder</TableHead>
                    <TableHead className="text-right w-[56px]">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedCollections.map((item) => (
                    <TableRow
                      key={item.id}
                      className="cursor-pointer hover:bg-muted/40"
                      onClick={() => handleViewCase(item)}
                    >
                      <TableCell className="font-medium whitespace-nowrap">
                        {item.loan_number}
                      </TableCell>
                      <TableCell>
                        <div className="space-y-0.5 max-w-[220px]">
                          <div className="font-medium truncate">{item.client_name}</div>
                          <div className="text-xs text-muted-foreground truncate">
                            {item.client_email}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-medium whitespace-nowrap">
                        MWK {formatCurrency(item.outstanding_amount)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <div className="flex flex-col gap-0.5">
                          <span className="font-medium">
                            {formatDate(item.next_payment_date)}
                          </span>
                          {(() => {
                            const daysUntilDue = calculateDaysUntilDue(item.next_payment_date);
                            if (daysUntilDue !== null && daysUntilDue <= 7 && item.days_overdue === 0) {
                              return (
                                <span
                                  className={cn(
                                    'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium w-fit',
                                    daysUntilDue === 0 ? 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200' :
                                    daysUntilDue <= 3 ? 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200' :
                                    'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200'
                                  )}
                                  title={daysUntilDue === 0 ? 'Due today' : `${daysUntilDue} days until due`}
                                >
                                  <AlertCircle className="h-3 w-3" />
                                  {daysUntilDue === 0 ? 'Due Today' : `${daysUntilDue} day${daysUntilDue !== 1 ? 's' : ''} left`}
                                </span>
                              );
                            }
                            return null;
                          })()}
                        </div>
                      </TableCell>
                      <TableCell className="text-left whitespace-nowrap">
                        {item.status === 'collected' ? (
                          <span className="font-medium text-green-600">
                            Collected
                          </span>
                        ) : item.days_overdue > 0 ? (
                          <span className={cn(
                            'font-medium',
                            item.days_overdue > 60 ? 'text-red-600' :
                            item.days_overdue > 30 ? 'text-orange-600' :
                            'text-yellow-600'
                          )}>
                            {item.days_overdue} overdue
                          </span>
                        ) : (
                          (() => {
                            const daysUntilDue = calculateDaysUntilDue(item.next_payment_date);
                            if (daysUntilDue !== null) {
                              return (
                                <span className={cn(
                                  'font-medium',
                                  daysUntilDue <= 3 ? 'text-orange-600' :
                                  daysUntilDue <= 7 ? 'text-yellow-600' :
                                  'text-green-600'
                                )}>
                                  {daysUntilDue} days
                                </span>
                              );
                            }
                            return <span className="text-muted-foreground">-</span>;
                          })()
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-0.5">
                          <span
                            className={cn(
                              'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium w-fit',
                              getStatusBadgeColor(item.status, !!item.is_persisted_resolved)
                            )}
                          >
                            {getStatusLabel(item.status, item.is_persisted_resolved)}
                          </span>
                          <span
                            className={cn(
                              'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium w-fit',
                              getPriorityBadgeColor(item.collection_priority)
                            )}
                          >
                            {getPriorityLabel(item.collection_priority)}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <span className="font-medium">{item.reminders_sent_count ?? 0}</span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {formatDateTime(item.last_reminder_sent_at)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Popover>
                          <PopoverTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={(e) => e.stopPropagation()}
                              className="h-8 w-8"
                              title="More actions"
                            >
                              <MoreVertical className="h-4 w-4" />
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent align="end" className="w-52 p-1">
                            <div className="flex flex-col">
                              <Button
                                variant="ghost"
                                className="justify-start"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleViewCase(item);
                                }}
                              >
                                <Eye className="h-4 w-4 mr-2" />
                                View Collection Case
                              </Button>
                              <Button
                                variant="ghost"
                                className="justify-start"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigate(`/loans/${item.loan_id}`);
                                }}
                              >
                                <ExternalLink className="h-4 w-4 mr-2" />
                                Open Loan Details
                              </Button>
                              <Button
                                variant="ghost"
                                className="justify-start"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleViewSchedule(item);
                                }}
                              >
                                <Calendar className="h-4 w-4 mr-2" />
                                View Repayment Schedule
                              </Button>
                              {item.status !== 'collected' && (
                                <Button
                                  variant="ghost"
                                  className="justify-start text-blue-600 hover:text-blue-700"
                                  disabled={!!sendingReminderByLoan[item.loan_id]}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleSendReminder(item);
                                  }}
                                >
                                  <Mail className="h-4 w-4 mr-2" />
                                  {sendingReminderByLoan[item.loan_id] ? 'Sending...' : 'Send Reminder'}
                                </Button>
                              )}
                              {item.status !== 'resolved' && item.status !== 'collected' && (
                                <Button
                                  variant="ghost"
                                  className="justify-start text-green-600 hover:text-green-700"
                                  disabled={!!resolvingByLoan[item.loan_id]}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleMarkResolved(item);
                                  }}
                                >
                                  <CheckCircle className="h-4 w-4 mr-2" />
                                  {resolvingByLoan[item.loan_id] ? 'Resolving...' : 'Mark as Resolved'}
                                </Button>
                              )}
                            </div>
                          </PopoverContent>
                        </Popover>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              </div>

              {/* Pagination */}
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between mt-4">
                <div className="text-sm text-muted-foreground">
                  Showing {startItemIndex} to {endItemIndex} of {sortedCollections.length} cases
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => setCurrentPage(1)}
                    disabled={currentPage === 1}
                  >
                    <ChevronsLeft className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                    disabled={currentPage === 1}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  {visiblePageNumbers.map((pageNum) => (
                    <Button
                      key={pageNum}
                      variant={pageNum === currentPage ? 'default' : 'outline'}
                      size="sm"
                      className="h-8 min-w-8 px-2"
                      onClick={() => setCurrentPage(pageNum)}
                    >
                      {pageNum}
                    </Button>
                  ))}
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
                    disabled={currentPage === totalPages || totalPages === 0}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => setCurrentPage(totalPages)}
                    disabled={currentPage === totalPages || totalPages === 0}
                  >
                    <ChevronsRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Repayment Schedule Modal */}
      <RepaymentScheduleModal
        isOpen={scheduleModalOpen}
        onClose={() => setScheduleModalOpen(false)}
        loanId={selectedLoanId}
        loanNumber={selectedLoanNumber}
      />
    </div>
  );
}
