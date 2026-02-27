import { useState, useEffect, useMemo } from 'react';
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
import { Eye, EyeOff, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { lockBodyScroll, unlockBodyScroll } from '@/lib/scrollLock';
import type { User, CreateUserData, UpdateUserData } from '@/lib/users';
import { fetchRoles, type Role } from '@/lib/roles';
import { fetchPermissions, fetchRolePermissionIds, type Permission } from '@/lib/permissions';
import { Checkbox } from '@/components/ui/checkbox';

interface UserFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CreateUserData | UpdateUserData) => Promise<void>;
  user?: User | null;
  isLoading?: boolean;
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
    role_id: '',
    role_ids: [] as string[],
    status: 'active' as 'active' | 'inactive' | 'suspended',
  });
  const [roles, setRoles] = useState<Role[]>([]);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [selectedPermissionIds, setSelectedPermissionIds] = useState<string[]>([]);
  const [currentStep, setCurrentStep] = useState<1 | 2>(1);
  const [showPassword, setShowPassword] = useState(false);

  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (isOpen) {
      // Prevent body scroll when modal is open
      lockBodyScroll();
      
      if (user) {
        setFormData({
          name: user.name,
          email: user.email,
          password: '',
          role_id: user.role_id || '',
          role_ids: user.role_ids && user.role_ids.length > 0 ? user.role_ids : (user.role_id ? [user.role_id] : []),
          status: user.status,
        });
      } else {
        setFormData({
          name: '',
          email: '',
          password: '',
          role_id: '',
          role_ids: [],
          status: 'active',
        });
      }
      setErrors({});
      setCurrentStep(1);
      setShowPassword(false);
    } else {
      // Restore body scroll when modal is closed
      unlockBodyScroll();
    }

    // Cleanup: restore scroll on unmount
    return () => {
      unlockBodyScroll();
    };
  }, [isOpen, user]);

  useEffect(() => {
    if (!isOpen) return;
    const loadLookups = async () => {
      try {
        const { data } = await fetchRoles();
        const activeRoles = (data || []).filter((role) => role.status === 'active');
        setRoles(activeRoles);
        const { data: permissionData } = await fetchPermissions();
        setPermissions(permissionData || []);

        let resolvedRoleId = '';
        setFormData((prev) => {
          const nextRoleIds = prev.role_ids.length > 0
            ? prev.role_ids
            : (prev.role_id ? [prev.role_id] : []);
          resolvedRoleId = prev.role_id || nextRoleIds[0] || '';
          return { ...prev, role_id: resolvedRoleId, role_ids: nextRoleIds };
        });

        if (resolvedRoleId) {
          const { data: rolePermissionIds } = await fetchRolePermissionIds(resolvedRoleId);
          setSelectedPermissionIds(rolePermissionIds);
        }
      } catch {
        setRoles([]);
        setPermissions([]);
        setSelectedPermissionIds([]);
      }
    };
    loadLookups();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !formData.role_id) return;
    const loadRolePermissions = async () => {
      try {
        const { data } = await fetchRolePermissionIds(formData.role_id);
        setSelectedPermissionIds(data);
      } catch {
        setSelectedPermissionIds([]);
      }
    };
    loadRolePermissions();
  }, [formData.role_id, isOpen]);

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

    if (!formData.role_id || formData.role_ids.length === 0) {
      newErrors.role_id = 'Role is required';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const validateStepOne = (): boolean => {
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

    setErrors((prev) => ({ ...prev, ...newErrors }));
    return Object.keys(newErrors).length === 0;
  };

  const validateStepTwo = (): boolean => {
    const newErrors: Record<string, string> = {};
    if (!formData.role_id || formData.role_ids.length === 0) {
      newErrors.role_id = 'Role is required';
    }
    setErrors((prev) => ({ ...prev, ...newErrors }));
    return Object.keys(newErrors).length === 0;
  };

  const handleNextStep = () => {
    setErrors({});
    if (validateStepOne()) {
      setCurrentStep(2);
    }
  };

  const handleFinalSave = async () => {
    if (currentStep !== 2) {
      return;
    }
    
    if (!validate() || !validateStepTwo()) {
      return;
    }

    try {
      if (isEditMode) {
        const updateData: UpdateUserData = {
          name: formData.name,
          role_id: formData.role_id,
          role_ids: formData.role_ids,
          status: formData.status,
          role_permission_ids: selectedPermissionIds,
        };
        await onSubmit(updateData);
      } else {
        const createData: CreateUserData = {
          name: formData.name,
          email: formData.email,
          password: formData.password,
          role_id: formData.role_id,
          role_ids: formData.role_ids,
          status: formData.status,
          role_permission_ids: selectedPermissionIds,
        };
        await onSubmit(createData);
      }
      onClose();
    } catch (error) {
      console.error('Form submission error:', error);
    }
  };

  const groupedPermissions = useMemo(() => {
    const grouped: Record<string, Permission[]> = {};
    for (const permission of permissions) {
      const key = permission.category;
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(permission);
    }
    return Object.entries(grouped).sort(([a], [b]) => a.localeCompare(b));
  }, [permissions]);

  // Handle Escape key to close (must be before early return to maintain hook order)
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

  if (!isOpen) return null;

  const STEPS = [
    { id: 1 as const, label: 'User Details' },
    { id: 2 as const, label: 'Role & Permissions' },
  ];
  const isStepOne = currentStep === 1;
  const stepProgress = (currentStep / STEPS.length) * 100;

  // Handle click outside to close
  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && !isLoading) {
      onClose();
    }
  };

  const modalContent = (
    <div 
      className="fixed top-0 left-0 right-0 bottom-0 w-screen h-screen z-[9999] flex items-start justify-center bg-black/50 overflow-hidden p-2 sm:items-center sm:p-4"
      onClick={handleBackdropClick}
    >
      <Card
        className="w-[calc(100vw-1rem)] max-w-5xl h-[calc(100dvh-1rem)] sm:h-[92vh] overflow-hidden grid grid-rows-[auto_minmax(0,1fr)]"
        onClick={(e) => e.stopPropagation()}
      >
        <CardHeader className="border-b bg-muted/20">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>{isEditMode ? 'Edit User' : 'Create User'}</CardTitle>
              <CardDescription>
                {isEditMode ? 'Update user information and access controls' : 'Add a new user to the system'}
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
        <CardContent className="flex-1 min-h-0 overflow-hidden p-0">
          <form
            onSubmit={(e) => e.preventDefault()}
            className="h-full min-h-0 grid grid-rows-[auto_minmax(0,1fr)_auto]"
          >
            <div className="px-6 py-4 border-b bg-muted/20">
              <div className="flex items-center justify-between gap-3 mb-3">
                <p className="text-sm font-medium">
                  Step {currentStep} of {STEPS.length}: {isStepOne ? 'User Details' : 'Role & Permissions'}
                </p>
                <span className="text-xs text-muted-foreground">{Math.round(stepProgress)}% complete</span>
              </div>
              <div className="h-2 rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full bg-primary transition-all duration-300 ease-out"
                  style={{ width: `${stepProgress}%` }}
                />
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {STEPS.map((step) => (
                  <span
                    key={step.id}
                    className={cn(
                      'inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium border',
                      step.id < currentStep
                        ? 'bg-primary/10 text-primary border-primary/20'
                        : step.id === currentStep
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-background text-muted-foreground border-border'
                    )}
                  >
                    {step.id < currentStep ? 'Done' : `Step ${step.id}`} · {step.label}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-6 py-5">
              <div className="space-y-4">
                <FieldGroup>
                  {currentStep === 1 && (
                    <>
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
                        <div className="relative">
                          <Input
                            id="password"
                            type={showPassword ? 'text' : 'password'}
                            value={formData.password}
                            onChange={(e) =>
                              setFormData({ ...formData, password: e.target.value })
                            }
                            disabled={isLoading}
                            className={cn('pr-10', errors.password && 'border-destructive')}
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-foreground"
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            disabled={isLoading}
                          >
                            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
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
                    </>
                  )}
                  {currentStep === 2 && (
                    <>
                      <Field>
                        <FieldLabel>Assigned Roles *</FieldLabel>
                        <div className="rounded-md border p-3 max-h-52 overflow-y-auto">
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                          {roles.map((role) => {
                            const checked = formData.role_ids.includes(role.id);
                            return (
                              <label key={role.id} className="flex items-start gap-2 text-sm cursor-pointer">
                                <Checkbox
                                  checked={checked}
                                  onCheckedChange={(nextChecked) => {
                                    setFormData((prev) => {
                                      const nextSet = new Set(prev.role_ids);
                                      if (nextChecked) nextSet.add(role.id);
                                      else nextSet.delete(role.id);
                                      const nextRoleIds = Array.from(nextSet);
                                      const nextPrimary = nextRoleIds.includes(prev.role_id) ? prev.role_id : (nextRoleIds[0] || '');
                                      return {
                                        ...prev,
                                        role_ids: nextRoleIds,
                                        role_id: nextPrimary,
                                      };
                                    });
                                  }}
                                  disabled={isLoading}
                                />
                                <span className="font-medium">{role.name}</span>
                              </label>
                            );
                          })}
                          </div>
                        </div>
                        {formData.role_ids.length > 0 && (
                          <div className="mt-3">
                            <FieldLabel htmlFor="primary-role">Primary Role *</FieldLabel>
                            <Select
                              value={formData.role_id}
                              onValueChange={(value: string) => setFormData({ ...formData, role_id: value })}
                              disabled={isLoading}
                            >
                              <SelectTrigger id="primary-role">
                                <SelectValue placeholder="Select a primary role" />
                              </SelectTrigger>
                              <SelectContent className="z-[10000]">
                                {roles
                                  .filter((role) => formData.role_ids.includes(role.id))
                                  .map((role) => (
                                    <SelectItem key={role.id} value={role.id}>
                                      {role.name}
                                    </SelectItem>
                                  ))}
                              </SelectContent>
                            </Select>
                          </div>
                        )}
                        {errors.role_id && (
                          <p className="text-sm text-destructive">{errors.role_id}</p>
                        )}
                      </Field>

                      <Field>
                        <FieldLabel>Permissions (grouped by category)</FieldLabel>
                        <div className="space-y-3 rounded-md border p-3">
                          {groupedPermissions.map(([category, categoryPermissions]) => (
                            <div key={category}>
                              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                                {category}
                              </p>
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                {categoryPermissions.map((permission) => {
                                  const isChecked = selectedPermissionIds.includes(permission.id);
                                  return (
                                    <label key={permission.id} className="flex items-start gap-2 text-sm cursor-pointer">
                                      <Checkbox
                                        checked={isChecked}
                                        onCheckedChange={(checked) => {
                                          setSelectedPermissionIds((prev) =>
                                            checked
                                              ? [...prev, permission.id]
                                              : prev.filter((id) => id !== permission.id)
                                          );
                                        }}
                                        disabled={isLoading}
                                      />
                                      <span>
                                        <span className="font-medium">{permission.name}</span>
                                        <span className="block text-xs text-muted-foreground">
                                          {permission.code}
                                        </span>
                                      </span>
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      </Field>
                    </>
                  )}
                </FieldGroup>
              </div>
            </div>

            <div className="px-4 py-4 border-t bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/75 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end sm:px-6">
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={isLoading}
                className="w-full sm:w-auto"
              >
                Cancel
              </Button>
              {currentStep === 2 && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCurrentStep(1)}
                  disabled={isLoading}
                  className="w-full sm:w-auto"
                >
                  Back
                </Button>
              )}
              {currentStep === 1 ? (
                <Button type="button" onClick={handleNextStep} disabled={isLoading} className="w-full sm:w-auto">
                  Next
                </Button>
              ) : (
                <Button type="button" onClick={handleFinalSave} disabled={isLoading} className="w-full sm:w-auto">
                  {isLoading
                    ? 'Saving...'
                    : isEditMode
                    ? 'Update User'
                    : 'Create User'}
                </Button>
              )}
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
