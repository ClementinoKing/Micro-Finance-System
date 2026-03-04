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
  Users,
  Download,
  FileUp,
  Loader2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { LoanApplicationWithRelations, LoanApplicationStatusHistory, GroupMember } from '@/lib/loanApplications';
import { 
  fetchLoanApplication, 
  fetchApplicationStatusHistory,
  fetchGroupMembers,
  submitApplication,
  resubmitRejectedApplication,
  reviewApplication, 
  approveApplication, 
  rejectApplication, 
  cancelApplication,
  type UpdateLoanApplicationData
} from '@/lib/loanApplications';
import { useAuth } from '@/contexts/AuthContext';
import { PageLoader } from '@/components/ui/PageLoader';
import { Loader } from '@/components/ui/Loader';
import { toast } from '@/lib/toast';
import { AssignReviewerModal } from '@/components/AssignReviewerModal';
import { ConfirmModal } from '@/components/ConfirmModal';
import { createPortal } from 'react-dom';
import { generateLoanApplicationFormPDF, generateFacilityOfferLetterPDF, generateLoanAgreementFormPDF, generateLoanAcknowledgementFormPDF, generatePledgeOfSuretyPDF, generateCollateralHandoverCollectionNotePDF } from '@/lib/loanApplicationPDF';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { DocumentUploadModal } from '@/components/DocumentUploadModal';
import {
  uploadApplicationDocument,
  fetchDocuments,
  fetchDocumentsByApplication,
  deleteDocument,
  getDocumentUrl,
  type Document,
} from '@/lib/documents';
import { fetchCollaterals, type Collateral } from '@/lib/collaterals';
import { Trash2, ExternalLink, Shield, CheckCircle2 } from 'lucide-react';
import { DocumentESignModal } from '@/components/DocumentESignModal';
import { useDocumentSignedDownload } from '@/hooks/useDocumentSignedDownload';
import { LoanApplicationFormModal } from '@/components/LoanApplicationFormModal';

type GeneratedDocumentSelection =
  | 'loan-application-form'
  | 'facility-offer-letter'
  | 'loan-agreement-form'
  | 'loan-acknowledgement-form'
  | 'pledge-of-surety'
  | 'collateral-handover-collection-note';

interface GeneratedDocumentConfig {
  documentType: Document['document_type'];
  filePrefixes: string[];
  label: string;
}

const GENERATED_DOCUMENT_CONFIG: Record<GeneratedDocumentSelection, GeneratedDocumentConfig> = {
  'loan-application-form': {
    documentType: 'loan_application_form',
    filePrefixes: ['LOAN-APPLICATION-FORM', 'GROUP-LOAN-APPLICATION-FORM'],
    label: 'Loan Application Form',
  },
  'facility-offer-letter': {
    documentType: 'facility_offer_letter',
    filePrefixes: ['FACILITY-OFFER-LETTER'],
    label: 'Facility Offer Letter',
  },
  'loan-agreement-form': {
    documentType: 'loan_agreement_form',
    filePrefixes: ['LOAN-AGREEMENT-FORM'],
    label: 'Loan Agreement Form',
  },
  'loan-acknowledgement-form': {
    documentType: 'loan_acknowledgement_form',
    filePrefixes: ['LOAN-ACKNOWLEDGEMENT-FORM'],
    label: 'Loan Acknowledgement Form',
  },
  'pledge-of-surety': {
    documentType: 'pledge_of_surety',
    filePrefixes: ['PLEDGE-OF-SURETY'],
    label: 'Pledge of Surety',
  },
  'collateral-handover-collection-note': {
    documentType: 'other',
    filePrefixes: ['COLLATERAL-HANDOVER-COLLECTION-NOTE'],
    label: 'Collateral Handover & Collection Note',
  },
};

