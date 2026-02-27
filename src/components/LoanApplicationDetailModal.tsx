import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { X, Edit, Send, CheckCircle, XCircle, Ban, Eye } from 'lucide-react';
import { cn } from '@/lib/utils';
import { lockBodyScroll, unlockBodyScroll } from '@/lib/scrollLock';
import type { LoanApplicationWithRelations, LoanApplicationStatusHistory } from '@/lib/loanApplications';
import { fetchApplicationStatusHistory } from '@/lib/loanApplications';
import { useAuth } from '@/contexts/AuthContext';

interface LoanApplicationDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  application: LoanApplicationWithRelations | null;
  onEdit?: () => void;
  onSubmit?: () => void;
  onApprove?: () => void;
  onReject?: (reason: string) => void;
  onCancel?: () => void;
  onAssignReviewer?: () => void;
}

export function LoanApplicationDetailModal({
  isOpen,
  onClose,
  application,
  onEdit,
  onSubmit,
  onApprove,
  onReject,
  onCancel,
  onAssignReviewer,
}: LoanApplicationDetailModalProps) {
  const { userProfile } = useAuth();
  const [statusHistory, setStatusHistory] = useState<LoanApplicationStatusHistory[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  useEffect(() => {
    if (isOpen && application) {
      loadStatusHistory();
    }
  }, [isOpen, application]);

  useEffect(() => {
    if (isOpen) {
      lockBodyScroll();
      return () => {
        unlockBodyScroll();
      };
    }
  }, [isOpen]);

  const loadStatusHistory = async () => {
    if (!application) return;
    setLoadingHistory(true);
    const { data } = await fetchApplicationStatusHistory(application.id);
    if (data) {
      setStatusHistory(data);
    }
    setLoadingHistory(false);
  };

  // Handle Escape key to close
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener('keydown', handleEscape);
      return () => {
        document.removeEventListener('keydown', handleEscape);
      };
    }
  }, [isOpen, onClose]);

  if (!isOpen || !application) return null;

  const canCrud =
    userProfile?.role === 'super_admin' ||
    userProfile?.role === 'admin' ||
    userProfile?.role === 'credit_officer' ||
    userProfile?.role === 'head_of_credit';
  const isCreator = !!userProfile && userProfile.id === application.created_by_user_id;
  const isAdminOrHead =
    userProfile?.role === 'super_admin' ||
    userProfile?.role === 'admin' ||
    userProfile?.role === 'head_of_credit';
  const canEdit = application.status === 'draft' && !!canCrud;
  const canSubmit = application.status === 'draft' && !!canCrud && (isCreator || isAdminOrHead);
  const canApprove =
    application.status === 'under_review' &&
    application.reviewed === true &&
    (userProfile?.role === 'super_admin' || userProfile?.role === 'admin' || userProfile?.role === 'head_of_credit');
  const canReject =
    application.status === 'under_review' &&
    (userProfile?.role === 'super_admin' || userProfile?.role === 'admin' || userProfile?.role === 'credit_officer' || userProfile?.role === 'head_of_credit');
  const canCancel = application.status !== 'approved' && application.status !== 'cancelled' && !!canCrud;
  const canAssignReviewer =
    application.status === 'submitted' &&
    (isCreator || isAdminOrHead) &&
    (userProfile?.role === 'super_admin' || userProfile?.role === 'admin' || userProfile?.role === 'credit_officer' || userProfile?.role === 'head_of_credit');

  const getStatusBadgeClass = (status: string) => {
    const classes: Record<string, string> = {
      draft: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200',
      submitted: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',
      under_review: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200',
      approved: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
      rejected: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
      cancelled: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200',
    };
    return classes[status] || 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
  };

  const getStatusLabel = (status: string) => {
    const labels: Record<string, string> = {
      draft: 'Draft',
      submitted: 'Submitted',
      under_review: 'Under Review',
      approved: 'Approved',
      rejected: 'Rejected',
      cancelled: 'Cancelled',
    };
    return labels[status] || status;
  };

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  const modalContent = (
    <div
      className="fixed top-0 left-0 right-0 bottom-0 w-screen h-screen z-[9999] flex items-start justify-center bg-black/50 p-2 sm:items-center sm:p-4"
      onClick={handleBackdropClick}
    >
      <Card className="w-[calc(100vw-1rem)] max-w-4xl max-h-[95dvh] overflow-hidden flex flex-col sm:max-h-[90vh]" onClick={(e) => e.stopPropagation()}>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Application Details</CardTitle>
              <CardDescription>{application.application_number}</CardDescription>
            </div>
            <Button variant="ghost" size="icon" onClick={onClose}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="flex-1 overflow-y-auto">
          <div className="space-y-6">
            {/* Status Badge */}
            <div className="flex items-center gap-4">
              <span className={cn('inline-flex items-center rounded-full px-3 py-1 text-sm font-medium', getStatusBadgeClass(application.status))}>
                {getStatusLabel(application.status)}
              </span>
            </div>

            {/* Client Information */}
            <div>
              <h3 className="font-semibold mb-2">Client Information</h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-4 p-4 bg-muted rounded-md">
                <div>
                  <div className="text-sm text-muted-foreground">Name</div>
                  <div className="font-medium">
                    {application.client.first_name} {application.client.last_name}
                  </div>
                </div>
                <div>
                  <div className="text-sm text-muted-foreground">Email</div>
                  <div className="font-medium">{application.client.email}</div>
                </div>
                <div>
                  <div className="text-sm text-muted-foreground">Phone</div>
                  <div className="font-medium">{application.client.main_phone}</div>
                </div>
                <div>
                  <div className="text-sm text-muted-foreground">Status</div>
                  <div className="font-medium">{application.client.status}</div>
                </div>
              </div>
            </div>

            {/* Loan Details */}
            <div>
              <h3 className="font-semibold mb-2">Loan Details</h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-4 p-4 bg-muted rounded-md">
                <div>
                  <div className="text-sm text-muted-foreground">Product</div>
                  <div className="font-medium">
                    {application.product.name} ({application.product.code})
                  </div>
                </div>
                <div>
                  <div className="text-sm text-muted-foreground">Amount</div>
                  <div className="font-medium">{application.amount.toLocaleString()}</div>
                </div>
                <div>
                  <div className="text-sm text-muted-foreground">Term</div>
                  <div className="font-medium">{application.term} months</div>
                </div>
                <div>
                  <div className="text-sm text-muted-foreground">Interest Rate</div>
                  <div className="font-medium">{application.interest_rate}%</div>
                </div>
                <div>
                  <div className="text-sm text-muted-foreground">Processing Fee</div>
                  <div className="font-medium">{application.processing_fee.toLocaleString()}</div>
                  <div className="text-xs text-muted-foreground">
                    {application.amount > 0
                      ? `${((application.processing_fee / application.amount) * 100).toFixed(2)}% × ${application.amount.toLocaleString()} = ${application.processing_fee.toLocaleString()}`
                      : application.processing_fee.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-sm text-muted-foreground">Monthly Payment</div>
                  <div className="font-medium">{application.monthly_payment.toLocaleString()}</div>
                </div>
                <div>
                  <div className="text-sm text-muted-foreground">Total Interest</div>
                  <div className="font-medium">{application.total_interest.toLocaleString()}</div>
                </div>
                <div>
                  <div className="text-sm text-muted-foreground">Total Amount</div>
                  <div className="font-medium">{application.total_amount.toLocaleString()}</div>
                </div>
              </div>
            </div>

            {/* Additional Information */}
            {(application.employee_number ||
              application.national_id ||
              application.employer_id ||
              application.disbursement_destination ||
              application.collateral_type ||
              application.notes) && (
              <div>
                <h3 className="font-semibold mb-2">Additional Information</h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-4 p-4 bg-muted rounded-md">
                  {application.employee_number && (
                    <div>
                      <div className="text-sm text-muted-foreground">Employee Number</div>
                      <div className="font-medium">{application.employee_number}</div>
                    </div>
                  )}
                  {application.national_id && (
                    <div>
                      <div className="text-sm text-muted-foreground">National ID</div>
                      <div className="font-medium">{application.national_id}</div>
                    </div>
                  )}
                  {application.employer_id && (
                    <div>
                      <div className="text-sm text-muted-foreground">Employer ID</div>
                      <div className="font-medium">{application.employer_id}</div>
                    </div>
                  )}
                  {application.disbursement_destination && (
                    <div>
                      <div className="text-sm text-muted-foreground">Disbursement Destination</div>
                      <div className="font-medium">{application.disbursement_destination}</div>
                    </div>
                  )}
                  {application.collateral_type && (
                    <div>
                      <div className="text-sm text-muted-foreground">Collateral Type</div>
                      <div className="font-medium">{application.collateral_type}</div>
                    </div>
                  )}
                  {application.collateral_value && (
                    <div>
                      <div className="text-sm text-muted-foreground">Collateral Value</div>
                      <div className="font-medium">{application.collateral_value.toLocaleString()}</div>
                    </div>
                  )}
                  {application.notes && (
                    <div className="col-span-2">
                      <div className="text-sm text-muted-foreground">Notes</div>
                      <div className="font-medium">{application.notes}</div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Status History */}
            <div>
              <h3 className="font-semibold mb-2">Status History</h3>
              {loadingHistory ? (
                <div className="p-4 text-center text-muted-foreground">Loading history...</div>
              ) : statusHistory.length === 0 ? (
                <div className="p-4 text-center text-muted-foreground">No status history available</div>
              ) : (
                <div className="space-y-2">
                  {statusHistory.map((history) => (
                    <div key={history.id} className="flex items-start gap-4 p-3 bg-muted rounded-md">
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium', getStatusBadgeClass(history.status))}>
                            {getStatusLabel(history.status)}
                          </span>
                          <span className="text-sm text-muted-foreground">
                            {new Date(history.created_at).toLocaleString()}
                          </span>
                        </div>
                        {history.notes && (
                          <div className="mt-1 text-sm">{history.notes}</div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Rejection Reason */}
            {application.status === 'rejected' && application.rejection_reason && (
              <div>
                <h3 className="font-semibold mb-2">Rejection Reason</h3>
                <div className="p-4 bg-red-50 border border-red-200 rounded-md">
                  <div className="text-sm">{application.rejection_reason}</div>
                </div>
              </div>
            )}
          </div>
        </CardContent>

        {/* Action Buttons */}
        <div className="border-t p-4 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
          <Button variant="outline" onClick={onClose} className="w-full sm:w-auto">
            Close
          </Button>
          {canEdit && onEdit && (
            <Button variant="outline" onClick={onEdit} className="w-full sm:w-auto">
              <Edit className="h-4 w-4 mr-2" />
              Edit
            </Button>
          )}
          {canSubmit && onSubmit && (
            <Button onClick={onSubmit} className="w-full sm:w-auto">
              <Send className="h-4 w-4 mr-2" />
              Submit
            </Button>
          )}
          {canAssignReviewer && onAssignReviewer && (
            <Button
              onClick={onAssignReviewer}
              className="w-full sm:w-auto"
            >
              <Eye className="h-4 w-4 mr-2" />
              Assign Reviewer
            </Button>
          )}
          {canApprove && onApprove && (
            <Button onClick={onApprove} className="w-full bg-green-600 hover:bg-green-700 sm:w-auto">
              <CheckCircle className="h-4 w-4 mr-2" />
              Approve
            </Button>
          )}
          {canReject && onReject && (
            <Button
              onClick={() => {
                const reason = prompt('Enter rejection reason:');
                if (reason && reason.trim()) {
                  onReject(reason.trim());
                }
              }}
              variant="destructive"
              className="w-full sm:w-auto"
            >
              <XCircle className="h-4 w-4 mr-2" />
              Reject
            </Button>
          )}
          {canCancel && onCancel && (
            <Button onClick={onCancel} variant="outline" className="w-full sm:w-auto">
              <Ban className="h-4 w-4 mr-2" />
              Cancel
            </Button>
          )}
        </div>
      </Card>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : null;
}
