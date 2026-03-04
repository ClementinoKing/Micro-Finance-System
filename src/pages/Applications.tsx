import { useState, useMemo, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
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
  ArrowUpDown,
  X,
  Trash2,
  MoreVertical,
  Ban,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  fetchLoanApplications,
  createLoanApplication,
  updateLoanApplication,
  deleteLoanApplication,
  submitApplication,
  reviewApplication,
  cancelApplication,
  type LoanApplicationWithRelations,
  type CreateLoanApplicationData,
  type UpdateLoanApplicationData,
} from '@/lib/loanApplications';
import { PageLoader } from '@/components/ui/PageLoader';
import { fetchLoanProducts, type LoanProduct } from '@/lib/loanProducts';
import { fetchUsers, type User } from '@/lib/users';
import { LoanApplicationFormModal } from '@/components/LoanApplicationFormModal';
import type { LoanApplicationSubmitOptions } from '@/components/LoanApplicationFormModal';
import { AssignReviewerModal } from '@/components/AssignReviewerModal';
import { ConfirmModal } from '@/components/ConfirmModal';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from '@/lib/toast';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { TablePagination } from '@/components/ui/TablePagination';
import { createCollaterals } from '@/lib/collaterals';

type FilterStatus = 'all' | 'draft' | 'submitted' | 'under_review' | 'approved' | 'rejected' | 'cancelled';


function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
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

function getStatusBadgeColor(status: string, reviewed?: boolean | null): string {
  switch (status) {
    case 'draft':
      return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
    case 'submitted':
      return 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200';
    case 'under_review':
      return reviewed
        ? 'bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200'
        : 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200';
    case 'approved':
      return 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200';
    case 'rejected':
      return 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200';
    case 'cancelled':
      return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
    default:
      return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
  }
}

