import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Checkbox } from '@/components/ui/checkbox';
import { Copy, Paperclip, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from '@/lib/toast';
import type { CreateRepaymentData } from '@/lib/repayments';
import { fetchLoans, type LoanWithRelations } from '@/lib/loans';
import { fetchRepaymentSchedules, type RepaymentScheduleWithRelations } from '@/lib/repayments';
import { getLoanOutstandingBreakdown } from '@/lib/loanMath';

interface RepaymentFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CreateRepaymentData & { batch_items?: CreateRepaymentData[] }, attachments?: File[]) => Promise<void>;
  isLoading?: boolean;
}

type StepType = 'loan' | 'allocation' | 'details' | 'review';

const STEPS: { id: StepType; label: string }[] = [
  { id: 'loan', label: 'Select Loan' },
  { id: 'allocation', label: 'Allocate Payment' },
  { id: 'details', label: 'Payment Details' },
  { id: 'review', label: 'Review & Submit' },
];

export function RepaymentFormModal({
  isOpen,
  onClose,
  onSubmit,
  isLoading = false,
}: RepaymentFormModalProps) {
  const formatFigure = (value: number): string =>
    Number(value || 0).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  const parseFigure = (value: string): number => {
    const cleaned = value.replace(/,/g, '').trim();
    if (!cleaned) return 0;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
  };

  const [currentStep, setCurrentStep] = useState(0);
  const [formData, setFormData] = useState<CreateRepaymentData>({
    loan_id: '',
    schedule_id: null,
    payment_date: new Date().toISOString().split('T')[0],
    amount: 0,
    principal_amount: 0,
    interest_amount: 0,
    penalty_amount: 0,
    payment_method: 'cash',
    reference_number: null,
    receipt_number: null,
    notes: null,
    status: 'pending',
  });

  const [loans, setLoans] = useState<LoanWithRelations[]>([]);
  const [schedules, setSchedules] = useState<RepaymentScheduleWithRelations[]>([]);
  const [attachments, setAttachments] = useState<File[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [scheduleSelectionMode, setScheduleSelectionMode] = useState<'auto' | 'multiple' | 'full_loan'>('auto');
  const [selectedScheduleIds, setSelectedScheduleIds] = useState<string[]>([]);

  const selectedLoan = loans.find((loan) => loan.id === formData.loan_id) || null;
  const selectedSchedule = schedules.find((schedule) => schedule.id === formData.schedule_id) || null;
  const activeStepId = STEPS[currentStep]?.id;
  const isFirstStep = currentStep === 0;
  const isLastStep = currentStep === STEPS.length - 1;
  const stepProgress = ((currentStep + 1) / STEPS.length) * 100;

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      setCurrentStep(0);
      void loadLoans();
      setFormData({
        loan_id: '',
        schedule_id: null,
        payment_date: new Date().toISOString().split('T')[0],
        amount: 0,
        principal_amount: 0,
        interest_amount: 0,
        penalty_amount: 0,
        payment_method: 'cash',
        reference_number: null,
        receipt_number: null,
        notes: null,
        status: 'pending',
      });
      setErrors({});
      setAttachments([]);
      setScheduleSelectionMode('auto');
      setSelectedScheduleIds([]);
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  useEffect(() => {
    if (formData.loan_id) {
      void loadSchedules(formData.loan_id);
    } else {
      setSchedules([]);
      setFormData((prev) => ({ ...prev, schedule_id: null }));
      setScheduleSelectionMode('auto');
      setSelectedScheduleIds([]);
    }
  }, [formData.loan_id]);

  const loadLoans = async () => {
    const { data } = await fetchLoans();
    if (data) {
      setLoans(data.filter((loan) => ['active', 'grace_period', 'penalized'].includes(loan.status)));
    }
  };

  const loadSchedules = async (loanId: string) => {
    const { data } = await fetchRepaymentSchedules(loanId);
    if (data) {
      setSchedules(data.filter((schedule) => schedule.status !== 'paid'));
    }
  };

  const copyOutstandingValue = async (label: string, value: number) => {
    try {
      await navigator.clipboard.writeText(formatFigure(value));
      toast.success(`${label} copied`);
    } catch {
      toast.error(`Failed to copy ${label.toLowerCase()}`);
    }
  };

  const roundTo2 = (value: number): number => Math.round(value * 100) / 100;
  const {
    outstandingPrincipal,
    outstandingInterest,
    outstandingPenalties,
    fullCycleOutstanding,
  } = getLoanOutstandingBreakdown(selectedLoan);

  const getRemainingScheduleAmounts = (schedule: RepaymentScheduleWithRelations) => {
    const totalAmount = Number(schedule.total_amount || 0);
    const paidAmount = Number(schedule.paid_amount || 0);
    const remainingAmount = Math.max(totalAmount - paidAmount, 0);

    if (totalAmount <= 0) {
      return { principal: 0, interest: 0, penalty: 0 };
    }

    const principal = Math.max(
      Number(schedule.principal_amount || 0) - ((paidAmount * Number(schedule.principal_amount || 0)) / totalAmount),
      0
    );
    const interest = Math.max(
      Number(schedule.interest_amount || 0) - ((paidAmount * Number(schedule.interest_amount || 0)) / totalAmount),
      0
    );
    const penalty = Math.max(
      Number(schedule.penalty_amount || 0) - ((paidAmount * Number(schedule.penalty_amount || 0)) / totalAmount),
      0
    );

    if (remainingAmount <= 0) {
      return { principal: 0, interest: 0, penalty: 0 };
    }

    return {
      principal: roundTo2(principal),
      interest: roundTo2(interest),
      penalty: roundTo2(penalty),
    };
  };

  const getDefaultSchedule = (rows: RepaymentScheduleWithRelations[], paymentDate: string) => {
    if (rows.length === 0) return null;
    const sorted = [...rows].sort((a, b) => {
      const dueA = new Date(a.due_date).getTime();
      const dueB = new Date(b.due_date).getTime();
      if (dueA !== dueB) return dueA - dueB;
      return a.payment_number - b.payment_number;
    });
    const firstDueNow = sorted.find((row) => row.due_date <= paymentDate);
    return firstDueNow || sorted[0];
  };

  const getLoanOutstandingFallback = (loanId: string) => {
    const loan = loans.find((item) => item.id === loanId);
    return {
      principal: roundTo2(Number(loan?.outstanding_principal || 0)),
      interest: roundTo2(Number(loan?.outstanding_interest || 0)),
      penalty: roundTo2(Number(loan?.accrued_penalties || 0)),
    };
  };

  const buildValidationErrors = (): Record<string, string> => {
    const newErrors: Record<string, string> = {};

    if (!formData.loan_id) {
      newErrors.loan_id = 'Loan is required';
    }
    if (!formData.payment_date) {
      newErrors.payment_date = 'Payment date is required';
    }
    if (formData.amount <= 0) {
      newErrors.amount = 'Amount must be greater than 0';
    }
    if (formData.principal_amount < 0) {
      newErrors.principal_amount = 'Principal amount cannot be negative';
    }
    if (formData.interest_amount < 0) {
      newErrors.interest_amount = 'Interest amount cannot be negative';
    }
    if ((formData.penalty_amount || 0) < 0) {
      newErrors.penalty_amount = 'Penalty amount cannot be negative';
    }
    if (scheduleSelectionMode === 'multiple' && selectedScheduleIds.length === 0) {
      newErrors.schedule_id = 'Select at least one repayment schedule';
    }

    const calculatedTotal = formData.principal_amount + formData.interest_amount + (formData.penalty_amount || 0);
    if (Math.abs(formData.amount - calculatedTotal) > 0.01) {
      newErrors.amount = `Amount must equal principal (${formData.principal_amount}) + interest (${formData.interest_amount}) + penalty (${formData.penalty_amount || 0}) = ${roundTo2(calculatedTotal)}`;
    }

    return newErrors;
  };

  const validateStep = (stepIndex: number): boolean => {
    const stepId = STEPS[stepIndex]?.id;
    const allErrors = buildValidationErrors();
    const relevantFields: Record<StepType, string[]> = {
      loan: ['loan_id'],
      allocation: ['payment_date', 'amount', 'principal_amount', 'interest_amount', 'penalty_amount', 'schedule_id'],
      details: [],
      review: Object.keys(allErrors),
    };

    const stepFields = relevantFields[stepId as StepType] || [];
    const stepErrors: Record<string, string> = {};
    stepFields.forEach((field) => {
      if (allErrors[field]) {
        stepErrors[field] = allErrors[field];
      }
    });

    setErrors((prev) => ({
      ...prev,
      ...stepErrors,
    }));

    return Object.keys(stepErrors).length === 0;
  };

  const handleNext = () => {
    if (!validateStep(currentStep)) return;
    if (currentStep < STEPS.length - 1) {
      setCurrentStep((prev) => prev + 1);
    }
  };

  const handlePrevious = () => {
    if (currentStep > 0) {
      setCurrentStep((prev) => prev - 1);
    }
  };

  const handleFinalSubmit = async () => {
    const validationErrors = buildValidationErrors();
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) {
      return;
    }

    if (scheduleSelectionMode === 'multiple') {
      const selectedRows = schedules
        .filter((row) => selectedScheduleIds.includes(row.id))
        .sort((a, b) => {
          const dueCompare = new Date(a.due_date).getTime() - new Date(b.due_date).getTime();
          if (dueCompare !== 0) return dueCompare;
          return a.payment_number - b.payment_number;
        });

      const loan = loans.find((item) => item.id === formData.loan_id);
      const accruedPenalty = Number(loan?.accrued_penalties || 0);
      const totalSelectedPenalty = selectedRows.reduce((sum, row) => sum + Number(getRemainingScheduleAmounts(row).penalty || 0), 0);
      const extraLoanPenalty = roundTo2(Math.max(0, accruedPenalty - totalSelectedPenalty));

      const batchItems: CreateRepaymentData[] = selectedRows.map((row, index) => {
        const remaining = getRemainingScheduleAmounts(row);
        const penalty = roundTo2(remaining.penalty + (index === 0 ? extraLoanPenalty : 0));
        const amount = roundTo2(remaining.principal + remaining.interest + penalty);

        return {
          loan_id: formData.loan_id,
          schedule_id: row.id,
          payment_date: formData.payment_date,
          amount,
          principal_amount: roundTo2(remaining.principal),
          interest_amount: roundTo2(remaining.interest),
          penalty_amount: penalty,
          payment_method: formData.payment_method,
          reference_number: formData.reference_number || null,
          receipt_number: formData.receipt_number || null,
          notes: formData.notes || null,
          status: 'pending',
        };
      });

      await onSubmit(
        {
          ...formData,
          schedule_id: null,
          batch_items: batchItems,
        },
        attachments
      );
      return;
    }

    await onSubmit(formData, attachments);
  };

  useEffect(() => {
    const total = roundTo2(formData.principal_amount + formData.interest_amount + (formData.penalty_amount || 0));
    setFormData((prev) => ({ ...prev, amount: total }));
  }, [formData.principal_amount, formData.interest_amount, formData.penalty_amount]);

  useEffect(() => {
    if (!formData.loan_id) return;

    const loan = loans.find((item) => item.id === formData.loan_id);
    const accruedPenalty = Number(loan?.accrued_penalties || 0);

    if (scheduleSelectionMode === 'full_loan') {
      const fallback = getLoanOutstandingFallback(formData.loan_id);
      setFormData((prev) => ({
        ...prev,
        schedule_id: null,
        principal_amount: fallback.principal,
        interest_amount: fallback.interest,
        penalty_amount: fallback.penalty || roundTo2(accruedPenalty),
      }));
      return;
    }

    if (scheduleSelectionMode === 'multiple') {
      const selectedRows = schedules.filter((row) => selectedScheduleIds.includes(row.id));
      if (selectedRows.length > 0) {
        const totals = selectedRows.reduce(
          (acc, row) => {
            const remaining = getRemainingScheduleAmounts(row);
            return {
              principal: acc.principal + remaining.principal,
              interest: acc.interest + remaining.interest,
              penalty: acc.penalty + remaining.penalty,
            };
          },
          { principal: 0, interest: 0, penalty: 0 }
        );

        setFormData((prev) => ({
          ...prev,
          schedule_id: null,
          principal_amount: roundTo2(totals.principal),
          interest_amount: roundTo2(totals.interest),
          penalty_amount: roundTo2(Math.max(accruedPenalty, totals.penalty)),
        }));
      } else {
        setFormData((prev) => ({
          ...prev,
          schedule_id: null,
          principal_amount: 0,
          interest_amount: 0,
          penalty_amount: roundTo2(accruedPenalty),
        }));
      }
      return;
    }

    if (formData.schedule_id && schedules.length > 0) {
      const schedule = schedules.find((s) => s.id === formData.schedule_id);
      if (!schedule) return;
      const remaining = getRemainingScheduleAmounts(schedule);

      setFormData((prev) => ({
        ...prev,
        principal_amount: remaining.principal,
        interest_amount: remaining.interest,
        penalty_amount: roundTo2(Math.max(accruedPenalty, remaining.penalty)),
      }));
      return;
    }

    const defaultSchedule = getDefaultSchedule(schedules, formData.payment_date);
    if (defaultSchedule) {
      const remaining = getRemainingScheduleAmounts(defaultSchedule);
      setFormData((prev) => ({
        ...prev,
        schedule_id: prev.schedule_id || defaultSchedule.id,
        principal_amount: remaining.principal,
        interest_amount: remaining.interest,
        penalty_amount: roundTo2(Math.max(accruedPenalty, remaining.penalty)),
      }));
      return;
    }

    const fallback = getLoanOutstandingFallback(formData.loan_id);
    setFormData((prev) => ({
      ...prev,
      principal_amount: fallback.principal,
      interest_amount: fallback.interest,
      penalty_amount: fallback.penalty || roundTo2(accruedPenalty),
    }));
  }, [formData.loan_id, formData.schedule_id, formData.payment_date, schedules, loans, scheduleSelectionMode, selectedScheduleIds]);

  const loanDisplayName = useMemo(() => {
    if (!selectedLoan) return '-';
    const isGroupLoan = selectedLoan.product?.type === 'group' || selectedLoan.application?.group_name;
    if (isGroupLoan && selectedLoan.application?.group_name) {
      return selectedLoan.application.group_name;
    }
    return `${selectedLoan.client.first_name} ${selectedLoan.client.last_name}`;
  }, [selectedLoan]);
  const hasMultipleRepayments = Number(selectedLoan?.term_months || 0) > 1;
  const monthlyRepaymentAmount = Number(selectedLoan?.monthly_payment || 0);
  const remainingInstallments = Math.max(
    0,
    Number(selectedLoan?.payments_remaining ?? selectedLoan?.term_months ?? 0)
  );

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && !isLoading) {
      onClose();
    }
  };

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={handleBackdropClick}
    >
      <Card
        className="grid h-[92vh] w-full max-w-3xl grid-rows-[auto_minmax(0,1fr)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <CardHeader className="border-b bg-muted/20">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Record Repayment</CardTitle>
              <CardDescription>Multi-step repayment capture workflow</CardDescription>
            </div>
            <Button variant="ghost" size="icon" onClick={onClose} disabled={isLoading}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>

        <CardContent className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)_auto] p-0">
          <div className="border-b bg-muted/20 px-6 py-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="text-sm font-medium">
                Step {currentStep + 1} of {STEPS.length}: {STEPS[currentStep]?.label}
              </p>
              <span className="text-xs text-muted-foreground">{Math.round(stepProgress)}% complete</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full bg-primary transition-all duration-300" style={{ width: `${stepProgress}%` }} />
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {STEPS.map((step, index) => (
                <span
                  key={step.id}
                  className={cn(
                    'inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium',
                    index < currentStep
                      ? 'border-primary/20 bg-primary/10 text-primary'
                      : index === currentStep
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-background text-muted-foreground'
                  )}
                >
                  {index < currentStep ? 'Done' : `Step ${index + 1}`} · {step.label}
                </span>
              ))}
            </div>
          </div>

          <form
            className="min-h-0 overflow-y-auto px-6 py-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (isLastStep) {
                void handleFinalSubmit();
              }
            }}
          >
            {activeStepId === 'loan' && (
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="loan_id">Loan *</FieldLabel>
                  <SearchableSelect
                    options={loans.map((loan) => {
                      const isGroupLoan = loan.product?.type === 'group' || loan.application?.group_name;
                      const displayName = isGroupLoan && loan.application?.group_name
                        ? loan.application.group_name
                        : `${loan.client.first_name} ${loan.client.last_name}`;

                      return {
                        value: loan.id,
                        label: `${loan.loan_number} - ${displayName}`,
                      };
                    })}
                    value={formData.loan_id}
                    onValueChange={(value) => {
                      const fallback = getLoanOutstandingFallback(value);
                      setFormData((prev) => ({
                        ...prev,
                        loan_id: value,
                        schedule_id: null,
                        principal_amount: fallback.principal,
                        interest_amount: fallback.interest,
                        penalty_amount: fallback.penalty,
                      }));
                      setSelectedScheduleIds([]);
                      setScheduleSelectionMode('auto');
                      setErrors((prev) => ({ ...prev, loan_id: '' }));
                    }}
                    placeholder="Select a loan"
                    searchPlaceholder="Search loans..."
                    error={!!errors.loan_id}
                  />
                  {errors.loan_id && <p className="mt-1 text-sm text-destructive">{errors.loan_id}</p>}
                </Field>

                {selectedLoan && (
                  <div className="space-y-3">
                    {hasMultipleRepayments && (
                      <Card className="border-primary/30 bg-primary/5">
                        <CardHeader className="pb-3">
                          <CardTitle className="text-base">Monthly Repayments</CardTitle>
                          <CardDescription>
                            Installment guidance for multi-repayment loans.
                          </CardDescription>
                        </CardHeader>
                        <CardContent className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                          <div className="rounded-md border bg-background p-2.5">
                            <div className="mb-1 flex items-center justify-between">
                              <p className="text-xs text-muted-foreground">Monthly Installment</p>
                              <Button
                                type="button"
                                variant="ghost"
                                className="h-6 w-6 p-0"
                                aria-label="Copy monthly installment"
                                title="Copy monthly installment"
                                onClick={() =>
                                  void copyOutstandingValue('Monthly Installment', monthlyRepaymentAmount)
                                }
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                            <p className="font-medium">{formatFigure(monthlyRepaymentAmount)}</p>
                          </div>
                          <div className="rounded-md border bg-background p-2.5">
                            <p className="mb-1 text-xs text-muted-foreground">Installments Remaining</p>
                            <p className="font-medium">{remainingInstallments}</p>
                          </div>
                          <div className="rounded-md border bg-background p-2.5">
                            <p className="mb-1 text-xs text-muted-foreground">Next Payment Date</p>
                            <p className="font-medium">
                              {selectedLoan.next_payment_date
                                ? new Date(selectedLoan.next_payment_date).toLocaleDateString()
                                : '-'}
                            </p>
                          </div>
                        </CardContent>
                      </Card>
                    )}

                    <Card className="border-primary/30 bg-primary/5">
                      <CardHeader className="pb-3">
                        <CardTitle className="text-base">Remaining Outstanding (Full Loan Cycle)</CardTitle>
                        <CardDescription>
                          Current unpaid balance for this loan across principal, interest, and penalties.
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <div className="rounded-md border bg-background p-3">
                          <p className="text-xs uppercase tracking-wide text-muted-foreground">Total Outstanding</p>
                          <p className="text-2xl font-semibold">{formatFigure(fullCycleOutstanding)}</p>
                        </div>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                          <div className="rounded-md border bg-background p-2.5">
                            <div className="mb-1 flex items-center justify-between">
                              <p className="text-xs text-muted-foreground">Principal</p>
                              <Button
                                type="button"
                                variant="ghost"
                                className="h-6 w-6 p-0"
                                aria-label="Copy principal amount"
                                title="Copy principal amount"
                                onClick={() =>
                                  void copyOutstandingValue('Principal', outstandingPrincipal)
                                }
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                            <p className="font-medium">{formatFigure(outstandingPrincipal)}</p>
                          </div>
                          <div className="rounded-md border bg-background p-2.5">
                            <div className="mb-1 flex items-center justify-between">
                              <p className="text-xs text-muted-foreground">Interest</p>
                              <Button
                                type="button"
                                variant="ghost"
                                className="h-6 w-6 p-0"
                                aria-label="Copy interest amount"
                                title="Copy interest amount"
                                onClick={() =>
                                  void copyOutstandingValue('Interest', outstandingInterest)
                                }
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                            <p className="font-medium">{formatFigure(outstandingInterest)}</p>
                          </div>
                          <div className="rounded-md border bg-background p-2.5">
                            <div className="mb-1 flex items-center justify-between">
                              <p className="text-xs text-muted-foreground">Penalties</p>
                              <Button
                                type="button"
                                variant="ghost"
                                className="h-6 w-6 p-0"
                                aria-label="Copy penalties amount"
                                title="Copy penalties amount"
                                onClick={() =>
                                  void copyOutstandingValue('Penalties', outstandingPenalties)
                                }
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                            <p className="font-medium">{formatFigure(outstandingPenalties)}</p>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                )}
              </FieldGroup>
            )}

            {activeStepId === 'allocation' && (
              <FieldGroup>
                {formData.loan_id && schedules.length > 0 && (
                  <Field>
                    <FieldLabel htmlFor="schedule_id">Repayment Schedule (Optional)</FieldLabel>
                    <Select
                      value={
                        scheduleSelectionMode === 'full_loan'
                          ? 'full_loan'
                          : scheduleSelectionMode === 'multiple'
                          ? 'multiple'
                          : (formData.schedule_id || undefined)
                      }
                      onValueChange={(value) => {
                        if (value === 'full_loan') {
                          const fallback = getLoanOutstandingFallback(formData.loan_id);
                          setScheduleSelectionMode('full_loan');
                          setFormData((prev) => ({
                            ...prev,
                            schedule_id: null,
                            principal_amount: fallback.principal,
                            interest_amount: fallback.interest,
                            penalty_amount: fallback.penalty,
                          }));
                          return;
                        }

                        if (value === 'multiple') {
                          setScheduleSelectionMode('multiple');
                          setFormData((prev) => ({ ...prev, schedule_id: null }));
                          setErrors((prev) => ({ ...prev, schedule_id: '' }));
                          return;
                        }

                        setScheduleSelectionMode('auto');
                        setSelectedScheduleIds([]);
                        setFormData((prev) => ({ ...prev, schedule_id: value }));
                      }}
                    >
                      <SelectTrigger id="schedule_id">
                        <SelectValue placeholder="Select a schedule (optional)" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="full_loan">Full Loan Balance</SelectItem>
                        <SelectItem value="multiple">Multiple Schedules</SelectItem>
                        {schedules.map((schedule) => (
                          <SelectItem key={schedule.id} value={schedule.id}>
                            Payment #{schedule.payment_number} - Due: {new Date(schedule.due_date).toLocaleDateString()} - {formatFigure(Number(schedule.total_amount || 0))}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {scheduleSelectionMode === 'multiple' && (
                      <div className="mt-3 space-y-2 rounded-md border bg-muted/20 p-3">
                        <div className="flex items-center justify-between">
                          <p className="text-xs uppercase tracking-wide text-muted-foreground">Select schedules to pay</p>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={() => {
                              if (selectedScheduleIds.length === schedules.length) {
                                setSelectedScheduleIds([]);
                                return;
                              }
                              setSelectedScheduleIds(schedules.map((row) => row.id));
                            }}
                          >
                            {selectedScheduleIds.length === schedules.length ? 'Clear all' : 'Select all'}
                          </Button>
                        </div>
                        <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                          {schedules.map((schedule) => {
                            const checked = selectedScheduleIds.includes(schedule.id);
                            const remaining = getRemainingScheduleAmounts(schedule);
                            const total = roundTo2(remaining.principal + remaining.interest + remaining.penalty);

                            return (
                              <label key={schedule.id} className="flex cursor-pointer items-start gap-2 rounded-md border bg-background p-2">
                                <Checkbox
                                  checked={checked}
                                  onCheckedChange={(nextChecked) => {
                                    setSelectedScheduleIds((prev) => {
                                      if (nextChecked) return Array.from(new Set([...prev, schedule.id]));
                                      return prev.filter((id) => id !== schedule.id);
                                    });
                                  }}
                                />
                                <span className="text-sm">
                                  #{schedule.payment_number} · Due {new Date(schedule.due_date).toLocaleDateString()} · {formatFigure(total)}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                        {errors.schedule_id && <p className="text-sm text-destructive">{errors.schedule_id}</p>}
                      </div>
                    )}
                  </Field>
                )}

                <Field>
                  <FieldLabel htmlFor="payment_date">Payment Date *</FieldLabel>
                  <Input
                    id="payment_date"
                    type="date"
                    value={formData.payment_date}
                    onChange={(e) => {
                      setFormData((prev) => ({ ...prev, payment_date: e.target.value }));
                      setErrors((prev) => ({ ...prev, payment_date: '' }));
                    }}
                    className={cn(errors.payment_date && 'border-destructive')}
                  />
                  {errors.payment_date && <p className="mt-1 text-sm text-destructive">{errors.payment_date}</p>}
                </Field>

                <Field>
                  <FieldLabel htmlFor="amount">Total Amount *</FieldLabel>
                  <Input
                    id="amount"
                    type="text"
                    inputMode="decimal"
                    value={formatFigure(formData.amount || 0)}
                    readOnly
                    className={cn(errors.amount && 'border-destructive')}
                  />
                  <p className="mt-1 text-xs text-muted-foreground">Auto-calculated from principal + interest + penalty</p>
                  {errors.amount && <p className="mt-1 text-sm text-destructive">{errors.amount}</p>}
                </Field>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <Field>
                    <FieldLabel htmlFor="principal_amount">Principal Amount *</FieldLabel>
                    <Input
                      id="principal_amount"
                      type="text"
                      inputMode="decimal"
                      value={formatFigure(formData.principal_amount || 0)}
                      onChange={(e) => {
                        const principal = parseFigure(e.target.value);
                        setFormData((prev) => ({ ...prev, principal_amount: principal }));
                        setErrors((prev) => ({ ...prev, principal_amount: '' }));
                      }}
                      className={cn(errors.principal_amount && 'border-destructive')}
                    />
                    {errors.principal_amount && <p className="mt-1 text-sm text-destructive">{errors.principal_amount}</p>}
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="interest_amount">Interest Amount *</FieldLabel>
                    <Input
                      id="interest_amount"
                      type="text"
                      inputMode="decimal"
                      value={formatFigure(formData.interest_amount || 0)}
                      onChange={(e) => {
                        const interest = parseFigure(e.target.value);
                        setFormData((prev) => ({ ...prev, interest_amount: interest }));
                        setErrors((prev) => ({ ...prev, interest_amount: '' }));
                      }}
                      className={cn(errors.interest_amount && 'border-destructive')}
                    />
                    {errors.interest_amount && <p className="mt-1 text-sm text-destructive">{errors.interest_amount}</p>}
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="penalty_amount">Penalty Amount</FieldLabel>
                    <Input
                      id="penalty_amount"
                      type="text"
                      inputMode="decimal"
                      value={formatFigure(formData.penalty_amount || 0)}
                      onChange={(e) => {
                        const penalty = parseFigure(e.target.value);
                        setFormData((prev) => ({ ...prev, penalty_amount: penalty }));
                        setErrors((prev) => ({ ...prev, penalty_amount: '' }));
                      }}
                      className={cn(errors.penalty_amount && 'border-destructive')}
                    />
                    {errors.penalty_amount && <p className="mt-1 text-sm text-destructive">{errors.penalty_amount}</p>}
                  </Field>
                </div>
              </FieldGroup>
            )}

            {activeStepId === 'details' && (
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="payment_method">Payment Method *</FieldLabel>
                  <Select
                    value={formData.payment_method}
                    onValueChange={(value: CreateRepaymentData['payment_method']) =>
                      setFormData((prev) => ({ ...prev, payment_method: value }))
                    }
                  >
                    <SelectTrigger id="payment_method">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="cash">Cash</SelectItem>
                      <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                      <SelectItem value="mobile_money">Mobile Money</SelectItem>
                      <SelectItem value="cheque">Cheque</SelectItem>
                      <SelectItem value="payroll_deduction">Payroll Deduction</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>

                <Field>
                  <FieldLabel htmlFor="reference_number">Reference Number</FieldLabel>
                  <Input
                    id="reference_number"
                    value={formData.reference_number || ''}
                    onChange={(e) => setFormData((prev) => ({ ...prev, reference_number: e.target.value || null }))}
                    placeholder="Transaction reference"
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="receipt_number">Receipt Number</FieldLabel>
                  <Input
                    id="receipt_number"
                    value={formData.receipt_number || ''}
                    onChange={(e) => setFormData((prev) => ({ ...prev, receipt_number: e.target.value || null }))}
                    placeholder="Receipt number"
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="notes">Notes</FieldLabel>
                  <textarea
                    id="notes"
                    className="flex min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                    value={formData.notes || ''}
                    onChange={(e) => setFormData((prev) => ({ ...prev, notes: e.target.value || null }))}
                    placeholder="Additional notes"
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="repayment_attachments">Attachments (Optional)</FieldLabel>
                  <Input
                    id="repayment_attachments"
                    type="file"
                    multiple
                    onChange={(e) => setAttachments(Array.from(e.target.files || []))}
                    accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.gif"
                  />
                  {attachments.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {attachments.map((file) => (
                        <div key={`${file.name}-${file.size}`} className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Paperclip className="h-3 w-3" />
                          <span>{file.name}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </Field>
              </FieldGroup>
            )}

            {activeStepId === 'review' && (
              <FieldGroup>
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Repayment Summary</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Loan</span>
                      <span className="font-medium text-right">{selectedLoan?.loan_number || '-'}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Client / Group</span>
                      <span className="font-medium text-right">{loanDisplayName}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Schedule</span>
                      <span className="font-medium text-right">
                        {scheduleSelectionMode === 'full_loan'
                          ? 'Full loan balance'
                          : scheduleSelectionMode === 'multiple'
                          ? `Multiple schedules (${selectedScheduleIds.length})`
                          : selectedSchedule
                          ? `#${selectedSchedule.payment_number} (${new Date(selectedSchedule.due_date).toLocaleDateString()})`
                          : 'None'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Payment Date</span>
                      <span className="font-medium text-right">{formData.payment_date || '-'}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 rounded-md border bg-muted/20 p-3">
                      <div>
                        <p className="text-xs text-muted-foreground">Principal</p>
                        <p className="font-medium">{formatFigure(formData.principal_amount || 0)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Interest</p>
                        <p className="font-medium">{formatFigure(formData.interest_amount || 0)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Penalty</p>
                        <p className="font-medium">{formatFigure(formData.penalty_amount || 0)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Total</p>
                        <p className="font-semibold">{formatFigure(formData.amount || 0)}</p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Payment Method</span>
                      <span className="font-medium text-right">{formData.payment_method}</span>
                    </div>
                    {errors.amount && <p className="text-sm text-destructive">{errors.amount}</p>}
                    {attachments.length > 0 && (
                      <div className="rounded-md border p-3">
                        <p className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">Attachments</p>
                        <div className="space-y-1">
                          {attachments.map((file) => (
                            <p key={`${file.name}-${file.size}`} className="text-xs">
                              {file.name}
                            </p>
                          ))}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </FieldGroup>
            )}
          </form>

          <div className="flex justify-between gap-2 border-t px-6 py-4">
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onClose} disabled={isLoading}>
                Cancel
              </Button>
              {!isFirstStep && (
                <Button type="button" variant="outline" onClick={handlePrevious} disabled={isLoading}>
                  Previous
                </Button>
              )}
            </div>
            <div>
              {!isLastStep ? (
                <Button type="button" onClick={handleNext} disabled={isLoading}>
                  Next
                </Button>
              ) : (
                <Button type="button" onClick={() => void handleFinalSubmit()} disabled={isLoading}>
                  {isLoading ? 'Recording...' : 'Record Repayment'}
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>,
    document.body
  );
}
