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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { X, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { lockBodyScroll, unlockBodyScroll } from '@/lib/scrollLock';
import type { User } from '@/lib/users';
import { toast } from '@/lib/toast';
import { supabase } from '@/lib/supabase';

interface AssignReviewerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAssign: (reviewerId: string) => Promise<void>;
  applicationId?: string;
}

export function AssignReviewerModal({
  isOpen,
  onClose,
  onAssign,
  applicationId: _applicationId,
}: AssignReviewerModalProps) {
  const [selectedReviewerId, setSelectedReviewerId] = useState<string>('');
  const [reviewers, setReviewers] = useState<User[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (isOpen) {
      loadReviewers();
      setSelectedReviewerId('');
      setErrors({});
      lockBodyScroll();
    } else {
      unlockBodyScroll();
    }

    return () => {
      unlockBodyScroll();
    };
  }, [isOpen]);

  const loadReviewers = async () => {
    setLoading(true);
    try {
      // Use direct query to avoid runtime dependency on RPC deployment state.
      const { data, error } = await supabase
        .from('users')
        .select('id,name,email,role,credit_officer_loan_type,status')
        .eq('role', 'head_of_credit')
        .eq('status', 'active')
        .is('deleted_at', null)
        .order('name', { ascending: true });

      if (error) {
        const message = error.message || 'Unknown error';
        toast.error(`Failed to load reviewers: ${message}`);
        return;
      }

      setReviewers((data || []) as User[]);
    } catch (error) {
      toast.error('Failed to load reviewers');
      console.error('Error loading reviewers:', error);
    } finally {
      setLoading(false);
    }
  };

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!selectedReviewerId) {
      newErrors.reviewerId = 'Please select a reviewer';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validate()) {
      return;
    }

    setSubmitting(true);
    try {
      await onAssign(selectedReviewerId);
      onClose();
    } catch (error) {
      console.error('Assign reviewer error:', error);
      const message =
        typeof error === 'object' && error !== null && 'message' in error
          ? String((error as { message?: string }).message || '')
          : '';
      if (message) {
        toast.error(message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Escape key to close
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener('keydown', handleEscape);
    }

    return () => {
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen, onClose]);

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
            <div>
              <CardTitle>Assign Reviewer</CardTitle>
              <CardDescription>
                Select a reviewer to review this application
              </CardDescription>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={onClose}
              className="h-8 w-8"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="overflow-y-auto">
          <form onSubmit={handleSubmit}>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="reviewer">
                  Reviewer <span className="text-destructive">*</span>
                </FieldLabel>
                {loading ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                  </div>
                ) : reviewers.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <p>No active reviewers available</p>
                  </div>
                ) : (
                  <Select
                    value={selectedReviewerId}
                    onValueChange={(value) => {
                      setSelectedReviewerId(value);
                      if (errors.reviewerId) {
                        setErrors((prev) => {
                          const newErrors = { ...prev };
                          delete newErrors.reviewerId;
                          return newErrors;
                        });
                      }
                    }}
                  >
                    <SelectTrigger
                      id="reviewer"
                      className={cn(errors.reviewerId && 'border-destructive')}
                    >
                      <SelectValue placeholder="Select a reviewer" />
                    </SelectTrigger>
                    <SelectContent>
                      {reviewers.map((officer) => {
                        const getLoanTypeLabel = (type: string | null): string => {
                          const labels: Record<string, string> = {
                            civil: 'Civil Servant',
                            business: 'Business',
                            contract: 'Contract Worker',
                            private_employee: 'Private Employee',
                            group: 'Group',
                          };
                          return labels[type || ''] || 'All Types';
                        };
                        
                        const portfolio = officer.credit_officer_loan_type
                          ? getLoanTypeLabel(officer.credit_officer_loan_type)
                          : 'All Types';
                        
                        const roleLabel =
                          officer.role === 'head_of_credit'
                            ? 'Head of Credit'
                            : 'Credit Officer';

                        return (
                          <SelectItem key={officer.id} value={officer.id}>
                            {officer.name} - {roleLabel} - {portfolio}
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                )}
                {errors.reviewerId && (
                  <p className="text-sm text-destructive mt-1">{errors.reviewerId}</p>
                )}
              </Field>
            </FieldGroup>

            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={submitting}
                className="w-full sm:w-auto"
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting || loading || reviewers.length === 0} className="w-full sm:w-auto">
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Assigning...
                  </>
                ) : (
                  'Assign Reviewer'
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>,
    document.body
  );
}
