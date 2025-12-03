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
import { Label } from '@/components/ui/label';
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
import type { User, CreateUserData, UpdateUserData } from '@/lib/users';

interface UserFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CreateUserData | UpdateUserData) => Promise<void>;
  user?: User | null;
  isLoading?: boolean;
}

// Helper function to get role label
function getRoleLabel(role: string): string {
  const labels: Record<string, string> = {
    admin: 'Admin',
    credit_officer: 'Credit Officer',
    agent: 'Agent',
  };
  return labels[role] || role;
}

// Helper function to get loan type label
function getLoanTypeLabel(loanType: string | null): string {
  if (!loanType) return '';
  const labels: Record<string, string> = {
    civil: 'Civil',
    business: 'Business',
    contract: 'Contract',
    private_employee: 'Private Employee',
    group: 'Group',
  };
  return labels[loanType] || loanType;
}

export function UserFormModal({
  isOpen,
  onClose,
  onSubmit,
  user,
  isLoading = false,
}: UserFormModalProps) {
  const isEditMode = !!user;
  
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    role: 'agent' as 'admin' | 'credit_officer' | 'agent',
    credit_officer_loan_type: null as 'civil' | 'business' | 'contract' | 'private_employee' | 'group' | null,
    status: 'active' as 'active' | 'inactive' | 'suspended',
  });

  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (isOpen) {
      // Prevent body scroll when modal is open
      document.body.style.overflow = 'hidden';
      
      if (user) {
        setFormData({
          name: user.name,
          email: user.email,
          password: '',
          role: user.role || 'agent', // Ensure role always has a value
          credit_officer_loan_type: user.credit_officer_loan_type,
          status: user.status,
        });
      } else {
        setFormData({
          name: '',
          email: '',
          password: '',
          role: 'agent',
          credit_officer_loan_type: null,
          status: 'active',
        });
      }
      setErrors({});
    } else {
      // Restore body scroll when modal is closed
      document.body.style.overflow = '';
    }

    // Cleanup: restore scroll on unmount
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen, user]);

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!formData.name.trim()) {
      newErrors.name = 'Name is required';
    }

    if (!isEditMode) {
      if (!formData.email.trim()) {
        newErrors.email = 'Email is required';
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
        newErrors.email = 'Invalid email format';
      }

      if (!formData.password) {
        newErrors.password = 'Password is required';
      } else if (formData.password.length < 6) {
        newErrors.password = 'Password must be at least 6 characters';
      }
    }

    if (formData.role === 'credit_officer' && !formData.credit_officer_loan_type) {
      newErrors.credit_officer_loan_type = 'Loan type is required for credit officers';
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
      if (isEditMode) {
        const updateData: UpdateUserData = {
          name: formData.name,
          role: formData.role,
          credit_officer_loan_type: formData.credit_officer_loan_type,
          status: formData.status,
        };
        await onSubmit(updateData);
      } else {
        const createData: CreateUserData = {
          name: formData.name,
          email: formData.email,
          password: formData.password,
          role: formData.role,
          credit_officer_loan_type: formData.credit_officer_loan_type || null,
          status: formData.status,
        };
        await onSubmit(createData);
      }
      onClose();
    } catch (error) {
      console.error('Form submission error:', error);
    }
  };

  if (!isOpen) return null;

  const modalContent = (
    <div 
      className="fixed top-0 left-0 right-0 bottom-0 w-screen h-screen z-[9999] flex items-center justify-center bg-black/50" 
      style={{ margin: 0, padding: 0, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0 }}
    >
      <Card className="w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>{isEditMode ? 'Edit User' : 'Create User'}</CardTitle>
              <CardDescription>
                {isEditMode
                  ? 'Update user information'
                  : 'Add a new user to the system'}
              </CardDescription>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={onClose}
              disabled={isLoading}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit}>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="name">Name *</FieldLabel>
                <Input
                  id="name"
                  value={formData.name}
                  onChange={(e) =>
                    setFormData({ ...formData, name: e.target.value })
                  }
                  disabled={isLoading}
                  className={cn(errors.name && 'border-destructive')}
                />
                {errors.name && (
                  <p className="text-sm text-destructive">{errors.name}</p>
                )}
              </Field>

              {!isEditMode && (
                <>
                  <Field>
                    <FieldLabel htmlFor="email">Email *</FieldLabel>
                    <Input
                      id="email"
                      type="email"
                      value={formData.email}
                      onChange={(e) =>
                        setFormData({ ...formData, email: e.target.value })
                      }
                      disabled={isLoading}
                      className={cn(errors.email && 'border-destructive')}
                    />
                    {errors.email && (
                      <p className="text-sm text-destructive">{errors.email}</p>
                    )}
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="password">Password *</FieldLabel>
                    <Input
                      id="password"
                      type="password"
                      value={formData.password}
                      onChange={(e) =>
                        setFormData({ ...formData, password: e.target.value })
                      }
                      disabled={isLoading}
                      className={cn(errors.password && 'border-destructive')}
                    />
                    {errors.password && (
                      <p className="text-sm text-destructive">
                        {errors.password}
                      </p>
                    )}
                  </Field>
                </>
              )}

              {isEditMode && (
                <Field>
                  <FieldLabel htmlFor="email-display">Email</FieldLabel>
                  <Input
                    id="email-display"
                    type="email"
                    value={formData.email}
                    disabled
                    className="bg-muted"
                  />
                  <p className="text-sm text-muted-foreground">
                    Email cannot be changed
                  </p>
                </Field>
              )}

              <Field>
                <FieldLabel htmlFor="role">Role *</FieldLabel>
                <Select
                  key={`role-${user?.id || 'new'}-${formData.role}`}
                  value={formData.role}
                  onValueChange={(value: 'admin' | 'credit_officer' | 'agent') =>
                    setFormData({
                      ...formData,
                      role: value,
                      // Reset credit_officer_loan_type if role changes away from credit_officer
                      credit_officer_loan_type:
                        value === 'credit_officer'
                          ? formData.credit_officer_loan_type
                          : null,
                    })
                  }
                  disabled={isLoading}
                >
                  <SelectTrigger id="role">
                    <SelectValue placeholder="Select a role" />
                  </SelectTrigger>
                  <SelectContent className="z-[10000]">
                    <SelectItem value="admin">Admin</SelectItem>
                    <SelectItem value="credit_officer">Credit Officer</SelectItem>
                    <SelectItem value="agent">Agent</SelectItem>
                  </SelectContent>
                </Select>
              </Field>

              {formData.role === 'credit_officer' && (
                <Field>
                  <FieldLabel htmlFor="credit_officer_loan_type">
                    Credit Officer Loan Type *
                  </FieldLabel>
                  <Select
                    key={`loan-type-${user?.id || 'new'}-${formData.credit_officer_loan_type || 'none'}`}
                    value={formData.credit_officer_loan_type || ''}
                    onValueChange={(
                      value: 'civil' | 'business' | 'contract' | 'private_employee' | 'group' | ''
                    ) =>
                      setFormData({
                        ...formData,
                        credit_officer_loan_type:
                          value === '' ? null : (value as any),
                      })
                    }
                    disabled={isLoading}
                  >
                    <SelectTrigger id="credit_officer_loan_type">
                      <SelectValue placeholder="Select loan type" />
                    </SelectTrigger>
                    <SelectContent className="z-[10000]">
                      <SelectItem value="civil">Civil</SelectItem>
                      <SelectItem value="business">Business</SelectItem>
                      <SelectItem value="contract">Contract</SelectItem>
                      <SelectItem value="private_employee">Private Employee</SelectItem>
                      <SelectItem value="group">Group</SelectItem>
                    </SelectContent>
                  </Select>
                  {errors.credit_officer_loan_type && (
                    <p className="text-sm text-destructive">
                      {errors.credit_officer_loan_type}
                    </p>
                  )}
                </Field>
              )}

              <Field>
                <FieldLabel htmlFor="status">Status *</FieldLabel>
                <Select
                  value={formData.status}
                  onValueChange={(
                    value: 'active' | 'inactive' | 'suspended'
                  ) => setFormData({ ...formData, status: value })}
                  disabled={isLoading}
                >
                  <SelectTrigger id="status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="z-[10000]">
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="inactive">Inactive</SelectItem>
                    <SelectItem value="suspended">Suspended</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </FieldGroup>

            <div className="flex justify-end gap-2 mt-6">
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={isLoading}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isLoading}>
                {isLoading
                  ? 'Saving...'
                  : isEditMode
                  ? 'Update User'
                  : 'Create User'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );

  // Render modal in a portal at document body level to avoid parent container constraints
  return typeof document !== 'undefined' 
    ? createPortal(modalContent, document.body)
    : null;
}