function getStatusLabel(status: string, reviewed?: boolean | null): string {
  switch (status) {
    case 'draft':
      return 'Draft';
    case 'submitted':
      return 'Submitted';
    case 'under_review':
      return reviewed ? 'Needs Approval' : 'Under Review';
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

// Get display name: group name for group loans, client name for individual loans
function getClientDisplayName(application: LoanApplicationWithRelations): string {
  // Check if it's a group loan (has group_name)
  if (application.group_name) {
    return application.group_name;
  }
  // Otherwise, use client name
  if (application.client) {
    return `${application.client.first_name} ${application.client.last_name}`;
  }
  return 'N/A';
}

export default function Applications() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { userProfile } = useAuth();
  const [applications, setApplications] = useState<LoanApplicationWithRelations[]>([]);
  const [products, setProducts] = useState<LoanProduct[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  // Filter state
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('all');
  const [productFilter, setProductFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Selection state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Sorting state
  const [sortConfig, setSortConfig] = useState<SortConfig<LoanApplicationWithRelations> | null>(null);

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage] = useState(10);

  // Modal state
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [isAssignReviewerModalOpen, setIsAssignReviewerModalOpen] = useState(false);
  const [assigningApplicationId, setAssigningApplicationId] = useState<string | null>(null);
  const [editingApplication, setEditingApplication] = useState<LoanApplicationWithRelations | null>(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [deletingApplicationId, setDeletingApplicationId] = useState<string | null>(null);
  const [cancellingApplicationId, setCancellingApplicationId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const requestedEditId = searchParams.get('edit');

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

    // Search query
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (app) =>
          app.application_number.toLowerCase().includes(query) ||
          getClientDisplayName(app).toLowerCase().includes(query) ||
          app.client.email.toLowerCase().includes(query) ||
          app.client.main_phone.includes(query)
      );
    }

    return filtered;
  }, [applications, statusFilter, productFilter, searchQuery]);

  // Custom sort function - memoized with useCallback to avoid unnecessary re-renders
  const sortApplications = useCallback((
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
        aValue = getClientDisplayName(a);
        bValue = getClientDisplayName(b);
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
        return config.direction === 'asc' ? aValue - bValue : bValue - aValue;
      }

      const aStr = String(aValue);
      const bStr = String(bValue);
      const comparison = aStr.localeCompare(bStr);
      return config.direction === 'asc' ? comparison : -comparison;
    });
  }, []);

  // Sort applications
  const sortedApplications = useMemo(() => {
    if (!sortConfig) return filteredApplications;
    return sortApplications(filteredApplications, sortConfig);
  }, [filteredApplications, sortConfig, sortApplications]);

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
      const nextDirection = getNextSortDirection(currentDirection ?? null);
      setSortConfig(nextDirection ? { key: key as keyof LoanApplicationWithRelations, direction: nextDirection } : null);
    } else {
      setSortConfig({ key: key as keyof LoanApplicationWithRelations, direction: 'asc' });
    }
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
    setSearchQuery('');
  };

  // Handle bulk assign
  const handleBulkAssign = async (reviewerId: string) => {
    if (selectedIds.size === 0) return;
    
    try {
      const selectedApps = applications.filter((app) => selectedIds.has(app.id));
      const unauthorized = selectedApps.filter((app) => !canManageCreatedFlow(app));
      if (unauthorized.length > 0) {
        toast.error('Only the creator, super admin, admin, or head of credit can assign selected applications');
        return;
      }
      const promises = Array.from(selectedIds).map((id) => reviewApplication(id, reviewerId));
      await Promise.all(promises);
      toast.success(`Assigned ${selectedIds.size} application(s) to reviewer`);
      setSelectedIds(new Set());
      await loadData();
    } catch (err: any) {
      toast.error(`Failed to assign applications: ${err.message || 'Unknown error'}`);
    }
  };

  // Handle export
  const handleExport = () => {
    const exportData = sortedApplications.map((app) => {
      return {
        'Application Number': app.application_number,
        'Client Name': getClientDisplayName(app),
        'Client Email': app.client.email,
        'Client Phone': app.client.main_phone,
        'Product': app.product.name,
        'Amount': formatNumber(app.amount),
        'Term (months)': app.term,
        'Status': getStatusLabel(app.status, app.reviewed),
        'Submitted Date': app.submitted_at ? formatDate(app.submitted_at) : 'N/A',
        'Created Date': formatDate(app.created_at),
      };
    });

    exportToCSV(exportData, `applications-${new Date().toISOString().split('T')[0]}.csv`);
  };

  // Handle create
  const handleCreate = () => {
    if (!userProfile || !['super_admin', 'admin', 'credit_officer', 'head_of_credit'].includes(userProfile.role)) {
      toast.error('Only super admin, admin, head of credit, and credit officers can create applications');
      return;
    }
    setEditingApplication(null);
    setIsFormModalOpen(true);
  };

  // Helper: only these roles can perform application CRUD actions
  const canPerformActionsOnApp = (_app: LoanApplicationWithRelations): boolean =>
    !!userProfile && ['super_admin', 'admin', 'credit_officer', 'head_of_credit'].includes(userProfile.role);

  const isCreatorForApp = (app: LoanApplicationWithRelations): boolean =>
    !!userProfile && userProfile.id === app.created_by_user_id;
  const isAdminOrHead = !!userProfile && (userProfile.role === 'super_admin' || userProfile.role === 'admin' || userProfile.role === 'head_of_credit');
  const canManageCreatedFlow = (app: LoanApplicationWithRelations): boolean => isCreatorForApp(app) || isAdminOrHead;

  const canAssignReviewerOnApp = (app: LoanApplicationWithRelations): boolean => {
    if (!userProfile) return false;
    const canAssignByRole =
      userProfile.role === 'super_admin' ||
      userProfile.role === 'admin' ||
      userProfile.role === 'credit_officer' ||
      userProfile.role === 'head_of_credit';
    return canAssignByRole && canManageCreatedFlow(app) && app.status === 'submitted';
  };

  const clearEditQuery = useCallback(() => {
    if (!searchParams.get('edit')) return;
    const next = new URLSearchParams(searchParams);
    next.delete('edit');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  // Open edit modal when arriving with ?edit=<applicationId>
  useEffect(() => {
    if (!requestedEditId || applications.length === 0) return;

    const applicationToEdit = applications.find((app) => app.id === requestedEditId);
    if (!applicationToEdit) {
      toast.error('Application not found');
      clearEditQuery();
      return;
    }

    if (!canPerformActionsOnApp(applicationToEdit) || applicationToEdit.status !== 'draft') {
      toast.error('Only draft applications can be edited');
      clearEditQuery();
      return;
    }

    setEditingApplication(applicationToEdit);
    setIsFormModalOpen(true);
  }, [requestedEditId, applications, clearEditQuery, userProfile?.role, userProfile?.id]);

  // Handle edit
  const handleEdit = (application: LoanApplicationWithRelations) => {
    if (!canPerformActionsOnApp(application)) {
      toast.error('You do not have permission to edit this application');
      return;
    }
    setEditingApplication(application);
    setIsFormModalOpen(true);
  };

  // Handle view - navigate to detail page
  const handleView = (applicationId: string) => {
    navigate(`/applications/${applicationId}`);
  };

  // Handle delete
  const handleDelete = (id: string) => {
    const application = applications.find(app => app.id === id);
    if (!application) return;
    if (!canPerformActionsOnApp(application)) {
      toast.error('You do not have permission to delete this application');
      return;
    }
    setDeletingApplicationId(id);
    setIsDeleteModalOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!deletingApplicationId) return;
    const application = applications.find(app => app.id === deletingApplicationId);
    if (application && !canPerformActionsOnApp(application)) {
      toast.error('You do not have permission to delete this application');
      setIsDeleteModalOpen(false);
      setDeletingApplicationId(null);
      return;
    }
    const { error } = await deleteLoanApplication(deletingApplicationId);
    if (error) {
      toast.error(`Failed to delete application: ${error.message || 'Unknown error'}`);
    } else {
      await loadData();
      toast.success('Application deleted successfully');
      setIsDeleteModalOpen(false);
      setDeletingApplicationId(null);
    }
  };

  // Handle submit
  const handleSubmit = async (id: string) => {
    const application = applications.find(app => app.id === id);
    if (!application) return;
    if (!canPerformActionsOnApp(application) || !canManageCreatedFlow(application)) {
      toast.error('Only the creator, super admin, admin, or head of credit can submit this application');
      return;
    }
    const { error } = await submitApplication(id);
    if (error) {
      toast.error(`Failed to submit application: ${error.message || 'Unknown error'}`);
    } else {
      await loadData();
      toast.success('Application submitted successfully');
    }
  };

  const handleCancelConfirm = async () => {
    if (!cancellingApplicationId) return;
    const { error } = await cancelApplication(cancellingApplicationId);
    if (error) {
      toast.error(`Failed to cancel application: ${error.message || 'Unknown error'}`);
    } else {
      await loadData();
      toast.success('Application cancelled');
      setIsCancelModalOpen(false);
      setCancellingApplicationId(null);
    }
  };

  // Handle assign reviewer
  const handleAssignReviewer = async (reviewerId: string) => {
    if (!assigningApplicationId) return;
    
    const { error } = await reviewApplication(assigningApplicationId, reviewerId);
    if (error) {
      toast.error(`Failed to assign reviewer: ${error.message || 'Unknown error'}`);
      throw error; // Re-throw to let modal handle it
    } else {
      await loadData();
      toast.success('Reviewer assigned successfully');
    }
  };

  // Open assign reviewer modal
  const openAssignReviewerModal = (applicationId: string) => {
    const application = applications.find(app => app.id === applicationId);
    if (!application) return;
    if (!canAssignReviewerOnApp(application)) {
      toast.error('You do not have permission to assign a reviewer to this application');
      return;
    }
    setAssigningApplicationId(applicationId);
    setIsAssignReviewerModalOpen(true);
  };


  // Handle form submit
  const handleFormSubmit = async (
    data: CreateLoanApplicationData | UpdateLoanApplicationData,
    options?: LoanApplicationSubmitOptions
  ) => {
    setIsSubmitting(true);
    try {
      if (editingApplication) {
        const { error } = await updateLoanApplication(editingApplication.id, data as UpdateLoanApplicationData);
        if (error) {
          throw new Error(error.message || 'Failed to update application');
        }
        toast.success('Application updated successfully');
      } else {
        const { data: createdApplication, error } = await createLoanApplication(
          data as CreateLoanApplicationData,
          options?.groupMembers
        );
        if (error) {
          throw new Error(error.message || 'Failed to create application');
        }

        if (createdApplication && options?.collaterals && options.collaterals.length > 0) {
          const { error: collateralError } = await createCollaterals(createdApplication.id, options.collaterals);
          if (collateralError) {
            console.error('Failed to create collaterals:', collateralError);
          }
        }

        toast.success('Application created successfully');
      }
      await loadData();
      setIsFormModalOpen(false);
      setEditingApplication(null);
      clearEditQuery();
    } catch (err: any) {
      toast.error(err.message || 'An error occurred');
    } finally {
      setIsSubmitting(false);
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
            Applications
          </h1>
          <p className="text-sm md:text-base text-muted-foreground">
            List and manage loan applications
          </p>
        </div>
        {userProfile && ['super_admin', 'admin', 'credit_officer', 'head_of_credit'].includes(userProfile.role) && (
          <Button onClick={handleCreate} className="w-full sm:w-auto">
            <Plus className="h-4 w-4 mr-2" />
            Create Application
          </Button>
        )}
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
        <div className="flex flex-wrap items-end gap-3 rounded-lg border bg-muted/30 p-4">
          <div className="w-full sm:min-w-[200px] sm:flex-1">
            <Input
              placeholder="Search applications..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-9"
            />
          </div>
          <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as FilterStatus)}>
            <SelectTrigger className="h-9 w-full sm:w-[140px]">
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
            <SelectTrigger className="h-9 w-full sm:w-[160px]">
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
          <Button variant="outline" size="sm" onClick={handleExport} className="h-9 w-full sm:w-auto">
            <Download className="h-4 w-4 mr-2" />
            Export
          </Button>
        </div>

        {/* Bulk Actions Row */}
        {selectedIds.size > 0 && (
          <div className="flex flex-col items-start gap-3 rounded-lg border border-primary/20 bg-primary/5 px-4 py-2 sm:flex-row sm:items-center">
            <span className="text-sm font-medium text-primary">
              {selectedIds.size} selected
            </span>
            <Select
              onValueChange={handleBulkAssign}
              value=""
            >
              <SelectTrigger className="h-8 w-full sm:w-[180px]">
                <SelectValue placeholder="Assign Reviewer" />
              </SelectTrigger>
              <SelectContent>
                {users
                  .filter((user) => user.role === 'credit_officer' && user.status === 'active')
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
          <div className="rounded-md border">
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
                    <TableCell colSpan={9} className="text-center py-8 text-muted-foreground">
                      No applications found
                    </TableCell>
                  </TableRow>
                ) : (
                  paginatedApplications.map((app) => {
                    const isSelected = selectedIds.has(app.id);
                    // Check if current user can perform actions by role
                    const canPerformActions = canPerformActionsOnApp(app);
                    const isCreator = isCreatorForApp(app);
                    
                    const canEdit = canPerformActions && app.status === 'draft';
                    const canDelete = canPerformActions && app.status === 'draft';
                    const canSubmit = canPerformActions && (isCreator || isAdminOrHead) && app.status === 'draft';
                    const canAssignReviewer = canAssignReviewerOnApp(app);
                    const canCancel = canPerformActions && app.status !== 'approved' && app.status !== 'cancelled' && app.status !== 'rejected';
                    
                    return (
                      <TableRow
                        key={app.id}
                        className={cn(
                          isSelected && 'bg-muted/50',
                          'cursor-pointer hover:bg-muted/50'
                        )}
                        onClick={(e) => {
                          // Don't navigate if clicking on buttons or checkbox
                          const target = e.target as HTMLElement;
                          if (
                            target.closest('button') ||
                            target.closest('input[type="checkbox"]') ||
                            target.closest('[role="button"]')
                          ) {
                            return;
                          }
                          handleView(app.id);
                        }}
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
                          <div className="font-medium">
                            {getClientDisplayName(app)}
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
                              getStatusBadgeColor(app.status, app.reviewed)
                            )}
                          >
                            {getStatusLabel(app.status, app.reviewed)}
                          </span>
                        </TableCell>
                        <TableCell>
                          {app.submitted_at
                            ? formatDate(app.submitted_at)
                            : 'Not submitted'}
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
                                    handleView(app.id);
                                  }}
                                >
                                  <Eye className="h-4 w-4 mr-2" />
                                  View Details
                                </Button>
                                {canEdit && (
                                  <Button
                                    variant="ghost"
                                    className="justify-start text-green-600 hover:text-green-700 hover:bg-green-50"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleEdit(app);
                                    }}
                                  >
                                    <Edit className="h-4 w-4 mr-2" />
                                    Edit
                                  </Button>
                                )}
                                {canSubmit && (
                                  <Button
                                    variant="ghost"
                                    className="justify-start text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleSubmit(app.id);
                                    }}
                                  >
                                    <Send className="h-4 w-4 mr-2" />
                                    Submit
                                  </Button>
                                )}
                                {canAssignReviewer && (
                                  <Button
                                    variant="ghost"
                                    className="justify-start text-purple-600 hover:text-purple-700 hover:bg-purple-50"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openAssignReviewerModal(app.id);
                                    }}
                                  >
                                    <UserCheck className="h-4 w-4 mr-2" />
                                    Assign Reviewer
                                  </Button>
                                )}
                                {canCancel && (
                                  <Button
                                    variant="ghost"
                                    className="justify-start"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setCancellingApplicationId(app.id);
                                      setIsCancelModalOpen(true);
                                    }}
                                  >
                                    <Ban className="h-4 w-4 mr-2" />
                                    Cancel Application
                                  </Button>
                                )}
                                {canDelete && (
                                  <Button
                                    variant="ghost"
                                    className="justify-start text-red-600 hover:text-red-700 hover:bg-red-50"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDelete(app.id);
                                    }}
                                  >
                                    <Trash2 className="h-4 w-4 mr-2" />
                                    Delete
                                  </Button>
                                )}
                              </div>
                            </PopoverContent>
                          </Popover>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>

          {/* Pagination */}
          <TablePagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={sortedApplications.length}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
            className="mt-4 flex items-center justify-between"
          />
        </CardContent>
      </Card>

      {/* Application Form Modal */}
      <LoanApplicationFormModal
        isOpen={isFormModalOpen}
        onClose={() => {
          setIsFormModalOpen(false);
          setEditingApplication(null);
          clearEditQuery();
        }}
        onSubmit={handleFormSubmit}
        application={editingApplication}
        isLoading={isSubmitting}
      />


      <AssignReviewerModal
        isOpen={isAssignReviewerModalOpen}
        onClose={() => {
          setIsAssignReviewerModalOpen(false);
          setAssigningApplicationId(null);
        }}
        onAssign={handleAssignReviewer}
        applicationId={assigningApplicationId || undefined}
      />

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={isDeleteModalOpen}
        onClose={() => {
          setIsDeleteModalOpen(false);
          setDeletingApplicationId(null);
        }}
        onConfirm={handleDeleteConfirm}
        title="Delete Application"
        message="Are you sure you want to delete this application? This action cannot be undone."
        confirmText="Delete"
        cancelText="Cancel"
        variant="danger"
      />

      {/* Cancel Confirmation Modal */}
      <ConfirmModal
        isOpen={isCancelModalOpen}
        onClose={() => {
          setIsCancelModalOpen(false);
          setCancellingApplicationId(null);
        }}
        onConfirm={handleCancelConfirm}
        title="Cancel Application"
        message="Are you sure you want to cancel this application? This action cannot be undone."
        confirmText="Cancel Application"
        cancelText="Keep Application"
        variant="danger"
      />

    </div>
  );
}
