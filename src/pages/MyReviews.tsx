import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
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
import { cn } from '@/lib/utils';
import {
  fetchMyReviewApplications,
  type LoanApplicationWithRelations,
} from '@/lib/loanApplications';
import { getApplicationDisplayName } from '@/lib/displayNames';
import { PageLoader } from '@/components/ui/PageLoader';
import { TablePagination } from '@/components/ui/TablePagination';
import { useAuth } from '@/contexts/AuthContext';

type FilterStatus = 'all' | 'draft' | 'submitted' | 'under_review' | 'approved' | 'rejected' | 'cancelled';
type ReviewStatusFilter = 'all' | 'reviewed' | 'needs_review';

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
      return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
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

function getReviewStatusBadgeColor(reviewed: boolean | null): string {
  if (reviewed === true) {
    return 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200';
  }
  return 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200';
}

function getReviewStatusLabel(reviewed: boolean | null): string {
  if (reviewed === true) {
    return 'Reviewed';
  }
  return 'Needs Review';
}

function getAssignmentStatusBadgeColor(status: LoanApplicationWithRelations['review_assignment_status']): string {
  switch (status) {
    case 'active':
      return 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200';
    case 'completed':
      return 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200';
    case 'reassigned':
      return 'bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200';
    case 'cancelled':
      return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
    default:
      return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
  }
}

function getAssignmentStatusLabel(status: LoanApplicationWithRelations['review_assignment_status']): string {
  switch (status) {
    case 'active':
      return 'Active';
    case 'completed':
      return 'Completed';
    case 'reassigned':
      return 'Reassigned';
    case 'cancelled':
      return 'Cancelled';
    default:
      return 'Unknown';
  }
}

function getClientDisplayName(app: LoanApplicationWithRelations): string {
  return getApplicationDisplayName(app);
}

export default function MyReviews() {
  const navigate = useNavigate();
  const { userProfile } = useAuth();
  const [applications, setApplications] = useState<LoanApplicationWithRelations[]>([]);
  const [loading, setLoading] = useState(true);
  const [initialLoadDone, setInitialLoadDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('all');
  const [reviewStatusFilter, setReviewStatusFilter] = useState<ReviewStatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage] = useState(10);
  const [totalItems, setTotalItems] = useState(0);

  useEffect(() => {
    if (userProfile && userProfile.role !== 'head_of_credit') {
      navigate('/dashboard');
      return;
    }
    loadData();
  }, [currentPage, statusFilter, reviewStatusFilter, searchQuery, userProfile, navigate]);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const appsResult = await fetchMyReviewApplications({
        page: currentPage,
        pageSize: itemsPerPage,
        status: statusFilter,
        reviewStatus: reviewStatusFilter,
        search: searchQuery,
      });
      if (appsResult.error) {
        setError(appsResult.error.message || 'Failed to load applications');
        setApplications([]);
        setTotalItems(0);
      } else {
        setApplications(appsResult.data || []);
        setTotalItems(appsResult.total || 0);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'An error occurred');
      setApplications([]);
      setTotalItems(0);
    } finally {
      setLoading(false);
      setInitialLoadDone(true);
    }
  };
  const totalPages = Math.ceil(totalItems / itemsPerPage);

  // Handle row click - navigate to review detail page
  const handleRowClick = (applicationId: string) => {
    navigate(`/my-reviews/${applicationId}`);
  };

  // Reset to first page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter, reviewStatusFilter, searchQuery]);

  if (loading || !initialLoadDone) {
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
            My Reviews
          </h1>
          <p className="text-sm md:text-base text-muted-foreground">
            Applications assigned to you for review, including completed history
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

      {/* Filters */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col md:flex-row gap-4">
            <div className="flex-1">
              <Input
                placeholder="Search by application number, group name, client name, email, or phone..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full"
              />
            </div>
            <div className="w-full md:w-48">
              <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as FilterStatus)}>
                <SelectTrigger>
                  <SelectValue placeholder="Filter by status" />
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
            </div>
            <div className="w-full md:w-48">
              <Select value={reviewStatusFilter} onValueChange={(value) => setReviewStatusFilter(value as ReviewStatusFilter)}>
                <SelectTrigger>
                  <SelectValue placeholder="Review Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Reviews</SelectItem>
                  <SelectItem value="reviewed">Reviewed</SelectItem>
                  <SelectItem value="needs_review">Needs Review</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Applications Table */}
      <Card>
        <CardHeader>
          <CardTitle>Applications ({totalItems})</CardTitle>
          <CardDescription>
            Click on any row to review the application
          </CardDescription>
        </CardHeader>
        <CardContent>
          {applications.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              {totalItems === 0 ? 'No applications match your filters' : 'No applications on this page'}
            </div>
          ) : (
            <>
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Application #</TableHead>
                      <TableHead>Client</TableHead>
                      <TableHead>Product</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>Term</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Assignment</TableHead>
                      <TableHead>Review Status</TableHead>
                      <TableHead>Submitted</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {applications.map((app) => (
                      <TableRow 
                        key={app.id}
                        onClick={() => handleRowClick(app.id)}
                        className="cursor-pointer hover:bg-muted/50 transition-colors"
                      >
                        <TableCell className="font-medium">
                          {app.application_number}
                        </TableCell>
                        <TableCell>
                          <div>
                            <div className="font-medium">
                              {getClientDisplayName(app)}
                            </div>
                            <div className="text-sm text-muted-foreground">
                              {app.client.email}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>{app.product.name}</TableCell>
                        <TableCell>{formatNumber(app.amount)}</TableCell>
                        <TableCell>{app.term} months</TableCell>
                        <TableCell>
                          <span
                            className={cn(
                              'inline-flex items-center rounded-full px-2 py-1 text-xs font-medium',
                              getAssignmentStatusBadgeColor(app.review_assignment_status)
                            )}
                          >
                            {getAssignmentStatusLabel(app.review_assignment_status)}
                          </span>
                        </TableCell>
                        <TableCell>
                          <span
                            className={cn(
                              'inline-flex items-center rounded-full px-2 py-1 text-xs font-medium',
                              getStatusBadgeColor(app.status)
                            )}
                          >
                            {getStatusLabel(app.status)}
                          </span>
                        </TableCell>
                        <TableCell>
                          <span
                            className={cn(
                              'inline-flex items-center rounded-full px-2 py-1 text-xs font-medium',
                              getReviewStatusBadgeColor(app.reviewed)
                            )}
                          >
                            {getReviewStatusLabel(app.reviewed)}
                          </span>
                        </TableCell>
                        <TableCell>{formatDate(app.submitted_at)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Pagination */}
              <TablePagination
                currentPage={currentPage}
                totalPages={totalPages}
                totalItems={totalItems}
                itemsPerPage={itemsPerPage}
                onPageChange={setCurrentPage}
                className="mt-4 flex items-center justify-between"
              />
            </>
          )}
        </CardContent>
      </Card>

    </div>
  );
}
