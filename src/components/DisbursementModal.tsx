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
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { lockBodyScroll, unlockBodyScroll } from '@/lib/scrollLock';
import type { Loan } from '@/lib/loans';

interface DisbursementModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDisburse: (data: {
    disbursementMethod: 'bank_transfer' | 'cash' | 'cheque';
    disbursementAccount?: string;
    disbursementReference?: string;
    processingFeePaidUpfront: boolean;
  }) => Promise<void>;
  loan: Loan | null;
  effectiveDisbursementDate?: string | null;
  isLoading?: boolean;
}

export function DisbursementModal({
  isOpen,
  onClose,
  onDisburse,
  loan,
  effectiveDisbursementDate = null,
  isLoading = false,
}: DisbursementModalProps) {
  const [disbursementMethod, setDisbursementMethod] = useState<'bank_transfer' | 'cash' | 'cheque'>('cheque');
  const [disbursementAccount, setDisbursementAccount] = useState<string>('');
  const [disbursementReference, setDisbursementReference] = useState<string>('');
  const [processingFeePaidUpfront, setProcessingFeePaidUpfront] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Generate reference number
  const generateReferenceNumber = (loanNumber: string): string => {
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10).replace(/-/g, ''); // YYYYMMDD
    const timeStr = now.toTimeString().slice(0, 8).replace(/:/g, ''); // HHMMSS
    const randomStr = Math.floor(Math.random() * 1000).toString().padStart(3, '0'); // 3-digit random
    return `DISB-${loanNumber}-${dateStr}${timeStr}${randomStr}`;
  };

  useEffect(() => {
    if (isOpen && loan) {
      // Reset form when modal opens
      setDisbursementMethod('cheque');
      setDisbursementAccount('');
      setProcessingFeePaidUpfront(true);
      // Auto-generate reference number
      const refNumber = generateReferenceNumber(loan.loan_number);
      setDisbursementReference(refNumber);
      setErrors({});
      lockBodyScroll();
    } else {
      unlockBodyScroll();
    }

    return () => {
      unlockBodyScroll();
    };
  }, [isOpen, loan]);

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!disbursementMethod) {
      newErrors.disbursementMethod = 'Disbursement method is required';
    }

    if (disbursementMethod !== 'cash' && !disbursementAccount) {
      newErrors.disbursementAccount = 'Account is required for this disbursement method';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validate()) {
      return;
    }

    try {
      await onDisburse({
        disbursementMethod,
        disbursementAccount: disbursementAccount || undefined,
        disbursementReference: disbursementReference || undefined,
        processingFeePaidUpfront,
      });
      onClose();
    } catch (error) {
      console.error('Disbursement error:', error);
    }
  };

  // Handle Escape key to close
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen && !isLoading) {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener('keydown', handleEscape);
      return () => {
        document.removeEventListener('keydown', handleEscape);
      };
    }
  }, [isOpen, isLoading, onClose]);

  if (!isOpen || !loan) return null;

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && !isLoading) {
      onClose();
    }
  };

  const modalContent = (
    <div
      className="fixed top-0 left-0 right-0 bottom-0 w-screen h-screen z-[9999] flex items-start justify-center bg-black/50 p-2 sm:items-center sm:p-4"
      onClick={handleBackdropClick}
    >
      <Card className="w-[calc(100vw-1rem)] max-w-2xl max-h-[95dvh] overflow-hidden flex flex-col sm:max-h-[90vh]" onClick={(e) => e.stopPropagation()}>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Disburse Loan</CardTitle>
              <CardDescription>
                Record loan disbursement for {loan.loan_number}
              </CardDescription>
            </div>
            <Button variant="ghost" size="icon" onClick={onClose} disabled={isLoading}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="flex-1 overflow-y-auto">
          <div className="space-y-4 mb-6 p-4 bg-muted rounded-md">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-4 text-sm">
              <div>
                <span className="text-muted-foreground">Loan Number:</span>
                <p className="font-medium">{loan.loan_number}</p>
              </div>
              <div>
                <span className="text-muted-foreground">Client:</span>
                <p className="font-medium">
                  {loan.client?.first_name} {loan.client?.last_name}
                </p>
              </div>
              <div>
                <span className="text-muted-foreground">Principal Amount:</span>
                <p className="font-medium">
                  {new Intl.NumberFormat('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  }).format(loan.principal_amount)}
                </p>
              </div>
              <div>
                <span className="text-muted-foreground">Status:</span>
                <p className="font-medium">{loan.status}</p>
              </div>
              <div>
                <span className="text-muted-foreground">Effective Disbursement Date:</span>
                <p className="font-medium">
                  {effectiveDisbursementDate || 'Current business date'}
                </p>
              </div>
            </div>
          </div>

          <form onSubmit={handleSubmit}>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="disbursement_method">Disbursement Method *</FieldLabel>
                <Select
                  value={disbursementMethod}
                  onValueChange={(value) => {
                    setDisbursementMethod(value as any);
                    setErrors({ ...errors, disbursementMethod: '' });
                  }}
                  disabled={isLoading}
                >
                  <SelectTrigger id="disbursement_method" className={cn(errors.disbursementMethod && 'border-destructive')}>
                    <SelectValue placeholder="Select disbursement method" />
                  </SelectTrigger>
                  <SelectContent className="z-[10000]">
                    <SelectItem value="cheque">Cheque</SelectItem>
                    <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                    <SelectItem value="cash">Cash</SelectItem>
                  </SelectContent>
                </Select>
                {errors.disbursementMethod && (
                  <p className="text-sm text-destructive mt-1">{errors.disbursementMethod}</p>
                )}
              </Field>

              {disbursementMethod !== 'cash' && (
                <Field>
                  <FieldLabel htmlFor="disbursement_account">
                    {disbursementMethod === 'cheque' ? 'Check Number' : 'Bank Account Number'} *
                  </FieldLabel>
                  <Input
                    id="disbursement_account"
                    value={disbursementAccount}
                    onChange={(e) => {
                      setDisbursementAccount(e.target.value);
                      setErrors({ ...errors, disbursementAccount: '' });
                    }}
                    placeholder={
                      disbursementMethod === 'cheque'
                        ? 'Enter check number'
                        : 'Enter bank account number'
                    }
                    disabled={isLoading}
                    className={cn(errors.disbursementAccount && 'border-destructive')}
                  />
                  {errors.disbursementAccount && (
                    <p className="text-sm text-destructive mt-1">{errors.disbursementAccount}</p>
                  )}
                </Field>
              )}

              <Field>
                <FieldLabel htmlFor="disbursement_reference">Reference Number</FieldLabel>
                <Input
                  id="disbursement_reference"
                  value={disbursementReference}
                  onChange={(e) => setDisbursementReference(e.target.value)}
                  placeholder="Auto-generated reference number"
                  disabled={isLoading}
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Auto-generated reference number (can be edited if needed)
                </p>
              </Field>

              <Field>
                <FieldLabel htmlFor="processing_fee_handling">Processing Fee Handling</FieldLabel>
                <Select
                  value={processingFeePaidUpfront ? 'paid_upfront' : 'include_in_repayment'}
                  onValueChange={(value) => setProcessingFeePaidUpfront(value === 'paid_upfront')}
                  disabled={isLoading}
                >
                  <SelectTrigger id="processing_fee_handling">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="z-[10000]">
                    <SelectItem value="paid_upfront">Paid upfront (exclude from repayment)</SelectItem>
                    <SelectItem value="include_in_repayment">Not paid upfront (include in repayment)</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground mt-1">
                  Choose whether processing fee should be capitalized into loan repayment at disbursement.
                </p>
              </Field>
            </FieldGroup>

            <div className="mt-6 flex flex-col-reverse gap-2 border-t pt-6 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={isLoading}
                className="w-full sm:w-auto"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isLoading}
                className="w-full sm:w-auto"
              >
                {isLoading ? 'Processing...' : 'Disburse Loan'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : null;
}
