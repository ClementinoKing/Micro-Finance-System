import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { CheckCircle, X, AlertTriangle } from 'lucide-react';
import { lockBodyScroll, unlockBodyScroll } from '@/lib/scrollLock';

interface ConfirmRepaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
  repaymentNumber?: string;
  amount?: number;
  isLoading?: boolean;
}

export function ConfirmRepaymentModal({
  isOpen,
  onClose,
  onConfirm,
  repaymentNumber,
  amount,
  isLoading = false,
}: ConfirmRepaymentModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    lockBodyScroll();
    return () => {
      unlockBodyScroll();
    };
  }, [isOpen]);

  const handleConfirm = async () => {
    try {
      await onConfirm();
      onClose();
    } catch (error) {
      // Error is handled by the parent component
    }
  };

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  };

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center p-2 sm:items-center sm:p-4">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <Card className="relative z-50 w-[calc(100vw-1rem)] max-w-md max-h-[95dvh] overflow-hidden shadow-lg sm:max-h-[90vh]">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex items-center justify-center w-12 h-12 rounded-full bg-yellow-100 dark:bg-yellow-900">
                <AlertTriangle className="h-6 w-6 text-yellow-600 dark:text-yellow-400" />
              </div>
              <div>
                <CardTitle>Confirm Repayment</CardTitle>
                <CardDescription>
                  Please confirm this repayment action
                </CardDescription>
              </div>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={onClose}
              className="h-8 w-8"
              disabled={isLoading}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 overflow-y-auto">
          <div className="p-4 bg-muted rounded-lg space-y-2">
            <p className="text-sm font-medium text-muted-foreground">
              Are you sure you want to confirm this repayment?
            </p>
            {repaymentNumber && (
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">Repayment Number:</span>
                <span className="text-sm font-semibold">{repaymentNumber}</span>
              </div>
            )}
            {amount !== undefined && (
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">Amount:</span>
                <span className="text-sm font-semibold text-primary">
                  MWK {formatCurrency(amount)}
                </span>
              </div>
            )}
            <div className="pt-2 border-t border-border">
              <p className="text-xs text-muted-foreground">
                This action cannot be undone. The repayment will be marked as confirmed.
              </p>
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row">
            <Button
              variant="outline"
              onClick={onClose}
              disabled={isLoading}
              className="flex-1"
            >
              Cancel
            </Button>
            <Button
              onClick={handleConfirm}
              disabled={isLoading}
              className="flex-1 bg-green-600 hover:bg-green-700"
            >
              {isLoading ? (
                <>
                  <div className="h-4 w-4 mr-2 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  Confirming...
                </>
              ) : (
                <>
                  <CheckCircle className="h-4 w-4 mr-2" />
                  Confirm Repayment
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>,
    document.body
  );
}
