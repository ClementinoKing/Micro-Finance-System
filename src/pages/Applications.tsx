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
import { Checkbox } from '@/components/ui/checkbox';
import {
  exportToCSV,
  getNextSortDirection,
  type SortConfig,
} from '@/lib/utils';
import {
  Plus,
  Edit,
  Send,
  UserCheck,
  Eye,
  Download,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  X,
  Trash2,
  CreditCard,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  fetchLoanApplications,
  fetchLoanApplication,
  createLoanApplication,
  updateLoanApplication,
  deleteLoanApplication,
  submitApplication,
  reviewApplication,
  approveApplication,
  rejectApplication,
  cancelApplication,
  type LoanApplicationWithRelations,
  type CreateLoanApplicationData,
  type UpdateLoanApplicationData,
} from '@/lib/loanApplications';
import { createLoanFromApplication } from '@/lib/loans';
import { fetchLoanProducts, type LoanProduct } from '@/lib/loanProducts';
import { fetchUsers, type User } from '@/lib/users';
import { LoanApplicationFormModal } from '@/components/LoanApplicationFormModal';
import { LoanApplicationDetailModal } from '@/components/LoanApplicationDetailModal';
import { useAuth } from '@/contexts/AuthContext';

type FilterStatus = 'all' | 'draft' | 'submitted' | 'under_review' | 'approved' | 'rejected' | 'cancelled';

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
    case 'draft':
      return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
    case 'submitted':
      return 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200';
    case 'under_review':
      return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200';
    case 'approved':
      return 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200';
    case 'rejected':
      return 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200';
    case 'cancelled':
      return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
    default:
      return 'bg-gray-100 text-gray-800';
  }
}

function getStatusLabel(status: string): string {
  switch (status) {
    case 'draft':
      return 'Draft';
    case 'submitted':
      return 'Submitted';
    case 'under_review':
      return 'Under Review';
    case 'approved':
      return 'Approved';
    case 'rejected':
      return 'Rejected';
    case 'cancelled':
      return 'Cancelled';
    default:
      return status;
  }
}

