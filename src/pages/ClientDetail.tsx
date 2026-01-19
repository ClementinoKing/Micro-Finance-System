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
  AlertCircle,
  DollarSign,
  TrendingUp,
  TrendingDown,
  Users,
  Shield,
  Banknote,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Client } from '@/lib/clients';
import { fetchClient } from '@/lib/clients';
import { supabase } from '@/lib/supabase';
import type { LoanWithRelations } from '@/lib/loans';
import type { LoanApplicationWithRelations } from '@/lib/loanApplications';
import { useAuth } from '@/contexts/AuthContext';
import { PageLoader } from '@/components/ui/PageLoader';
import { toast } from '@/lib/toast';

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

  useEffect(() => {
    if (id) {
      loadClient();
      loadLoans();
      loadApplications();
    }
  }, [id]);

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

  // Check if user can edit this client
  const canEdit = userProfile?.role === 'admin' || 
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
    return classes[status] || 'bg-gray-100 text-gray-800';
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

  return (
    <div className="space-y-6 relative">
      {/* Header Section */}
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-4">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => navigate('/clients')}
            className="h-9 w-9"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="flex-1">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl md:text-3xl font-bold tracking-tight">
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
            <p className="text-sm text-muted-foreground mt-1.5">
              Client ID: <span className="font-medium text-foreground">{client.id}</span>
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 flex-wrap">
            {canEdit && (
              <Button
                variant="outline"
                onClick={() => navigate('/clients')}
              >
                <Edit className="h-4 w-4 mr-2" />
                Edit Client
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Key Metrics Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-l-4 border-l-blue-500 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Loans</CardTitle>
            <CreditCard className="h-4 w-4 text-muted-foreground" />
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

        <Card className="border-l-4 border-l-green-500 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Loan Amount</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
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

        <Card className={cn(
          "border-l-4 shadow-sm",
          totalOutstanding > 0 
            ? "border-l-orange-500" 
            : "border-l-green-500"
        )}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Outstanding Balance</CardTitle>
            <TrendingDown className="h-4 w-4 text-muted-foreground" />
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

        <Card className="border-l-4 border-l-purple-500 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Applications</CardTitle>
            <FileText className="h-4 w-4 text-muted-foreground" />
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
      <div className="space-y-6">
          {/* Client Information Card */}
          <Card className="shadow-sm">
            <CardHeader className="border-b">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-primary/10">
                  <User className="h-5 w-5 text-primary" />
                </div>
                <CardTitle>Client Information</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="pt-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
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
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                      <User className="h-4 w-4" />
                      Gender
                    </div>
                    <div className="text-base text-foreground capitalize">
                      {client.gender}
                    </div>
                  </div>
                )}
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                    <Mail className="h-4 w-4" />
                    Email Address
                  </div>
                  <div className="text-base text-foreground">{client.email}</div>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                    <Phone className="h-4 w-4" />
                    Phone Number
                  </div>
                  <div className="text-base text-foreground">{client.main_phone}</div>
                </div>
                {client.home_phone && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                      <Phone className="h-4 w-4" />
                      Home Phone
                    </div>
                    <div className="text-base text-foreground">{client.home_phone}</div>
                  </div>
                )}
                {client.address && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                      <MapPin className="h-4 w-4" />
                      Address
                    </div>
                    <div className="text-base text-foreground">{client.address}</div>
                  </div>
                )}
                {client.date_of_birth && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                      <Calendar className="h-4 w-4" />
                      Date of Birth
                    </div>
                    <div className="text-base text-foreground">{formatDate(client.date_of_birth)}</div>
                  </div>
                )}
                {client.nationality && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                      <Users className="h-4 w-4" />
                      Nationality
                    </div>
                    <div className="text-base text-foreground">{client.nationality}</div>
                  </div>
                )}
                {client.id_type && client.id_number && (
                  <div className="space-y-2">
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
                  <div className="space-y-2">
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
                <div className="space-y-2">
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
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                    <Mail className="h-4 w-4" />
                    Preferred Contact
                  </div>
                  <div className="text-base text-foreground capitalize">
                    {client.preferred_contact_method}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Map Location Card */}
          {(client.latitude && client.longitude) && (
            <Card className="shadow-sm">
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
                {import.meta.env.VITE_GOOGLE_MAPS_API_KEY ? (
                  <div className="w-full h-[400px] rounded-lg overflow-hidden border">
                    <iframe
                      width="100%"
                      height="100%"
                      style={{ border: 0 }}
                      loading="lazy"
                      allowFullScreen
                      referrerPolicy="no-referrer-when-downgrade"
                      src={`https://www.google.com/maps/embed/v1/place?key=${import.meta.env.VITE_GOOGLE_MAPS_API_KEY}&q=${client.latitude},${client.longitude}&zoom=15`}
                      title="Client Location"
                    />
                  </div>
                ) : (
                  <div className="w-full h-[400px] rounded-lg overflow-hidden border bg-muted flex items-center justify-center">
                    <div className="text-center p-6">
                      <MapPin className="h-12 w-12 mx-auto mb-4 text-muted-foreground opacity-50" />
                      <p className="text-sm text-muted-foreground mb-2">
                        Map preview requires Google Maps API key
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        asChild
                      >
                        <a
                          href={`https://www.google.com/maps?q=${client.latitude},${client.longitude}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <MapPin className="h-4 w-4 mr-2" />
                          View on Google Maps
                        </a>
                      </Button>
                    </div>
                  </div>
                )}
                <div className="mt-4 text-sm text-muted-foreground">
                  <div className="flex items-center gap-2">
                    <MapPin className="h-4 w-4" />
                    <span>Coordinates: {client.latitude.toFixed(6)}, {client.longitude.toFixed(6)}</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Employment Information Card */}
          {(client.employment_company || client.employment_position || client.employment_employee_number) && (
            <Card className="shadow-sm">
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
                </div>
              </CardContent>
            </Card>
          )}

          {/* Bank Information Card */}
          {(client.bank_name || client.bank_account_number) && (
            <Card className="shadow-sm">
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
            <Card className="shadow-sm">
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

          {/* Loans Card */}
          <Card className="shadow-sm">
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
                      {loans.map((loan) => (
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
                              loan.status === 'active' ? 'bg-green-100 text-green-800' :
                              loan.status === 'completed' ? 'bg-blue-100 text-blue-800' :
                              loan.status === 'defaulted' ? 'bg-red-100 text-red-800' :
                              'bg-gray-100 text-gray-800'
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
              )}
            </CardContent>
          </Card>

          {/* Applications Card */}
          <Card className="shadow-sm">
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
                      {applications.map((application) => (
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
                              application.status === 'approved' ? 'bg-green-100 text-green-800' :
                              application.status === 'rejected' ? 'bg-red-100 text-red-800' :
                              application.status === 'under_review' ? 'bg-yellow-100 text-yellow-800' :
                              'bg-gray-100 text-gray-800'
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
              )}
            </CardContent>
          </Card>
      </div>
    </div>
  );
}
