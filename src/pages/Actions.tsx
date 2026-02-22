import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  CheckCircle2,
  CircleAlert,
  ClipboardList,
  ExternalLink,
  RefreshCw,
  Search,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { toast } from '@/lib/toast';
import { PageLoader } from '@/components/ui/PageLoader';
import {
  fetchAdminActionsQueues,
  type AdminActionQueueSummary,
  type PendingDisbursementActionItem,
  type PendingRepaymentActionItem,
  type SubmittedApplicationActionItem,
  type UnderReviewApplicationActionItem,
} from '@/lib/adminActions';
import { ConfirmModal } from '@/components/ConfirmModal';
import { AssignReviewerModal } from '@/components/AssignReviewerModal';
import { approveApplication, rejectApplication, reviewApplication } from '@/lib/loanApplications';
import { confirmRepayment } from '@/lib/repayments';

type QueueError = {
  message: string;
};

function formatDateTime(value: string | null | undefined): string {
  if (!value) return 'N/A';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'N/A';
  return date.toLocaleString();
}

function formatCurrency(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '0.00';
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function includesQuery(query: string, ...parts: Array<string | null | undefined>): boolean {
  if (!query.trim()) return true;
  const target = parts.filter(Boolean).join(' ').toLowerCase();
  return target.includes(query.toLowerCase());
}

export default function Actions() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [queueError, setQueueError] = useState<QueueError | null>(null);

  const [submittedApplications, setSubmittedApplications] = useState<SubmittedApplicationActionItem[]>([]);
  const [underReviewApplications, setUnderReviewApplications] = useState<UnderReviewApplicationActionItem[]>([]);
  const [pendingRepayments, setPendingRepayments] = useState<PendingRepaymentActionItem[]>([]);
  const [pendingDisbursements, setPendingDisbursements] = useState<PendingDisbursementActionItem[]>([]);
  const [summary, setSummary] = useState<AdminActionQueueSummary>({
    submittedApplications: 0,
    underReviewDecisions: 0,
    pendingRepayments: 0,
    pendingDisbursements: 0,
    total: 0,
  });

  const [approvingApplicationId, setApprovingApplicationId] = useState<string | null>(null);
  const [confirmingRepaymentId, setConfirmingRepaymentId] = useState<string | null>(null);

  const [approveTarget, setApproveTarget] = useState<UnderReviewApplicationActionItem | null>(null);
  const [repaymentConfirmTarget, setRepaymentConfirmTarget] = useState<PendingRepaymentActionItem | null>(null);

  const [assignTarget, setAssignTarget] = useState<SubmittedApplicationActionItem | null>(null);

  const [rejectTarget, setRejectTarget] = useState<UnderReviewApplicationActionItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectSubmitting, setRejectSubmitting] = useState(false);

  const recalcSummary = (
    submitted: SubmittedApplicationActionItem[],
    underReview: UnderReviewApplicationActionItem[],
    repayments: PendingRepaymentActionItem[],
    disbursements: PendingDisbursementActionItem[]
  ) => {
    const nextSummary: AdminActionQueueSummary = {
      submittedApplications: submitted.length,
      underReviewDecisions: underReview.length,
      pendingRepayments: repayments.length,
      pendingDisbursements: disbursements.length,
      total: submitted.length + underReview.length + repayments.length + disbursements.length,
    };
    setSummary(nextSummary);
  };

  const applyQueues = (payload: {
    submittedApplications: SubmittedApplicationActionItem[];
    underReviewApplications: UnderReviewApplicationActionItem[];
    pendingRepayments: PendingRepaymentActionItem[];
    pendingDisbursements: PendingDisbursementActionItem[];
    summary: AdminActionQueueSummary;
  }) => {
    setSubmittedApplications(payload.submittedApplications);
    setUnderReviewApplications(payload.underReviewApplications);
    setPendingRepayments(payload.pendingRepayments);
    setPendingDisbursements(payload.pendingDisbursements);
    setSummary(payload.summary);
  };

  const loadQueues = async (silent: boolean = false) => {
    if (silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setQueueError(null);
    try {
      const { data, error } = await fetchAdminActionsQueues();
      if (error || !data) {
        throw error ?? new Error('Failed to load action queues');
      }
      applyQueues(data);
    } catch (error: any) {
      const message = error?.message || 'Failed to load actions';
      setQueueError({ message });
      toast.error(message);
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQueues(false);
  }, []);

  const filteredSubmittedApplications = useMemo(
    () =>
      submittedApplications.filter((item) =>
        includesQuery(
          searchQuery,
          item.application.application_number,
          `${item.application.client?.first_name || ''} ${item.application.client?.last_name || ''}`,
          item.application.product?.name
        )
      ),
    [submittedApplications, searchQuery]
  );

  const filteredUnderReviewApplications = useMemo(
    () =>
      underReviewApplications.filter((item) =>
        includesQuery(
          searchQuery,
          item.application.application_number,
          `${item.application.client?.first_name || ''} ${item.application.client?.last_name || ''}`,
          item.application.product?.name
        )
      ),
    [underReviewApplications, searchQuery]
  );

  const filteredPendingRepayments = useMemo(
    () =>
      pendingRepayments.filter((item) =>
        includesQuery(
          searchQuery,
          item.repayment.repayment_number,
          item.repayment.loan?.loan_number,
          `${item.repayment.loan?.client?.first_name || ''} ${item.repayment.loan?.client?.last_name || ''}`
        )
      ),
    [pendingRepayments, searchQuery]
  );

  const filteredPendingDisbursements = useMemo(
    () =>
      pendingDisbursements.filter((item) =>
        includesQuery(
          searchQuery,
          item.loan.loan_number,
          `${item.loan.client?.first_name || ''} ${item.loan.client?.last_name || ''}`,
          item.loan.product?.name
        )
      ),
    [pendingDisbursements, searchQuery]
  );

  const handleAssignReviewer = async (reviewerId: string) => {
    if (!assignTarget) return;

    const applicationId = assignTarget.application.id;
    try {
      const { error } = await reviewApplication(applicationId, reviewerId);
      if (error) {
        throw new Error(error.message || 'Failed to assign reviewer');
      }

      const nextSubmitted = submittedApplications.filter((item) => item.application.id !== applicationId);
      setSubmittedApplications(nextSubmitted);
      recalcSummary(nextSubmitted, underReviewApplications, pendingRepayments, pendingDisbursements);

      setAssignTarget(null);
      toast.success('Reviewer assigned successfully');
    } catch (error: any) {
      toast.error(error?.message || 'Failed to assign reviewer');
      throw error;
    }
  };

  const handleApproveApplication = async () => {
    if (!approveTarget) return;

    const applicationId = approveTarget.application.id;
    setApprovingApplicationId(applicationId);

    try {
      const { error } = await approveApplication(applicationId);
      if (error) {
        throw new Error(error.message || 'Failed to approve application');
      }

      const nextUnderReview = underReviewApplications.filter((item) => item.application.id !== applicationId);
      setUnderReviewApplications(nextUnderReview);
      recalcSummary(submittedApplications, nextUnderReview, pendingRepayments, pendingDisbursements);

      toast.success('Application approved successfully');
    } catch (error: any) {
      toast.error(error?.message || 'Failed to approve application');
      throw error;
    } finally {
      setApprovingApplicationId(null);
      setApproveTarget(null);
    }
  };

  const handleRejectApplication = async () => {
    if (!rejectTarget) return;
    const reason = rejectReason.trim();
    if (!reason) {
      toast.warning('Rejection reason is required');
      return;
    }

    setRejectSubmitting(true);
    const applicationId = rejectTarget.application.id;
    try {
      const { error } = await rejectApplication(applicationId, reason);
      if (error) {
        throw new Error(error.message || 'Failed to reject application');
      }

      const nextUnderReview = underReviewApplications.filter((item) => item.application.id !== applicationId);
      setUnderReviewApplications(nextUnderReview);
      recalcSummary(submittedApplications, nextUnderReview, pendingRepayments, pendingDisbursements);

      setRejectTarget(null);
      setRejectReason('');
      toast.success('Application rejected successfully');
    } catch (error: any) {
      toast.error(error?.message || 'Failed to reject application');
    } finally {
      setRejectSubmitting(false);
    }
  };

  const handleConfirmRepayment = async () => {
    if (!repaymentConfirmTarget) return;

    const repaymentId = repaymentConfirmTarget.repayment.id;
    setConfirmingRepaymentId(repaymentId);

    try {
      const { error } = await confirmRepayment(repaymentId);
      if (error) {
        throw new Error(error.message || 'Failed to confirm repayment');
      }

      const nextRepayments = pendingRepayments.filter((item) => item.repayment.id !== repaymentId);
      setPendingRepayments(nextRepayments);
      recalcSummary(submittedApplications, underReviewApplications, nextRepayments, pendingDisbursements);

      toast.success('Repayment confirmed successfully');
    } catch (error: any) {
      toast.error(error?.message || 'Failed to confirm repayment');
      throw error;
    } finally {
      setConfirmingRepaymentId(null);
      setRepaymentConfirmTarget(null);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <PageLoader />
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Actions</h1>
          <p className="text-sm text-muted-foreground md:text-base">
            Admin-required approvals and operational decisions
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:flex-row md:w-auto">
          <div className="relative w-full sm:flex-1 md:w-72 md:flex-none">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search actions..."
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              className="pl-8"
            />
          </div>
          <Button variant="outline" onClick={() => loadQueues(true)} disabled={refreshing} className="w-full sm:w-auto">
            <RefreshCw className={`mr-2 h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {queueError ? (
        <Card className="border-destructive">
          <CardContent className="pt-6">
            <p className="text-destructive">{queueError.message}</p>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Submitted Applications</CardDescription>
            <CardTitle className="text-xl sm:text-2xl">{summary.submittedApplications}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Under Review Decisions</CardDescription>
            <CardTitle className="text-xl sm:text-2xl">{summary.underReviewDecisions}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Pending Repayments</CardDescription>
            <CardTitle className="text-xl sm:text-2xl">{summary.pendingRepayments}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Pending Disbursements</CardDescription>
            <CardTitle className="text-xl sm:text-2xl">{summary.pendingDisbursements}</CardTitle>
          </CardHeader>
        </Card>
        <Card className="col-span-2 xl:col-span-1">
          <CardHeader className="pb-2">
            <CardDescription>Total Pending Actions</CardDescription>
            <CardTitle className="text-xl sm:text-2xl">{summary.total}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <ClipboardList className="h-5 w-5 text-muted-foreground" />
            <CardTitle>Applications - Assignment Required</CardTitle>
          </div>
          <CardDescription>Submitted applications waiting for reviewer assignment</CardDescription>
        </CardHeader>
        <CardContent>
          {filteredSubmittedApplications.length === 0 ? (
            <p className="text-sm text-muted-foreground">No submitted applications require assignment.</p>
          ) : (
            <div className="space-y-3">
              {filteredSubmittedApplications.map((item) => (
                <div key={item.application.id} className="rounded-md border p-3">
                  <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                    <div className="space-y-0.5">
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">App #</p>
                      <p className="text-[15px] font-medium leading-tight">{item.application.application_number}</p>
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Client</p>
                      <p className="text-[15px] font-medium leading-tight">{`${item.application.client?.first_name || ''} ${item.application.client?.last_name || ''}`.trim() || 'N/A'}</p>
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Product</p>
                      <p className="text-[15px] font-medium leading-tight">{item.application.product?.name || 'N/A'}</p>
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Amount</p>
                      <p className="text-[15px] font-medium leading-tight">MWK {formatCurrency(item.application.amount)}</p>
                    </div>
                    <div className="col-span-2 space-y-0.5">
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Submitted At</p>
                      <p className="text-[15px] font-medium leading-tight">{formatDateTime(item.submitted_at)}</p>
                    </div>
                    <div className="col-span-2 space-y-0.5">
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Assigned Reviewer</p>
                      <p className="text-[15px] font-medium leading-tight">{item.assigned_reviewer?.name || 'Unassigned'}</p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:justify-end">
                    <Button size="sm" variant="outline" onClick={() => setAssignTarget(item)} className="w-full sm:w-auto">
                      <ShieldCheck className="mr-1 h-4 w-4" />
                      Assign Reviewer
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => navigate(`/applications/${item.application.id}`)} className="w-full sm:w-auto">
                      <ExternalLink className="mr-1 h-4 w-4" />
                      Open
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <CircleAlert className="h-5 w-5 text-muted-foreground" />
            <CardTitle>Applications - Decision Required</CardTitle>
          </div>
          <CardDescription>Applications under review waiting for approve/reject decision</CardDescription>
        </CardHeader>
        <CardContent>
          {filteredUnderReviewApplications.length === 0 ? (
            <p className="text-sm text-muted-foreground">No under-review applications require decisions.</p>
          ) : (
            <div className="space-y-3">
              {filteredUnderReviewApplications.map((item) => (
                <div key={item.application.id} className="rounded-md border p-3">
                  <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                    <div className="space-y-0.5">
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">App #</p>
                      <p className="text-[15px] font-medium leading-tight">{item.application.application_number}</p>
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Client</p>
                      <p className="text-[15px] font-medium leading-tight">{`${item.application.client?.first_name || ''} ${item.application.client?.last_name || ''}`.trim() || 'N/A'}</p>
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Product</p>
                      <p className="text-[15px] font-medium leading-tight">{item.application.product?.name || 'N/A'}</p>
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Amount</p>
                      <p className="text-[15px] font-medium leading-tight">MWK {formatCurrency(item.application.amount)}</p>
                    </div>
                    <div className="col-span-2 space-y-0.5">
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Reviewed At</p>
                      <p className="text-[15px] font-medium leading-tight">{formatDateTime(item.reviewed_at)}</p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:justify-end">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setApproveTarget(item)}
                      disabled={approvingApplicationId === item.application.id}
                      className="w-full sm:w-auto"
                    >
                      <CheckCircle2 className="mr-1 h-4 w-4 text-green-600" />
                      Approve
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setRejectTarget(item)} className="w-full sm:w-auto">
                      Reject
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => navigate(`/applications/${item.application.id}`)} className="w-full sm:w-auto">
                      <ExternalLink className="mr-1 h-4 w-4" />
                      Open
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Wallet className="h-5 w-5 text-muted-foreground" />
            <CardTitle>Repayments - Pending Confirmation</CardTitle>
          </div>
          <CardDescription>Repayment transactions waiting for admin confirmation</CardDescription>
        </CardHeader>
        <CardContent>
          {filteredPendingRepayments.length === 0 ? (
            <p className="text-sm text-muted-foreground">No pending repayments require confirmation.</p>
          ) : (
            <div className="space-y-3">
              {filteredPendingRepayments.map((item) => (
                <div key={item.repayment.id} className="rounded-md border p-3">
                  <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                    <div className="space-y-0.5">
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Repayment #</p>
                      <p className="text-[15px] font-medium leading-tight">{item.repayment.repayment_number}</p>
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Loan #</p>
                      <p className="text-[15px] font-medium leading-tight">{item.repayment.loan?.loan_number || 'N/A'}</p>
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Client</p>
                      <p className="text-[15px] font-medium leading-tight">{`${item.repayment.loan?.client?.first_name || ''} ${item.repayment.loan?.client?.last_name || ''}`.trim() || 'N/A'}</p>
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Amount</p>
                      <p className="text-[15px] font-medium leading-tight">MWK {formatCurrency(item.repayment.amount)}</p>
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Payment Date</p>
                      <p className="text-[15px] font-medium leading-tight">{formatDateTime(item.repayment.payment_date)}</p>
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Method</p>
                      <p className="text-[15px] font-medium leading-tight">{item.repayment.payment_method.replace(/_/g, ' ')}</p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:justify-end">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setRepaymentConfirmTarget(item)}
                      disabled={confirmingRepaymentId === item.repayment.id}
                      className="w-full sm:w-auto"
                    >
                      Confirm
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => navigate('/repayments')} className="w-full sm:w-auto">
                      <ExternalLink className="mr-1 h-4 w-4" />
                      Open
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <ClipboardList className="h-5 w-5 text-muted-foreground" />
            <CardTitle>Loans - Pending Disbursement</CardTitle>
          </div>
          <CardDescription>Loans approved and waiting disbursement execution</CardDescription>
        </CardHeader>
        <CardContent>
          {filteredPendingDisbursements.length === 0 ? (
            <p className="text-sm text-muted-foreground">No pending disbursements at the moment.</p>
          ) : (
            <div className="space-y-3">
              {filteredPendingDisbursements.map((item) => (
                <div key={item.loan.id} className="rounded-md border p-3">
                  <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                    <div className="space-y-0.5">
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Loan #</p>
                      <p className="text-[15px] font-medium leading-tight">{item.loan.loan_number}</p>
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Client</p>
                      <p className="text-[15px] font-medium leading-tight">{`${item.loan.client?.first_name || ''} ${item.loan.client?.last_name || ''}`.trim() || 'N/A'}</p>
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Product</p>
                      <p className="text-[15px] font-medium leading-tight">{item.loan.product?.name || 'N/A'}</p>
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Principal</p>
                      <p className="text-[15px] font-medium leading-tight">MWK {formatCurrency(item.loan.principal_amount)}</p>
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Approved Date</p>
                      <p className="text-[15px] font-medium leading-tight">{formatDateTime(item.approved_date)}</p>
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Days Waiting</p>
                      <p className="text-[15px] font-medium leading-tight">{item.days_since_approval}</p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:justify-end">
                    <Button size="sm" variant="outline" onClick={() => navigate(`/loans/${item.loan.id}`)} className="w-full sm:w-auto">
                      Open Loan
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <ConfirmModal
        isOpen={Boolean(approveTarget)}
        onClose={() => setApproveTarget(null)}
        onConfirm={handleApproveApplication}
        title="Approve Application"
        message="Approve this application now?"
        confirmText="Approve"
        cancelText="Cancel"
        isLoading={Boolean(approveTarget && approvingApplicationId === approveTarget.application.id)}
      />

      <ConfirmModal
        isOpen={Boolean(repaymentConfirmTarget)}
        onClose={() => setRepaymentConfirmTarget(null)}
        onConfirm={handleConfirmRepayment}
        title="Confirm Repayment"
        message="Confirm this repayment transaction?"
        confirmText="Confirm"
        cancelText="Cancel"
        isLoading={Boolean(
          repaymentConfirmTarget && confirmingRepaymentId === repaymentConfirmTarget.repayment.id
        )}
      />

      <AssignReviewerModal
        isOpen={Boolean(assignTarget)}
        onClose={() => setAssignTarget(null)}
        onAssign={handleAssignReviewer}
        applicationId={assignTarget?.application.id}
      />

      {rejectTarget
        ? createPortal(
            <div className="fixed inset-0 z-50 flex items-start justify-center p-2 sm:items-center sm:p-4">
              <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setRejectTarget(null)} />
              <Card className="relative z-50 w-[calc(100vw-1rem)] max-w-md shadow-lg">
                <CardHeader>
                  <CardTitle>Reject Application</CardTitle>
                  <CardDescription>Provide a reason for rejecting this application.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <Textarea
                    value={rejectReason}
                    onChange={(event) => setRejectReason(event.target.value)}
                    placeholder="Enter rejection reason"
                    className="min-h-[110px]"
                  />
                  <div className="flex flex-col-reverse gap-2 sm:flex-row">
                    <Button
                      variant="outline"
                      onClick={() => {
                        if (rejectSubmitting) return;
                        setRejectTarget(null);
                        setRejectReason('');
                      }}
                      disabled={rejectSubmitting}
                      className="flex-1"
                    >
                      Cancel
                    </Button>
                    <Button onClick={handleRejectApplication} disabled={rejectSubmitting || !rejectReason.trim()} className="flex-1">
                      {rejectSubmitting ? 'Rejecting...' : 'Reject'}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
