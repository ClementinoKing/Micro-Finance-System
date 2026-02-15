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
import type { Client, CreateClientData, UpdateClientData } from '@/lib/clients';
import { GoogleMapLocationPicker } from '@/components/GoogleMapLocationPicker';

interface ClientFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CreateClientData | UpdateClientData) => Promise<void>;
  client?: Client | null;
  isLoading?: boolean;
}

type StepType = 'personal' | 'employment' | 'emergency' | 'status';

const STEPS: { id: StepType; label: string }[] = [
  { id: 'personal', label: 'Personal Information' },
  { id: 'employment', label: 'Employment' },
  { id: 'emergency', label: 'Emergency Contact' },
  { id: 'status', label: 'Status' },
];

export function ClientFormModal({
  isOpen,
  onClose,
  onSubmit,
  client,
  isLoading = false,
}: ClientFormModalProps) {
  const isEditMode = !!client;
  const [currentStep, setCurrentStep] = useState<number>(0);
  
  const [formData, setFormData] = useState<CreateClientData>({
    first_name: '',
    last_name: '',
    email: '',
    main_phone: '',
    home_phone: null,
    address: null,
    date_of_birth: null,
    nationality: 'Malawian',
    marital_status: null,
    dependents: 0,
    id_type: null,
    id_number: null,
    employment_company: null,
    employment_position: null,
    employment_employee_number: null,
    employment_start_date: null,
    emergency_contact_name: null,
    emergency_contact_phone: null,
    preferred_contact_method: 'email',
    status: 'active',
    latitude: null,
    longitude: null,
    title: null,
    gender: null,
    bank_account_number: null,
    bank_name: null,
    bank_branch: null,
  });

  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (isOpen) {
      // Prevent body scroll when modal is open
      document.body.style.overflow = 'hidden';
      
      if (client) {
        setFormData({
          first_name: client.first_name,
          last_name: client.last_name,
          email: client.email,
          main_phone: client.main_phone,
          home_phone: client.home_phone,
          address: client.address,
          date_of_birth: client.date_of_birth || null,
          nationality: client.nationality,
          marital_status: client.marital_status,
          dependents: client.dependents,
          id_type: client.id_type,
          id_number: client.id_number,
          employment_company: client.employment_company,
          employment_position: client.employment_position,
          employment_employee_number: client.employment_employee_number,
          employment_start_date: client.employment_start_date || null,
          emergency_contact_name: client.emergency_contact_name,
          emergency_contact_phone: client.emergency_contact_phone,
          preferred_contact_method: client.preferred_contact_method,
          status: client.status,
          latitude: client.latitude ?? null,
          longitude: client.longitude ?? null,
          title: client.title ?? null,
          gender: client.gender ?? null,
          bank_account_number: client.bank_account_number ?? null,
          bank_name: client.bank_name ?? null,
          bank_branch: client.bank_branch ?? null,
        });
      } else {
        setFormData({
          first_name: '',
          last_name: '',
          email: '',
          main_phone: '',
          home_phone: null,
          address: null,
          date_of_birth: null,
          nationality: 'Malawian',
          marital_status: null,
          dependents: 0,
          id_type: null,
          id_number: null,
          employment_company: null,
          employment_position: null,
          employment_employee_number: null,
          employment_start_date: null,
          emergency_contact_name: null,
          emergency_contact_phone: null,
          preferred_contact_method: 'email',
          status: 'active',
          latitude: null,
          longitude: null,
          title: null,
          gender: null,
          bank_account_number: null,
          bank_name: null,
          bank_branch: null,
        });
      }
      setErrors({});
      setCurrentStep(0);
    } else {
      // Restore body scroll when modal is closed
      document.body.style.overflow = '';
    }

    // Cleanup: restore scroll on unmount
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen, client]);

  const validateStep = (step: number): boolean => {
    const newErrors: Record<string, string> = {};
    const stepId = STEPS[step]?.id;

    if (stepId === 'personal') {
      if (!formData.first_name.trim()) {
        newErrors.first_name = 'First name is required';
      }
      if (!formData.last_name.trim()) {
        newErrors.last_name = 'Last name is required';
      }
      if (!formData.email.trim()) {
        newErrors.email = 'Email is required';
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
        newErrors.email = 'Invalid email format';
      }
      if (!formData.main_phone.trim()) {
        newErrors.main_phone = 'Main phone is required';
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!formData.first_name.trim()) {
      newErrors.first_name = 'First name is required';
    }

    if (!formData.last_name.trim()) {
      newErrors.last_name = 'Last name is required';
    }

    if (!formData.email.trim()) {
      newErrors.email = 'Email is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      newErrors.email = 'Invalid email format';
    }

    if (!formData.main_phone.trim()) {
      newErrors.main_phone = 'Main phone is required';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleNext = () => {
    if (validateStep(currentStep)) {
      if (currentStep < STEPS.length - 1) {
        setCurrentStep(currentStep + 1);
      }
    }
  };

  const handlePrevious = () => {
    if (currentStep > 0) {
      setCurrentStep(currentStep - 1);
    }
  };

  const handleSubmit = async () => {
    if (!validate()) {
      return;
    }

    try {
      if (isEditMode) {
        const updateData: UpdateClientData = {
          ...formData,
        };
        await onSubmit(updateData);
      } else {
        const createData: CreateClientData = {
          ...formData,
        };
        await onSubmit(createData);
      }
      onClose();
    } catch (error) {
      console.error('Form submission error:', error);
    }
  };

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

  const activeStepId = STEPS[currentStep]?.id;
  const isFirstStep = currentStep === 0;
  const isLastStep = currentStep === STEPS.length - 1;
  const stepProgress = ((currentStep + 1) / STEPS.length) * 100;

  const stepHints: Record<StepType, string> = {
    personal: 'Capture core identity and contact information, including location details.',
    employment: 'Fill in employment records used for risk assessment and repayment planning.',
    emergency: 'Add fallback contact information and preferred communication channel.',
    status: 'Set client lifecycle state for access and eligibility controls.',
  };

  // Handle click outside to close
  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && !isLoading) {
      onClose();
    }
  };

  const modalContent = (
    <div 
      className="fixed top-0 left-0 right-0 bottom-0 w-screen h-screen z-[9999] flex items-center justify-center bg-black/50 overflow-hidden p-3 sm:p-4"
      style={{ margin: 0, padding: 0, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0 }}
      onClick={handleBackdropClick}
    >
      <Card className="w-full max-w-5xl h-[calc(100dvh-1.5rem)] sm:h-[92vh] overflow-hidden grid grid-rows-[auto_minmax(0,1fr)]" onClick={(e) => e.stopPropagation()}>
        <CardHeader className="border-b bg-muted/20">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>{isEditMode ? 'Edit Client' : 'Create Client'}</CardTitle>
              <CardDescription>
                {isEditMode
                  ? 'Update client information'
                  : 'Add a new client to the system'}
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
            onSubmit={(e) => {
              e.preventDefault();
            }}
            className="h-full min-h-0 grid grid-rows-[auto_minmax(0,1fr)_auto]"
          >
            <div className="px-6 py-4 border-b bg-muted/20">
              <div className="flex items-center justify-between gap-3 mb-3">
                <p className="text-sm font-medium">
                  Step {currentStep + 1} of {STEPS.length}: {STEPS[currentStep]?.label}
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
                {STEPS.map((step, index) => (
                  <span
                    key={step.id}
                    className={cn(
                      'inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium border',
                      index < currentStep
                        ? 'bg-primary/10 text-primary border-primary/20'
                        : index === currentStep
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-background text-muted-foreground border-border'
                    )}
                  >
                    {index < currentStep ? 'Done' : `Step ${index + 1}`} · {step.label}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-6 py-5">
              <div className="space-y-4">
                <Card className="border-dashed">
                  <CardContent className="pt-6 pb-5">
                    <p className="text-sm text-muted-foreground">{stepHints[activeStepId]}</p>
                  </CardContent>
                </Card>
            {/* Personal Information Step */}
            {activeStepId === 'personal' && (
              <FieldGroup>
                <div className="grid grid-cols-2 gap-4">
                  <Field>
                    <FieldLabel htmlFor="title">Title</FieldLabel>
                    <Select
                      key={`title-${client?.id || 'new'}-${formData.title || 'none'}`}
                      value={formData.title || 'none'}
                      onValueChange={(value: string) =>
                        setFormData({
                          ...formData,
                          title: value === 'none' ? null : (value as any),
                        })
                      }
                      disabled={isLoading}
                    >
                      <SelectTrigger id="title">
                        <SelectValue placeholder="Select title" />
                      </SelectTrigger>
                      <SelectContent className="z-[10000]">
                        <SelectItem value="none">None</SelectItem>
                        <SelectItem value="Prof">Prof</SelectItem>
                        <SelectItem value="Dr">Dr</SelectItem>
                        <SelectItem value="Mr">Mr</SelectItem>
                        <SelectItem value="Mrs">Mrs</SelectItem>
                        <SelectItem value="Ms">Ms</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="gender">Gender</FieldLabel>
                    <Select
                      key={`gender-${client?.id || 'new'}-${formData.gender || 'none'}`}
                      value={formData.gender || 'none'}
                      onValueChange={(value: string) => {
                        const newGender = value === 'none' ? null : (value as any);
                        setFormData({
                          ...formData,
                          gender: newGender,
                          // Auto-suggest title based on gender if not set
                          title: !formData.title && newGender === 'male' ? 'Mr' : 
                                 !formData.title && newGender === 'female' && formData.marital_status === 'married' ? 'Mrs' :
                                 !formData.title && newGender === 'female' ? 'Ms' : formData.title,
                        });
                      }}
                      disabled={isLoading}
                    >
                      <SelectTrigger id="gender">
                        <SelectValue placeholder="Select gender" />
                      </SelectTrigger>
                      <SelectContent className="z-[10000]">
                        <SelectItem value="none">None</SelectItem>
                        <SelectItem value="male">Male</SelectItem>
                        <SelectItem value="female">Female</SelectItem>
                        <SelectItem value="other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <Field>
                    <FieldLabel htmlFor="first_name">First Name *</FieldLabel>
                    <Input
                      id="first_name"
                      value={formData.first_name}
                      onChange={(e) =>
                        setFormData({ ...formData, first_name: e.target.value })
                      }
                      disabled={isLoading}
                      className={cn(errors.first_name && 'border-destructive')}
                    />
                    {errors.first_name && (
                      <p className="text-sm text-destructive">{errors.first_name}</p>
                    )}
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="last_name">Last Name *</FieldLabel>
                    <Input
                      id="last_name"
                      value={formData.last_name}
                      onChange={(e) =>
                        setFormData({ ...formData, last_name: e.target.value })
                      }
                      disabled={isLoading}
                      className={cn(errors.last_name && 'border-destructive')}
                    />
                    {errors.last_name && (
                      <p className="text-sm text-destructive">{errors.last_name}</p>
                    )}
                  </Field>
                </div>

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

                <div className="grid grid-cols-2 gap-4">
                  <Field>
                    <FieldLabel htmlFor="main_phone">Main Phone *</FieldLabel>
                    <Input
                      id="main_phone"
                      value={formData.main_phone}
                      onChange={(e) =>
                        setFormData({ ...formData, main_phone: e.target.value })
                      }
                      disabled={isLoading}
                      className={cn(errors.main_phone && 'border-destructive')}
                    />
                    {errors.main_phone && (
                      <p className="text-sm text-destructive">{errors.main_phone}</p>
                    )}
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="home_phone">Home Phone</FieldLabel>
                    <Input
                      id="home_phone"
                      value={formData.home_phone || ''}
                      onChange={(e) =>
                        setFormData({ ...formData, home_phone: e.target.value || null })
                      }
                      disabled={isLoading}
                    />
                  </Field>
                </div>

                <Field>
                  <FieldLabel htmlFor="address">Address</FieldLabel>
                  <Input
                    id="address"
                    value={formData.address || ''}
                    onChange={(e) =>
                      setFormData({ ...formData, address: e.target.value || null })
                    }
                    disabled={isLoading}
                  />
                </Field>

                <Field>
                  <FieldLabel>Location on Map</FieldLabel>
                  <GoogleMapLocationPicker
                    latitude={formData.latitude ?? null}
                    longitude={formData.longitude ?? null}
                    address={formData.address ?? null}
                    onLocationChange={(lat, lng) =>
                      setFormData({ ...formData, latitude: lat, longitude: lng })
                    }
                    onAddressChange={(address) =>
                      setFormData({ ...formData, address })
                    }
                    disabled={isLoading}
                  />
                </Field>

                <div className="grid grid-cols-2 gap-4">
                  <Field>
                    <FieldLabel htmlFor="date_of_birth">Date of Birth</FieldLabel>
                    <Input
                      id="date_of_birth"
                      type="date"
                      value={formData.date_of_birth || ''}
                      onChange={(e) =>
                        setFormData({ ...formData, date_of_birth: e.target.value || null })
                      }
                      disabled={isLoading}
                    />
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="nationality">Nationality</FieldLabel>
                    <Input
                      id="nationality"
                      value={formData.nationality}
                      onChange={(e) =>
                        setFormData({ ...formData, nationality: e.target.value })
                      }
                      disabled={isLoading}
                    />
                  </Field>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <Field>
                    <FieldLabel htmlFor="marital_status">Marital Status</FieldLabel>
                    <Select
                      key={`marital_status-${client?.id || 'new'}-${formData.marital_status || 'none'}`}
                      value={formData.marital_status || 'none'}
                      onValueChange={(value: string) =>
                        setFormData({
                          ...formData,
                          marital_status: value === 'none' ? null : (value as any),
                        })
                      }
                      disabled={isLoading}
                    >
                      <SelectTrigger id="marital_status">
                        <SelectValue placeholder="Select marital status" />
                      </SelectTrigger>
                      <SelectContent className="z-[10000]">
                        <SelectItem value="none">None</SelectItem>
                        <SelectItem value="single">Single</SelectItem>
                        <SelectItem value="married">Married</SelectItem>
                        <SelectItem value="divorced">Divorced</SelectItem>
                        <SelectItem value="widowed">Widowed</SelectItem>
                        <SelectItem value="separated">Separated</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="dependents">Dependents</FieldLabel>
                    <Input
                      id="dependents"
                      type="number"
                      min="0"
                      value={formData.dependents}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          dependents: parseInt(e.target.value) || 0,
                        })
                      }
                      disabled={isLoading}
                    />
                  </Field>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <Field>
                    <FieldLabel htmlFor="id_type">ID Type</FieldLabel>
                    <Select
                      key={`id_type-${client?.id || 'new'}-${formData.id_type || 'none'}`}
                      value={formData.id_type || 'none'}
                      onValueChange={(value: string) =>
                        setFormData({
                          ...formData,
                          id_type: value === 'none' ? null : (value as any),
                        })
                      }
                      disabled={isLoading}
                    >
                      <SelectTrigger id="id_type">
                        <SelectValue placeholder="Select ID type" />
                      </SelectTrigger>
                      <SelectContent className="z-[10000]">
                        <SelectItem value="none">None</SelectItem>
                        <SelectItem value="national_id">National ID</SelectItem>
                        <SelectItem value="passport">Passport</SelectItem>
                        <SelectItem value="drivers_license">Driver's License</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="id_number">ID Number</FieldLabel>
                    <Input
                      id="id_number"
                      value={formData.id_number || ''}
                      onChange={(e) =>
                        setFormData({ ...formData, id_number: e.target.value || null })
                      }
                      disabled={isLoading}
                    />
                  </Field>
                </div>

                {/* Banking Information Section */}
                <div className="mt-6 pt-6 border-t">
                  <h3 className="text-lg font-semibold mb-4 text-primary">Banking Information</h3>
                  <Field>
                    <FieldLabel htmlFor="bank_name">Bank Name</FieldLabel>
                    <Select
                      key={`bank_name-${client?.id || 'new'}-${formData.bank_name || 'none'}`}
                      value={formData.bank_name || 'none'}
                      onValueChange={(value: string) =>
                        setFormData({
                          ...formData,
                          bank_name: value === 'none' ? null : value,
                        })
                      }
                      disabled={isLoading}
                    >
                      <SelectTrigger id="bank_name">
                        <SelectValue placeholder="Select bank" />
                      </SelectTrigger>
                      <SelectContent className="z-[10000]">
                        <SelectItem value="none">None</SelectItem>
                        <SelectItem value="National Bank of Malawi">National Bank of Malawi</SelectItem>
                        <SelectItem value="Standard Bank">Standard Bank</SelectItem>
                        <SelectItem value="First Capital Bank">First Capital Bank</SelectItem>
                        <SelectItem value="NBS Bank">NBS Bank</SelectItem>
                        <SelectItem value="FDH Bank">FDH Bank</SelectItem>
                        <SelectItem value="Ecobank">Ecobank</SelectItem>
                        <SelectItem value="CDH Investment Bank">CDH Investment Bank</SelectItem>
                        <SelectItem value="MyBucks Banking Corporation">MyBucks Banking Corporation</SelectItem>
                        <SelectItem value="Other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>

                  {formData.bank_name === 'Other' && (
                    <Field>
                      <FieldLabel htmlFor="bank_name_custom">Bank Name (Custom)</FieldLabel>
                      <Input
                        id="bank_name_custom"
                        value=""
                        onChange={(e) =>
                          setFormData({ ...formData, bank_name: e.target.value || null })
                        }
                        disabled={isLoading}
                        placeholder="Enter bank name"
                      />
                    </Field>
                  )}

                  <Field>
                    <FieldLabel htmlFor="bank_branch">Bank Branch</FieldLabel>
                    <Input
                      id="bank_branch"
                      value={formData.bank_branch || ''}
                      onChange={(e) =>
                        setFormData({ ...formData, bank_branch: e.target.value || null })
                      }
                      disabled={isLoading}
                      placeholder="Enter branch name"
                    />
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="bank_account_number">Account Number</FieldLabel>
                    <Input
                      id="bank_account_number"
                      value={formData.bank_account_number || ''}
                      onChange={(e) =>
                        setFormData({ ...formData, bank_account_number: e.target.value || null })
                      }
                      disabled={isLoading}
                      placeholder="Enter account number"
                    />
                    <p className="text-xs text-muted-foreground mt-1">
                      Bank account number for loan disbursement
                    </p>
                  </Field>
                </div>
              </FieldGroup>
            )}

            {/* Employment Step */}
            {activeStepId === 'employment' && (
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="employment_company">Company</FieldLabel>
                  <Input
                    id="employment_company"
                    value={formData.employment_company || ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        employment_company: e.target.value || null,
                      })
                    }
                    disabled={isLoading}
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="employment_position">Position</FieldLabel>
                  <Input
                    id="employment_position"
                    value={formData.employment_position || ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        employment_position: e.target.value || null,
                      })
                    }
                    disabled={isLoading}
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="employment_employee_number">Employee Number</FieldLabel>
                  <Input
                    id="employment_employee_number"
                    value={formData.employment_employee_number || ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        employment_employee_number: e.target.value || null,
                      })
                    }
                    disabled={isLoading}
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="employment_start_date">Start Date</FieldLabel>
                  <Input
                    id="employment_start_date"
                    type="date"
                    value={formData.employment_start_date || ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        employment_start_date: e.target.value || null,
                      })
                    }
                    disabled={isLoading}
                  />
                </Field>
              </FieldGroup>
            )}

            {/* Emergency Contact Step */}
            {activeStepId === 'emergency' && (
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="emergency_contact_name">Emergency Contact Name</FieldLabel>
                  <Input
                    id="emergency_contact_name"
                    value={formData.emergency_contact_name || ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        emergency_contact_name: e.target.value || null,
                      })
                    }
                    disabled={isLoading}
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="emergency_contact_phone">Emergency Contact Phone</FieldLabel>
                  <Input
                    id="emergency_contact_phone"
                    value={formData.emergency_contact_phone || ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        emergency_contact_phone: e.target.value || null,
                      })
                    }
                    disabled={isLoading}
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="preferred_contact_method">Preferred Contact Method</FieldLabel>
                  <Select
                    key={`preferred_contact_method-${client?.id || 'new'}-${formData.preferred_contact_method}`}
                    value={formData.preferred_contact_method}
                    onValueChange={(value: 'email' | 'phone' | 'sms') =>
                      setFormData({ ...formData, preferred_contact_method: value })
                    }
                    disabled={isLoading}
                  >
                    <SelectTrigger id="preferred_contact_method">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="z-[10000]">
                      <SelectItem value="email">Email</SelectItem>
                      <SelectItem value="phone">Phone</SelectItem>
                      <SelectItem value="sms">SMS</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              </FieldGroup>
            )}

            {/* Status Step */}
            {activeStepId === 'status' && (
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="status">Status *</FieldLabel>
                  <Select
                    key={`status-${client?.id || 'new'}-${formData.status}`}
                    value={formData.status}
                    onValueChange={(value: 'active' | 'inactive' | 'blacklisted') =>
                      setFormData({ ...formData, status: value })
                    }
                    disabled={isLoading}
                  >
                    <SelectTrigger id="status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="z-[10000]">
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="inactive">Inactive</SelectItem>
                      <SelectItem value="blacklisted">Blacklisted</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              </FieldGroup>
            )}

              </div>
            </div>

            <div className="shrink-0 flex justify-between gap-2 px-6 py-4 border-t bg-background">
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={onClose}
                  disabled={isLoading}
                >
                  Cancel
                </Button>
              </div>
              <div className="flex gap-2">
                {!isFirstStep && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handlePrevious}
                    disabled={isLoading}
                  >
                    Previous
                  </Button>
                )}
                {!isLastStep ? (
                  <Button
                    type="button"
                    onClick={handleNext}
                    disabled={isLoading}
                  >
                    Next
                  </Button>
                ) : (
                  <Button 
                    type="button"
                    onClick={handleSubmit}
                    disabled={isLoading}
                  >
                    {isLoading
                      ? 'Saving...'
                      : isEditMode
                      ? 'Update Client'
                      : 'Create Client'}
                  </Button>
                )}
              </div>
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