const isGeneratedSignatureDocument = (document: Document): boolean => {
  const fileName = (document.file_name || '').toUpperCase();
  return Object.values(GENERATED_DOCUMENT_CONFIG).some((config) => {
    if (document.document_type !== config.documentType) {
      return false;
    }
    return config.filePrefixes.some((prefix) => fileName.startsWith(prefix));
  });
};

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
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingApplication, setEditingApplication] = useState<LoanApplicationWithRelations | null>(null);
  const [isPreparingEdit, setIsPreparingEdit] = useState(false);
  const [isRejectModalOpen, setIsRejectModalOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [selectedDocumentType, setSelectedDocumentType] = useState<GeneratedDocumentSelection>('loan-application-form');
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [documentPreviewUrls, setDocumentPreviewUrls] = useState<Record<string, string>>({});
  const [loadingDocuments, setLoadingDocuments] = useState(false);
  const [collaterals, setCollaterals] = useState<Collateral[]>([]);
  const {
    isModalOpen: isESignModalOpen,
    isSubmitting: isESignSubmitting,
    modalMode: eSignModalMode,
    activeDocumentName,
    existingSignature,
    defaultClientFullName,
    defaultClientIdNumber,
    startSignedDownload,
    closeModal: closeESignModal,
    confirmExistingSignature,
    submitSignature,
  } = useDocumentSignedDownload({
    capturedByUserId: userProfile?.id ?? null,
    capturedByDisplayName: userProfile?.name ?? null,
  });

  useEffect(() => {
    if (id) {
      loadApplication();
      loadDocuments();
    }
  }, [id]);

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
        // Load collaterals
        const { data: collateralsData } = await fetchCollaterals(data.id);
        setCollaterals(collateralsData || []);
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
    if (!canManageCreatedFlow(application)) {
      toast.error('Only the creator, super admin, admin, or head of credit can submit this application');
      return;
    }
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
    if (!canManageCreatedFlow(application)) {
      toast.error('Only the creator, super admin, admin, or head of credit can assign a reviewer');
      throw new Error('Only the creator, super admin, admin, or head of credit can assign a reviewer');
    }
    
    const { error } = await reviewApplication(application.id, reviewerId);
    if (error) {
      toast.error(`Failed to assign reviewer: ${error.message || 'Unknown error'}`);
      throw error;
    } else {
      await loadApplication();
      toast.success('Reviewer assigned successfully');
    }
  };

  const handleOpenEditModal = async () => {
    if (!application || isPreparingEdit) return;

    // Open immediately with local snapshot for responsive UX.
    setEditingApplication(application);
    setIsEditModalOpen(true);
    setIsPreparingEdit(true);

    // Refresh in background to ensure latest values hydrate the form.
    try {
      const { data, error } = await fetchLoanApplication(application.id);
      if (!error && data) {
        setApplication(data);
        setEditingApplication(data);
      }
    } catch {
      // Keep current snapshot if refresh fails.
    } finally {
      setIsPreparingEdit(false);
    }
  };

  const handleEditAndResubmit = async (data: UpdateLoanApplicationData) => {
    if (!application) return;
    setIsSubmitting(true);
    try {
      const { error } = await resubmitRejectedApplication(application.id, data);
      if (error) {
        toast.error(`Failed to resubmit application: ${error.message || 'Unknown error'}`);
        throw error;
      }

      toast.success('Application updated and resubmitted successfully');
      setIsEditModalOpen(false);
      await loadApplication();

      // Open assign reviewer flow immediately after resubmission.
      setIsAssignReviewerModalOpen(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  const [isApproveModalOpen, setIsApproveModalOpen] = useState(false);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);

  const handleApprove = () => {
    if (!application) {
      return;
    }
    if (application.reviewed !== true) {
      toast.error('Application must be reviewed before approval');
      return;
    }
    if (!canApprove) {
      toast.error('You do not have permission to approve this application');
      return;
    }
    setIsApproveModalOpen(true);
  };

  const handleReject = async () => {
    if (!application) return;
    if (!canReject) {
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
    if (application.reviewed !== true) {
      toast.error('Application must be reviewed before approval');
      setIsApproveModalOpen(false);
      return;
    }
    if (!canApprove) {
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

  const loadDocuments = async () => {
    if (!id) return;
    setLoadingDocuments(true);
    try {
      // Use fetchDocumentsByApplication to get all documents linked to this application
      const { data, error } = await fetchDocumentsByApplication(id);
      if (error) {
        console.error('Error loading documents:', error);
        // Fallback to entity-based fetch if application_id lookup fails
        const { data: fallbackData } = await fetchDocuments('application', id);
        setDocuments(fallbackData || []);
      } else {
        setDocuments(data || []);
      }
    } catch (error) {
      console.error('Error loading documents:', error);
    } finally {
      setLoadingDocuments(false);
    }
  };

  const handleUploadDocument = async (
    files: File[],
    documentType: Document['document_type'],
    description?: string,
    idType?: 'national_id' | 'passport' | 'drivers_license' | null,
    expiryDate?: string | null
  ) => {
    if (!application) return;
    if (!canManageCreatedFlow(application)) {
      toast.error('Only the creator, super admin, admin, or head of credit can upload documents');
      return;
    }
    setIsUploading(true);
    try {
      let uploadedCount = 0;
      for (const file of files) {
        const { error } = await uploadApplicationDocument(
          application.id,
          file,
          documentType,
          description,
          idType,
          expiryDate
        );
        if (error) {
          throw new Error(error.message || `Failed to upload: ${file.name}`);
        }
        uploadedCount += 1;
      }
      toast.success(
        uploadedCount > 1
          ? `${uploadedCount} documents uploaded successfully`
          : 'Document uploaded successfully'
      );
      await loadDocuments();
      setIsUploadModalOpen(false);
    } catch (error) {
      toast.error('Failed to upload document');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteDocument = async (documentId: string) => {
    try {
      const { error } = await deleteDocument(documentId);
      if (error) {
        toast.error(`Failed to delete document: ${error.message || 'Unknown error'}`);
      } else {
        toast.success('Document deleted successfully');
        await loadDocuments();
      }
    } catch (error) {
      toast.error('Failed to delete document');
    }
  };

  const handleDownloadDocument = async (document: Document) => {
    if (!application) return;

    if (!isGeneratedSignatureDocument(document)) {
      const sourceUrl = await getDocumentUrl(document.file_path);
      if (!sourceUrl) {
        toast.error('Failed to open document');
        return;
      }

      window.open(sourceUrl, '_blank', 'noopener,noreferrer');
      return;
    }

    const fullName = `${application.client?.first_name || ''} ${application.client?.last_name || ''}`.trim();
    await startSignedDownload(document, {
      clientFullName: fullName || null,
      clientIdNumber: application.client?.id_number ?? null,
    });
  };

  const handleGeneratePDF = async () => {
    if (!application) return;
    setIsGeneratingPDF(true);
    try {
      const config = GENERATED_DOCUMENT_CONFIG[selectedDocumentType];
      const applicationNumberPart = (application.application_number || '').toUpperCase();
      const existingGeneratedDocument = documents.find((document) => {
        const name = (document.file_name || '').toUpperCase();
        const hasPrefix = config.filePrefixes.some((prefix) => name.startsWith(prefix));
        const matchesApplicationNumber = applicationNumberPart ? name.includes(applicationNumberPart) : true;
        return (
          document.document_type === config.documentType &&
          document.mime_type === 'application/pdf' &&
          hasPrefix &&
          matchesApplicationNumber
        );
      });

      if (existingGeneratedDocument) {
        const fullName = `${application.client?.first_name || ''} ${application.client?.last_name || ''}`.trim();
        await startSignedDownload(existingGeneratedDocument, {
          clientFullName: fullName || null,
          clientIdNumber: application.client?.id_number ?? null,
        });
        return;
      }

      let generatedPdf: { blob: Blob; fileName: string };
      if (selectedDocumentType === 'facility-offer-letter') {
        generatedPdf = await generateFacilityOfferLetterPDF(application, groupMembers, { autoDownload: false });
      } else if (selectedDocumentType === 'loan-agreement-form') {
        generatedPdf = await generateLoanAgreementFormPDF(application, groupMembers, { autoDownload: false });
      } else if (selectedDocumentType === 'loan-acknowledgement-form') {
        generatedPdf = await generateLoanAcknowledgementFormPDF(application, groupMembers, { autoDownload: false });
      } else if (selectedDocumentType === 'pledge-of-surety') {
        generatedPdf = await generatePledgeOfSuretyPDF(application, groupMembers, { autoDownload: false });
      } else if (selectedDocumentType === 'collateral-handover-collection-note') {
        generatedPdf = await generateCollateralHandoverCollectionNotePDF(application, groupMembers, { autoDownload: false });
      } else {
        generatedPdf = await generateLoanApplicationFormPDF(application, groupMembers, { autoDownload: false });
      }

      const generatedFile = new File([generatedPdf.blob], generatedPdf.fileName, {
        type: 'application/pdf',
      });

      const { data, error } = await uploadApplicationDocument(
        application.id,
        generatedFile,
        config.documentType,
        `System generated: ${config.label}`
      );

      if (error || !data) {
        throw new Error(error?.message || 'Failed to save generated document for signature workflow');
      }

      setDocuments((current) => [data, ...current.filter((doc) => doc.id !== data.id)]);
      const fullName = `${application.client?.first_name || ''} ${application.client?.last_name || ''}`.trim();
      await startSignedDownload(data, {
        clientFullName: fullName || null,
        clientIdNumber: application.client?.id_number ?? null,
      });
    } catch (error) {
      console.error('Error generating PDF:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to generate PDF. Please try again.');
    } finally {
      setIsGeneratingPDF(false);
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
  const canPerformActionsOnApp = (_app: LoanApplicationWithRelations): boolean =>
    !!userProfile && ['super_admin', 'admin', 'credit_officer', 'head_of_credit'].includes(userProfile.role);
  const isCreatorForApp = (app: LoanApplicationWithRelations): boolean =>
    !!userProfile && userProfile.id === app.created_by_user_id;
  const isAdminOrHeadForApp = !!userProfile && (userProfile.role === 'super_admin' || userProfile.role === 'admin' || userProfile.role === 'head_of_credit');
  const canManageCreatedFlow = (app: LoanApplicationWithRelations): boolean => isCreatorForApp(app) || isAdminOrHeadForApp;

  const canAssignReviewerOnApp = (app: LoanApplicationWithRelations): boolean => {
    if (!userProfile) return false;
    const canAssignByRole =
      userProfile.role === 'super_admin' ||
      userProfile.role === 'admin' ||
      userProfile.role === 'credit_officer' ||
      userProfile.role === 'head_of_credit';
    return canAssignByRole && canManageCreatedFlow(app) && app.status === 'submitted';
  };

  const canApproveDecision = userProfile?.role === 'super_admin' || userProfile?.role === 'admin';
  const canRejectDecision = userProfile?.role === 'super_admin' || userProfile?.role === 'admin';

  const canEdit = canPerformActionsOnApp(application) && (application.status === 'draft' || (application.status === 'rejected' && isCreatorForApp(application)));
  const canSubmit = canPerformActionsOnApp(application) && canManageCreatedFlow(application) && application.status === 'draft';
  const canUploadApplicationDocuments = canManageCreatedFlow(application);
  const canApprove = !!canApproveDecision && application.status === 'under_review' && application.reviewed === true;
  const canReject = !!canRejectDecision && application.status === 'under_review';
  const canCancel = canPerformActionsOnApp(application) && application.status !== 'approved' && application.status !== 'cancelled' && application.status !== 'rejected';
  const canAssignReviewer = canAssignReviewerOnApp(application);

  const getStatusBadgeClass = (status: string, reviewed?: boolean | null) => {
    const classes: Record<string, string> = {
      draft: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200',
      submitted: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',
      under_review: reviewed
        ? 'bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200'
        : 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200',
      approved: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
      rejected: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
      cancelled: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200',
    };
    return classes[status] || 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
  };

  const getStatusLabel = (status: string, reviewed?: boolean | null) => {
    const labels: Record<string, string> = {
      draft: 'Draft',
      submitted: 'Submitted',
      under_review: reviewed ? 'Needs Approval' : 'Under Review',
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
      psm: 'PSM Document',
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
    return labels[type] || type.replace(/_/g, ' ');
  };

  const getIdTypeLabel = (idType: Document['id_type']) => {
    if (!idType) return null;
    const labels: Record<NonNullable<Document['id_type']>, string> = {
      national_id: 'National ID',
      passport: 'Passport',
      drivers_license: "Driver's License",
    };
    return labels[idType] || idType;
  };

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const pageContainerClass = 'relative mx-auto max-w-6xl space-y-8 px-4 pb-10 pt-1 sm:px-6 lg:px-8';
  const panelCardClass = 'border border-border/60 shadow-sm';

  return (
    <div className={pageContainerClass}>
      {/* Loading Overlay */}
      {(isSubmitting || isGeneratingPDF) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm">
          <div className="bg-background rounded-lg p-6 shadow-lg border flex flex-col items-center">
            <div className="w-16 h-16">
              <Loader />
            </div>
            <p className="text-sm text-muted-foreground mt-4 text-center">
              {isGeneratingPDF ? 'Generating PDF...' : 'Processing...'}
            </p>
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
                onClick={() => navigate('/applications')}
                className="mt-0.5 h-9 w-9 shrink-0"
              >
                <ArrowLeft className="h-4 w-4" />
              </Button>
              <div className="flex-1">
                <div className="flex items-center gap-3 flex-wrap">
                  <h1 className="text-2xl md:text-3xl font-semibold tracking-tight">
                    Application Details
                  </h1>
                  <span className={cn(
                    'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium',
                    getStatusBadgeClass(application.status, application.reviewed)
                  )}>
                    {getStatusIcon(application.status)}
                    {getStatusLabel(application.status, application.reviewed)}
                  </span>
                </div>
                <p className="mt-1.5 text-sm text-muted-foreground">{application.application_number}</p>
              </div>
            </div>

            <div className="flex w-full flex-wrap items-center justify-end gap-2 lg:w-auto lg:ml-auto">
              <div className="flex items-center gap-2">
                <Select
                  value={selectedDocumentType}
                  onValueChange={(value: 'loan-application-form' | 'facility-offer-letter' | 'loan-agreement-form' | 'loan-acknowledgement-form' | 'pledge-of-surety' | 'collateral-handover-collection-note') => setSelectedDocumentType(value)}
                  disabled={isGeneratingPDF || isSubmitting}
                >
                  <SelectTrigger className="w-[280px]">
                    <SelectValue placeholder="Select document type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="loan-application-form">1. Loan Application Form</SelectItem>
                    <SelectItem value="facility-offer-letter">2. Facility Offer Letter</SelectItem>
                    <SelectItem value="loan-agreement-form">3. Loan Agreement Form</SelectItem>
                    <SelectItem value="loan-acknowledgement-form">4. Loan Acknowledgement Form</SelectItem>
                    <SelectItem value="pledge-of-surety">5. Pledge of Surety</SelectItem>
                    <SelectItem value="collateral-handover-collection-note">6. Collateral Handover & Collection Note</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  onClick={handleGeneratePDF}
                  disabled={isGeneratingPDF || isSubmitting}
                  variant="outline"
                  size="icon"
                  className="border-blue-600 text-blue-600 hover:bg-blue-50"
                  title={isGeneratingPDF ? 'Generating PDF...' : 'Generate PDF'}
                  aria-label={isGeneratingPDF ? 'Generating PDF...' : 'Generate PDF'}
                >
                  <Download className="h-4 w-4" />
                </Button>
                <Button
                  onClick={() => setIsUploadModalOpen(true)}
                  disabled={isSubmitting || !canUploadApplicationDocuments}
                  variant="outline"
                  size="icon"
                  className="border-green-600 text-green-600 hover:bg-green-50"
                  title="Upload Document"
                  aria-label="Upload Document"
                >
                  <FileUp className="h-4 w-4" />
                </Button>
              </div>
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
                  variant={application.status === 'rejected' ? 'default' : 'outline'}
                  onClick={() => {
                    if (application.status === 'rejected') {
                      handleOpenEditModal();
                    } else {
                      navigate(`/applications?edit=${application.id}`);
                    }
                  }}
                  disabled={isPreparingEdit}
                >
                  {isPreparingEdit ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Edit className="h-4 w-4 mr-2" />
                  )}
                  {application.status === 'rejected' ? 'Edit & Resubmit' : 'Edit'}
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
        </CardContent>
      </Card>

      {/* Main Content Grid */}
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
                  <div className="text-xs text-muted-foreground">
                    {application.amount > 0
                      ? `${((application.processing_fee / application.amount) * 100).toFixed(2)}% × MWK ${formatCurrency(application.amount)} = MWK ${formatCurrency(application.processing_fee)}`
                      : `MWK ${formatCurrency(application.processing_fee)}`}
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
                <div className="space-y-1">
                  <div className="text-sm font-medium text-muted-foreground">Arrangement Fee</div>
                  <div className="text-base font-semibold">
                    MWK {formatCurrency(application.amount * 0.05)} (5% of loan amount)
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Collateral Information Card */}
          {collaterals.length > 0 && (
            <Card className={panelCardClass}>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Shield className="h-5 w-5 text-muted-foreground" />
                  <CardTitle>Collateral Information</CardTitle>
                </div>
                <CardDescription>
                  {collaterals.length} collateral item(s) • Total Assessed Value: MWK {formatCurrency(collaterals.reduce((sum, c) => sum + c.assessed_value, 0))}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {collaterals.map((collateral) => (
                    <div key={collateral.id} className="p-4 border rounded-lg">
                      <div className="flex items-start justify-between mb-3">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-2">
                            <span className="font-semibold capitalize">
                              {collateral.collateral_type}
                            </span>
                            {collateral.endorsed && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-800 dark:bg-green-900 dark:text-green-200">
                                <CheckCircle2 className="h-3 w-3" />
                                Endorsed
                              </span>
                            )}
                            {!collateral.endorsed && (
                              <span className="inline-flex items-center rounded-full bg-yellow-100 px-2 py-0.5 text-xs font-medium text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200">
                                Pending Endorsement
                              </span>
                            )}
                          </div>
                          {collateral.description && (
                            <p className="text-sm text-muted-foreground mb-2">{collateral.description}</p>
                          )}
                        </div>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                        <div>
                          <span className="text-muted-foreground">Assessed Value: </span>
                          <span className="font-semibold">MWK {formatCurrency(collateral.assessed_value)}</span>
                        </div>
                        {collateral.location && (
                          <div>
                            <span className="text-muted-foreground">Location: </span>
                            <span>{collateral.location}</span>
                          </div>
                        )}
                        {collateral.registration_number && (
                          <div>
                            <span className="text-muted-foreground">Registration Number: </span>
                            <span>{collateral.registration_number}</span>
                          </div>
                        )}
                        {collateral.endorsement_date && (
                          <div>
                            <span className="text-muted-foreground">Endorsement Date: </span>
                            <span>{new Date(collateral.endorsement_date).toLocaleDateString()}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                  {collaterals.some(c => !c.endorsed) && (
                    <div className="p-3 bg-yellow-50 dark:bg-yellow-950/20 border border-yellow-200 dark:border-yellow-900 rounded-md">
                      <div className="flex items-start gap-2">
                        <AlertCircle className="h-4 w-4 text-yellow-600 mt-0.5" />
                        <div className="text-sm text-yellow-800 dark:text-yellow-200">
                          <strong>Note:</strong> All collaterals must be endorsed before the loan can be disbursed.
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Additional Information Card */}
          {(application.employee_number ||
            application.national_id ||
            application.employer_id ||
            application.disbursement_destination ||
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
                              getStatusBadgeClass(history.status, history.status === 'under_review' ? application.reviewed : undefined)
                            )}>
                              {getStatusLabel(history.status, history.status === 'under_review' ? application.reviewed : undefined)}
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

      {/* Documents Section */}
      <Card className={panelCardClass}>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Documents</CardTitle>
              <CardDescription>
                Uploaded documents and generated forms for this application
              </CardDescription>
            </div>
            {canUploadApplicationDocuments && (
              <Button
                onClick={() => setIsUploadModalOpen(true)}
                variant="outline"
                size="sm"
                className="border-green-600 text-green-600 hover:bg-green-50"
              >
                <FileText className="h-4 w-4 mr-2" />
                Upload Document
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {loadingDocuments ? (
            <div className="flex items-center justify-center py-8">
              <Loader />
            </div>
          ) : documents.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <FileText className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>No documents uploaded yet</p>
              <p className="text-sm mt-1">
                {canUploadApplicationDocuments
                  ? 'Click "Upload Document" to add documents'
                  : 'Only the creator, super admin, admin, or head of credit can upload documents'}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {documents.map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-center justify-between p-3 border rounded-lg hover:bg-muted/50 transition-colors"
                >
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    {(doc.mime_type?.startsWith('image/') || doc.mime_type === 'application/pdf') ? (
                      <div className="h-16 w-24 overflow-hidden rounded border bg-muted/40 flex-shrink-0">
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
                    ) : (
                      <FileText className="h-5 w-5 text-blue-600 flex-shrink-0" />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{doc.name}</p>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
                        <span className="font-medium text-foreground/80">
                          Type: {getDocumentTypeLabel(doc.document_type)}
                        </span>
                        {doc.id_type && (
                          <>
                            <span>•</span>
                            <span>ID Type: {getIdTypeLabel(doc.id_type)}</span>
                          </>
                        )}
                        {doc.expiry_date && (
                          <>
                            <span>•</span>
                            <span>Expiry: {new Date(doc.expiry_date).toLocaleDateString()}</span>
                          </>
                        )}
                        <span>•</span>
                        <span>{formatFileSize(doc.file_size)}</span>
                        <span>•</span>
                        <span>Uploaded: {new Date(doc.created_at).toLocaleDateString()}</span>
                        {doc.description && (
                          <>
                            <span>•</span>
                            <span className="truncate max-w-[280px]">Note: {doc.description}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDownloadDocument(doc)}
                      className="h-8 w-8 p-0"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </Button>
                    {canPerformActionsOnApp(application) && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDeleteDocument(doc.id)}
                        className="h-8 w-8 p-0 text-destructive hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modals */}
      <DocumentUploadModal
        isOpen={isUploadModalOpen}
        onClose={() => setIsUploadModalOpen(false)}
        entityType="application"
        entityId={application.id}
        applicationId={application.id}
        onUpload={handleUploadDocument}
        onSecureUploadComplete={loadDocuments}
        isLoading={isUploading}
      />

      <AssignReviewerModal
        isOpen={isAssignReviewerModalOpen}
        onClose={() => setIsAssignReviewerModalOpen(false)}
        onAssign={handleAssignReviewer}
        applicationId={application.id}
      />

      <LoanApplicationFormModal
        key={editingApplication?.id ? `${editingApplication.id}:${editingApplication.updated_at || ''}` : 'edit-modal'}
        isOpen={isEditModalOpen}
        onClose={() => {
          setIsEditModalOpen(false);
          setEditingApplication(null);
          setIsPreparingEdit(false);
        }}
        onSubmit={async (formData) => {
          await handleEditAndResubmit(formData as UpdateLoanApplicationData);
        }}
        application={editingApplication || application}
        isLoading={isSubmitting}
      />

      {/* Reject Modal */}
      {isRejectModalOpen && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-50 flex items-start justify-center p-2 sm:items-center sm:p-4">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-sm"
            onClick={() => setIsRejectModalOpen(false)}
          />
          <Card className="relative z-50 w-[calc(100vw-1rem)] max-w-md max-h-[95dvh] overflow-y-auto shadow-lg sm:max-h-[90vh]">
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
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Button
                    variant="outline"
                    onClick={() => {
                      setIsRejectModalOpen(false);
                      setRejectReason('');
                    }}
                    disabled={isSubmitting}
                    className="w-full sm:w-auto"
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={handleReject}
                    variant="destructive"
                    disabled={isSubmitting || !rejectReason.trim()}
                    className="w-full sm:w-auto"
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

      <DocumentESignModal
        isOpen={isESignModalOpen}
        mode={eSignModalMode}
        documentName={activeDocumentName}
        existingSignature={existingSignature}
        defaultClientFullName={defaultClientFullName}
        defaultClientIdNumber={defaultClientIdNumber}
        isSubmitting={isESignSubmitting}
        onClose={closeESignModal}
        onConfirmExisting={confirmExistingSignature}
        onSubmitSignature={submitSignature}
      />
    </div>
  );
}
