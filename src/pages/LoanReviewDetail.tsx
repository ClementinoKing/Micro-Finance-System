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
import { 
  ArrowLeft, 
  User,
  FileText,
  DollarSign,
  Calendar,
  Clock,
  FileCheck,
  Users,
  CheckCircle,
  ExternalLink
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { LoanApplicationWithRelations, LoanApplicationStatusHistory, GroupMember } from '@/lib/loanApplications';
import { 
  fetchLoanApplication, 
  fetchApplicationStatusHistory,
  fetchGroupMembers,
  markAsReviewed
} from '@/lib/loanApplications';
import { PageLoader } from '@/components/ui/PageLoader';
import { Loader } from '@/components/ui/Loader';
import { toast } from '@/lib/toast';
import { ConfirmModal } from '@/components/ConfirmModal';
import { useAuth } from '@/contexts/AuthContext';
import { fetchDocumentsByApplication, getDocumentUrl, type Document } from '@/lib/documents';

export default function LoanReviewDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { userProfile } = useAuth();
  const [application, setApplication] = useState<LoanApplicationWithRelations | null>(null);
  const [statusHistory, setStatusHistory] = useState<LoanApplicationStatusHistory[]>([]);
  const [groupMembers, setGroupMembers] = useState<GroupMember[]>([]);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [documentPreviewUrls, setDocumentPreviewUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [loadingDocuments, setLoadingDocuments] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isReviewModalOpen, setIsReviewModalOpen] = useState(false);

  useEffect(() => {
    if (userProfile && userProfile.role !== 'head_of_credit') {
      navigate('/dashboard');
      return;
    }
    if (id) {
      loadApplication();
    }
  }, [id, userProfile, navigate]);

  useEffect(() => {
    let isCancelled = false;

    const loadPreviewUrls = async () => {
      const previewCandidates = documents.filter((doc) =>
        doc.mime_type?.startsWith('image/') || doc.mime_type === 'application/pdf'
      );

      if (previewCandidates.length === 0) {
        if (!isCancelled) setDocumentPreviewUrls({});
        return;
      }

      const entries = await Promise.all(
        previewCandidates.map(async (doc) => {
          const url = await getDocumentUrl(doc.file_path);
          return [doc.id, url] as const;
        })
      );

      if (isCancelled) return;

      const nextMap: Record<string, string> = {};
      entries.forEach(([docId, url]) => {
        if (url) nextMap[docId] = url;
      });
      setDocumentPreviewUrls(nextMap);
    };

    loadPreviewUrls();

    return () => {
      isCancelled = true;
    };
  }, [documents]);

  const loadApplication = async () => {
    if (!id) return;
    setLoading(true);
    try {
      const { data, error } = await fetchLoanApplication(id);
      if (error) {
        toast.error(`Failed to load application: ${error.message || 'Unknown error'}`);
        navigate('/my-reviews');
        return;
      }
      if (data) {
        setApplication(data);
        loadStatusHistory(data.id);
        loadDocuments(data.id);
        // Load group members if this is a group loan
        if (data.product?.requires_group) {
          const { data: members } = await fetchGroupMembers(data.id);
          setGroupMembers(members || []);
        }
      }
    } catch (error) {
      toast.error('Failed to load application');
      navigate('/my-reviews');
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

  const loadDocuments = async (applicationId: string) => {
    setLoadingDocuments(true);
    try {
      const { data, error } = await fetchDocumentsByApplication(applicationId);
      if (error) {
        toast.error(`Failed to load documents: ${error.message || 'Unknown error'}`);
        setDocuments([]);
        return;
      }
      setDocuments(data || []);
    } catch (error) {
      toast.error('Failed to load documents');
      setDocuments([]);
    } finally {
      setLoadingDocuments(false);
    }
  };

  const handleOpenDocument = async (document: Document) => {
    const url = await getDocumentUrl(document.file_path);
    if (!url) {
      toast.error('Failed to open document');
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleMarkAsReviewed = async () => {
    if (!application) return;
    setIsSubmitting(true);
    try {
      const { error } = await markAsReviewed(application.id);
      if (error) {
        toast.error(`Failed to mark as reviewed: ${error.message || 'Unknown error'}`);
      } else {
        toast.success('Application marked as reviewed successfully');
        setIsReviewModalOpen(false);
        await loadApplication();
        // Navigate back to my-reviews after a short delay
        setTimeout(() => {
          navigate('/my-reviews');
        }, 1500);
      }
    } catch (error) {
      toast.error('Failed to mark as reviewed');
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
            <Button onClick={() => navigate('/my-reviews')} className="mt-4">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back to My Reviews
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const isReviewed = application.reviewed === true;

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

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'approved':
        return <CheckCircle className="h-5 w-5" />;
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
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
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

  const getDocumentTypeLabel = (type: Document['document_type']) => {
    const labels: Record<Document['document_type'], string> = {
      id: 'ID Document',
      payslip: 'Payslip',
      verification: 'Verification',
      psm: 'PSM',
      business_certificate: 'Business Certificate',
      bank_statement: 'Bank Statement',
      lpo: 'LPO',
      mou: 'MOU',
      collateral: 'Collateral',
      loan_application_form: 'Loan Application Form',
      facility_offer_letter: 'Facility Offer Letter',
      loan_agreement_form: 'Loan Agreement Form',
      loan_acknowledgement_form: 'Loan Acknowledgement Form',
      pledge_of_surety: 'Pledge of Surety',
      other: 'Other',
    };
    return labels[type] || type;
  };

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const pageContainerClass = 'relative mx-auto max-w-6xl space-y-8 px-4 pb-10 pt-1 sm:px-6 lg:px-8';
  const panelCardClass = 'border border-border/60 shadow-sm';

  return (
    <div className={pageContainerClass}>
      {/* Loading Overlay */}
      {isSubmitting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm">
          <div className="bg-background rounded-lg p-6 shadow-lg border flex flex-col items-center">
            <div className="w-16 h-16">
              <Loader />
            </div>
            <p className="text-sm text-muted-foreground mt-4 text-center">Marking as reviewed...</p>
          </div>
        </div>
      )}

      {/* Header Section */}
      <Card className={panelCardClass}>
        <CardContent className="p-4 sm:p-6">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex items-start gap-4">
              <Button
                variant="outline"
                size="icon"
                onClick={() => navigate('/my-reviews')}
                className="mt-0.5 h-9 w-9 shrink-0"
              >
                <ArrowLeft className="h-4 w-4" />
              </Button>
              <div className="flex-1">
                <div className="flex items-center gap-3 flex-wrap">
                  <h1 className="text-2xl md:text-3xl font-semibold tracking-tight">
                    Review Application
                  </h1>
                  <span className={cn(
                    'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium',
                    getStatusBadgeClass(application.status)
                  )}>
                    {getStatusIcon(application.status)}
                    {getStatusLabel(application.status)}
                  </span>
                  {isReviewed && (
                    <span className={cn(
                      'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium',
                      'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200'
                    )}>
                      <CheckCircle className="h-4 w-4" />
                      Reviewed
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-sm text-muted-foreground">{application.application_number}</p>
              </div>
            </div>
            <div className="flex w-full flex-wrap items-center justify-end gap-2 lg:w-auto lg:ml-auto">
              <Button
                onClick={() => setIsReviewModalOpen(true)}
                disabled={isSubmitting || isReviewed}
                className="bg-blue-600 hover:bg-blue-700"
              >
                <CheckCircle className="h-4 w-4 mr-2" />
                {isReviewed ? 'Already Reviewed' : 'Mark as Reviewed'}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column - Main Details */}
        <div className="lg:col-span-2 space-y-6">
          {/* Group Members Card - Show if group loan */}
          {groupMembers.length > 0 && (
            <Card className={panelCardClass}>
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
                <div className="overflow-x-auto touch-pan-x [-webkit-overflow-scrolling:touch]">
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
            <Card className={panelCardClass}>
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
          <Card className={panelCardClass}>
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
            <Card className={panelCardClass}>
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

          <Card className={panelCardClass}>
            <CardHeader>
              <div className="flex items-center gap-2">
                <FileText className="h-5 w-5 text-muted-foreground" />
                <CardTitle>Uploaded Documents</CardTitle>
              </div>
              <CardDescription>All files attached to this application</CardDescription>
            </CardHeader>
            <CardContent>
              {loadingDocuments ? (
                <div className="flex items-center justify-center py-8">
                  <Loader />
                </div>
              ) : documents.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <FileText className="h-10 w-10 mx-auto mb-2 opacity-50" />
                  <p className="text-sm">No documents uploaded yet</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {documents.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between gap-3 rounded-lg border p-3 hover:bg-muted/50"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        {(doc.mime_type?.startsWith('image/') || doc.mime_type === 'application/pdf') && (
                          <div className="h-16 w-24 overflow-hidden rounded border bg-muted/40">
                            {doc.mime_type?.startsWith('image/') && documentPreviewUrls[doc.id] ? (
                              <img
                                src={documentPreviewUrls[doc.id]}
                                alt={doc.name}
                                className="h-full w-full object-cover"
                                loading="lazy"
                              />
                            ) : doc.mime_type === 'application/pdf' && documentPreviewUrls[doc.id] ? (
                              <iframe
                                title={`Preview ${doc.name}`}
                                src={`${documentPreviewUrls[doc.id]}#page=1&toolbar=0&navpanes=0&scrollbar=0&view=FitH`}
                                className="h-full w-full border-0"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-xs text-muted-foreground">
                                Preview
                              </div>
                            )}
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{doc.name}</p>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            <span className="font-medium text-foreground/80">
                              Type: {getDocumentTypeLabel(doc.document_type)}
                            </span>
                            <span>•</span>
                            <span>{formatFileSize(doc.file_size)}</span>
                            <span>•</span>
                            <span>Uploaded: {new Date(doc.created_at).toLocaleDateString()}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex-shrink-0">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleOpenDocument(doc)}
                          className="h-8 w-8 p-0"
                          title="Open document"
                        >
                          <ExternalLink className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Column - Timeline & Metadata */}
        <div className="space-y-6">
          {/* Status History Card */}
          <Card className={panelCardClass}>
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
          <Card className={panelCardClass}>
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
                  <div className="text-sm font-medium text-muted-foreground">Assigned for Review</div>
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

      {/* Review Confirmation Modal */}
      <ConfirmModal
        isOpen={isReviewModalOpen}
        onClose={() => setIsReviewModalOpen(false)}
        onConfirm={handleMarkAsReviewed}
        title="Mark as Reviewed"
        message="Are you sure you have completed your review of this application? This will mark it as reviewed."
        confirmText="Mark as Reviewed"
        cancelText="Cancel"
        variant="default"
        isLoading={isSubmitting}
      />
    </div>
  );
}
