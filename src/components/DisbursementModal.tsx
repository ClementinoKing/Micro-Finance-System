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
import type { Loan } from '@/lib/loans';

interface DisbursementModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDisburse: (data: {
    disbursementMethod: 'bank_transfer' | 'mobile_money' | 'cash' | 'cheque';
    disbursementAccount?: string;
    disbursementReference?: string;
  }) => Promise<void>;
  loan: Loan | null;
  isLoading?: boolean;
}

export function DisbursementModal({
  isOpen,
  onClose,
  onDisburse,
  loan,
  isLoading = false,
}: DisbursementModalProps) {
  const [disbursementMethod, setDisbursementMethod] = useState<'bank_transfer' | 'mobile_money' | 'cash' | 'cheque'>('bank_transfer');
  const [disbursementAccount, setDisbursementAccount] = useState<string>('');
  const [disbursementReference, setDisbursementReference] = useState<string>('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (isOpen) {
      // Reset form when modal opens
      setDisbursementMethod('bank_transfer');
      setDisbursementAccount('');
      setDisbursementReference('');
      setErrors({});
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }

    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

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
      className="fixed top-0 left-0 right-0 bottom-0 w-screen h-screen z-[9999] flex items-center justify-center bg-black/50"
      onClick={handleBackdropClick}
    >
      <Card className="w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col" onClick={(e) => e.stopPropagation()}>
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
            <div className="grid grid-cols-2 gap-4 text-sm">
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
                    minimumFractionDigits: 0,
                    maximumFractionDigits: 0,
                  }).format(loan.principal_amount)}
                </p>
              </div>
              <div>
                <span className="text-muted-foreground">Status:</span>
                <p className="font-medium">{loan.status}</p>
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
                  <SelectContent>
                    <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                    <SelectItem value="mobile_money">Mobile Money</SelectItem>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="cheque">Cheque</SelectItem>
                  </SelectContent>
                </Select>
                {errors.disbursementMethod && (
                  <p className="text-sm text-destructive mt-1">{errors.disbursementMethod}</p>
                )}
              </Field>

              {disbursementMethod !== 'cash' && (
                <Field>
                  <FieldLabel htmlFor="disbursement_account">
                    Account {disbursementMethod !== 'cash' && '*'}
                  </FieldLabel>
                  <Input
                    id="disbursement_account"
                    value={disbursementAccount}
                    onChange={(e) => {
                      setDisbursementAccount(e.target.value);
                      setErrors({ ...errors, disbursementAccount: '' });
                    }}
                    placeholder="Enter account number or details"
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
                  placeholder="Enter reference number (optional)"
                  disabled={isLoading}
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Transaction reference or receipt number
                </p>
              </Field>
            </FieldGroup>

            <div className="flex justify-end gap-2 mt-6 pt-6 border-t">
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={isLoading}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isLoading}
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