export default function Applications() {
  const { userProfile } = useAuth();
  const [applications, setApplications] = useState<LoanApplicationWithRelations[]>([]);
  const [products, setProducts] = useState<LoanProduct[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  // Filter state
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('all');
  const [productFilter, setProductFilter] = useState<string>('all');
  const [agentFilter, setAgentFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Selection state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Sorting state
  const [sortConfig, setSortConfig] = useState<SortConfig<LoanApplicationWithRelations> | null>(null);

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  // Modal state
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [editingApplication, setEditingApplication] = useState<LoanApplicationWithRelations | null>(null);
  const [viewingApplication, setViewingApplication] = useState<LoanApplicationWithRelations | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Load data
  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [appsResult, productsResult, usersResult] = await Promise.all([
        fetchLoanApplications(),
        fetchLoanProducts({ status: 'active' }),
        fetchUsers(),
      ]);

      if (appsResult.error) {
        setError(appsResult.error.message || 'Failed to fetch applications');
        setApplications([]);
      } else {
        setApplications(appsResult.data || []);
      }

      if (productsResult.data) {
        setProducts(productsResult.data);
      }

      if (usersResult.data) {
        setUsers(usersResult.data);
      }
    } catch (err: any) {
      setError(err.message || 'An error occurred');
      setApplications([]);
    } finally {
      setLoading(false);
    }
  };

  // Filter applications
  const filteredApplications = useMemo(() => {
    let filtered = applications;

    // Status filter
    if (statusFilter !== 'all') {
      filtered = filtered.filter((app) => app.status === statusFilter);
    }

    // Product filter
    if (productFilter !== 'all') {
      filtered = filtered.filter((app) => app.product_id === productFilter);
    }

    // Agent filter
    if (agentFilter !== 'all') {
      filtered = filtered.filter((app) => app.referred_by_agent_id === agentFilter);
    }

    // Search query
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (app) =>
          app.application_number.toLowerCase().includes(query) ||
          `${app.client.first_name} ${app.client.last_name}`.toLowerCase().includes(query) ||
          app.client.email.toLowerCase().includes(query) ||
          app.client.main_phone.includes(query)
      );
    }

    return filtered;
  }, [applications, statusFilter, productFilter, agentFilter, searchQuery]);

  // Sort applications
  const sortedApplications = useMemo(() => {
    if (!sortConfig) return filteredApplications;
    return sortApplications(filteredApplications, sortConfig);
  }, [filteredApplications, sortConfig]);

  // Paginate applications
  const paginatedApplications = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    return sortedApplications.slice(startIndex, endIndex);
  }, [sortedApplications, currentPage, itemsPerPage]);

  const totalPages = Math.ceil(sortedApplications.length / itemsPerPage);

  // Handle sort
  const handleSort = (key: keyof LoanApplicationWithRelations | string) => {
    const currentKey = sortConfig?.key;
    const currentDirection = sortConfig?.direction;

    if (currentKey === key) {
      const nextDirection = getNextSortDirection(currentDirection);
      setSortConfig(nextDirection ? { key: key as keyof LoanApplicationWithRelations, direction: nextDirection } : null);
    } else {
      setSortConfig({ key: key as keyof LoanApplicationWithRelations, direction: 'asc' });
    }
  };

  // Custom sort function
  const sortApplications = (
    data: LoanApplicationWithRelations[],
    config: SortConfig<LoanApplicationWithRelations> | null
  ): LoanApplicationWithRelations[] => {
    if (!config || !config.direction) return data;

    return [...data].sort((a, b) => {
      let aValue: unknown;
      let bValue: unknown;

      const keyStr = String(config.key);

      if (keyStr === 'application_number') {
        aValue = a.application_number;
        bValue = b.application_number;
      } else if (keyStr === 'client_name') {
        aValue = `${a.client.first_name} ${a.client.last_name}`;
        bValue = `${b.client.first_name} ${b.client.last_name}`;
      } else if (keyStr === 'product_name') {
        aValue = a.product.name;
        bValue = b.product.name;
      } else if (keyStr === 'amount') {
        aValue = a.amount;
        bValue = b.amount;
      } else if (keyStr === 'term') {
        aValue = a.term;
        bValue = b.term;
      } else if (keyStr === 'submitted_at') {
        aValue = a.submitted_at || '';
        bValue = b.submitted_at || '';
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

  // Handle select all
  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(new Set(paginatedApplications.map((item) => item.id)));
    } else {
      setSelectedIds(new Set());
    }
  };

  // Handle select row
  const handleSelectRow = (id: string, checked: boolean) => {
    const newSelected = new Set(selectedIds);
    if (checked) {
      newSelected.add(id);
    } else {
      newSelected.delete(id);
    }
    setSelectedIds(newSelected);
  };

  // Check if all rows on current page are selected
  const allSelected = paginatedApplications.length > 0 && 
    paginatedApplications.every((item) => selectedIds.has(item.id));
  const someSelected = paginatedApplications.some((item) => selectedIds.has(item.id));

  // Clear filters
  const clearFilters = () => {
    setStatusFilter('all');
    setProductFilter('all');
    setAgentFilter('all');
    setSearchQuery('');
  };

  // Handle bulk assign
  const handleBulkAssign = async (reviewerId: string) => {
    if (selectedIds.size === 0) return;
    
    try {
      const promises = Array.from(selectedIds).map((id) => reviewApplication(id, reviewerId));
      await Promise.all(promises);
      alert(`Assigned ${selectedIds.size} application(s) to reviewer`);
      setSelectedIds(new Set());
      await loadData();
    } catch (err: any) {
      alert(`Failed to assign applications: ${err.message || 'Unknown error'}`);
    }
  };

  // Handle export
  const handleExport = () => {
    const exportData = sortedApplications.map((app) => {
      const agent = users.find((u) => u.id === app.referred_by_agent_id);
      return {
        'Application Number': app.application_number,
        'Client Name': `${app.client.first_name} ${app.client.last_name}`,
        'Client Email': app.client.email,
        'Client Phone': app.client.main_phone,
        'Product': app.product.name,
        'Amount': formatNumber(app.amount),
        'Term (months)': app.term,
        'Status': getStatusLabel(app.status),
        'Agent': agent?.name || 'N/A',
        'Submitted Date': app.submitted_at ? formatDate(app.submitted_at) : 'N/A',
        'Created Date': formatDate(app.created_at),
      };
    });

    exportToCSV(exportData, `applications-${new Date().toISOString().split('T')[0]}.csv`);
  };

  // Handle create
  const handleCreate = () => {
    setEditingApplication(null);
    setIsFormModalOpen(true);
  };

  // Handle edit
  const handleEdit = (application: LoanApplicationWithRelations) => {
    setEditingApplication(application);
    setIsFormModalOpen(true);
  };

  // Handle view
  const handleView = async (applicationId: string) => {
    const { data } = await fetchLoanApplication(applicationId);
    if (data) {
      setViewingApplication(data);
      setIsDetailModalOpen(true);
    }
  };

  // Handle delete
  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this application?')) {
      return;
    }

    const { error } = await deleteLoanApplication(id);
    if (error) {
      alert(`Failed to delete application: ${error.message || 'Unknown error'}`);
    } else {
      await loadData();
      alert('Application deleted successfully');
    }
  };

  // Handle submit
  const handleSubmit = async (id: string) => {
    const { error } = await submitApplication(id);
    if (error) {
      alert(`Failed to submit application: ${error.message || 'Unknown error'}`);
    } else {
      await loadData();
      alert('Application submitted successfully');
    }
  };

  // Handle approve
  const handleApprove = async (id: string) => {
    const { error } = await approveApplication(id);
    if (error) {
      alert(`Failed to approve application: ${error.message || 'Unknown error'}`);
    } else {
      await loadData();
      setIsDetailModalOpen(false);
      alert('Application approved successfully');
    }
  };

  // Handle reject
  const handleReject = async (id: string, reason: string) => {
    if (!reason.trim()) {
      alert('Please provide a rejection reason');
      return;
    }

    const { error } = await rejectApplication(id, reason);
    if (error) {
      alert(`Failed to reject application: ${error.message || 'Unknown error'}`);
    } else {
      await loadData();
      setIsDetailModalOpen(false);
      setShowRejectDialog(false);
      setRejectReason('');
      alert('Application rejected');
    }
  };

  // Handle cancel
  const handleCancel = async (id: string) => {
    if (!confirm('Are you sure you want to cancel this application?')) {
      return;
    }

    const { error } = await cancelApplication(id);
    if (error) {
      alert(`Failed to cancel application: ${error.message || 'Unknown error'}`);
    } else {
      await loadData();
      setIsDetailModalOpen(false);
      alert('Application cancelled');
    }
  };

  // Handle assign reviewer
  const handleAssignReviewer = async (id: string, reviewerId: string) => {
    const { error } = await reviewApplication(id, reviewerId);
    if (error) {
      alert(`Failed to assign reviewer: ${error.message || 'Unknown error'}`);
    } else {
      await loadData();
      setIsDetailModalOpen(false);
      alert('Reviewer assigned successfully');
    }
  };

  // Handle create loan from approved application
  const handleCreateLoan = async (applicationId: string) => {
    if (!confirm('Create a loan from this approved application? This will generate repayment schedules and create a disbursement journal entry.')) {
      return;
    }

    const { data, error } = await createLoanFromApplication(applicationId);
    if (error) {
      alert(`Failed to create loan: ${error.message || 'Unknown error'}`);
    } else {
      await loadData();
      setIsDetailModalOpen(false);
      alert(`Loan ${data?.loan_number} created successfully. You can now disburse it from the Loans page.`);
    }
  };

  // Handle form submit
  const handleFormSubmit = async (data: CreateLoanApplicationData | UpdateLoanApplicationData) => {
    setIsSubmitting(true);
    try {
      if (editingApplication) {
        const { error } = await updateLoanApplication(editingApplication.id, data as UpdateLoanApplicationData);
        if (error) {
          throw new Error(error.message || 'Failed to update application');
        }
        alert('Application updated successfully');
      } else {
        const { error } = await createLoanApplication(data as CreateLoanApplicationData);
        if (error) {
          throw new Error(error.message || 'Failed to create application');
        }
        alert('Application created successfully');
      }
      await loadData();
      setIsFormModalOpen(false);
      setEditingApplication(null);
    } catch (err: any) {
      alert(err.message || 'An error occurred');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Reset to first page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter, productFilter, agentFilter, searchQuery]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <p className="text-muted-foreground">Loading applications...</p>
      </div>
    );
  }

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">
            Applications
          </h1>
          <p className="text-sm md:text-base text-muted-foreground">
            List and manage loan applications
          </p>
        </div>
        <Button onClick={handleCreate}>
          <Plus className="h-4 w-4 mr-2" />
          Create Application
        </Button>
      </div>

      {error && (
        <Card className="border-destructive">
          <CardContent className="pt-6">
            <p className="text-destructive">{error}</p>
          </CardContent>
        </Card>
      )}

      {/* Filters and Actions Bar - Compact Modern Design */}
      <div className="flex flex-col gap-3">
        {/* Filters Row */}
        <div className="flex flex-wrap items-end gap-3 p-4 bg-muted/30 rounded-lg border">
          <div className="flex-1 min-w-[200px]">
            <Input
              placeholder="Search applications..."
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
              <SelectItem value="draft">Draft</SelectItem>
              <SelectItem value="submitted">Submitted</SelectItem>
              <SelectItem value="under_review">Under Review</SelectItem>
              <SelectItem value="approved">Approved</SelectItem>
              <SelectItem value="rejected">Rejected</SelectItem>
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
          <Select value={agentFilter} onValueChange={setAgentFilter}>
            <SelectTrigger className="w-[140px] h-9">
              <SelectValue placeholder="Agent" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Agents</SelectItem>
              {users
                .filter((user) => user.role === 'agent' || user.role === 'credit_officer')
                .map((user) => (
                  <SelectItem key={user.id} value={user.id}>
                    {user.name}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          {(statusFilter !== 'all' || productFilter !== 'all' || agentFilter !== 'all' || searchQuery) && (
            <Button variant="ghost" size="sm" onClick={clearFilters} className="h-9">
              <X className="h-4 w-4" />
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={handleExport} className="h-9">
            <Download className="h-4 w-4 mr-2" />
            Export
          </Button>
        </div>

        {/* Bulk Actions Row */}
        {selectedIds.size > 0 && (
          <div className="flex items-center gap-3 px-4 py-2 bg-primary/5 rounded-lg border border-primary/20">
            <span className="text-sm font-medium text-primary">
              {selectedIds.size} selected
            </span>
            <Select
              onValueChange={handleBulkAssign}
              value=""
            >
              <SelectTrigger className="w-[180px] h-8">
                <SelectValue placeholder="Assign Reviewer" />
              </SelectTrigger>
              <SelectContent>
                {users
                  .filter((user) => user.role === 'credit_officer' || user.role === 'admin')
                  .map((user) => (
                    <SelectItem key={user.id} value={user.id}>
                      {user.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      {/* Table */}
      <Card>
        <CardHeader>
          <CardTitle>Applications</CardTitle>
          <CardDescription>
            {sortedApplications.length} application(s) found
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">
                    <Checkbox
                      checked={allSelected}
                      onCheckedChange={handleSelectAll}
                      className={cn(someSelected && !allSelected && 'data-[state=checked]:bg-primary/50')}
                    />
                  </TableHead>
                  <TableHead
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => handleSort('application_number')}
                  >
                    <div className="flex items-center gap-2">
                      Application #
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
                    onClick={() => handleSort('amount')}
                  >
                    <div className="flex items-center justify-end gap-2">
                      Amount
                      <ArrowUpDown className="h-4 w-4" />
                    </div>
                  </TableHead>
                  <TableHead
                    className="cursor-pointer hover:bg-muted/50 text-right"
                    onClick={() => handleSort('term')}
                  >
                    <div className="flex items-center justify-end gap-2">
                      Term
                      <ArrowUpDown className="h-4 w-4" />
                    </div>
                  </TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Agent</TableHead>
                  <TableHead
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => handleSort('submitted_at')}
                  >
                    <div className="flex items-center gap-2">
                      Submitted
                      <ArrowUpDown className="h-4 w-4" />
                    </div>
                  </TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedApplications.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={10} className="text-center py-8 text-muted-foreground">
                      No applications found
                    </TableCell>
                  </TableRow>
                ) : (
                  paginatedApplications.map((app) => {
                    const isSelected = selectedIds.has(app.id);
                    const agent = users.find((u) => u.id === app.referred_by_agent_id);
                    const canEdit = app.status === 'draft' && userProfile?.role !== 'agent';
                    const canDelete = (userProfile?.role === 'admin' || userProfile?.role === 'credit_officer') && app.status === 'draft';
                    
                    return (
                      <TableRow
                        key={app.id}
                        className={cn(isSelected && 'bg-muted/50')}
                      >
                        <TableCell>
                          <Checkbox
                            checked={isSelected}
                            onCheckedChange={(checked) =>
                              handleSelectRow(app.id, checked as boolean)
                            }
                          />
                        </TableCell>
                        <TableCell className="font-medium">
                          <button
                            className="text-primary hover:underline"
                            onClick={() => handleView(app.id)}
                          >
                            {app.application_number}
                          </button>
                        </TableCell>
                        <TableCell>
                          <div>
                            <div className="font-medium">
                              {app.client.first_name} {app.client.last_name}
                            </div>
                            <div className="text-sm text-muted-foreground">
                              {app.client.email}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div>
                            <div className="font-medium">{app.product.name}</div>
                            <div className="text-sm text-muted-foreground">
                              {app.product.code}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-medium">
                          {formatNumber(app.amount)}
                        </TableCell>
                        <TableCell className="text-right">
                          {app.term} months
                        </TableCell>
                        <TableCell>
                          <span
                            className={cn(
                              'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
                              getStatusBadgeColor(app.status)
                            )}
                          >
                            {getStatusLabel(app.status)}
                          </span>
                        </TableCell>
                        <TableCell>
                          {agent?.name || 'N/A'}
                        </TableCell>
                        <TableCell>
                          {app.submitted_at
                            ? formatDate(app.submitted_at)
                            : 'Not submitted'}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center justify-end gap-2">
                            {canEdit && (
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleEdit(app)}
                                title="Edit"
                                className="text-green-600 hover:text-green-700 hover:bg-green-50"
                              >
                                <Edit className="h-4 w-4" />
                              </Button>
                            )}
                            {app.status === 'draft' && (
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleSubmit(app.id)}
                                title="Submit"
                                className="text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                              >
                                <Send className="h-4 w-4" />
                              </Button>
                            )}
                            {app.status === 'submitted' && (userProfile?.role === 'admin' || userProfile?.role === 'credit_officer') && (
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => {
                                  const reviewerId = prompt('Enter reviewer user ID:');
                                  if (reviewerId) {
                                    handleAssignReviewer(app.id, reviewerId);
                                  }
                                }}
                                title="Assign Reviewer"
                                className="text-purple-600 hover:text-purple-700 hover:bg-purple-50"
                              >
                                <UserCheck className="h-4 w-4" />
                              </Button>
                            )}
                            {app.status === 'approved' && (userProfile?.role === 'admin' || userProfile?.role === 'credit_officer') && (
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleCreateLoan(app.id)}
                                title="Create Loan"
                                className="text-green-600 hover:text-green-700 hover:bg-green-50"
                              >
                                <CreditCard className="h-4 w-4" />
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleView(app.id)}
                              title="View Details"
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                            {canDelete && (
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleDelete(app.id)}
                                title="Delete"
                                className="text-red-600 hover:text-red-700 hover:bg-red-50"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            )}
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

      {/* Application Form Modal */}
      <LoanApplicationFormModal
        isOpen={isFormModalOpen}
        onClose={() => {
          setIsFormModalOpen(false);
          setEditingApplication(null);
        }}
        onSubmit={handleFormSubmit}
        application={editingApplication}
        isLoading={isSubmitting}
      />

      {/* Application Detail Modal */}
      <LoanApplicationDetailModal
        isOpen={isDetailModalOpen}
        onClose={() => {
          setIsDetailModalOpen(false);
          setViewingApplication(null);
        }}
        application={viewingApplication}
        onEdit={() => {
          if (viewingApplication) {
            setIsDetailModalOpen(false);
            setEditingApplication(viewingApplication);
            setIsFormModalOpen(true);
          }
        }}
        onSubmit={() => {
          if (viewingApplication) {
            handleSubmit(viewingApplication.id);
          }
        }}
        onApprove={() => {
          if (viewingApplication) {
            handleApprove(viewingApplication.id);
          }
        }}
        onReject={(reason: string) => {
          if (viewingApplication) {
            handleReject(viewingApplication.id, reason);
          }
        }}
        onCancel={() => {
          if (viewingApplication) {
            handleCancel(viewingApplication.id);
          }
        }}
        onAssignReviewer={(reviewerId: string) => {
          if (viewingApplication) {
            handleAssignReviewer(viewingApplication.id, reviewerId);
          }
        }}
        onCreateLoan={() => {
          if (viewingApplication) {
            handleCreateLoan(viewingApplication.id);
          }
        }}
      />

    </div>
  );
}

