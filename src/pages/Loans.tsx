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
  CreditCard,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  fetchLoans,
  fetchLoan,
  disburseLoan,
  type LoanWithRelations,
} from '@/lib/loans';
import { DisbursementModal } from '@/components/DisbursementModal';
import { fetchLoanProducts, type LoanProduct } from '@/lib/loanProducts';
import { useAuth } from '@/contexts/AuthContext';
import { PageLoader } from '@/components/ui/PageLoader';
import { toast } from '@/lib/toast';

type FilterStatus = 'all' | 'pending' | 'active' | 'completed' | 'defaulted' | 'written_off' | 'cancelled';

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
      return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
    case 'active':
      return 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200';
    case 'completed':
      return 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200';
    case 'defaulted':
      return 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200';
    case 'written_off':
      return 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200';
    case 'cancelled':
      return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
    default:
      return 'bg-gray-100 text-gray-800';
  }
}

function getStatusLabel(status: string): string {
  switch (status) {
    case 'pending':
      return 'Pending';
    case 'active':
      return 'Active';
    case 'completed':
      return 'Completed';
    case 'defaulted':
      return 'Defaulted';
    case 'written_off':
      return 'Written Off';
    case 'cancelled':
      return 'Cancelled';
    default:
      return status;
  }
}

export default function Loans() {
  const { userProfile } = useAuth();
  const [loans, setLoans] = useState<LoanWithRelations[]>([]);
  const [products, setProducts] = useState<LoanProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  // Filter state
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('all');
  const [productFilter, setProductFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Sorting state
  const [sortConfig, setSortConfig] = useState<SortConfig<LoanWithRelations> | null>(null);

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  // Modal state
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [viewingLoan, setViewingLoan] = useState<LoanWithRelations | null>(null);
  const [isDisbursementModalOpen, setIsDisbursementModalOpen] = useState(false);
  const [disbursingLoan, setDisbursingLoan] = useState<LoanWithRelations | null>(null);
  const [isDisbursing, setIsDisbursing] = useState(false);

  // Load data
  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [loansResult, productsResult] = await Promise.all([
        fetchLoans(),
        fetchLoanProducts({ status: 'active' }),
      ]);

      if (loansResult.error) {
        setError(loansResult.error.message || 'Failed to fetch loans');
        setLoans([]);
      } else {
        setLoans(loansResult.data || []);
      }

      if (productsResult.data) {
        setProducts(productsResult.data);
      }
    } catch (err: any) {
      setError(err.message || 'An error occurred');
      setLoans([]);
    } finally {
      setLoading(false);
    }
  };

  // Filter loans
  const filteredLoans = useMemo(() => {
    let filtered = loans;

    // Status filter
    if (statusFilter !== 'all') {
      filtered = filtered.filter((loan) => loan.status === statusFilter);
    }

    // Product filter
    if (productFilter !== 'all') {
      filtered = filtered.filter((loan) => loan.product_id === productFilter);
    }

    // Search query
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (loan) =>
          loan.loan_number.toLowerCase().includes(query) ||
          `${loan.client.first_name} ${loan.client.last_name}`.toLowerCase().includes(query) ||
          loan.client.email.toLowerCase().includes(query)
      );
    }

    return filtered;
  }, [loans, statusFilter, productFilter, searchQuery]);

  // Sort loans
  const sortedLoans = useMemo(() => {
    if (!sortConfig) return filteredLoans;
    return sortLoans(filteredLoans, sortConfig);
  }, [filteredLoans, sortConfig]);

  // Paginate loans
  const paginatedLoans = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    return sortedLoans.slice(startIndex, endIndex);
  }, [sortedLoans, currentPage, itemsPerPage]);

  const totalPages = Math.ceil(sortedLoans.length / itemsPerPage);

  // Handle sort
  const handleSort = (key: keyof LoanWithRelations | string) => {
    const currentKey = sortConfig?.key;
    const currentDirection = sortConfig?.direction;

    if (currentKey === key) {
      const nextDirection = getNextSortDirection(currentDirection ?? null);
      setSortConfig(nextDirection ? { key: key as keyof LoanWithRelations, direction: nextDirection } : null);
    } else {
      setSortConfig({ key: key as keyof LoanWithRelations, direction: 'asc' });
    }
  };

  // Custom sort function
  const sortLoans = (
    data: LoanWithRelations[],
    config: SortConfig<LoanWithRelations> | null
  ): LoanWithRelations[] => {
    if (!config || !config.direction) return data;

    return [...data].sort((a, b) => {
      let aValue: unknown;
      let bValue: unknown;

      const keyStr = String(config.key);

      if (keyStr === 'loan_number') {
        aValue = a.loan_number;
        bValue = b.loan_number;
      } else if (keyStr === 'client_name') {
        aValue = `${a.client.first_name} ${a.client.last_name}`;
        bValue = `${b.client.first_name} ${b.client.last_name}`;
      } else if (keyStr === 'product_name') {
        aValue = a.product.name;
        bValue = b.product.name;
      } else if (keyStr === 'principal_amount') {
        aValue = a.principal_amount;
        bValue = b.principal_amount;
      } else if (keyStr === 'status') {
        aValue = a.status;
        bValue = b.status;
      } else if (keyStr === 'disbursement_date') {
        aValue = a.disbursement_date || '';
        bValue = b.disbursement_date || '';
      } else if (keyStr === 'next_payment_date') {
        aValue = a.next_payment_date || '';
        bValue = b.next_payment_date || '';
      } else if (keyStr === 'total_outstanding') {
        aValue = a.total_outstanding;
        bValue = b.total_outstanding;
      } else if (keyStr === 'days_overdue') {
        aValue = a.days_overdue;
        bValue = b.days_overdue;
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
        const comparison = aValue - bValue;
        return config.direction === 'asc' ? comparison : -comparison;
      }

      if (aValue < bValue) {
        return config.direction === 'asc' ? -1 : 1;
      }
      if (aValue > bValue) {
        return config.direction === 'asc' ? 1 : -1;
      }
      return 0;
    });
  };

  // Clear filters
  const clearFilters = () => {
    setStatusFilter('all');
    setProductFilter('all');
    setSearchQuery('');
  };

  // Handle export
  const handleExport = () => {
    const exportData = sortedLoans.map((loan) => ({
      'Loan Number': loan.loan_number,
      'Client Name': `${loan.client.first_name} ${loan.client.last_name}`,
      'Client Email': loan.client.email,
      'Product': loan.product.name,
      'Principal Amount': formatNumber(loan.principal_amount),
      'Status': getStatusLabel(loan.status),
      'Disbursement Date': loan.disbursement_date ? formatDate(loan.disbursement_date) : 'N/A',
      'Next Payment Date': loan.next_payment_date ? formatDate(loan.next_payment_date) : 'N/A',
      'Outstanding Amount': formatNumber(loan.total_outstanding),
      'Days Overdue': loan.days_overdue,
      'Created Date': formatDate(loan.created_at),
    }));

    exportToCSV(exportData, `loans-${new Date().toISOString().split('T')[0]}.csv`);
  };

  // Handle view
  const handleView = async (loanId: string) => {
    const { data } = await fetchLoan(loanId);
    if (data) {
      setViewingLoan(data);
      setIsDetailModalOpen(true);
    }
  };

  // Handle disburse
  const handleDisburse = (loan: LoanWithRelations) => {
    setDisbursingLoan(loan);
    setIsDisbursementModalOpen(true);
  };

  const handleDisbursementSubmit = async (data: {
    disbursementMethod: 'bank_transfer' | 'mobile_money' | 'cash' | 'cheque';
    disbursementAccount?: string;
    disbursementReference?: string;
  }) => {
    if (!disbursingLoan) return;

    setIsDisbursing(true);
    try {
      const { error } = await disburseLoan(
        disbursingLoan.id,
        data.disbursementMethod,
        data.disbursementAccount,
        data.disbursementReference
      );

      if (error) {
        toast.error(`Failed to disburse loan: ${error.message || 'Unknown error'}`);
      } else {
        await loadData();
        setIsDisbursementModalOpen(false);
        setDisbursingLoan(null);
        toast.success('Loan disbursed successfully');
      }
    } catch (error: any) {
      toast.error(`Failed to disburse loan: ${error.message || 'Unknown error'}`);
    } finally {
      setIsDisbursing(false);
    }
  };

  // Reset to first page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter, productFilter, searchQuery]);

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
            Loans
          </h1>
          <p className="text-sm md:text-base text-muted-foreground">
            Manage and track loan disbursements and repayments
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
      <div className="flex flex-col gap-3">
        {/* Filters Row */}
        <div className="flex flex-wrap items-end gap-3 p-4 bg-muted/30 rounded-lg border">
          <div className="flex-1 min-w-[200px]">
            <Input
              placeholder="Search loans..."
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
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
              <SelectItem value="defaulted">Defaulted</SelectItem>
              <SelectItem value="written_off">Written Off</SelectItem>
              <SelectItem value="cancelled">Cancelled</SelectItem>
            </SelectContent>
          </Select>
          <Select value={productFilter} onValueChange={setProductFilter}>
            <SelectTrigger className="w-[160px] h-9">
              <SelectValue placeholder="Product" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Products</SelectItem>
              {products.map((product) => (
                <SelectItem key={product.id} value={product.id}>
                  {product.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {(statusFilter !== 'all' || productFilter !== 'all' || searchQuery) && (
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
          <CardTitle>Loans</CardTitle>
          <CardDescription>
            {sortedLoans.length} loan(s) found
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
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
                    onClick={() => handleSort('product_name')}
                  >
                    <div className="flex items-center gap-2">
                      Product
                      <ArrowUpDown className="h-4 w-4" />
                    </div>
                  </TableHead>
                  <TableHead
                    className="cursor-pointer hover:bg-muted/50 text-right"
                    onClick={() => handleSort('principal_amount')}
                  >
                    <div className="flex items-center justify-end gap-2">
                      Principal Amount
                      <ArrowUpDown className="h-4 w-4" />
                    </div>
                  </TableHead>
                  <TableHead
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => handleSort('status')}
                  >
                    <div className="flex items-center gap-2">
                      Status
                      <ArrowUpDown className="h-4 w-4" />
                    </div>
                  </TableHead>
                  <TableHead
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => handleSort('disbursement_date')}
                  >
                    <div className="flex items-center gap-2">
                      Disbursed
                      <ArrowUpDown className="h-4 w-4" />
                    </div>
                  </TableHead>
                  <TableHead
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => handleSort('next_payment_date')}
                  >
                    <div className="flex items-center gap-2">
                      Next Payment
                      <ArrowUpDown className="h-4 w-4" />
                    </div>
                  </TableHead>
                  <TableHead
                    className="cursor-pointer hover:bg-muted/50 text-right"
                    onClick={() => handleSort('total_outstanding')}
                  >
                    <div className="flex items-center justify-end gap-2">
                      Outstanding
                      <ArrowUpDown className="h-4 w-4" />
                    </div>
                  </TableHead>
                  <TableHead
                    className="cursor-pointer hover:bg-muted/50 text-right"
                    onClick={() => handleSort('days_overdue')}
                  >
                    <div className="flex items-center justify-end gap-2">
                      Days Overdue
                      <ArrowUpDown className="h-4 w-4" />
                    </div>
                  </TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedLoans.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={10} className="text-center py-8 text-muted-foreground">
                      No loans found
                    </TableCell>
                  </TableRow>
                ) : (
                  paginatedLoans.map((loan) => {
                    return (
                      <TableRow key={loan.id}>
                        <TableCell className="font-medium">
                          <button
                            className="text-primary hover:underline"
                            onClick={() => handleView(loan.id)}
                          >
                            {loan.loan_number}
                          </button>
                        </TableCell>
                        <TableCell>
                          <div>
                            <div className="font-medium">
                              {loan.client.first_name} {loan.client.last_name}
                            </div>
                            <div className="text-sm text-muted-foreground">
                              {loan.client.email}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div>
                            <div className="font-medium">{loan.product.name}</div>
                            <div className="text-sm text-muted-foreground">
                              {loan.product.code}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-medium">
                          {formatNumber(loan.principal_amount)}
                        </TableCell>
                        <TableCell>
                          <span
                            className={cn(
                              'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
                              getStatusBadgeColor(loan.status)
                            )}
                          >
                            {getStatusLabel(loan.status)}
                          </span>
                        </TableCell>
                        <TableCell>
                          {loan.disbursement_date
                            ? formatDate(loan.disbursement_date)
                            : 'Not disbursed'}
                        </TableCell>
                        <TableCell>
                          {loan.next_payment_date
                            ? formatDate(loan.next_payment_date)
                            : 'N/A'}
                        </TableCell>
                        <TableCell className="text-right font-medium">
                          {formatNumber(loan.total_outstanding)}
                        </TableCell>
                        <TableCell className="text-right">
                          {loan.days_overdue > 0 ? (
                            <span className="text-red-600 font-medium">
                              {loan.days_overdue}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">0</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center justify-end gap-2">
                            {loan.status === 'pending' && userProfile?.role === 'admin' && (
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleDisburse(loan)}
                                title="Disburse Loan"
                                className="text-green-600 hover:text-green-700 hover:bg-green-50"
                              >
                                <CreditCard className="h-4 w-4" />
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleView(loan.id)}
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

      {/* Disbursement Modal */}
      <DisbursementModal
        isOpen={isDisbursementModalOpen}
        onClose={() => {
          setIsDisbursementModalOpen(false);
          setDisbursingLoan(null);
        }}
        onDisburse={handleDisbursementSubmit}
        loan={disbursingLoan}
        isLoading={isDisbursing}
      />

      {/* Loan Detail Modal - Placeholder for future implementation */}
      {isDetailModalOpen && viewingLoan && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <Card className="w-full max-w-2xl max-h-[90vh] overflow-y-auto m-4">
            <CardHeader>
              <CardTitle>Loan Details</CardTitle>
              <CardDescription>{viewingLoan.loan_number}</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Client</p>
                  <p className="text-base">
                    {viewingLoan.client.first_name} {viewingLoan.client.last_name}
                  </p>
                  <p className="text-sm text-muted-foreground">{viewingLoan.client.email}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Product</p>
                  <p className="text-base">{viewingLoan.product.name}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Principal Amount</p>
                  <p className="text-base">{formatCurrency(viewingLoan.principal_amount)}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Status</p>
                  <span
                    className={cn(
                      'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
                      getStatusBadgeColor(viewingLoan.status)
                    )}
                  >
                    {getStatusLabel(viewingLoan.status)}
                  </span>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Outstanding Amount</p>
                  <p className="text-base">{formatCurrency(viewingLoan.total_outstanding)}</p>
                </div>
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
    </div>
  );
}

