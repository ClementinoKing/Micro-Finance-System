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
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { CreateRepaymentData } from '@/lib/repayments';
import { fetchLoans, type LoanWithRelations } from '@/lib/loans';
import { fetchRepaymentSchedules, type RepaymentScheduleWithRelations } from '@/lib/repayments';

interface RepaymentFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CreateRepaymentData) => Promise<void>;
  isLoading?: boolean;
}

export function RepaymentFormModal({
  isOpen,
  onClose,
  onSubmit,
  isLoading = false,
}: RepaymentFormModalProps) {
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
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      loadLoans();
      // Reset form when opening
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
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  useEffect(() => {
    if (formData.loan_id) {
      loadSchedules(formData.loan_id);
    } else {
      setSchedules([]);
      setFormData(prev => ({ ...prev, schedule_id: null }));
    }
  }, [formData.loan_id]);

  const loadLoans = async () => {
    const { data } = await fetchLoans();
    if (data) {
      setLoans(data.filter(loan => loan.status === 'active'));
    }
  };

  const loadSchedules = async (loanId: string) => {
    const { data } = await fetchRepaymentSchedules(loanId);
    if (data) {
      setSchedules(data.filter(s => s.status !== 'paid'));
    }
  };

  const validate = (): boolean => {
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
    if (formData.penalty_amount && formData.penalty_amount < 0) {
      newErrors.penalty_amount = 'Penalty amount cannot be negative';
    }
    
    const calculatedTotal = formData.principal_amount + formData.interest_amount + (formData.penalty_amount || 0);
    if (Math.abs(formData.amount - calculatedTotal) > 0.01) {
      newErrors.amount = `Amount must equal principal (${formData.principal_amount}) + interest (${formData.interest_amount}) + penalty (${formData.penalty_amount || 0}) = ${calculatedTotal}`;
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    await onSubmit(formData);
  };

  // Auto-calculate amount when principal, interest, or penalty changes
  useEffect(() => {
    const total = formData.principal_amount + formData.interest_amount + (formData.penalty_amount || 0);
    setFormData(prev => ({ ...prev, amount: total }));
  }, [formData.principal_amount, formData.interest_amount, formData.penalty_amount]);

  // Auto-fill from schedule if selected
  useEffect(() => {
    if (formData.schedule_id && schedules.length > 0) {
      const schedule = schedules.find(s => s.id === formData.schedule_id);
      if (schedule) {
        setFormData(prev => ({
          ...prev,
          principal_amount: schedule.principal_amount,
          interest_amount: schedule.interest_amount,
          penalty_amount: schedule.penalty_amount || 0,
          amount: schedule.total_amount + (schedule.penalty_amount || 0),
        }));
      }
    }
  }, [formData.schedule_id, schedules]);

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <Card className="w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <CardHeader className="sticky top-0 bg-background border-b z-10">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Record Repayment</CardTitle>
              <CardDescription>Enter repayment details</CardDescription>
            </div>
            <Button variant="ghost" size="icon" onClick={onClose}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="pt-6">
          <form onSubmit={handleSubmit} className="space-y-6">
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="loan_id">Loan *</FieldLabel>
                <SearchableSelect
                  options={loans.map((loan) => {
                    // For group loans, show group name instead of client name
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
                  onValueChange={(value) => setFormData({ ...formData, loan_id: value, schedule_id: null })}
                  placeholder="Select a loan"
                  searchPlaceholder="Search loans..."
                  error={!!errors.loan_id}
                />
                {errors.loan_id && <p className="text-sm text-destructive mt-1">{errors.loan_id}</p>}
              </Field>

              {formData.loan_id && schedules.length > 0 && (
                <Field>
                  <FieldLabel htmlFor="schedule_id">Repayment Schedule (Optional)</FieldLabel>
                  <Select
                    value={formData.schedule_id || 'none'}
                    onValueChange={(value) => setFormData({ ...formData, schedule_id: value === 'none' ? null : value })}
                  >
                    <SelectTrigger id="schedule_id">
                      <SelectValue placeholder="Select a schedule (optional)" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {schedules.map((schedule) => (
                        <SelectItem key={schedule.id} value={schedule.id}>
                          Payment #{schedule.payment_number} - Due: {new Date(schedule.due_date).toLocaleDateString()} - {schedule.total_amount.toLocaleString()}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              )}

              <Field>
                <FieldLabel htmlFor="payment_date">Payment Date *</FieldLabel>
                <Input
                  id="payment_date"
                  type="date"
                  value={formData.payment_date}
                  onChange={(e) => setFormData({ ...formData, payment_date: e.target.value })}
                  className={cn(errors.payment_date && 'border-destructive')}
                />
                {errors.payment_date && <p className="text-sm text-destructive mt-1">{errors.payment_date}</p>}
              </Field>

              <Field>
                <FieldLabel htmlFor="amount">Total Amount *</FieldLabel>
                <Input
                  id="amount"
                  type="number"
                  step="0.01"
                  value={formData.amount || ''}
                  onChange={(e) => {
                    const amount = parseFloat(e.target.value) || 0;
                    setFormData({ ...formData, amount });
                  }}
                  className={cn(errors.amount && 'border-destructive')}
                  readOnly
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Auto-calculated from principal + interest + penalty
                </p>
                {errors.amount && <p className="text-sm text-destructive mt-1">{errors.amount}</p>}
              </Field>

              <div className="grid grid-cols-3 gap-4">
                <Field>
                  <FieldLabel htmlFor="principal_amount">Principal Amount *</FieldLabel>
                  <Input
                    id="principal_amount"
                    type="number"
                    step="0.01"
                    value={formData.principal_amount || ''}
                    onChange={(e) => {
                      const principal = parseFloat(e.target.value) || 0;
                      setFormData({ ...formData, principal_amount: principal });
                    }}
                    className={cn(errors.principal_amount && 'border-destructive')}
                  />
                  {errors.principal_amount && <p className="text-sm text-destructive mt-1">{errors.principal_amount}</p>}
                </Field>

                <Field>
                  <FieldLabel htmlFor="interest_amount">Interest Amount *</FieldLabel>
                  <Input
                    id="interest_amount"
                    type="number"
                    step="0.01"
                    value={formData.interest_amount || ''}
                    onChange={(e) => {
                      const interest = parseFloat(e.target.value) || 0;
                      setFormData({ ...formData, interest_amount: interest });
                    }}
                    className={cn(errors.interest_amount && 'border-destructive')}
                  />
                  {errors.interest_amount && <p className="text-sm text-destructive mt-1">{errors.interest_amount}</p>}
                </Field>

                <Field>
                  <FieldLabel htmlFor="penalty_amount">Penalty Amount</FieldLabel>
                  <Input
                    id="penalty_amount"
                    type="number"
                    step="0.01"
                    value={formData.penalty_amount || ''}
                    onChange={(e) => {
                      const penalty = parseFloat(e.target.value) || 0;
                      setFormData({ ...formData, penalty_amount: penalty });
                    }}
                    className={cn(errors.penalty_amount && 'border-destructive')}
                  />
                  {errors.penalty_amount && <p className="text-sm text-destructive mt-1">{errors.penalty_amount}</p>}
                </Field>
              </div>

              <Field>
                <FieldLabel htmlFor="payment_method">Payment Method *</FieldLabel>
                <Select
                  value={formData.payment_method}
                  onValueChange={(value: any) => setFormData({ ...formData, payment_method: value })}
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
                  onChange={(e) => setFormData({ ...formData, reference_number: e.target.value || null })}
                  placeholder="Transaction reference"
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="receipt_number">Receipt Number</FieldLabel>
                <Input
                  id="receipt_number"
                  value={formData.receipt_number || ''}
                  onChange={(e) => setFormData({ ...formData, receipt_number: e.target.value || null })}
                  placeholder="Receipt number"
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="notes">Notes</FieldLabel>
                <textarea
                  id="notes"
                  className="flex min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                  value={formData.notes || ''}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value || null })}
                  placeholder="Additional notes"
                />
              </Field>
            </FieldGroup>

            <div className="flex justify-end gap-2 pt-4 border-t">
              <Button type="button" variant="outline" onClick={onClose} disabled={isLoading}>
                Cancel
              </Button>
              <Button type="submit" disabled={isLoading}>
                {isLoading ? 'Recording...' : 'Record Repayment'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>,
    document.body
  );
}

