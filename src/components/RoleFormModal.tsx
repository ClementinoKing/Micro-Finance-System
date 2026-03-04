import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Checkbox } from '@/components/ui/checkbox';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { lockBodyScroll, unlockBodyScroll } from '@/lib/scrollLock';
import type { CreateRoleData, Role, UpdateRoleData } from '@/lib/roles';
import { fetchLoanProducts } from '@/lib/loanProducts';
import { useAuth } from '@/contexts/AuthContext';

interface RoleFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CreateRoleData | UpdateRoleData) => Promise<void>;
  role?: Role | null;
  isLoading?: boolean;
}

function generateRoleCode(name: string, appRole: 'admin' | 'credit_officer' | 'head_of_credit'): string {
  const normalizedName = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s_-]/g, '')
    .replace(/[\s-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');

  if (normalizedName) return normalizedName;

  return `${appRole}_role`;
}

export function RoleFormModal({ isOpen, onClose, onSubmit, role, isLoading = false }: RoleFormModalProps) {
  const { userProfile } = useAuth();
  const canEditSystemRoleFields = userProfile?.role === 'super_admin';
  const isEditMode = !!role;
  const [loanTypeOptions, setLoanTypeOptions] = useState<Array<{
    value: 'civil' | 'business' | 'contract' | 'private_employee' | 'group';
    label: string;
  }>>([
    { value: 'business', label: 'Business' },
    { value: 'contract', label: 'Contract' },
    { value: 'group', label: 'Group' },
    { value: 'civil', label: 'Civil' },
    { value: 'private_employee', label: 'Private Employee' },
  ]);
  const [formData, setFormData] = useState({
    code: '',
    name: '',
    app_role: 'admin' as 'admin' | 'credit_officer' | 'head_of_credit',
    loan_type: null as 'civil' | 'business' | 'contract' | 'private_employee' | 'group' | null,
    loan_types: [] as Array<'civil' | 'business' | 'contract' | 'private_employee' | 'group'>,
    status: 'active' as 'active' | 'inactive',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (isOpen) {
      lockBodyScroll();
      if (role) {
        const normalizedRoleType: 'admin' | 'credit_officer' | 'head_of_credit' =
          role.app_role === 'credit_officer'
            ? 'credit_officer'
            : role.app_role === 'head_of_credit'
              ? 'head_of_credit'
              : 'admin';
        const normalizedLoanTypes = role.loan_types && role.loan_types.length > 0
          ? role.loan_types
          : (role.loan_type ? [role.loan_type] : []);
        setFormData({
          code: role.code,
          name: role.name,
          app_role: normalizedRoleType,
          loan_type: normalizedLoanTypes[0] || null,
          loan_types: normalizedLoanTypes,
          status: role.status,
        });
      } else {
        setFormData({
          code: '',
          name: '',
          app_role: 'admin',
          loan_type: null,
          loan_types: [],
          status: 'active',
        });
      }
      setErrors({});
    } else {
      unlockBodyScroll();
    }
    return () => {
      unlockBodyScroll();
    };
  }, [isOpen, role]);

  useEffect(() => {
    if (!isOpen || isEditMode) return;

    setFormData((prev) => ({
      ...prev,
      code: generateRoleCode(prev.name, prev.app_role),
    }));
  }, [isOpen, isEditMode, formData.name, formData.app_role]);

  useEffect(() => {
    let mounted = true;

    const loadPortfolioOptions = async () => {
      if (!isOpen) return;

      const { data, error } = await fetchLoanProducts({ status: 'active' });
      if (!mounted || error || !data || data.length === 0) return;

      const byType = new Map<string, string[]>();
      data.forEach((product) => {
        const type = product.type;
        if (!byType.has(type)) byType.set(type, []);
        byType.get(type)!.push(product.name);
      });

      const options = Array.from(byType.entries())
        .map(([value, names]) => ({
          value: value as 'civil' | 'business' | 'contract' | 'private_employee' | 'group',
          label: names.sort((a, b) => a.localeCompare(b))[0],
        }))
        .sort((a, b) => a.label.localeCompare(b.label));

      if (options.length > 0) {
        setLoanTypeOptions(options);
      }
    };

    void loadPortfolioOptions();

    return () => {
      mounted = false;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const validate = () => {
    const nextErrors: Record<string, string> = {};
    if (!formData.name.trim()) nextErrors.name = 'Name is required';
    if (!formData.code.trim()) nextErrors.code = 'Code is required';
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
        loan_type: formData.app_role === 'credit_officer' ? (formData.loan_types[0] || null) : null,
        loan_types: formData.app_role === 'credit_officer' ? formData.loan_types : [],
        status: formData.status,
      });
    } else {
      await onSubmit({
        code: formData.code.trim(),
        name: formData.name.trim(),
        app_role: formData.app_role,
        loan_type: formData.app_role === 'credit_officer' ? (formData.loan_types[0] || null) : null,
        loan_types: formData.app_role === 'credit_officer' ? formData.loan_types : [],
        status: formData.status,
      });
    }
    onClose();
  };

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-start justify-center bg-black/50 p-2 sm:items-center sm:p-4">
      <Card className="w-[calc(100vw-1rem)] max-w-xl max-h-[95dvh] overflow-y-auto sm:max-h-[90vh]">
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
                  onChange={(e) => {
                    if (!isEditMode) return;
                    setFormData((prev) => ({ ...prev, code: e.target.value.toLowerCase().replace(/\s+/g, '_') }));
                  }}
                  className={cn(errors.code && 'border-destructive')}
                  disabled={isLoading || (!canEditSystemRoleFields && !!role?.is_system) || !isEditMode}
                />
                {!isEditMode && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Auto-generated from role name.
                  </p>
                )}
              </Field>
              <Field>
                <FieldLabel htmlFor="app-role">Role Type *</FieldLabel>
                <Select
                  value={formData.app_role}
                  onValueChange={(value: 'admin' | 'credit_officer' | 'head_of_credit') =>
                    setFormData((prev) => ({
                      ...prev,
                      app_role: value,
                      loan_type: value === 'credit_officer' ? prev.loan_type : null,
                      loan_types: value === 'credit_officer' ? prev.loan_types : [],
                    }))
                  }
                  disabled={isLoading || (!canEditSystemRoleFields && !!role?.is_system)}
                >
                  <SelectTrigger id="app-role">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="z-[10000]">
                    <SelectItem value="admin">Admin</SelectItem>
                    <SelectItem value="credit_officer">Credit Officer</SelectItem>
                    <SelectItem value="head_of_credit">Head of Credit</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              {formData.app_role === 'credit_officer' && (
                <Field>
                  <FieldLabel>Portfolios</FieldLabel>
                  <div className="rounded-md border p-3 space-y-2">
                    <label className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={formData.loan_types.length === 0}
                        onCheckedChange={(checked) => {
                          if (checked) {
                            setFormData((prev) => ({ ...prev, loan_types: [], loan_type: null }));
                          }
                        }}
                        disabled={isLoading || (!canEditSystemRoleFields && !!role?.is_system)}
                      />
                      <span>None (default)</span>
                    </label>
                    {loanTypeOptions.map((option) => {
                      const checked = formData.loan_types.includes(option.value);
                      return (
                        <label key={option.value} className="flex items-center gap-2 text-sm">
                          <Checkbox
                            checked={checked}
                            onCheckedChange={(nextChecked) => {
                              setFormData((prev) => {
                                const current = new Set(prev.loan_types);
                                if (nextChecked) current.add(option.value);
                                else current.delete(option.value);
                                const next = Array.from(current) as Array<'civil' | 'business' | 'contract' | 'private_employee' | 'group'>;
                                return {
                                  ...prev,
                                  loan_types: next,
                                  loan_type: next[0] || null,
                                };
                              });
                            }}
                            disabled={isLoading || (!canEditSystemRoleFields && !!role?.is_system)}
                          />
                          <span>{option.label}</span>
                        </label>
                      );
                    })}
                  </div>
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
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={onClose} disabled={isLoading} className="w-full sm:w-auto">
                Cancel
              </Button>
              <Button type="submit" disabled={isLoading} className="w-full sm:w-auto">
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
