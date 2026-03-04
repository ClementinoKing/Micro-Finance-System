import { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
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
  CreditCard,
  User,
  DollarSign,
  Calendar,
  Clock,
  AlertCircle,
  FileText,
  CheckCircle,
  XCircle,
  TrendingUp,
  TrendingDown,
  Receipt,
  Percent,
  CalendarDays,
  Target,
  Wallet,
  Building2,
  Phone,
  Mail,
  Info,
  BarChart3,
  Users,
  RefreshCw,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { LoanWithRelations } from '@/lib/loans';
import {
  fetchLoan,
  disburseLoan,
  markLoanDefaulted,
  regenerateLoanRepaymentSchedule,
} from '@/lib/loans';
import { fetchRepaymentSchedules, type RepaymentSchedule } from '@/lib/repaymentSchedules';
import { markRepaymentScheduleAsOverdue } from '@/lib/repaymentSchedules';
import { fetchGroupMembers, type GroupMember } from '@/lib/loanApplications';
import {
  calculateBackdatedLoanPenaltiesMonthly,
  previewBackdatedLoanPenaltiesMonthly,
  type BackdatedPenaltyProjectionRow,
  type BackdatedPenaltyProjectionSummary,
  fetchPenaltyAccruals,
  type PenaltyAccrual,
} from '@/lib/penalties';
import { fetchLoanNotices, type LoanNotice } from '@/lib/notices';
import { fetchLoanAuditLogs, type LoanAuditLogWithRelations } from '@/lib/auditLogs';
import { fetchCollaterals, type Collateral } from '@/lib/collaterals';
import { quickRecordSchedulePayment } from '@/lib/repayments';
import { getBusinessDate } from '@/lib/businessDate';
import { useAuth } from '@/contexts/AuthContext';
import { PageLoader } from '@/components/ui/PageLoader';
import { Loader } from '@/components/ui/Loader';
import { toast } from '@/lib/toast';
import { DisbursementModal } from '@/components/DisbursementModal';
import { AlertTriangle, FileWarning, History, Bell, Shield, CheckCircle2 } from 'lucide-react';
import { TablePagination } from '@/components/ui/TablePagination';
import { getLoanOutstandingBreakdown } from '@/lib/loanMath';

export default function LoanDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { userProfile } = useAuth();
  const [loan, setLoan] = useState<LoanWithRelations | null>(null);
  const [schedules, setSchedules] = useState<RepaymentSchedule[]>([]);
  const [groupMembers, setGroupMembers] = useState<GroupMember[]>([]);
  const [penaltyAccruals, setPenaltyAccruals] = useState<PenaltyAccrual[]>([]);
  const [notices, setNotices] = useState<LoanNotice[]>([]);
  const [auditLogs, setAuditLogs] = useState<LoanAuditLogWithRelations[]>([]);
  const [collaterals, setCollaterals] = useState<Collateral[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingSchedules, setLoadingSchedules] = useState(false);
  const [isDisbursementModalOpen, setIsDisbursementModalOpen] = useState(false);
  const [isDisbursing, setIsDisbursing] = useState(false);
  const [isDefaultModalOpen, setIsDefaultModalOpen] = useState(false);
  const [isDefaulting, setIsDefaulting] = useState(false);
  const [isRegeneratingSchedule, setIsRegeneratingSchedule] = useState(false);
  const [defaultConfirmText, setDefaultConfirmText] = useState('');
  const [defaultReason, setDefaultReason] = useState('');
  const [scheduleCurrentPage, setScheduleCurrentPage] = useState(1);
  const [penaltyCurrentPage, setPenaltyCurrentPage] = useState(1);
  const [businessDate, setBusinessDate] = useState<string | null>(null);
  const [rowActionLoading, setRowActionLoading] = useState<Record<string, 'paid' | 'unpaid' | null>>({});
  const [isPenaltyPreviewOpen, setIsPenaltyPreviewOpen] = useState(false);
  const [isPenaltyPreviewLoading, setIsPenaltyPreviewLoading] = useState(false);
  const [isCalculatePenaltiesLoading, setIsCalculatePenaltiesLoading] = useState(false);
  const [penaltyPreviewRows, setPenaltyPreviewRows] = useState<BackdatedPenaltyProjectionRow[]>([]);
  const [penaltyPreviewSummary, setPenaltyPreviewSummary] = useState<BackdatedPenaltyProjectionSummary | null>(null);
  const [penaltyPreviewError, setPenaltyPreviewError] = useState<string | null>(null);
  const [notPaidFormSchedule, setNotPaidFormSchedule] = useState<RepaymentSchedule | null>(null);
  const [notPaidAmountInput, setNotPaidAmountInput] = useState('');
  const [notPaidFormError, setNotPaidFormError] = useState<string | null>(null);
  const scheduleItemsPerPage = 10;
  const penaltyItemsPerPage = 10;

  useEffect(() => {
    if (id) {
      loadLoan();
    }
  }, [id]);

  useEffect(() => {
    void getBusinessDate().then((value) => setBusinessDate(value));
  }, []);

  const loadLoan = async () => {
    if (!id) return;
    setLoading(true);
    try {
      const { data, error } = await fetchLoan(id);
      if (error) {
        toast.error(`Failed to load loan: ${error.message || 'Unknown error'}`);
        navigate('/loans');
        return;
      }
      if (data) {
        setLoan(data);
        loadRepaymentSchedules(data.id);
        // Load group members if loan has an application
        const groupApplicationId = data.application?.id || data.application_id;
        if (groupApplicationId) {
          const { data: members } = await fetchGroupMembers(groupApplicationId);
          setGroupMembers(members || []);
          // Load collaterals
          const { data: collateralsData } = await fetchCollaterals(groupApplicationId);
          setCollaterals(collateralsData || []);
        }
        // Load penalty accruals, notices, and audit logs
        loadPenaltyData(data.id);
        loadNotices(data.id);
        loadAuditLogs(data.id);
      }
    } catch (error) {
      toast.error('Failed to load loan');
      navigate('/loans');
    } finally {
      setLoading(false);
    }
  };

  const loadRepaymentSchedules = async (loanId: string) => {
    setLoadingSchedules(true);
    try {
      const { data, error } = await fetchRepaymentSchedules(loanId);
      if (error) {
        toast.error(`Failed to load repayment schedules: ${error.message || 'Unknown error'}`);
      } else {
        setSchedules(data || []);
      }
    } catch (error) {
      toast.error('Failed to load repayment schedules');
    } finally {
      setLoadingSchedules(false);
    }
  };

  const loadPenaltyData = async (loanId: string) => {
    try {
      const { data, error } = await fetchPenaltyAccruals(loanId);
      if (error) {
        console.error('Failed to load penalty accruals:', error);
      } else {
        setPenaltyAccruals(data || []);
      }
    } catch (error) {
      console.error('Failed to load penalty accruals:', error);
    }
  };

  const loadNotices = async (loanId: string) => {
    try {
      const { data, error } = await fetchLoanNotices(loanId);
      if (error) {
        console.error('Failed to load notices:', error);
      } else {
        setNotices(data || []);
      }
    } catch (error) {
      console.error('Failed to load notices:', error);
    }
  };

  const loadAuditLogs = async (loanId: string) => {
    try {
      const { data, error } = await fetchLoanAuditLogs(loanId);
      if (error) {
        console.error('Failed to load audit logs:', error);
      } else {
        setAuditLogs(data || []);
      }
    } catch (error) {
      console.error('Failed to load audit logs:', error);
    }
  };

  const handleDisburse = () => {
    setIsDisbursementModalOpen(true);
  };

  const handleDisbursementSubmit = async (data: {
    disbursementMethod: 'bank_transfer' | 'cash' | 'cheque';
    disbursementAccount?: string;
    disbursementReference?: string;
    processingFeePaidUpfront: boolean;
  }) => {
    if (!loan) return;

    setIsDisbursing(true);
    try {
      const { error } = await disburseLoan(
        loan.id,
        data.disbursementMethod,
        data.disbursementAccount,
        data.disbursementReference,
        data.processingFeePaidUpfront
      );

      if (error) {
        toast.error(`Failed to disburse loan: ${error.message || 'Unknown error'}`);
      } else {
        await loadLoan();
        setIsDisbursementModalOpen(false);
        toast.success('Loan disbursed successfully');
      }
    } catch (error: any) {
      toast.error(`Failed to disburse loan: ${error.message || 'Unknown error'}`);
    } finally {
      setIsDisbursing(false);
    }
  };

  const openManualDefaultModal = () => {
    setDefaultConfirmText('');
    setDefaultReason('');
    setIsDefaultModalOpen(true);
  };

  const closeManualDefaultModal = () => {
    setIsDefaultModalOpen(false);
    setDefaultConfirmText('');
    setDefaultReason('');
  };

  const handleManualDefault = async () => {
    if (!loan) return;
    if (defaultConfirmText.trim().toUpperCase() !== 'DEFAULT') {
      toast.error('Type DEFAULT to confirm');
      return;
    }

    setIsDefaulting(true);
    try {
      const { error } = await markLoanDefaulted(loan.id, defaultReason);
      if (error) {
        throw error;
      }

      await loadLoan();
      closeManualDefaultModal();
      toast.success('Loan marked as defaulted');
    } catch (error: any) {
      toast.error(error?.message || 'Failed to mark loan as defaulted');
    } finally {
      setIsDefaulting(false);
    }
  };

  const handleRegenerateSchedule = async () => {
    if (!loan) return;
    setIsRegeneratingSchedule(true);
    try {
      const { error } = await regenerateLoanRepaymentSchedule(loan.id);
      if (error) {
        toast.error(error.message || 'Failed to regenerate repayment schedule');
        return;
      }
      await loadLoan();
      toast.success('Repayment schedule regenerated');
    } catch (error: any) {
      toast.error(error?.message || 'Failed to regenerate repayment schedule');
    } finally {
      setIsRegeneratingSchedule(false);
    }
  };

  const handleQuickMarkPaid = async (schedule: RepaymentSchedule) => {
    if (!loan) return;

    setRowActionLoading((prev) => ({ ...prev, [schedule.id]: 'paid' }));
    try {
      const { error, confirmed } = await quickRecordSchedulePayment(
        schedule,
        { id: loan.id },
        userProfile?.role
      );

      if (error) {
        toast.error(error.message || 'Failed to record repayment');
        return;
      }

      await loadLoan();
      toast.success(confirmed ? 'Repayment recorded and confirmed' : 'Repayment recorded as pending confirmation');
    } catch (error: any) {
      toast.error(error?.message || 'Failed to record repayment');
    } finally {
      setRowActionLoading((prev) => ({ ...prev, [schedule.id]: null }));
    }
  };

  const openNotPaidRepaymentForm = (schedule: RepaymentSchedule) => {
    setNotPaidFormSchedule(schedule);
    setNotPaidAmountInput('');
    setNotPaidFormError(null);
  };

  const closeNotPaidRepaymentForm = () => {
    if (notPaidFormSchedule && rowActionLoading[notPaidFormSchedule.id]) return;
    setNotPaidFormSchedule(null);
    setNotPaidAmountInput('');
    setNotPaidFormError(null);
  };

  const getRemainingScheduleAmount = (schedule: RepaymentSchedule): number => {
    const total = Number(schedule.total_amount || 0);
    const paid = Number(schedule.paid_amount || 0);
    return Math.max(total - paid, 0);
  };

  const handleQuickMarkNotPaid = async () => {
    if (!notPaidFormSchedule || !loan) return;

    const enteredAmount = Number(notPaidAmountInput || 0);
    if (!Number.isFinite(enteredAmount) || enteredAmount < 0) {
      setNotPaidFormError('Enter a valid amount');
      return;
    }

    const remaining = getRemainingScheduleAmount(notPaidFormSchedule);
    if (enteredAmount > remaining + 0.01) {
      setNotPaidFormError(`Amount cannot exceed remaining balance (${formatCurrency(remaining)})`);
      return;
    }

    setNotPaidFormError(null);
    setRowActionLoading((prev) => ({ ...prev, [notPaidFormSchedule.id]: 'unpaid' }));
    try {
      if (enteredAmount > 0) {
        const { error, confirmed } = await quickRecordSchedulePayment(
          notPaidFormSchedule,
          { id: loan.id },
          userProfile?.role,
          {
            amountOverride: enteredAmount,
            paymentDateOverride: notPaidFormSchedule.due_date,
            notes: 'Backdated repayment captured from Loan Detail',
          }
        );

        if (error) {
          toast.error(error.message || 'Failed to record repayment');
          return;
        }

        toast.success(
          confirmed
            ? 'Backdated repayment recorded and confirmed'
            : 'Backdated repayment recorded as pending confirmation'
        );
      } else {
        const { error } = await markRepaymentScheduleAsOverdue(notPaidFormSchedule.id);
        if (error) {
          toast.error(error.message || 'Failed to mark schedule as not paid');
          return;
        }

        toast.success('Schedule marked as not paid');
      }

      await loadLoan();
      closeNotPaidRepaymentForm();
    } catch (error: any) {
      toast.error(error?.message || 'Failed to update schedule');
    } finally {
      setRowActionLoading((prev) => ({ ...prev, [notPaidFormSchedule.id]: null }));
    }
  };

  const handleCalculatePenalties = async () => {
    if (!isBackdatedLoan || !loan || !businessDate || !effectiveDisbursementDate) return;

    setIsCalculatePenaltiesLoading(true);
    try {
      const { data, error } = await calculateBackdatedLoanPenaltiesMonthly(
        loan.id,
        businessDate,
        effectiveDisbursementDate
      );
      if (error) {
        toast.error(error.message || 'Failed to calculate penalties');
        return;
      }

      await loadLoan();
      toast.success(
        data && data.insertedCount > 0
          ? `Calculated ${data.insertedCount} monthly penalty accrual(s) up to ${businessDate}`
          : `No missing monthly penalties up to ${businessDate}`
      );
      setIsPenaltyPreviewOpen(false);
    } catch (error: any) {
      toast.error(error?.message || 'Failed to calculate penalties');
    } finally {
      setIsCalculatePenaltiesLoading(false);
    }
  };

  const handleOpenPenaltyPreview = async () => {
    if (!isBackdatedLoan || !loan || !businessDate || !effectiveDisbursementDate) return;

    setIsPenaltyPreviewOpen(true);
    setIsPenaltyPreviewLoading(true);
    setPenaltyPreviewError(null);
    try {
      const { data, error } = await previewBackdatedLoanPenaltiesMonthly(
        loan.id,
        businessDate,
        effectiveDisbursementDate
      );
      if (error || !data) {
        setPenaltyPreviewRows([]);
        setPenaltyPreviewSummary(null);
        setPenaltyPreviewError(error?.message || 'Failed to load penalty projection');
        return;
      }

      setPenaltyPreviewRows(data.rows);
      setPenaltyPreviewSummary(data.summary);
    } catch (error: any) {
      setPenaltyPreviewRows([]);
      setPenaltyPreviewSummary(null);
      setPenaltyPreviewError(error?.message || 'Failed to load penalty projection');
    } finally {
      setIsPenaltyPreviewLoading(false);
    }
  };

  const closePenaltyPreview = () => {
    if (isPenaltyPreviewLoading || isCalculatePenaltiesLoading) return;
    setIsPenaltyPreviewOpen(false);
    setPenaltyPreviewError(null);
  };

  // Check if loan can be disbursed (calculate before conditional returns)
  // Only admin, super admin, and head of credit can disburse loans
  const isPending = loan?.status === 'pending';
  const canDisburse =
    isPending &&
    (
      userProfile?.role === 'admin' ||
      userProfile?.role === 'super_admin' ||
      userProfile?.role === 'head_of_credit'
    );
  const totalCollateralValue = collaterals.reduce((sum, collateral) => sum + collateral.assessed_value, 0);
  const currentExposure = (loan?.outstanding_principal || 0) + (loan?.outstanding_interest || 0) + (loan?.accrued_penalties || 0);
  const hasReachedExposureThreshold = !!loan && (
    loan.exposure_threshold_flag ||
    (totalCollateralValue > 0 && currentExposure >= totalCollateralValue * 0.8)
  );
  const canManualDefault =
    (userProfile?.role === 'admin' || userProfile?.role === 'super_admin') &&
    ['active', 'grace_period', 'penalized'].includes(loan?.status || '') &&
    hasReachedExposureThreshold;
  const effectiveDisbursementDate = loan?.application?.disbursement_date
    ? String(loan.application.disbursement_date).split('T')[0]
    : (loan?.disbursement_date ? String(loan.disbursement_date).split('T')[0] : null);
  const isBackdatedLoan = !!businessDate && !!effectiveDisbursementDate && effectiveDisbursementDate < businessDate;
  
  useEffect(() => {
    setScheduleCurrentPage(1);
  }, [schedules.length, loan?.id]);

  useEffect(() => {
    setPenaltyCurrentPage(1);
  }, [penaltyAccruals.length, loan?.id]);

  const paginatedSchedules = useMemo(() => {
    const start = (scheduleCurrentPage - 1) * scheduleItemsPerPage;
    return schedules.slice(start, start + scheduleItemsPerPage);
  }, [schedules, scheduleCurrentPage]);

  const paginatedPenaltyAccruals = useMemo(() => {
    const start = (penaltyCurrentPage - 1) * penaltyItemsPerPage;
    return penaltyAccruals.slice(start, start + penaltyItemsPerPage);
  }, [penaltyAccruals, penaltyCurrentPage]);

  if (loading) {
    return <PageLoader />;
  }

  if (!loan) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Card>
          <CardContent className="pt-6">
            <p className="text-destructive">Loan not found</p>
            <Button onClick={() => navigate('/loans')} className="mt-4">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back to Loans
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const getStatusBadgeClass = (status: string) => {
    const classes: Record<string, string> = {
      pending: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200',
      active: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
      grace_period: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200',
      penalized: 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200',
      completed: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',
      defaulted: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
      written_off: 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200',
      cancelled: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200',
    };
    return classes[status] || 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
  };

  const getStatusLabel = (status: string) => {
    const labels: Record<string, string> = {
      pending: 'Pending',
      active: 'Active',
      grace_period: 'Grace Period',
      penalized: 'Penalized',
      completed: 'Complete',
      defaulted: 'Defaulted',
      written_off: 'Written Off',
      cancelled: 'Cancelled',
    };
    return labels[status] || status;
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'active':
        return <CheckCircle className="h-5 w-5" />;
      case 'grace_period':
        return <Clock className="h-5 w-5" />;
      case 'penalized':
        return <AlertCircle className="h-5 w-5" />;
      case 'completed':
        return <CheckCircle className="h-5 w-5" />;
      case 'defaulted':
        return <XCircle className="h-5 w-5" />;
      case 'pending':
        return <Clock className="h-5 w-5" />;
      default:
        return <FileText className="h-5 w-5" />;
    }
  };

  const getScheduleStatusBadge = (status: string) => {
    const classes: Record<string, string> = {
      pending: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200',
      paid: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
      overdue: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
      partial: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200',
      skipped: 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200',
    };
    return classes[status] || 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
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

  const formatDateTime = (dateString: string | null | undefined) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const formatScheduleDate = (dateString: string | null | undefined) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const formatMonthYear = (dateString: string): string => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
    });
  };

  const paidSchedules = schedules.filter(s => s.status === 'paid').length;
  const partialSchedules = schedules.filter(s => s.status === 'partial').length;
  const overdueSchedules = schedules.filter(s => s.status === 'overdue').length;
  const pendingSchedules = schedules.filter(s => s.status === 'pending').length;
  const scheduleTotalPages = Math.ceil(schedules.length / scheduleItemsPerPage);
  const penaltyTotalPages = Math.ceil(penaltyAccruals.length / penaltyItemsPerPage);
  const regenerateButtonLabel = loan.interest_method === 'reducing_balance'
    ? 'Recalculate Loan'
    : 'Generate Repayment Schedule';

  const clampPercent = (value: number): number => {
    if (!Number.isFinite(value)) return 0;
    return Math.max(0, Math.min(100, value));
  };
  
  // Calculate progress percentages
  const {
    outstandingPenalties: penaltiesOutstanding,
    fullCycleOutstanding,
  } = getLoanOutstandingBreakdown(loan);
  const latestPenaltyAccrual = [...penaltyAccruals]
    .sort((a, b) => new Date(b.accrual_date).getTime() - new Date(a.accrual_date).getTime())[0] || null;
  const reducingBalancePenaltyDerivedOutstanding = latestPenaltyAccrual
    ? Number(latestPenaltyAccrual.outstanding_balance || 0) + Number(loan?.accrued_penalties || 0)
    : 0;
  const effectiveTotalOutstanding = loan?.interest_method === 'reducing_balance' && reducingBalancePenaltyDerivedOutstanding > 0
    ? reducingBalancePenaltyDerivedOutstanding
    : Math.max(fullCycleOutstanding, Number(loan?.total_outstanding || 0));
  const contractualPaid = (loan.principal_paid || 0) + (loan.interest_paid || 0);
  const repaymentProgress = loan.total_amount > 0
    ? clampPercent(Math.round((contractualPaid / loan.total_amount) * 100))
    : 0;
  const principalProgress = loan.principal_amount > 0
    ? clampPercent(Math.round((loan.principal_paid / loan.principal_amount) * 100))
    : 0;
  const totalScheduleCount = schedules.length;
  const scheduleCompletionUnits = totalScheduleCount > 0
    ? schedules.reduce((sum, schedule) => {
        const total = Number(schedule.total_amount || 0);
        if (total <= 0) return sum;
        const paid = Number(schedule.paid_amount || 0);
        return sum + Math.max(0, Math.min(1, paid / total));
      }, 0)
    : loan.payments_made;
  const paymentProgress = totalScheduleCount > 0
    ? clampPercent(Math.round((scheduleCompletionUnits / totalScheduleCount) * 100))
    : (loan.term_months > 0
      ? clampPercent(Math.round((loan.payments_made / loan.term_months) * 100))
      : 0);
  const formatProgressUnits = (value: number) => {
    const rounded = Math.round(value * 10) / 10;
    return Number.isInteger(rounded) ? String(Math.trunc(rounded)) : rounded.toFixed(1);
  };
  const panelCardClass = 'border border-border/60 shadow-sm';
  const metricCardClass = 'border border-border/60 shadow-sm';

  return (
    <div className="relative mx-auto max-w-6xl space-y-8 px-4 pb-10 pt-1 sm:px-6 lg:px-8">
      {/* Loading Overlay */}
      {isDisbursing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm">
          <div className="bg-background rounded-lg p-6 shadow-lg border flex flex-col items-center">
            <div className="w-16 h-16">
              <Loader />
            </div>
            <p className="text-sm text-muted-foreground mt-4 text-center">Processing disbursement...</p>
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
                onClick={() => navigate('/loans')}
                className="mt-0.5 h-9 w-9 shrink-0"
              >
                <ArrowLeft className="h-4 w-4" />
              </Button>
              <div className="flex-1">
                <div className="flex items-center gap-3 flex-wrap">
                  <h1 className="text-2xl md:text-3xl font-semibold tracking-tight">
                    Loan Details
                  </h1>
                  <span className={cn(
                    'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium',
                    getStatusBadgeClass(loan.status)
                  )}>
                    {getStatusIcon(loan.status)}
                    {getStatusLabel(loan.status)}
                  </span>
                </div>
                <p className="mt-1.5 text-sm text-muted-foreground">
                  Loan Number: <span className="font-medium text-foreground">{loan.loan_number}</span>
                </p>
              </div>
            </div>
            <div className="flex w-full flex-wrap items-center justify-end gap-2 lg:w-auto lg:ml-auto">
              {canDisburse && (
                <Button
                  onClick={handleDisburse}
                  disabled={isDisbursing}
                  className="bg-green-600 hover:bg-green-700 text-white"
                >
                  <CreditCard className="h-4 w-4 mr-2" />
                  Disburse Loan
                </Button>
              )}
              {canManualDefault && (
                <Button
                  onClick={openManualDefaultModal}
                  variant="destructive"
                  disabled={isDefaulting}
                >
                  <AlertTriangle className="h-4 w-4 mr-2" />
                  Mark as Defaulted
                </Button>
              )}
              <Button
                variant="outline"
                onClick={() => navigate('/repayments')}
              >
                <Receipt className="h-4 w-4 mr-2" />
                View Repayments
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Key Metrics Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className={metricCardClass}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total Amount</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold">
              MWK {formatCurrency(loan.total_amount)}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Principal + interest
            </p>
          </CardContent>
        </Card>

        <Card className={metricCardClass}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Outstanding</CardTitle>
            <TrendingDown className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className={cn(
              'text-2xl font-semibold',
              effectiveTotalOutstanding > 0 ? 'text-orange-600' : 'text-green-600'
            )}>
              MWK {formatCurrency(effectiveTotalOutstanding)}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {effectiveTotalOutstanding > 0 ? 'Remaining balance (principal + interest + penalties)' : 'Fully paid'}
            </p>
          </CardContent>
        </Card>

        <Card className={metricCardClass}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total Paid</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold text-green-600">
              MWK {formatCurrency(loan.total_paid)}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {repaymentProgress}% of total amount
            </p>
          </CardContent>
        </Card>

        <Card className={metricCardClass}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Payment Status</CardTitle>
            {loan.days_overdue > 0 ? (
              <AlertCircle className="h-4 w-4 text-red-600" />
            ) : (
              <CheckCircle className="h-4 w-4 text-green-600" />
            )}
          </CardHeader>
          <CardContent>
            <div className={cn(
              'text-2xl font-semibold',
              loan.days_overdue > 0 ? 'text-red-600' : 'text-foreground'
            )}>
              {loan.payments_made} / {loan.term_months}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {loan.days_overdue > 0
                ? `${loan.days_overdue} days overdue`
                : `${loan.payments_remaining} remaining`}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Main Content */}
      <div className="space-y-8">
          {/* Group Members Card - Show if group loan */}
          {groupMembers.length > 0 && (() => {
            // Calculate total group loan amount
            const totalGroupAmount = groupMembers.reduce((sum, m) => sum + m.amount, 0);
            
            // Calculate each member's share percentage and repayment amounts using
            // contract-driven paid/outstanding plus proportional penalties.
            const membersWithRepayments = groupMembers.map((member) => {
              const sharePercentage = totalGroupAmount > 0 ? (member.amount / totalGroupAmount) : 0;
              const memberTotalRepayment = contractualPaid * sharePercentage;
              const memberMonthlyRepayment = loan.monthly_payment * sharePercentage;
              const memberContractualTotal = member.amount + (member.amount * loan.interest_rate / 100 * loan.term_months);
              const memberContractualOutstanding = memberContractualTotal - memberTotalRepayment;
              const memberPenaltyOutstanding = penaltiesOutstanding * sharePercentage;
              const memberOutstanding = memberContractualOutstanding + memberPenaltyOutstanding;
              
              return {
                ...member,
                sharePercentage: sharePercentage * 100,
                totalRepayment: memberTotalRepayment,
                monthlyRepayment: memberMonthlyRepayment,
                outstanding: memberOutstanding,
              };
            });

            return (
              <Card className="shadow-sm">
                <CardHeader className="border-b">
                  <div className="flex items-center gap-2">
                    <div className="p-2 rounded-lg bg-primary/10">
                      <Users className="h-5 w-5 text-primary" />
                    </div>
                    <CardTitle>Group Members</CardTitle>
                  </div>
                  {loan.application?.group_name && (
                    <CardDescription className="mt-2">
                      Group Name: <span className="font-semibold">{loan.application.group_name}</span>
                    </CardDescription>
                  )}
                </CardHeader>
                <CardContent className="pt-6">
                  <div className="overflow-x-auto touch-pan-x [-webkit-overflow-scrolling:touch]">
                    <table className="w-full border-collapse">
                      <thead>
                        <tr className="border-b">
                          <th className="text-left py-2 px-4 text-sm font-medium text-muted-foreground">Name</th>
                          <th className="text-right py-2 px-4 text-sm font-medium text-muted-foreground">Loan Amount</th>
                          <th className="text-right py-2 px-4 text-sm font-medium text-muted-foreground">Monthly Repayment</th>
                          <th className="text-right py-2 px-4 text-sm font-medium text-muted-foreground">Total Repaid</th>
                          <th className="text-right py-2 px-4 text-sm font-medium text-muted-foreground">Outstanding</th>
                        </tr>
                      </thead>
                      <tbody>
                        {membersWithRepayments.map((member) => (
                          <tr key={member.id} className="border-b hover:bg-muted/50">
                            <td className="py-3 px-4 text-sm font-medium">{member.name}</td>
                            <td className="py-3 px-4 text-sm text-right font-semibold text-primary">
                              MWK {formatCurrency(member.amount)}
                            </td>
                            <td className="py-3 px-4 text-sm text-right font-medium">
                              MWK {formatCurrency(member.monthlyRepayment)}
                            </td>
                            <td className="py-3 px-4 text-sm text-right font-semibold text-green-600">
                              MWK {formatCurrency(member.totalRepayment)}
                            </td>
                            <td className={cn(
                              "py-3 px-4 text-sm text-right font-semibold",
                              member.outstanding > 0 ? "text-orange-600" : "text-green-600"
                            )}>
                              MWK {formatCurrency(Math.max(0, member.outstanding))}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="border-t-2 font-semibold bg-muted/30">
                          <td className="py-3 px-4 text-sm">Total</td>
                          <td className="py-3 px-4 text-sm text-right">
                            MWK {formatCurrency(totalGroupAmount)}
                          </td>
                          <td className="py-3 px-4 text-sm text-right">
                            MWK {formatCurrency(loan.monthly_payment)}
                          </td>
                          <td className="py-3 px-4 text-sm text-right text-green-600">
                            MWK {formatCurrency(contractualPaid)}
                          </td>
                          <td className={cn(
                            "py-3 px-4 text-sm text-right",
                            effectiveTotalOutstanding > 0 ? "text-orange-600" : "text-green-600"
                          )}>
                            MWK {formatCurrency(effectiveTotalOutstanding)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </CardContent>
              </Card>
            );
          })()}

          {/* Client Information Card - Show if not group loan or show primary client */}
          {groupMembers.length === 0 && (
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
                      {loan.client.first_name} {loan.client.last_name}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                      <Mail className="h-4 w-4" />
                      Email Address
                  </div>
                    <div className="text-base text-foreground">{loan.client.email}</div>
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                      <Phone className="h-4 w-4" />
                      Phone Number
                    </div>
                    <div className="text-base text-foreground">{loan.client.main_phone}</div>
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                      <CheckCircle className="h-4 w-4" />
                      Client Status
                    </div>
                    <div className="text-base">
                      <span className={cn(
                        'inline-flex items-center rounded-full px-3 py-1 text-xs font-medium',
                        loan.client.status === 'active'
                          ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200'
                          : 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200'
                      )}>
                        {loan.client.status.charAt(0).toUpperCase() + loan.client.status.slice(1)}
                      </span>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Loan Details Card */}
          <Card className="shadow-sm">
            <CardHeader className="border-b">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-blue-500/10">
                  <FileText className="h-5 w-5 text-blue-600" />
                </div>
                <CardTitle>Loan Details</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="pt-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                    <Building2 className="h-4 w-4" />
                    Product
                  </div>
                  <div className="text-base font-semibold text-foreground">
                    {loan.product.name}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    Code: {loan.product.code}
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                    <DollarSign className="h-4 w-4" />
                    Principal Amount
                  </div>
                  <div className="text-xl font-bold text-primary">
                    MWK {formatCurrency(loan.principal_amount)}
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                    <CalendarDays className="h-4 w-4" />
                    Term
                  </div>
                  <div className="text-base font-semibold text-foreground">
                    {loan.term_months} months
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                    <Percent className="h-4 w-4" />
                    Interest Rate
                  </div>
                  <div className="text-base font-semibold text-foreground">
                    {loan.interest_rate}% monthly flat rate
                </div>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                    <Receipt className="h-4 w-4" />
                    Processing Fee
                  </div>
                  <div className="text-base text-foreground">
                    MWK {formatCurrency(loan.processing_fee)}
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                    <Wallet className="h-4 w-4" />
                    Monthly Payment
                  </div>
                  <div className="text-base font-semibold text-foreground">
                    MWK {formatCurrency(loan.monthly_payment)}
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                    <TrendingUp className="h-4 w-4" />
                    Total Interest
                  </div>
                  <div className="text-base text-foreground">
                    MWK {formatCurrency(loan.total_interest)}
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                    <Target className="h-4 w-4" />
                    Total Amount
                  </div>
                  <div className="text-xl font-bold text-primary">
                    MWK {formatCurrency(loan.total_amount)}
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                    <Info className="h-4 w-4" />
                    Interest Method
                  </div>
                  <div className="text-base text-foreground">
                    {loan.interest_method.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase())}
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                    <Clock className="h-4 w-4" />
                    Repayment Start Delay
                  </div>
                  <div className="text-base text-foreground">
                    {loan.repayment_start_delay} day(s)
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                    <DollarSign className="h-4 w-4" />
                    Arrangement Fee
                  </div>
                  <div className="text-base font-semibold">
                    MWK {formatCurrency(loan.arrangement_fee || 0)} (5% of loan amount)
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Payment Summary Card */}
          <Card className="shadow-sm">
            <CardHeader className="border-b">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-green-500/10">
                  <BarChart3 className="h-5 w-5 text-green-600" />
                </div>
                <CardTitle>Payment Summary</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="pt-6">
              {/* Progress Indicators */}
              <div className="space-y-4 mb-6">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-muted-foreground">Payment Progress</span>
                    <span className="font-semibold text-foreground">{paymentProgress}%</span>
                  </div>
                  <div className="w-full bg-muted rounded-full h-2.5">
                    <div 
                      className="bg-primary h-2.5 rounded-full transition-all duration-300"
                      style={{ width: `${paymentProgress}%` }}
                    />
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {formatProgressUnits(scheduleCompletionUnits)} of {totalScheduleCount > 0 ? totalScheduleCount : loan.term_months} payments completed
                  </div>
                </div>
                
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-muted-foreground">Repayment Progress</span>
                    <span className="font-semibold text-foreground">{repaymentProgress}%</span>
                  </div>
                  <div className="w-full bg-muted rounded-full h-2.5">
                    <div 
                      className="bg-green-600 h-2.5 rounded-full transition-all duration-300"
                      style={{ width: `${repaymentProgress}%` }}
                    />
                  </div>
                  <div className="text-xs text-muted-foreground">
                    MWK {formatCurrency(contractualPaid)} of MWK {formatCurrency(loan.total_amount)} paid
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-muted-foreground">Principal Repayment</span>
                    <span className="font-semibold text-foreground">{principalProgress}%</span>
                  </div>
                  <div className="w-full bg-muted rounded-full h-2.5">
                    <div 
                      className="bg-blue-600 h-2.5 rounded-full transition-all duration-300"
                      style={{ width: `${principalProgress}%` }}
                    />
                  </div>
                  <div className="text-xs text-muted-foreground">
                    MWK {formatCurrency(loan.principal_paid)} of MWK {formatCurrency(loan.principal_amount)} paid
                  </div>
                </div>
              </div>

              {/* Payment Details Grid */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-4 border-t">
                <div className="space-y-2">
                  <div className="text-xs font-medium text-muted-foreground">Total Paid</div>
                  <div className="text-lg font-bold text-green-600">
                    MWK {formatCurrency(loan.total_paid)}
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="text-xs font-medium text-muted-foreground">Principal Paid</div>
                  <div className="text-base font-semibold text-foreground">
                    MWK {formatCurrency(loan.principal_paid)}
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="text-xs font-medium text-muted-foreground">Interest Paid</div>
                  <div className="text-base font-semibold text-foreground">
                    MWK {formatCurrency(loan.interest_paid)}
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="text-xs font-medium text-muted-foreground">Total Outstanding</div>
                  <div className={cn(
                    "text-lg font-bold",
                    effectiveTotalOutstanding > 0 ? "text-orange-600" : "text-green-600"
                  )}>
                    MWK {formatCurrency(effectiveTotalOutstanding)}
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="text-xs font-medium text-muted-foreground">Outstanding Principal</div>
                  <div className="text-base text-foreground">
                    MWK {formatCurrency(loan.outstanding_principal)}
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="text-xs font-medium text-muted-foreground">Outstanding Interest</div>
                  <div className="text-base text-foreground">
                    MWK {formatCurrency(loan.outstanding_interest)}
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="text-xs font-medium text-muted-foreground">Payments Made</div>
                  <div className="text-base font-semibold text-foreground">
                    {loan.payments_made} / {loan.term_months}
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="text-xs font-medium text-muted-foreground">Payments Remaining</div>
                  <div className="text-base font-semibold text-foreground">
                    {loan.payments_remaining}
                  </div>
                </div>
              </div>
              
              {loan.days_overdue > 0 && (
                <div className="mt-6 p-4 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-lg">
                  <div className="flex items-start gap-3">
                    <AlertCircle className="h-5 w-5 text-red-600 mt-0.5" />
                    <div className="flex-1">
                      <div className="text-sm font-semibold text-red-900 dark:text-red-100 mb-1">
                        {loan.days_overdue} Days Overdue
                      </div>
                      <div className="text-xs text-red-800 dark:text-red-200">
                        This loan has overdue payments. Please follow up with the client.
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Repayment Schedules Card */}
          <Card className="shadow-sm">
          <CardHeader className="border-b">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-lg bg-purple-500/10">
                    <Receipt className="h-5 w-5 text-purple-600" />
                  </div>
                  <CardTitle>Repayment Schedule</CardTitle>
                </div>
                <div className="flex items-center gap-3 text-sm flex-wrap">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleRegenerateSchedule}
                    disabled={isRegeneratingSchedule || loadingSchedules}
                  >
                    <RefreshCw className={cn('h-4 w-4 mr-2', isRegeneratingSchedule && 'animate-spin')} />
                    {regenerateButtonLabel}
                  </Button>
                  {isBackdatedLoan && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleOpenPenaltyPreview}
                      disabled={isPenaltyPreviewLoading || loadingSchedules}
                    >
                      <Percent className={cn('h-4 w-4 mr-2', isPenaltyPreviewLoading && 'animate-pulse')} />
                      Calculate Penalties
                    </Button>
                  )}
                  <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-green-100 dark:bg-green-900/30">
                    <div className="w-2 h-2 rounded-full bg-green-500" />
                    <span className="font-medium text-green-800 dark:text-green-200">Paid: {paidSchedules}</span>
                  </div>
                  <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-yellow-100 dark:bg-yellow-900/30">
                    <div className="w-2 h-2 rounded-full bg-yellow-500" />
                    <span className="font-medium text-yellow-800 dark:text-yellow-200">Pending: {pendingSchedules + partialSchedules}</span>
                  </div>
                  {overdueSchedules > 0 && (
                    <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-red-100 dark:bg-red-900/30">
                      <div className="w-2 h-2 rounded-full bg-red-500" />
                      <span className="font-medium text-red-800 dark:text-red-200">Overdue: {overdueSchedules}</span>
                    </div>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent className="pt-6">
              {loadingSchedules ? (
                <div className="flex flex-col items-center justify-center py-12">
                  <Loader />
                  <div className="text-sm text-muted-foreground mt-4">Loading schedules...</div>
                </div>
              ) : schedules.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  <Receipt className="h-12 w-12 mx-auto mb-3 opacity-50" />
                  <p className="text-sm font-medium">No repayment schedules available</p>
                </div>
              ) : (
                <>
                  <div className="rounded-lg border overflow-hidden">
                    <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/50">
                        <TableHead className="font-semibold">Payment #</TableHead>
                        <TableHead className="font-semibold">Due Date</TableHead>
                        <TableHead className="text-right font-semibold">Principal</TableHead>
                        <TableHead className="text-right font-semibold">Interest</TableHead>
                        <TableHead className="text-right font-semibold">Total Amount</TableHead>
                        <TableHead className="text-right font-semibold">Balance After</TableHead>
                        <TableHead className="font-semibold">Status</TableHead>
                        <TableHead className="font-semibold">Paid Date</TableHead>
                        {isBackdatedLoan && <TableHead className="text-right font-semibold">Actions</TableHead>}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedSchedules.map((schedule) => (
                        <TableRow 
                          key={schedule.id}
                          className={cn(
                            "hover:bg-muted/50 transition-colors",
                            schedule.status === 'paid' && "bg-green-50/50 dark:bg-green-950/10",
                            schedule.status === 'overdue' && "bg-red-50/50 dark:bg-red-950/10"
                          )}
                        >
                          <TableCell className="font-medium">
                            #{schedule.payment_number}
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                              {formatScheduleDate(schedule.due_date)}
                            </div>
                          </TableCell>
                          <TableCell className="text-right font-medium">
                            MWK {formatCurrency(schedule.principal_amount)}
                          </TableCell>
                          <TableCell className="text-right font-medium">
                            MWK {formatCurrency(schedule.interest_amount)}
                          </TableCell>
                          <TableCell className="text-right font-bold text-primary">
                            MWK {formatCurrency(schedule.total_amount)}
                          </TableCell>
                          <TableCell className="text-right text-muted-foreground">
                            MWK {formatCurrency(schedule.balance_after_payment)}
                          </TableCell>
                          <TableCell>
                            <span className={cn(
                              'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium',
                              getScheduleStatusBadge(schedule.status)
                            )}>
                              {schedule.status === 'paid' && <CheckCircle className="h-3 w-3" />}
                              {schedule.status === 'overdue' && <XCircle className="h-3 w-3" />}
                              {schedule.status === 'pending' && <Clock className="h-3 w-3" />}
                              {schedule.status.charAt(0).toUpperCase() + schedule.status.slice(1)}
                            </span>
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {schedule.paid_date ? (
                              <div className="flex items-center gap-2">
                                <CheckCircle className="h-3.5 w-3.5 text-green-600" />
                                {formatScheduleDate(schedule.paid_date)}
                              </div>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </TableCell>
                          {isBackdatedLoan && (
                            <TableCell className="text-right">
                              <div className="flex justify-end gap-2">
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  disabled={schedule.status === 'paid' || !!rowActionLoading[schedule.id]}
                                  onClick={() => handleQuickMarkPaid(schedule)}
                                  title="Mark Paid"
                                  aria-label="Mark Paid"
                                >
                                  <CheckCircle className={cn('h-4 w-4', rowActionLoading[schedule.id] === 'paid' && 'animate-pulse')} />
                                </Button>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  disabled={schedule.status === 'paid' || !!rowActionLoading[schedule.id]}
                                  onClick={() => openNotPaidRepaymentForm(schedule)}
                                  title="Mark Not Paid"
                                  aria-label="Mark Not Paid"
                                >
                                  <XCircle className={cn('h-4 w-4', rowActionLoading[schedule.id] === 'unpaid' && 'animate-pulse')} />
                                </Button>
                              </div>
                            </TableCell>
                          )}
                        </TableRow>
                      ))}
                    </TableBody>
                    </Table>
                  </div>
                  <TablePagination
                    currentPage={scheduleCurrentPage}
                    totalPages={scheduleTotalPages}
                    totalItems={schedules.length}
                    itemsPerPage={scheduleItemsPerPage}
                    onPageChange={setScheduleCurrentPage}
                  />
                </>
              )}
            </CardContent>
          </Card>

          {/* Disbursement Information Card */}
          {loan.disbursement_date && (
            <Card className="shadow-sm">
              <CardHeader className="border-b">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-lg bg-emerald-500/10">
                    <CreditCard className="h-5 w-5 text-emerald-600" />
                  </div>
                  <CardTitle>Disbursement Information</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="pt-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                      <Calendar className="h-4 w-4" />
                      Disbursement Date
                    </div>
                    <div className="text-base font-semibold text-foreground">
                      {formatDate(loan.disbursement_date)}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                      <CreditCard className="h-4 w-4" />
                      Disbursement Method
                    </div>
                    <div className="text-base text-foreground">
                      {loan.disbursement_method
                        ? loan.disbursement_method.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase())
                        : 'N/A'}
                    </div>
                  </div>
                  {loan.disbursement_account && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                        <Wallet className="h-4 w-4" />
                        Disbursement Account
                      </div>
                      <div className="text-base text-foreground font-mono">{loan.disbursement_account}</div>
                    </div>
                  )}
                  {loan.disbursement_reference && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                        <FileText className="h-4 w-4" />
                        Reference Number
                      </div>
                      <div className="text-base text-foreground font-mono">{loan.disbursement_reference}</div>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Notes Card */}
          {(loan.notes || loan.internal_notes) && (
            <Card className="shadow-sm">
              <CardHeader className="border-b">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-lg bg-amber-500/10">
                    <FileText className="h-5 w-5 text-amber-600" />
                  </div>
                  <CardTitle>Notes</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="pt-6">
                <div className="space-y-6">
                  {loan.notes && (
                    <div>
                      <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground mb-3">
                        <User className="h-4 w-4" />
                        Client Notes
                      </div>
                      <div className="text-base p-4 bg-muted/50 rounded-lg border text-foreground leading-relaxed">
                        {loan.notes}
                      </div>
                    </div>
                  )}
                  {loan.internal_notes && (
                    <div>
                      <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground mb-3">
                        <Info className="h-4 w-4" />
                        Internal Notes
                      </div>
                      <div className="text-base p-4 bg-blue-50 dark:bg-blue-950/20 rounded-lg border border-blue-200 dark:border-blue-900 text-foreground leading-relaxed">
                        {loan.internal_notes}
                      </div>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Collateral Information Card */}
          {collaterals.length > 0 && (
            <Card className="shadow-sm">
              <CardHeader className="border-b">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-lg bg-blue-500/10">
                    <Shield className="h-5 w-5 text-blue-600" />
                  </div>
                  <CardTitle>Collateral Information</CardTitle>
                </div>
                <CardDescription>
                  {collaterals.length} collateral item(s) • Total Assessed Value: MWK {formatCurrency(collaterals.reduce((sum, c) => sum + c.assessed_value, 0))}
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-6">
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
                  {collaterals.some(c => !c.endorsed) && loan.status === 'pending' && (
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

          {/* Penalty Information Card */}
          <Card className="shadow-sm">
            <CardHeader className="border-b">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-orange-500/10">
                  <AlertTriangle className="h-5 w-5 text-orange-600" />
                </div>
                <CardTitle>Penalty Information</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="pt-6">
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <div className="text-sm text-muted-foreground">Accrued Penalties</div>
                    <div className="text-xl font-bold text-orange-600">
                      MWK {formatCurrency(loan.accrued_penalties || 0)}
                    </div>
                  </div>
                  <div>
                    <div className="text-sm text-muted-foreground">Penalty Rate</div>
                    <div className="text-lg font-semibold">{loan.penalty_rate || 5}%</div>
                  </div>
                  {loan.contractual_due_date && (
                    <div>
                      <div className="text-sm text-muted-foreground">Contractual Due Date</div>
                      <div className="text-base font-medium">{formatDate(loan.contractual_due_date)}</div>
                    </div>
                  )}
                  {loan.grace_period_end_date && (
                    <div>
                      <div className="text-sm text-muted-foreground">Grace Period End</div>
                      <div className="text-base font-medium">{formatDate(loan.grace_period_end_date)}</div>
                    </div>
                  )}
                </div>
                {penaltyAccruals.length > 0 ? (
                  <div className="mt-4">
                    <div className="text-sm font-semibold mb-2">Penalty Accrual History</div>
                    <div className="rounded-lg border overflow-hidden">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Date</TableHead>
                            <TableHead className="text-right">Outstanding Balance</TableHead>
                            <TableHead className="text-right">Penalty Amount</TableHead>
                            <TableHead className="text-right">Days Past Due</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {paginatedPenaltyAccruals.map((accrual) => (
                            <TableRow key={accrual.id}>
                              <TableCell>{formatDate(accrual.accrual_date)}</TableCell>
                            <TableCell className="text-right">
                              MWK {formatCurrency(Number(accrual.outstanding_balance || 0) + Number(loan?.accrued_penalties || 0))}
                            </TableCell>
                              <TableCell className="text-right font-semibold text-orange-600">MWK {formatCurrency(accrual.penalty_amount)}</TableCell>
                              <TableCell className="text-right">{accrual.days_past_due}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                    <TablePagination
                      currentPage={penaltyCurrentPage}
                      totalPages={penaltyTotalPages}
                      totalItems={penaltyAccruals.length}
                      itemsPerPage={penaltyItemsPerPage}
                      onPageChange={setPenaltyCurrentPage}
                    />
                  </div>
                ) : (
                  <div className="p-3 rounded-md border bg-muted/30 text-sm text-muted-foreground">
                    No penalty accruals recorded for this loan yet.
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Exposure Warning Card */}
          {hasReachedExposureThreshold && collaterals.length > 0 && (
            <Card className="shadow-sm border-orange-500">
              <CardHeader className="border-b bg-orange-50 dark:bg-orange-950/20">
                <div className="flex items-center gap-2">
                  <FileWarning className="h-5 w-5 text-orange-600" />
                  <CardTitle className="text-orange-900 dark:text-orange-100">Exposure Threshold Warning</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="pt-6">
                <div className="p-4 bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-900 rounded-lg">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="h-5 w-5 text-orange-600 mt-0.5" />
                    <div className="flex-1">
                      <div className="text-sm font-semibold text-orange-900 dark:text-orange-100 mb-2">
                        Loan exposure has reached 80% of collateral value
                      </div>
                      <div className="text-xs text-orange-800 dark:text-orange-200 space-y-1">
                        <div>Total Exposure: MWK {formatCurrency(effectiveTotalOutstanding)}</div>
                        <div>Total Collateral Value: MWK {formatCurrency(totalCollateralValue)}</div>
                      </div>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Notices Card */}
          {notices.length > 0 && (
            <Card className="shadow-sm">
              <CardHeader className="border-b">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-lg bg-red-500/10">
                    <Bell className="h-5 w-5 text-red-600" />
                  </div>
                  <CardTitle>Notices of Sale</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="pt-6">
                <div className="space-y-3">
                  {notices.map((notice) => (
                    <div key={notice.id} className="p-4 border rounded-lg">
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <div className="font-semibold capitalize">{notice.notice_type.replace('_', ' ')}</div>
                          <div className="text-sm text-muted-foreground mt-1">
                            Issued: {formatDate(notice.notice_date)}
                          </div>
                          <div className="text-sm mt-2">
                            <span className={cn(
                              'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium',
                              notice.delivery_status === 'delivered' ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200' :
                              notice.delivery_status === 'failed' ? 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200' :
                              'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200'
                            )}>
                              {notice.delivery_status}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Audit Logs Card */}
          {auditLogs.length > 0 && (
            <Card className="shadow-sm">
              <CardHeader className="border-b">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-lg bg-gray-500/10">
                    <History className="h-5 w-5 text-gray-600" />
                  </div>
                  <CardTitle>Audit Log</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="pt-6">
                <div className="space-y-3 max-h-96 overflow-y-auto">
                  {auditLogs.slice(0, 20).map((log) => (
                    <div key={log.id} className="p-3 border rounded-lg text-sm">
                      <div className="flex items-start justify-between mb-1">
                        <span className="font-semibold capitalize">{log.event_type.replace('_', ' ')}</span>
                        <span className="text-xs text-muted-foreground">{formatDateTime(log.created_at)}</span>
                      </div>
                      <div className="text-muted-foreground">{log.event_description}</div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
      </div>

      {/* Disbursement Modal */}
      <DisbursementModal
        isOpen={isDisbursementModalOpen}
        onClose={() => setIsDisbursementModalOpen(false)}
        onDisburse={handleDisbursementSubmit}
        loan={loan}
        effectiveDisbursementDate={effectiveDisbursementDate}
        isLoading={isDisbursing}
      />

      {/* Manual Default Modal */}
      {isDefaultModalOpen &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-start justify-center p-2 sm:items-center sm:p-4">
            <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={closeManualDefaultModal} />
            <Card className="relative z-10 w-[calc(100vw-1rem)] max-w-lg max-h-[95dvh] overflow-y-auto border-red-200 shadow-lg sm:max-h-[90vh]">
              <CardHeader>
                <CardTitle className="text-red-700">Mark Loan as Defaulted</CardTitle>
                <CardDescription>
                  This action is manual and should only be used by administrators after review.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                  You are about to set <span className="font-semibold">{loan.loan_number}</span> to defaulted.
                </div>

                <div className="space-y-2">
                  <Label htmlFor="default-confirm-text">Type DEFAULT to confirm</Label>
                  <Input
                    id="default-confirm-text"
                    value={defaultConfirmText}
                    onChange={(e) => setDefaultConfirmText(e.target.value)}
                    placeholder="DEFAULT"
                    disabled={isDefaulting}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="default-reason">Reason (optional)</Label>
                  <Textarea
                    id="default-reason"
                    value={defaultReason}
                    onChange={(e) => setDefaultReason(e.target.value)}
                    placeholder="Add context for audit trail"
                    rows={3}
                    disabled={isDefaulting}
                  />
                </div>

                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Button variant="outline" onClick={closeManualDefaultModal} disabled={isDefaulting} className="w-full sm:w-auto">
                    Cancel
                  </Button>
                  <Button
                    variant="destructive"
                    onClick={handleManualDefault}
                    disabled={isDefaulting || defaultConfirmText.trim().toUpperCase() !== 'DEFAULT'}
                    className="w-full sm:w-auto"
                  >
                    {isDefaulting ? 'Updating...' : 'Confirm Default'}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>,
          document.body
        )}

      {/* Not Paid Repayment Modal */}
      {notPaidFormSchedule &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-start justify-center p-2 sm:items-center sm:p-4">
            <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={closeNotPaidRepaymentForm} />
            <Card className="relative z-10 w-[calc(100vw-1rem)] max-w-lg max-h-[95dvh] overflow-y-auto shadow-lg sm:max-h-[90vh]">
              <CardHeader>
                <CardTitle>Record Repayment for Installment #{notPaidFormSchedule.payment_number}</CardTitle>
                <CardDescription>
                  Enter amount paid. Use 0 to mark this installment as not paid.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-md border bg-muted/20 p-3 text-sm">
                  <div>Due date: <span className="font-medium">{formatScheduleDate(notPaidFormSchedule.due_date)}</span></div>
                  <div className="mt-1">
                    Remaining balance: <span className="font-medium">MWK {formatCurrency(getRemainingScheduleAmount(notPaidFormSchedule))}</span>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="not-paid-amount">Amount Paid</Label>
                  <Input
                    id="not-paid-amount"
                    type="number"
                    min="0"
                    step="0.01"
                    value={notPaidAmountInput}
                    onChange={(e) => setNotPaidAmountInput(e.target.value)}
                    placeholder="0.00"
                    disabled={!!rowActionLoading[notPaidFormSchedule.id]}
                  />
                  {notPaidFormError && <p className="text-sm text-destructive">{notPaidFormError}</p>}
                </div>

                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Button
                    variant="outline"
                    onClick={closeNotPaidRepaymentForm}
                    disabled={!!rowActionLoading[notPaidFormSchedule.id]}
                    className="w-full sm:w-auto"
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={handleQuickMarkNotPaid}
                    disabled={!!rowActionLoading[notPaidFormSchedule.id]}
                    className="w-full sm:w-auto"
                  >
                    {rowActionLoading[notPaidFormSchedule.id] ? 'Saving...' : 'Save'}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>,
          document.body
        )}

      {/* Penalty Projection Modal */}
      {isPenaltyPreviewOpen &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-start justify-center p-2 sm:items-center sm:p-4">
            <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={closePenaltyPreview} />
            <Card className="relative z-10 w-[calc(100vw-1rem)] max-w-4xl max-h-[95dvh] overflow-hidden shadow-lg sm:max-h-[90vh]">
              <CardHeader>
                <CardTitle>Monthly Penalty Projection</CardTitle>
                <CardDescription>
                  Preview monthly penalty calculation for this backdated loan before applying.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 overflow-y-auto max-h-[70dvh]">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-md border bg-muted/20 p-3 text-sm">
                    <div className="text-muted-foreground">Period</div>
                    <div className="font-medium">
                      {penaltyPreviewSummary
                        ? `${formatMonthYear(penaltyPreviewSummary.startMonth)} - ${formatMonthYear(penaltyPreviewSummary.endMonth)}`
                        : '—'}
                    </div>
                  </div>
                  <div className="rounded-md border bg-muted/20 p-3 text-sm">
                    <div className="text-muted-foreground">Existing Penalties</div>
                    <div className="font-medium">MWK {formatCurrency(penaltyPreviewSummary?.existingTotal || 0)}</div>
                  </div>
                  <div className="rounded-md border bg-muted/20 p-3 text-sm">
                    <div className="text-muted-foreground">Expected Additional</div>
                    <div className="font-semibold text-primary">MWK {formatCurrency(penaltyPreviewSummary?.expectedAdditional || 0)}</div>
                  </div>
                </div>

                {isPenaltyPreviewLoading ? (
                  <div className="flex flex-col items-center justify-center py-10">
                    <Loader />
                    <p className="mt-3 text-sm text-muted-foreground">Preparing monthly calculation...</p>
                  </div>
                ) : penaltyPreviewError ? (
                  <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
                    {penaltyPreviewError}
                  </div>
                ) : (
                  <div className="rounded-lg border overflow-hidden">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-muted/50">
                          <TableHead>Month</TableHead>
                          <TableHead>Evaluation Date</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead className="text-right">Rate</TableHead>
                          <TableHead className="text-right">Days Past Due</TableHead>
                          <TableHead className="text-right">Expected Penalty</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {penaltyPreviewRows.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                              No monthly rows available for projection.
                            </TableCell>
                          </TableRow>
                        ) : (
                          penaltyPreviewRows.map((row) => (
                            <TableRow key={`${row.month_key}-${row.accrual_date}`}>
                              <TableCell>{formatMonthYear(row.accrual_date)}</TableCell>
                              <TableCell>{formatScheduleDate(row.accrual_date)}</TableCell>
                              <TableCell>
                                <span className={cn(
                                  'inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium',
                                  row.status === 'existing' && 'bg-emerald-100 text-emerald-800',
                                  row.status === 'to_accrue' && 'bg-blue-100 text-blue-800',
                                  row.status === 'not_due' && 'bg-gray-100 text-gray-800'
                                )}>
                                  {row.status === 'existing' ? 'Existing' : row.status === 'to_accrue' ? 'To Accrue' : 'Not Due'}
                                </span>
                              </TableCell>
                              <TableCell className="text-right">{row.penalty_rate ? `${row.penalty_rate}%` : '—'}</TableCell>
                              <TableCell className="text-right">{row.days_past_due || 0}</TableCell>
                              <TableCell className="text-right font-medium">MWK {formatCurrency(row.expected_penalty || 0)}</TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </div>
                )}

                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Button
                    variant="outline"
                    onClick={closePenaltyPreview}
                    disabled={isPenaltyPreviewLoading || isCalculatePenaltiesLoading}
                    className="w-full sm:w-auto"
                  >
                    Close
                  </Button>
                  <Button
                    onClick={handleCalculatePenalties}
                    disabled={isPenaltyPreviewLoading || isCalculatePenaltiesLoading || !!penaltyPreviewError}
                    className="w-full sm:w-auto"
                  >
                    {isCalculatePenaltiesLoading ? 'Calculating...' : 'Apply Calculation'}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>,
          document.body
        )}
    </div>
  );
}
