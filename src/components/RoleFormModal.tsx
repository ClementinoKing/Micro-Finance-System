import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { CreateRoleData, Role, UpdateRoleData } from '@/lib/roles';

interface RoleFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CreateRoleData | UpdateRoleData) => Promise<void>;
  role?: Role | null;
  isLoading?: boolean;
}

export function RoleFormModal({ isOpen, onClose, onSubmit, role, isLoading = false }: RoleFormModalProps) {
  const isEditMode = !!role;
  const [formData, setFormData] = useState({
    code: '',
    name: '',
    app_role: 'credit_officer' as 'super_admin' | 'admin' | 'credit_officer',
    loan_type: null as 'civil' | 'business' | 'contract' | 'private_employee' | 'group' | null,
    status: 'active' as 'active' | 'inactive',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      if (role) {
        setFormData({
          code: role.code,
          name: role.name,
          app_role: role.app_role,
          loan_type: role.loan_type,
          status: role.status,
        });
      } else {
        setFormData({
          code: '',
          name: '',
          app_role: 'credit_officer',
          loan_type: null,
          status: 'active',
        });
      }
      setErrors({});
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen, role]);

  if (!isOpen) return null;

  const validate = () => {
    const nextErrors: Record<string, string> = {};
    if (!formData.name.trim()) nextErrors.name = 'Name is required';
    if (!formData.code.trim()) nextErrors.code = 'Code is required';
    if (formData.app_role === 'credit_officer' && !formData.loan_type) {
      nextErrors.loan_type = 'Loan type is required for credit officer roles';
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    if (isEditMode) {
      await onSubmit({
        code: formData.code.trim(),
        name: formData.name.trim(),
        app_role: formData.app_role,
        loan_type: formData.app_role === 'credit_officer' ? formData.loan_type : null,
        status: formData.status,
      });
    } else {
      await onSubmit({
        code: formData.code.trim(),
        name: formData.name.trim(),
        app_role: formData.app_role,
        loan_type: formData.app_role === 'credit_officer' ? formData.loan_type : null,
        status: formData.status,
      });
    }
    onClose();
  };

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50">
      <Card className="w-full max-w-xl max-h-[90vh] overflow-y-auto">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>{isEditMode ? 'Edit Role' : 'Create Role'}</CardTitle>
              <CardDescription>Configure role access and specialization</CardDescription>
            </div>
            <Button variant="ghost" size="icon" onClick={onClose} disabled={isLoading}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit}>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="role-name">Role Name *</FieldLabel>
                <Input
                  id="role-name"
                  value={formData.name}
                  onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                  className={cn(errors.name && 'border-destructive')}
                  disabled={isLoading}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="role-code">Code *</FieldLabel>
                <Input
                  id="role-code"
                  value={formData.code}
                  onChange={(e) => setFormData((prev) => ({ ...prev, code: e.target.value.toLowerCase().replace(/\s+/g, '_') }))}
                  className={cn(errors.code && 'border-destructive')}
                  disabled={isLoading || !!role?.is_system}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="app-role">Role Type *</FieldLabel>
                <Select
                  value={formData.app_role}
                  onValueChange={(value: 'super_admin' | 'admin' | 'credit_officer') =>
                    setFormData((prev) => ({
                      ...prev,
                      app_role: value,
                      loan_type: value === 'credit_officer' ? prev.loan_type : null,
                    }))
                  }
                  disabled={isLoading || !!role?.is_system}
                >
                  <SelectTrigger id="app-role">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="z-[10000]">
                    <SelectItem value="super_admin">Super Admin</SelectItem>
                    <SelectItem value="admin">Admin</SelectItem>
                    <SelectItem value="credit_officer">Credit Officer</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              {formData.app_role === 'credit_officer' && (
                <Field>
                  <FieldLabel htmlFor="loan-type">Specialization *</FieldLabel>
                  <Select
                    value={formData.loan_type ?? ''}
                    onValueChange={(value: 'civil' | 'business' | 'contract' | 'private_employee' | 'group' | '') =>
                      setFormData((prev) => ({ ...prev, loan_type: value ? value : null }))
                    }
                    disabled={isLoading || !!role?.is_system}
                  >
                    <SelectTrigger id="loan-type">
                      <SelectValue placeholder="Select specialization" />
                    </SelectTrigger>
                    <SelectContent className="z-[10000]">
                      <SelectItem value="business">Business</SelectItem>
                      <SelectItem value="contract">Private</SelectItem>
                      <SelectItem value="group">Group</SelectItem>
                      <SelectItem value="civil">Civil</SelectItem>
                      <SelectItem value="private_employee">Private Employee</SelectItem>
                    </SelectContent>
                  </Select>
                  {errors.loan_type && <p className="text-sm text-destructive">{errors.loan_type}</p>}
                </Field>
              )}
              <Field>
                <FieldLabel htmlFor="role-status">Status *</FieldLabel>
                <Select
                  value={formData.status}
                  onValueChange={(value: 'active' | 'inactive') => setFormData((prev) => ({ ...prev, status: value }))}
                  disabled={isLoading}
                >
                  <SelectTrigger id="role-status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="z-[10000]">
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="inactive">Inactive</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </FieldGroup>
            <div className="flex justify-end gap-2 mt-6">
              <Button type="button" variant="outline" onClick={onClose} disabled={isLoading}>
                Cancel
              </Button>
              <Button type="submit" disabled={isLoading}>
                {isLoading ? 'Saving...' : isEditMode ? 'Update Role' : 'Create Role'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>,
    document.body
  );
}

