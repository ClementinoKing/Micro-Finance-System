import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  ArrowLeft,
  User,
  Mail,
  Phone,
  MapPin,
  Calendar,
  Building2,
  Briefcase,
  CreditCard,
  FileText,
  Edit,
  CheckCircle,
  XCircle,
  Clock,
  DollarSign,
  TrendingDown,
  Users,
  Shield,
  Banknote,
  ExternalLink,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Client } from '@/lib/clients';
import { fetchClient, updateClient, type UpdateClientData } from '@/lib/clients';
import {
  uploadClientIdDocument,
  fetchDocuments,
  type Document as ClientDocument,
} from '@/lib/documents';
import { supabase } from '@/lib/supabase';
import type { LoanWithRelations } from '@/lib/loans';
import type { LoanApplicationWithRelations } from '@/lib/loanApplications';
import { useAuth } from '@/contexts/AuthContext';
import { PageLoader } from '@/components/ui/PageLoader';
import { toast } from '@/lib/toast';
import { TablePagination } from '@/components/ui/TablePagination';
import { ClientFormModal } from '@/components/ClientFormModal';
import { DocumentESignModal } from '@/components/DocumentESignModal';
import { useDocumentSignedDownload } from '@/hooks/useDocumentSignedDownload';

export default function ClientDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { userProfile } = useAuth();
  const [client, setClient] = useState<Client | null>(null);
  const [loans, setLoans] = useState<LoanWithRelations[]>([]);
  const [applications, setApplications] = useState<LoanApplicationWithRelations[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingLoans, setLoadingLoans] = useState(false);
  const [loadingApplications, setLoadingApplications] = useState(false);
  const [documents, setDocuments] = useState<ClientDocument[]>([]);
  const [loadingDocuments, setLoadingDocuments] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isSubmittingEdit, setIsSubmittingEdit] = useState(false);
  const [loanCurrentPage, setLoanCurrentPage] = useState(1);
  const [applicationCurrentPage, setApplicationCurrentPage] = useState(1);
  const loanItemsPerPage = 8;
  const applicationItemsPerPage = 8;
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
      loadClient();
      loadLoans();
      loadApplications();
      loadDocuments();
    }
  }, [id]);

  useEffect(() => {
    setLoanCurrentPage(1);
  }, [loans.length]);

  useEffect(() => {
    setApplicationCurrentPage(1);
  }, [applications.length]);

  const loadClient = async () => {
    if (!id) return;
    setLoading(true);
    try {
      const { data, error } = await fetchClient(id);
      if (error) {
        toast.error(`Failed to load client: ${error.message || 'Unknown error'}`);
        navigate('/clients');
        return;
      }
      if (data) {
        setClient(data);
      }
    } catch (error) {
      toast.error('Failed to load client');
      navigate('/clients');
    } finally {
      setLoading(false);
    }
  };

  const loadLoans = async () => {
    if (!id) return;
    setLoadingLoans(true);
    try {
      const { data, error } = await supabase
        .from('loans')
        .select(`
          *,
          client:clients(*),
          product:loan_products(*),
          application:loan_applications(*)
        `)
        .eq('client_id', id)
        .is('deleted_at', null)
        .order('created_at', { ascending: false });

      if (error) {
        console.error('Failed to load loans:', error);
      } else {
        const typedData = (data || []).map((item: any) => ({
          ...item,
          client: item.client,
          product: item.product,
          application: item.application,
        })) as LoanWithRelations[];
        setLoans(typedData);
      }
    } catch (error) {
      console.error('Failed to load loans:', error);
    } finally {
      setLoadingLoans(false);
    }
  };

  const loadApplications = async () => {
    if (!id) return;
    setLoadingApplications(true);
    try {
      const { data, error } = await supabase
        .from('loan_applications')
        .select(`
          *,
          client:clients(*),
          product:loan_products(*)
        `)
        .eq('client_id', id)
        .is('deleted_at', null)
        .order('created_at', { ascending: false });

      if (error) {
        console.error('Failed to load applications:', error);
      } else {
        const typedData = (data || []).map((item: any) => ({
          ...item,
          client: item.client,
          product: item.product,
        })) as LoanApplicationWithRelations[];
        setApplications(typedData);
      }
    } catch (error) {
      console.error('Failed to load applications:', error);
    } finally {
      setLoadingApplications(false);
    }
  };

  const loadDocuments = async () => {
    if (!id) return;
    setLoadingDocuments(true);
    try {
      const { data, error } = await fetchDocuments('client', id);
      if (error) {
        console.error('Failed to load documents:', error);
        setDocuments([]);
        return;
      }
      setDocuments(data || []);
    } catch (error) {
      console.error('Failed to load documents:', error);
      setDocuments([]);
    } finally {
      setLoadingDocuments(false);
    }
  };

  // Check if user can edit this client
  const canEdit = userProfile?.role === 'super_admin' ||
    userProfile?.role === 'admin' || 
    (userProfile?.role === 'credit_officer' && client?.created_by_user_id === userProfile.id);

  if (loading) {
    return <PageLoader />;
  }

  if (!client) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Card>
          <CardContent className="pt-6">
            <p className="text-destructive">Client not found</p>
            <Button onClick={() => navigate('/clients')} className="mt-4">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back to Clients
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const getStatusBadgeClass = (status: string) => {
    const classes: Record<string, string> = {
      active: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
      inactive: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200',
      blacklisted: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
    };
    return classes[status] || 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
  };

  const getStatusLabel = (status: string) => {
    const labels: Record<string, string> = {
      active: 'Active',
      inactive: 'Inactive',
      blacklisted: 'Blacklisted',
    };
    return labels[status] || status;
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'active':
        return <CheckCircle className="h-5 w-5" />;
      case 'blacklisted':
        return <XCircle className="h-5 w-5" />;
      default:
        return <Clock className="h-5 w-5" />;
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
    });
  };

  const openDocument = async (document: ClientDocument) => {
    const fullName = `${client.first_name || ''} ${client.last_name || ''}`.trim();
    await startSignedDownload(document, {
      clientFullName: fullName || null,
      clientIdNumber: client.id_number ?? null,
    });
  };

  // Calculate statistics
  const totalLoans = loans.length;
  const activeLoans = loans.filter(l => l.status === 'active').length;
  const totalLoanAmount = loans.reduce((sum, l) => sum + l.principal_amount, 0);
  const totalOutstanding = loans.reduce((sum, l) => sum + l.total_outstanding, 0);
  const totalApplications = applications.length;
  const pendingApplications = applications.filter(a => 
    ['draft', 'submitted', 'under_review'].includes(a.status)
  ).length;
  const hasLocation = client.latitude != null && client.longitude != null;
  const clientInitials = `${client.first_name?.[0] || ''}${client.last_name?.[0] || ''}`.toUpperCase();
  const loanTotalPages = Math.ceil(loans.length / loanItemsPerPage);
  const applicationTotalPages = Math.ceil(applications.length / applicationItemsPerPage);
  const paginatedLoans = loans.slice(
    (loanCurrentPage - 1) * loanItemsPerPage,
    loanCurrentPage * loanItemsPerPage
  );
  const paginatedApplications = applications.slice(
    (applicationCurrentPage - 1) * applicationItemsPerPage,
    applicationCurrentPage * applicationItemsPerPage
  );

  const handleEditSubmit = async (
    data: UpdateClientData,
    options?: { idAttachmentFile?: File | null }
  ) => {
    if (!client) return;
    setIsSubmittingEdit(true);
    try {
      const { error } = await updateClient(client.id, data);
      if (error) {
        throw new Error(error.message || 'Failed to update client');
      }
      if (options?.idAttachmentFile) {
        const { error: uploadError } = await uploadClientIdDocument(
          client.id,
          options.idAttachmentFile,
          data.id_type || client.id_type || null
        );
        if (uploadError) {
          throw new Error(uploadError.message || 'Failed to upload ID attachment');
        }
      }
      await loadClient();
      await loadDocuments();
      toast.success('Client updated successfully');
    } catch (err: any) {
      toast.error(err.message || 'Failed to update client');
      throw err;
    } finally {
      setIsSubmittingEdit(false);
    }
  };

  const pageContainerClass = 'relative mx-auto max-w-7xl space-y-8 px-4 pb-10 pt-1 sm:px-6 lg:px-8';
  const panelCardClass = 'border border-border/60 shadow-sm bg-gradient-to-b from-background to-muted/10';
  const metricCardClass = 'relative overflow-hidden border border-border/60 shadow-sm bg-gradient-to-br from-background via-background to-muted/20';

  return (
    <div className={pageContainerClass}>
      <Card className={cn(panelCardClass, 'overflow-hidden')}>
        <CardContent className="relative p-4 sm:p-6">
          <div className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-primary/10 blur-2xl" />
          <div className="pointer-events-none absolute -left-16 -bottom-14 h-44 w-44 rounded-full bg-blue-500/10 blur-2xl" />
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex items-start gap-4">
              <Button
                variant="outline"
                size="icon"
                onClick={() => navigate('/clients')}
                className="mt-0.5 h-9 w-9 shrink-0"
              >
                <ArrowLeft className="h-4 w-4" />
              </Button>
              <div className="flex items-start gap-4">
                <div className="hidden sm:flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-background/80 text-lg font-semibold tracking-wide text-primary">
                  {clientInitials}
                </div>
                <div className="flex-1">
                <div className="flex items-center gap-3 flex-wrap">
                  <h1 className="text-2xl md:text-3xl font-semibold tracking-tight leading-tight">
                    {client.title && `${client.title} `}
                    {client.first_name} {client.last_name}
                  </h1>
                  <span className={cn(
                    'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium',
                    getStatusBadgeClass(client.status)
                  )}>
                    {getStatusIcon(client.status)}
                    {getStatusLabel(client.status)}
                  </span>
                </div>
                <p className="mt-1.5 text-sm text-muted-foreground">
                  Client ID: <span className="font-medium text-foreground">{client.id}</span>
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-border/70 bg-background/80 px-2.5 py-1 text-xs text-muted-foreground">
                    {client.email}
                  </span>
                  <span className="rounded-full border border-border/70 bg-background/80 px-2.5 py-1 text-xs text-muted-foreground">
                    {client.main_phone}
                  </span>
                  {client.latitude != null && client.longitude != null && (
                    <span className="rounded-full border border-border/70 bg-background/80 px-2.5 py-1 text-xs font-mono text-muted-foreground">
                      {client.latitude.toFixed(4)}, {client.longitude.toFixed(4)}
                    </span>
                  )}
                </div>
                </div>
              </div>
            </div>
            <div className="flex w-full flex-wrap items-center justify-end gap-2 lg:w-auto lg:ml-auto">
              {canEdit && (
                <Button className="shadow-sm" onClick={() => setIsEditModalOpen(true)}>
                  <Edit className="h-4 w-4 mr-2" />
                  Edit Client
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Key Metrics Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className={cn(metricCardClass, 'border-l-4 border-l-blue-500')}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Loans</CardTitle>
            <div className="rounded-lg bg-blue-500/10 p-2">
              <CreditCard className="h-4 w-4 text-blue-600" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {totalLoans}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {activeLoans} active
            </p>
          </CardContent>
        </Card>

        <Card className={cn(metricCardClass, 'border-l-4 border-l-emerald-500')}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Loan Amount</CardTitle>
            <div className="rounded-lg bg-emerald-500/10 p-2">
              <DollarSign className="h-4 w-4 text-emerald-600" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              MWK {formatCurrency(totalLoanAmount)}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              All time loans
            </p>
          </CardContent>
        </Card>

        <Card className={cn(metricCardClass, totalOutstanding > 0 ? 'border-l-4 border-l-orange-500' : 'border-l-4 border-l-green-500')}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Outstanding Balance</CardTitle>
            <div className={cn('rounded-lg p-2', totalOutstanding > 0 ? 'bg-orange-500/10' : 'bg-green-500/10')}>
              <TrendingDown className={cn('h-4 w-4', totalOutstanding > 0 ? 'text-orange-600' : 'text-green-600')} />
            </div>
          </CardHeader>
          <CardContent>
            <div className={cn(
              "text-2xl font-bold",
              totalOutstanding > 0 ? "text-orange-600" : "text-green-600"
            )}>
              MWK {formatCurrency(totalOutstanding)}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {totalOutstanding > 0 ? "Remaining balance" : "Fully paid"}
            </p>
          </CardContent>
        </Card>

        <Card className={cn(metricCardClass, 'border-l-4 border-l-cyan-500')}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Applications</CardTitle>
            <div className="rounded-lg bg-cyan-500/10 p-2">
              <FileText className="h-4 w-4 text-cyan-600" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {totalApplications}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {pendingApplications} pending
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Main Content */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Client Information Card */}
          <Card className={cn(panelCardClass, hasLocation ? 'lg:col-span-6' : 'lg:col-span-12')}>
            <CardHeader className="border-b">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-primary/10">
                  <User className="h-5 w-5 text-primary" />
                </div>
                <CardTitle>Client Information</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="pt-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2 rounded-lg border border-border/60 bg-background/80 p-3">
                  <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                    <User className="h-4 w-4" />
                    Full Name
                  </div>
                  <div className="text-base font-semibold text-foreground">
                    {client.title && `${client.title} `}
                    {client.first_name} {client.last_name}
                  </div>
                </div>
                {client.gender && (
                  <div className="space-y-2 rounded-lg border border-border/60 bg-background/80 p-3">
                    <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                      <User className="h-4 w-4" />
                      Gender
                    </div>
                    <div className="text-base text-foreground capitalize">
                      {client.gender}
                    </div>
                  </div>
                )}
                <div className="space-y-2 rounded-lg border border-border/60 bg-background/80 p-3">
                  <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                    <Mail className="h-4 w-4" />
                    Email Address
                  </div>
                  <div className="text-base text-foreground">{client.email}</div>
                </div>
                <div className="space-y-2 rounded-lg border border-border/60 bg-background/80 p-3">
                  <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                    <Phone className="h-4 w-4" />
                    Phone Number
                  </div>
                  <div className="text-base text-foreground">{client.main_phone}</div>
                </div>
                {client.home_phone && (
                  <div className="space-y-2 rounded-lg border border-border/60 bg-background/80 p-3">
                    <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                      <Phone className="h-4 w-4" />
                      Home Phone
                    </div>
                    <div className="text-base text-foreground">{client.home_phone}</div>
                  </div>
                )}
                {client.address && (
                  <div className="space-y-2 rounded-lg border border-border/60 bg-background/80 p-3">
                    <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                      <MapPin className="h-4 w-4" />
                      Address
                    </div>
                    <div className="text-base text-foreground">{client.address}</div>
                  </div>
                )}
                {client.date_of_birth && (
                  <div className="space-y-2 rounded-lg border border-border/60 bg-background/80 p-3">
                    <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                      <Calendar className="h-4 w-4" />
                      Date of Birth
                    </div>
                    <div className="text-base text-foreground">{formatDate(client.date_of_birth)}</div>
                  </div>
                )}
                {client.nationality && (
                  <div className="space-y-2 rounded-lg border border-border/60 bg-background/80 p-3">
                    <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                      <Users className="h-4 w-4" />
                      Nationality
                    </div>
                    <div className="text-base text-foreground">{client.nationality}</div>
                  </div>
                )}
                {client.id_type && client.id_number && (
                  <div className="space-y-2 rounded-lg border border-border/60 bg-background/80 p-3">
                    <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                      <Shield className="h-4 w-4" />
                      ID Type & Number
                    </div>
                    <div className="text-base text-foreground">
                      {client.id_type.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase())}: {client.id_number}
                    </div>
                  </div>
                )}
                {client.marital_status && (
                  <div className="space-y-2 rounded-lg border border-border/60 bg-background/80 p-3">
                    <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                      <User className="h-4 w-4" />
                      Marital Status
                    </div>
                    <div className="text-base text-foreground capitalize">
                      {client.marital_status}
                    </div>
                  </div>
                )}
                {client.dependents !== undefined && client.dependents !== null && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                      <Users className="h-4 w-4" />
                      Dependents
                    </div>
                    <div className="text-base text-foreground">{client.dependents}</div>
                  </div>
                )}
                <div className="space-y-2 rounded-lg border border-border/60 bg-background/80 p-3">
                  <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                    <CheckCircle className="h-4 w-4" />
                    Client Status
                  </div>
                  <div className="text-base">
                    <span className={cn(
                      'inline-flex items-center rounded-full px-3 py-1 text-xs font-medium',
                      getStatusBadgeClass(client.status)
                    )}>
                      {getStatusIcon(client.status)}
                      {getStatusLabel(client.status)}
                    </span>
                  </div>
                </div>
                <div className="space-y-2 rounded-lg border border-border/60 bg-background/80 p-3">
                  <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                    <Mail className="h-4 w-4" />
                    Preferred Contact
                  </div>
                  <div className="text-base text-foreground capitalize">
                    {client.preferred_contact_method}
                  </div>
                </div>
                {client.latitude != null && client.longitude != null && (
                  <div className="space-y-2 rounded-lg border border-border/60 bg-background/80 p-3">
                    <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                      <MapPin className="h-4 w-4" />
                      Location Coordinates
                    </div>
                    <div className="text-base font-mono text-foreground">
                      {client.latitude.toFixed(6)}, {client.longitude.toFixed(6)}
                    </div>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Map Location Card */}
          {hasLocation && (
            <Card className={cn(panelCardClass, 'lg:col-span-6')}>
              <CardHeader className="border-b">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="p-2 rounded-lg bg-red-500/10">
                      <MapPin className="h-5 w-5 text-red-600" />
                    </div>
                    <CardTitle>Location</CardTitle>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    asChild
                  >
                    <a
                      href={`https://www.google.com/maps?q=${client.latitude},${client.longitude}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <MapPin className="h-4 w-4 mr-2" />
                      Open in Maps
                    </a>
                  </Button>
                </div>
                {client.address && (
                  <CardDescription>
                    {client.address}
                  </CardDescription>
                )}
              </CardHeader>
              <CardContent className="pt-6">
                <div className="w-full h-[400px] rounded-lg overflow-hidden border">
                  <iframe
                    width="100%"
                    height="100%"
                    style={{ border: 0 }}
                    loading="lazy"
                    allowFullScreen
                    referrerPolicy="no-referrer-when-downgrade"
                    src={`https://maps.google.com/maps?q=${client.latitude},${client.longitude}&z=15&output=embed`}
                    title="Client Location"
                  />
                </div>
                <div className="mt-4 rounded-lg border border-border/60 bg-background/80 p-3 text-sm text-muted-foreground">
                  <div className="flex items-center gap-2">
                    <MapPin className="h-4 w-4" />
                    <span>Coordinates: {client.latitude!.toFixed(6)}, {client.longitude!.toFixed(6)}</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Employment Information Card */}
          {(client.employment_company ||
            client.employment_position ||
            client.employment_employee_number ||
            client.gross_monthly_income != null ||
            client.other_income != null ||
            client.total_gross_income != null ||
            client.net_take_home_pay != null) && (
            <Card className={cn(panelCardClass, 'lg:col-span-6')}>
              <CardHeader className="border-b">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-lg bg-blue-500/10">
                    <Briefcase className="h-5 w-5 text-blue-600" />
                  </div>
                  <CardTitle>Employment Information</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="pt-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {client.employment_company && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                        <Building2 className="h-4 w-4" />
                        Company
                      </div>
                      <div className="text-base font-semibold text-foreground">
                        {client.employment_company}
                      </div>
                    </div>
                  )}
                  {client.employment_position && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                        <Briefcase className="h-4 w-4" />
                        Position
                      </div>
                      <div className="text-base text-foreground">
                        {client.employment_position}
                      </div>
                    </div>
                  )}
                  {client.employment_employee_number && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                        <User className="h-4 w-4" />
                        Employee Number
                      </div>
                      <div className="text-base text-foreground">
                        {client.employment_employee_number}
                      </div>
                    </div>
                  )}
                  {client.employment_start_date && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                        <Calendar className="h-4 w-4" />
                        Employment Start Date
                      </div>
                      <div className="text-base text-foreground">
                        {formatDate(client.employment_start_date)}
                      </div>
                    </div>
                  )}
                  {client.gross_monthly_income != null && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                        <DollarSign className="h-4 w-4" />
                        Gross Monthly Income
                      </div>
                      <div className="text-base text-foreground">
                        MWK {formatCurrency(client.gross_monthly_income)}
                      </div>
                    </div>
                  )}
                  {client.other_income != null && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                        <DollarSign className="h-4 w-4" />
                        Other Income
                      </div>
                      <div className="text-base text-foreground">
                        MWK {formatCurrency(client.other_income)}
                      </div>
                    </div>
                  )}
                  {client.total_gross_income != null && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                        <DollarSign className="h-4 w-4" />
                        Total Gross Income
                      </div>
                      <div className="text-base text-foreground">
                        MWK {formatCurrency(client.total_gross_income)}
                      </div>
                    </div>
                  )}
                  {client.net_take_home_pay != null && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                        <DollarSign className="h-4 w-4" />
                        Net Take Home Pay
                      </div>
                      <div className="text-base text-foreground">
                        MWK {formatCurrency(client.net_take_home_pay)}
                      </div>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Bank Information Card */}
          {(client.bank_name || client.bank_account_number) && (
            <Card className={cn(panelCardClass, 'lg:col-span-6')}>
              <CardHeader className="border-b">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-lg bg-green-500/10">
                    <Banknote className="h-5 w-5 text-green-600" />
                  </div>
                  <CardTitle>Bank Information</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="pt-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {client.bank_name && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                        <Building2 className="h-4 w-4" />
                        Bank Name
                      </div>
                      <div className="text-base font-semibold text-foreground">
                        {client.bank_name}
                      </div>
                    </div>
                  )}
                  {client.bank_account_number && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                        <Banknote className="h-4 w-4" />
                        Account Number
                      </div>
                      <div className="text-base font-mono text-foreground">
                        {client.bank_account_number}
                      </div>
                    </div>
                  )}
                  {client.bank_branch && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                        <Building2 className="h-4 w-4" />
                        Branch
                      </div>
                      <div className="text-base text-foreground">
                        {client.bank_branch}
                      </div>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Emergency Contact Card */}
          {(client.emergency_contact_name || client.emergency_contact_phone) && (
            <Card className={cn(panelCardClass, 'lg:col-span-6')}>
              <CardHeader className="border-b">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-lg bg-orange-500/10">
                    <Phone className="h-5 w-5 text-orange-600" />
                  </div>
                  <CardTitle>Emergency Contact</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="pt-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {client.emergency_contact_name && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                        <User className="h-4 w-4" />
                        Contact Name
                      </div>
                      <div className="text-base font-semibold text-foreground">
                        {client.emergency_contact_name}
                      </div>
                    </div>
                  )}
                  {client.emergency_contact_phone && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                        <Phone className="h-4 w-4" />
                        Contact Phone
                      </div>
                      <div className="text-base text-foreground">
                        {client.emergency_contact_phone}
                      </div>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Client Documents Card */}
          <Card className={cn(panelCardClass, 'lg:col-span-12')}>
            <CardHeader className="border-b">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-indigo-500/10">
                  <FileText className="h-5 w-5 text-indigo-600" />
                </div>
                <CardTitle>Client Documents</CardTitle>
              </div>
              <CardDescription>
                Uploaded files linked directly to this client profile.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-6">
              {loadingDocuments ? (
                <div className="text-sm text-muted-foreground">Loading documents...</div>
              ) : documents.length === 0 ? (
                <div className="text-center py-10 text-muted-foreground">
                  <FileText className="h-10 w-10 mx-auto mb-3 opacity-50" />
                  <p className="text-sm font-medium">No documents uploaded yet</p>
                </div>
              ) : (
                <div className="rounded-lg border overflow-hidden overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/50">
                        <TableHead className="font-semibold">Document</TableHead>
                        <TableHead className="font-semibold">Type</TableHead>
                        <TableHead className="font-semibold">ID Type</TableHead>
                        <TableHead className="font-semibold">Uploaded</TableHead>
                        <TableHead className="text-right font-semibold">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {documents.map((document) => (
                        <TableRow key={document.id} className="hover:bg-muted/50">
                          <TableCell className="font-medium">{document.name || document.file_name}</TableCell>
                          <TableCell className="capitalize">{document.document_type.replace(/_/g, ' ')}</TableCell>
                          <TableCell className="capitalize">
                            {document.id_type ? document.id_type.replace(/_/g, ' ') : 'N/A'}
                          </TableCell>
                          <TableCell className="text-muted-foreground">{formatDate(document.created_at)}</TableCell>
                          <TableCell className="text-right">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => openDocument(document)}
                            >
                              <ExternalLink className="h-4 w-4 mr-2" />
                              Open
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Loans Card */}
          <Card className={cn(panelCardClass, 'lg:col-span-12')}>
            <CardHeader className="border-b">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-lg bg-purple-500/10">
                    <CreditCard className="h-5 w-5 text-purple-600" />
                  </div>
                  <CardTitle>Loans</CardTitle>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => navigate('/loans')}
                >
                  View All Loans
                </Button>
              </div>
            </CardHeader>
            <CardContent className="pt-6">
              {loadingLoans ? (
                <div className="flex flex-col items-center justify-center py-12">
                  <div className="text-sm text-muted-foreground">Loading loans...</div>
                </div>
              ) : loans.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  <CreditCard className="h-12 w-12 mx-auto mb-3 opacity-50" />
                  <p className="text-sm font-medium">No loans found</p>
                </div>
              ) : (
                <>
                  <div className="rounded-lg border overflow-hidden overflow-x-auto">
                    <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/50">
                        <TableHead className="font-semibold">Loan Number</TableHead>
                        <TableHead className="font-semibold">Product</TableHead>
                        <TableHead className="text-right font-semibold">Amount</TableHead>
                        <TableHead className="text-right font-semibold">Outstanding</TableHead>
                        <TableHead className="font-semibold">Status</TableHead>
                        <TableHead className="font-semibold">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedLoans.map((loan) => (
                        <TableRow key={loan.id} className="hover:bg-muted/50">
                          <TableCell className="font-medium">
                            {loan.loan_number}
                          </TableCell>
                          <TableCell>
                            {loan.product?.name || 'N/A'}
                          </TableCell>
                          <TableCell className="text-right font-semibold">
                            MWK {formatCurrency(loan.principal_amount)}
                          </TableCell>
                          <TableCell className={cn(
                            "text-right font-semibold",
                            loan.total_outstanding > 0 ? "text-orange-600" : "text-green-600"
                          )}>
                            MWK {formatCurrency(loan.total_outstanding)}
                          </TableCell>
                          <TableCell>
                            <span className={cn(
                              'inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium',
                              loan.status === 'active' ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200' :
                              loan.status === 'completed' ? 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200' :
                              loan.status === 'defaulted' ? 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200' :
                              'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200'
                            )}>
                              {loan.status.charAt(0).toUpperCase() + loan.status.slice(1).replace('_', ' ')}
                            </span>
                          </TableCell>
                          <TableCell>
                            <Link to={`/loans/${loan.id}`}>
                              <Button variant="ghost" size="sm">
                                View
                              </Button>
                            </Link>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                    </Table>
                  </div>
                  <TablePagination
                    currentPage={loanCurrentPage}
                    totalPages={loanTotalPages}
                    totalItems={loans.length}
                    itemsPerPage={loanItemsPerPage}
                    onPageChange={setLoanCurrentPage}
                  />
                </>
              )}
            </CardContent>
          </Card>

          {/* Applications Card */}
          <Card className={cn(panelCardClass, 'lg:col-span-12')}>
            <CardHeader className="border-b">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-lg bg-cyan-500/10">
                    <FileText className="h-5 w-5 text-cyan-600" />
                  </div>
                  <CardTitle>Loan Applications</CardTitle>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => navigate('/applications')}
                >
                  View All Applications
                </Button>
              </div>
            </CardHeader>
            <CardContent className="pt-6">
              {loadingApplications ? (
                <div className="flex flex-col items-center justify-center py-12">
                  <div className="text-sm text-muted-foreground">Loading applications...</div>
                </div>
              ) : applications.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  <FileText className="h-12 w-12 mx-auto mb-3 opacity-50" />
                  <p className="text-sm font-medium">No applications found</p>
                </div>
              ) : (
                <>
                  <div className="rounded-lg border overflow-hidden overflow-x-auto">
                    <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/50">
                        <TableHead className="font-semibold">Application Number</TableHead>
                        <TableHead className="font-semibold">Product</TableHead>
                        <TableHead className="text-right font-semibold">Amount</TableHead>
                        <TableHead className="font-semibold">Status</TableHead>
                        <TableHead className="font-semibold">Created</TableHead>
                        <TableHead className="font-semibold">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedApplications.map((application) => (
                        <TableRow key={application.id} className="hover:bg-muted/50">
                          <TableCell className="font-medium">
                            {application.application_number}
                          </TableCell>
                          <TableCell>
                            {application.product?.name || 'N/A'}
                          </TableCell>
                          <TableCell className="text-right font-semibold">
                            MWK {formatCurrency(application.amount)}
                          </TableCell>
                          <TableCell>
                            <span className={cn(
                              'inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium',
                              application.status === 'approved' ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200' :
                              application.status === 'rejected' ? 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200' :
                              application.status === 'under_review' ? 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200' :
                              'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200'
                            )}>
                              {application.status.charAt(0).toUpperCase() + application.status.slice(1).replace('_', ' ')}
                            </span>
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {formatDate(application.created_at)}
                          </TableCell>
                          <TableCell>
                            <Link to={`/applications/${application.id}`}>
                              <Button variant="ghost" size="sm">
                                View
                              </Button>
                            </Link>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                    </Table>
                  </div>
                  <TablePagination
                    currentPage={applicationCurrentPage}
                    totalPages={applicationTotalPages}
                    totalItems={applications.length}
                    itemsPerPage={applicationItemsPerPage}
                    onPageChange={setApplicationCurrentPage}
                  />
                </>
              )}
            </CardContent>
          </Card>
      </div>

      {canEdit && (
        <ClientFormModal
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          onSubmit={handleEditSubmit}
          client={client}
          isLoading={isSubmittingEdit}
        />
      )}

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
