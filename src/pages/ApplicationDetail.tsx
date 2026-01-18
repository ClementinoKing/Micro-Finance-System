import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { 
  ArrowLeft, 
  Edit, 
  Send, 
  CheckCircle, 
  XCircle, 
  Ban, 
  UserCheck,
  User,
  FileText,
  DollarSign,
  Calendar,
  Clock,
  AlertCircle,
  FileCheck,
  Users
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { LoanApplicationWithRelations, LoanApplicationStatusHistory, GroupMember } from '@/lib/loanApplications';
import { 
  fetchLoanApplication, 
  fetchApplicationStatusHistory,
  fetchGroupMembers,
  submitApplication,
  reviewApplication, 
  approveApplication, 
  rejectApplication, 
  cancelApplication 
} from '@/lib/loanApplications';
import { useAuth } from '@/contexts/AuthContext';
import { PageLoader } from '@/components/ui/PageLoader';
import { Loader } from '@/components/ui/Loader';
import { toast } from '@/lib/toast';
import { AssignReviewerModal } from '@/components/AssignReviewerModal';
import { ConfirmModal } from '@/components/ConfirmModal';
import { createPortal } from 'react-dom';

export default function ApplicationDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { userProfile } = useAuth();
  const [application, setApplication] = useState<LoanApplicationWithRelations | null>(null);
  const [statusHistory, setStatusHistory] = useState<LoanApplicationStatusHistory[]>([]);
  const [groupMembers, setGroupMembers] = useState<GroupMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [isAssignReviewerModalOpen, setIsAssignReviewerModalOpen] = useState(false);
  const [isRejectModalOpen, setIsRejectModalOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (id) {
      loadApplication();
    }
  }, [id]);

  const loadApplication = async () => {
    if (!id) return;
    setLoading(true);
    try {
      const { data, error } = await fetchLoanApplication(id);
      if (error) {
        toast.error(`Failed to load application: ${error.message || 'Unknown error'}`);
        navigate('/applications');
        return;
      }
      if (data) {
        setApplication(data);
        loadStatusHistory(data.id);
        // Load group members if this is a group loan
        if (data.product?.requires_group) {
          const { data: members } = await fetchGroupMembers(data.id);
          setGroupMembers(members || []);
        }
      }
    } catch (error) {
      toast.error('Failed to load application');
      navigate('/applications');
    } finally {
      setLoading(false);
    }
  };

  const loadStatusHistory = async (applicationId: string) => {
    setLoadingHistory(true);
    const { data } = await fetchApplicationStatusHistory(applicationId);
    if (data) {
      setStatusHistory(data);
    }
    setLoadingHistory(false);
  };

  const handleSubmit = async () => {
    if (!application) return;
    setIsSubmitting(true);
    try {
      const { error } = await submitApplication(application.id, false);
      if (error) {
        toast.error(`Failed to submit application: ${error.message || 'Unknown error'}`);
      } else {
        await loadApplication();
        toast.success('Application submitted successfully');
      }
    } catch (error) {
      toast.error('Failed to submit application');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAssignReviewer = async (reviewerId: string) => {
    if (!application) return;
    
    const { error } = await reviewApplication(application.id, reviewerId);
    if (error) {
      toast.error(`Failed to assign reviewer: ${error.message || 'Unknown error'}`);
      throw error;
    } else {
      await loadApplication();
      toast.success('Reviewer assigned successfully');
    }
  };

  const [isApproveModalOpen, setIsApproveModalOpen] = useState(false);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);

  const handleApprove = () => {
    if (!application || !canPerformActionsOnApp(application)) {
      toast.error('You do not have permission to approve this application');
      return;
    }
    setIsApproveModalOpen(true);
  };

  const handleReject = async () => {
    if (!application) return;
    if (!canPerformActionsOnApp(application)) {
      toast.error('You do not have permission to reject this application');
      setIsRejectModalOpen(false);
      setRejectReason('');
      return;
    }
    if (!rejectReason.trim()) {
      toast.warning('Please provide a rejection reason');
      return;
    }
    setIsSubmitting(true);
    try {
      const { error } = await rejectApplication(application.id, rejectReason.trim());
      if (error) {
        toast.error(`Failed to reject application: ${error.message || 'Unknown error'}`);
      } else {
        await loadApplication();
        setIsRejectModalOpen(false);
        setRejectReason('');
        toast.success('Application rejected successfully');
      }
    } catch (error) {
      toast.error('Failed to reject application');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleApproveConfirm = async () => {
    if (!application) return;
    if (!canPerformActionsOnApp(application)) {
      toast.error('You do not have permission to approve this application');
      setIsApproveModalOpen(false);
      return;
    }
    setIsSubmitting(true);
    try {
      const { error } = await approveApplication(application.id);
      if (error) {
        toast.error(`Failed to approve application: ${error.message || 'Unknown error'}`);
      } else {
        await loadApplication();
        toast.success('Application approved successfully');
        setIsApproveModalOpen(false);
      }
    } catch (error) {
      toast.error('Failed to approve application');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancel = () => {
    setIsCancelModalOpen(true);
  };

  const handleCancelConfirm = async () => {
    if (!application) return;
    setIsSubmitting(true);
    try {
      const { error } = await cancelApplication(application.id, 'Cancelled by user');
      if (error) {
        toast.error(`Failed to cancel application: ${error.message || 'Unknown error'}`);
      } else {
        await loadApplication();
        toast.success('Application cancelled successfully');
        setIsCancelModalOpen(false);
      }
    } catch (error) {
      toast.error('Failed to cancel application');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return <PageLoader />;
  }

  if (!application) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Card>
          <CardContent className="pt-6">
            <p className="text-destructive">Application not found</p>
            <Button onClick={() => navigate('/applications')} className="mt-4">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back to Applications
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Helper function to check if user can perform actions on an application
  const canPerformActionsOnApp = (app: LoanApplicationWithRelations): boolean => {
    if (!userProfile) return false;
    const isAdmin = userProfile.role === 'admin';
    // Check created_by_user_id to determine if user is the creator
    // submitted_by_user_id tracks who submitted (may differ from creator)
    const isCreator = userProfile.id === app.created_by_user_id;
    return isAdmin || isCreator;
  };

  const canEdit = canPerformActionsOnApp(application) && application.status === 'draft';
  const canSubmit = canPerformActionsOnApp(application) && application.status === 'draft';
  const canApprove = canPerformActionsOnApp(application) && application.status === 'under_review';
  const canReject = canPerformActionsOnApp(application) && application.status === 'under_review';
  const canCancel = canPerformActionsOnApp(application) && application.status !== 'approved' && application.status !== 'cancelled' && application.status !== 'rejected';
  const canAssignReviewer = canPerformActionsOnApp(application) && application.status === 'submitted';

  const getStatusBadgeClass = (status: string) => {
    const classes: Record<string, string> = {
      draft: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200',
      submitted: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',
      under_review: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200',
      approved: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
      rejected: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
      cancelled: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200',
    };
    return classes[status] || 'bg-gray-100 text-gray-800';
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

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'approved':
        return <CheckCircle className="h-5 w-5" />;
      case 'rejected':
        return <XCircle className="h-5 w-5" />;
      case 'under_review':
        return <Clock className="h-5 w-5" />;
      case 'submitted':
        return <FileCheck className="h-5 w-5" />;
      default:
        return <FileText className="h-5 w-5" />;
    }
  };

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(value);
  };

  const formatDate = (dateString: string | null | undefined) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="space-y-6 relative">
      {/* Loading Overlay */}
      {isSubmitting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm">
          <div className="bg-background rounded-lg p-6 shadow-lg border flex flex-col items-center">
            <div className="w-16 h-16">
              <Loader />
            </div>
            <p className="text-sm text-muted-foreground mt-4 text-center">Processing...</p>
          </div>
        </div>
      )}

      {/* Header Section */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex items-center gap-4">
          <Button 
            variant="ghost" 
            size="icon" 
            onClick={() => navigate('/applications')}
            className="h-9 w-9"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl md:text-3xl font-bold tracking-tight">
                Application Details
              </h1>
              <span className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium',
                getStatusBadgeClass(application.status)
              )}>
                {getStatusIcon(application.status)}
                {getStatusLabel(application.status)}
              </span>
            </div>
            <p className="text-sm text-muted-foreground mt-1">
              {application.application_number}
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 flex-wrap">
          {canSubmit && (
            <Button 
              onClick={handleSubmit} 
              disabled={isSubmitting}
              className="bg-blue-600 hover:bg-blue-700"
            >
              <Send className="h-4 w-4 mr-2" />
              Submit Application
            </Button>
          )}
          {canEdit && (
            <Button 
              variant="outline" 
              onClick={() => navigate(`/applications?edit=${application.id}`)}
            >
              <Edit className="h-4 w-4 mr-2" />
              Edit
            </Button>
          )}
          {canAssignReviewer && (
            <Button 
              onClick={() => setIsAssignReviewerModalOpen(true)}
              className="bg-purple-600 hover:bg-purple-700"
            >
              <UserCheck className="h-4 w-4 mr-2" />
              Assign Reviewer
            </Button>
          )}
          {canApprove && (
            <Button 
              onClick={handleApprove} 
              disabled={isSubmitting}
              className="bg-green-600 hover:bg-green-700"
            >
              <CheckCircle className="h-4 w-4 mr-2" />
              Approve
            </Button>
          )}
          {canReject && (
            <Button
              onClick={() => setIsRejectModalOpen(true)}
              variant="destructive"
              disabled={isSubmitting}
            >
              <XCircle className="h-4 w-4 mr-2" />
              Reject
            </Button>
          )}
          {canCancel && (
            <Button 
              onClick={handleCancel} 
              variant="outline"
              disabled={isSubmitting}
            >
              <Ban className="h-4 w-4 mr-2" />
              Cancel
            </Button>
          )}
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column - Main Details */}
        <div className="lg:col-span-2 space-y-6">
          {/* Group Members Card - Show if group loan */}
          {groupMembers.length > 0 && (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Users className="h-5 w-5 text-muted-foreground" />
                  <CardTitle>Group Members</CardTitle>
                </div>
                {application.group_name && (
                  <CardDescription>
                    Group Name: <span className="font-semibold">{application.group_name}</span>
                  </CardDescription>
                )}
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="border-b">
                        <th className="text-left py-2 px-4 text-sm font-medium text-muted-foreground">Name</th>
                        <th className="text-left py-2 px-4 text-sm font-medium text-muted-foreground">National ID</th>
                        <th className="text-right py-2 px-4 text-sm font-medium text-muted-foreground">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {groupMembers.map((member) => (
                        <tr key={member.id} className="border-b hover:bg-muted/50">
                          <td className="py-3 px-4 text-sm font-medium">{member.name}</td>
                          <td className="py-3 px-4 text-sm">{member.national_id}</td>
                          <td className="py-3 px-4 text-sm text-right font-semibold">
                            MWK {formatCurrency(member.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 font-semibold">
                        <td colSpan={2} className="py-3 px-4 text-sm">Total</td>
                        <td className="py-3 px-4 text-sm text-right">
                          MWK {formatCurrency(groupMembers.reduce((sum, m) => sum + m.amount, 0))}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Client Information Card - Show if not group loan or show primary client */}
          {(!application.product?.requires_group || groupMembers.length === 0) && (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <User className="h-5 w-5 text-muted-foreground" />
                  <CardTitle>Client Information</CardTitle>
                </div>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-1">
                    <div className="text-sm font-medium text-muted-foreground">Full Name</div>
                    <div className="text-base font-semibold">
                      {application.client.first_name} {application.client.last_name}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="text-sm font-medium text-muted-foreground">Email Address</div>
                    <div className="text-base">{application.client.email}</div>
                  </div>
                  <div className="space-y-1">
                    <div className="text-sm font-medium text-muted-foreground">Phone Number</div>
                    <div className="text-base">{application.client.main_phone}</div>
                  </div>
                  <div className="space-y-1">
                    <div className="text-sm font-medium text-muted-foreground">Client Status</div>
                    <div className="text-base">
                      <span className={cn(
                        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
                        application.client.status === 'active' 
                          ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200'
                          : 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200'
                      )}>
                        {application.client.status}
                      </span>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Loan Details Card */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <DollarSign className="h-5 w-5 text-muted-foreground" />
                <CardTitle>Loan Details</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-1">
                  <div className="text-sm font-medium text-muted-foreground">Product</div>
                  <div className="text-base font-semibold">
                    {application.product.name}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {application.product.code}
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-medium text-muted-foreground">Loan Amount</div>
                  <div className="text-lg font-bold text-primary">
                    MWK {formatCurrency(application.amount)}
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-medium text-muted-foreground">Term</div>
                  <div className="text-base font-semibold">
                    {application.term} months
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-medium text-muted-foreground">Interest Rate</div>
                  <div className="text-base font-semibold">
                    {application.interest_rate}%
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-medium text-muted-foreground">Processing Fee</div>
                  <div className="text-base">
                    MWK {formatCurrency(application.processing_fee)}
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-medium text-muted-foreground">Monthly Payment</div>
                  <div className="text-base font-semibold">
                    MWK {formatCurrency(application.monthly_payment)}
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-medium text-muted-foreground">Total Interest</div>
                  <div className="text-base">
                    MWK {formatCurrency(application.total_interest)}
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-medium text-muted-foreground">Total Amount</div>
                  <div className="text-lg font-bold text-primary">
                    MWK {formatCurrency(application.total_amount)}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Additional Information Card */}
          {(application.employee_number ||
            application.national_id ||
            application.employer_id ||
            application.disbursement_destination ||
            application.collateral_type ||
            application.collateral_value ||
            application.notes) && (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <FileText className="h-5 w-5 text-muted-foreground" />
                  <CardTitle>Additional Information</CardTitle>
                </div>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {application.employee_number && (
                    <div className="space-y-1">
                      <div className="text-sm font-medium text-muted-foreground">Employee Number</div>
                      <div className="text-base">{application.employee_number}</div>
                    </div>
                  )}
                  {application.national_id && (
                    <div className="space-y-1">
                      <div className="text-sm font-medium text-muted-foreground">National ID</div>
                      <div className="text-base">{application.national_id}</div>
                    </div>
                  )}
                  {application.employer_id && (
                    <div className="space-y-1">
                      <div className="text-sm font-medium text-muted-foreground">Employer ID</div>
                      <div className="text-base">{application.employer_id}</div>
                    </div>
                  )}
                  {application.disbursement_destination && (
                    <div className="space-y-1">
                      <div className="text-sm font-medium text-muted-foreground">Disbursement Destination</div>
                      <div className="text-base">{application.disbursement_destination}</div>
                    </div>
                  )}
                  {application.collateral_type && (
                    <div className="space-y-1">
                      <div className="text-sm font-medium text-muted-foreground">Collateral Type</div>
                      <div className="text-base">{application.collateral_type}</div>
                    </div>
                  )}
                  {application.collateral_value && (
                    <div className="space-y-1">
                      <div className="text-sm font-medium text-muted-foreground">Collateral Value</div>
                      <div className="text-base">MWK {formatCurrency(application.collateral_value)}</div>
                    </div>
                  )}
                  {application.notes && (
                    <div className="col-span-2 space-y-1">
                      <div className="text-sm font-medium text-muted-foreground">Notes</div>
                      <div className="text-base p-3 bg-muted rounded-md">{application.notes}</div>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Rejection Reason Card */}
          {application.status === 'rejected' && application.rejection_reason && (
            <Card className="border-red-200 dark:border-red-900">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-5 w-5 text-red-600" />
                  <CardTitle className="text-red-600">Rejection Reason</CardTitle>
                </div>
              </CardHeader>
              <CardContent>
                <div className="p-4 bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-900 rounded-md">
                  <p className="text-sm">{application.rejection_reason}</p>
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Right Column - Timeline & Metadata */}
        <div className="space-y-6">
          {/* Status History Card */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Clock className="h-5 w-5 text-muted-foreground" />
                <CardTitle>Status History</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              {loadingHistory ? (
                <div className="flex flex-col items-center justify-center py-8">
                  <Loader />
                  <div className="text-sm text-muted-foreground mt-4">Loading history...</div>
                </div>
              ) : statusHistory.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <Clock className="h-8 w-8 mx-auto mb-2 opacity-50" />
                  <p className="text-sm">No status history available</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {statusHistory.map((history, index) => (
                    <div key={history.id} className="relative">
                      {index !== statusHistory.length - 1 && (
                        <div className="absolute left-3 top-8 bottom-0 w-0.5 bg-border" />
                      )}
                      <div className="flex gap-3">
                        <div className={cn(
                          'flex items-center justify-center w-6 h-6 rounded-full',
                          getStatusBadgeClass(history.status)
                        )}>
                          {getStatusIcon(history.status)}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <span className={cn(
                              'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium',
                              getStatusBadgeClass(history.status)
                            )}>
                              {getStatusLabel(history.status)}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {new Date(history.created_at).toLocaleDateString()}
                            </span>
                          </div>
                          {history.notes && (
                            <p className="text-sm text-muted-foreground mt-1">
                              {history.notes}
                            </p>
                          )}
                          <p className="text-xs text-muted-foreground mt-1">
                            {new Date(history.created_at).toLocaleTimeString()}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Application Metadata Card */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Calendar className="h-5 w-5 text-muted-foreground" />
                <CardTitle>Application Timeline</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1">
                <div className="text-sm font-medium text-muted-foreground">Created</div>
                <div className="text-sm">{formatDate(application.created_at)}</div>
              </div>
              {application.submitted_at && (
                <div className="space-y-1">
                  <div className="text-sm font-medium text-muted-foreground">Submitted</div>
                  <div className="text-sm">{formatDate(application.submitted_at)}</div>
                </div>
              )}
              {application.reviewed_at && (
                <div className="space-y-1">
                  <div className="text-sm font-medium text-muted-foreground">Reviewed</div>
                  <div className="text-sm">{formatDate(application.reviewed_at)}</div>
                </div>
              )}
              {application.approved_at && (
                <div className="space-y-1">
                  <div className="text-sm font-medium text-muted-foreground">Approved</div>
                  <div className="text-sm">{formatDate(application.approved_at)}</div>
                </div>
              )}
              {application.rejected_at && (
                <div className="space-y-1">
                  <div className="text-sm font-medium text-muted-foreground">Rejected</div>
                  <div className="text-sm">{formatDate(application.rejected_at)}</div>
                </div>
              )}
              <div className="space-y-1">
                <div className="text-sm font-medium text-muted-foreground">Last Updated</div>
                <div className="text-sm">{formatDate(application.updated_at)}</div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Modals */}
      <AssignReviewerModal
        isOpen={isAssignReviewerModalOpen}
        onClose={() => setIsAssignReviewerModalOpen(false)}
        onAssign={handleAssignReviewer}
        applicationId={application.id}
      />

      {/* Reject Modal */}
      {isRejectModalOpen && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-sm"
            onClick={() => setIsRejectModalOpen(false)}
          />
          <Card className="relative z-50 w-full max-w-md mx-4 shadow-lg">
            <CardHeader>
              <CardTitle>Reject Application</CardTitle>
              <CardDescription>
                Please provide a reason for rejecting this application
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div>
                  <label className="text-sm font-medium mb-2 block">
                    Rejection Reason <span className="text-destructive">*</span>
                  </label>
                  <Textarea
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Enter the reason for rejection..."
                    className="min-h-[100px]"
                  />
                </div>
                <div className="flex justify-end gap-3">
                  <Button
                    variant="outline"
                    onClick={() => {
                      setIsRejectModalOpen(false);
                      setRejectReason('');
                    }}
                    disabled={isSubmitting}
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={handleReject}
                    variant="destructive"
                    disabled={isSubmitting || !rejectReason.trim()}
                  >
                    {isSubmitting ? 'Rejecting...' : 'Reject Application'}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>,
        document.body
      )}

      {/* Approve Confirmation Modal */}
      <ConfirmModal
        isOpen={isApproveModalOpen}
        onClose={() => setIsApproveModalOpen(false)}
        onConfirm={handleApproveConfirm}
        title="Approve Application"
        message="Are you sure you want to approve this application? This action will create a loan from this application."
        confirmText="Approve"
        cancelText="Cancel"
        variant="default"
        isLoading={isSubmitting}
      />

      {/* Cancel Confirmation Modal */}
      <ConfirmModal
        isOpen={isCancelModalOpen}
        onClose={() => setIsCancelModalOpen(false)}
        onConfirm={handleCancelConfirm}
        title="Cancel Application"
        message="Are you sure you want to cancel this application? This action cannot be undone."
        confirmText="Cancel Application"
        cancelText="Keep Application"
        variant="danger"
        isLoading={isSubmitting}
      />
    </div>
  );
}
