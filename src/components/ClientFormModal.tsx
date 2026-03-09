import { useState, useEffect, useRef } from 'react';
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
import { X, Camera, Link2, Paperclip } from 'lucide-react';
import { cn } from '@/lib/utils';
import { lockBodyScroll, unlockBodyScroll } from '@/lib/scrollLock';
import type { Client, CreateClientData, UpdateClientData } from '@/lib/clients';
import { GoogleMapLocationPicker } from '@/components/GoogleMapLocationPicker';
import { SearchableSelect, type SearchableSelectOption } from '@/components/ui/searchable-select';
import countries from 'world-countries';
import { toast } from '@/lib/toast';
import { generateSecureDocumentUploadLink } from '@/lib/documents';
import { SecureUploadLinkCard } from '@/components/SecureUploadLinkCard';

interface ClientFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (
    data: CreateClientData | UpdateClientData,
    options?: { idAttachmentFile?: File | null }
  ) => Promise<void>;
  client?: Client | null;
  isLoading?: boolean;
}

type StepType = 'personal' | 'dob' | 'banking' | 'employment' | 'emergency';

const STEPS: { id: StepType; label: string }[] = [
  { id: 'personal', label: 'Personal Information' },
  { id: 'dob', label: 'Date of Birth & Identity' },
  { id: 'banking', label: 'Banking Information' },
  { id: 'employment', label: 'Employment' },
  { id: 'emergency', label: 'Emergency Contact' },
];

type PhoneFieldName = 'main_phone' | 'home_phone' | 'emergency_contact_phone';

interface CountryCodeOption extends SearchableSelectOption {
  dialCode: string;
  iso3: string;
}

const COUNTRY_CODE_OPTIONS: CountryCodeOption[] = (() => {
  const options: CountryCodeOption[] = [];
  const seen = new Set<string>();

  for (const country of countries as any[]) {
    const root = country?.idd?.root;
    const suffixes = country?.idd?.suffixes as string[] | undefined;
    const iso2 = String(country?.cca2 || '').toUpperCase();
    const iso3 = String(country?.cca3 || '').toUpperCase();
    const nameCommon = String(country?.name?.common || iso3);
    const nameOfficial = String(country?.name?.official || '');
    const flag = String(country?.flag || '');

    if (!root || !suffixes?.length || !iso3) continue;

    if (root === '+1') {
      const uniqueKey = `${iso3}|${root}`;
      if (seen.has(uniqueKey)) continue;
      seen.add(uniqueKey);

      options.push({
        value: uniqueKey,
        label: `${flag} ${iso3} (${root})`,
        searchText: `${iso3} ${iso2} ${nameCommon} ${nameOfficial} ${root}`,
        dialCode: root,
        iso3,
      });
      continue;
    }

    for (const suffix of suffixes) {
      const dialCode = `${root}${suffix}`.replace(/\s+/g, '');
      if (!dialCode.startsWith('+')) continue;

      const uniqueKey = `${iso3}|${dialCode}`;
      if (seen.has(uniqueKey)) continue;
      seen.add(uniqueKey);

      options.push({
        value: uniqueKey,
        label: `${flag} ${iso3} (${dialCode})`,
        searchText: `${iso3} ${iso2} ${nameCommon} ${nameOfficial} ${dialCode}`,
        dialCode,
        iso3,
      });
    }
  }

  return options.sort((a, b) => a.iso3.localeCompare(b.iso3) || a.dialCode.localeCompare(b.dialCode));
})();

const NATIONALITY_OPTIONS: SearchableSelectOption[] = (() => {
  const options: SearchableSelectOption[] = [];
  const seen = new Set<string>();

  for (const country of countries as any[]) {
    const nameCommon = String(country?.name?.common || '').trim();
    if (!nameCommon) continue;

    const iso2 = String(country?.cca2 || '').toUpperCase();
    const iso3 = String(country?.cca3 || '').toUpperCase();
    const nameOfficial = String(country?.name?.official || '');
    const flag = String(country?.flag || '');
    const key = nameCommon.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    options.push({
      value: nameCommon,
      label: `${flag} ${nameCommon} (${iso3})`,
      searchText: `${nameCommon} ${nameOfficial} ${iso2} ${iso3}`,
    });
  }

  return options.sort((a, b) => a.value.localeCompare(b.value));
})();

const DEFAULT_DIAL_CODE = '+265';

function sanitizeLocalPhoneNumber(input: string): string {
  return input.replace(/[^\d]/g, '').replace(/^0+/, '');
}

function getDialCodeFromOptionValue(optionValue: string): string {
  return COUNTRY_CODE_OPTIONS.find((option) => option.value === optionValue)?.dialCode || DEFAULT_DIAL_CODE;
}

function getOptionValueByDialCode(dialCode: string): string {
  const normalizedDial = dialCode.trim();
  const match = COUNTRY_CODE_OPTIONS.find((option) => option.dialCode === normalizedDial);
  if (match) return match.value;

  const fallback = COUNTRY_CODE_OPTIONS.find((option) => option.dialCode === DEFAULT_DIAL_CODE);
  return fallback?.value || COUNTRY_CODE_OPTIONS[0]?.value || '';
}

function splitPhoneNumber(input: string | null | undefined): { dialCode: string; localNumber: string } {
  const fallbackDialCode = DEFAULT_DIAL_CODE;
  const value = (input || '').trim();
  if (!value) return { dialCode: fallbackDialCode, localNumber: '' };

  const normalized = value.startsWith('+') ? value : `+${value.replace(/[^\d]/g, '')}`;
  const matchedDialCode = COUNTRY_CODE_OPTIONS
    .map((item) => item.dialCode)
    .sort((a, b) => b.length - a.length)
    .find((dial) => normalized.startsWith(dial));

  if (!matchedDialCode) {
    return {
      dialCode: fallbackDialCode,
      localNumber: sanitizeLocalPhoneNumber(normalized.replace(/^\+/, '')),
    };
  }

  return {
    dialCode: matchedDialCode,
    localNumber: sanitizeLocalPhoneNumber(normalized.slice(matchedDialCode.length)),
  };
}

export function ClientFormModal({
  isOpen,
  onClose,
  onSubmit,
  client,
  isLoading = false,
}: ClientFormModalProps) {
  const isEditMode = !!client;
  const [currentStep, setCurrentStep] = useState<number>(0);
  const [initialFormSnapshot, setInitialFormSnapshot] = useState<string>('');
  
  const [formData, setFormData] = useState<CreateClientData>({
    first_name: '',
    last_name: '',
    email: '',
    main_phone: '',
    home_phone: null,
    address: null,
    date_of_birth: null,
    nationality: 'Malawi',
    marital_status: null,
    dependents: 0,
    id_type: null,
    id_number: null,
    employment_company: null,
    employment_position: null,
    employment_employee_number: null,
    employment_start_date: null,
    gross_monthly_income: null,
    other_income: null,
    total_gross_income: null,
    net_take_home_pay: null,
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
  const [idAttachmentFile, setIdAttachmentFile] = useState<File | null>(null);
  const [generatedUploadLink, setGeneratedUploadLink] = useState('');
  const [generatedLinkExpiresAt, setGeneratedLinkExpiresAt] = useState<string | null>(null);
  const [isGeneratingLink, setIsGeneratingLink] = useState(false);
  const [mainPhoneCountryCode, setMainPhoneCountryCode] = useState<string>(getOptionValueByDialCode(DEFAULT_DIAL_CODE));
  const [mainPhoneLocal, setMainPhoneLocal] = useState<string>('');
  const [homePhoneCountryCode, setHomePhoneCountryCode] = useState<string>(getOptionValueByDialCode(DEFAULT_DIAL_CODE));
  const [homePhoneLocal, setHomePhoneLocal] = useState<string>('');
  const [emergencyPhoneCountryCode, setEmergencyPhoneCountryCode] = useState<string>(getOptionValueByDialCode(DEFAULT_DIAL_CODE));
  const [emergencyPhoneLocal, setEmergencyPhoneLocal] = useState<string>('');
  const idAttachmentInputRef = useRef<HTMLInputElement>(null);
  const idCameraInputRef = useRef<HTMLInputElement>(null);

  const applyPhoneValue = (
    field: PhoneFieldName,
    countryOptionValue: string,
    localNumber: string,
  ) => {
    const dialCode = getDialCodeFromOptionValue(countryOptionValue);
    const sanitizedLocal = sanitizeLocalPhoneNumber(localNumber);
    const value = sanitizedLocal ? `${dialCode}${sanitizedLocal}` : '';
    setFormData((prev) => ({
      ...prev,
      [field]: field === 'main_phone' ? value : value || null,
    }));
  };

  const snapshotFormData = (data: CreateClientData): string =>
    JSON.stringify({
      first_name: data.first_name || '',
      last_name: data.last_name || '',
      email: data.email || '',
      main_phone: data.main_phone || '',
      home_phone: data.home_phone || null,
      address: data.address || null,
      date_of_birth: data.date_of_birth || null,
      nationality: data.nationality || '',
      marital_status: data.marital_status || null,
      dependents: data.dependents ?? 0,
      id_type: data.id_type || null,
      id_number: data.id_number || null,
      employment_company: data.employment_company || null,
      employment_position: data.employment_position || null,
      employment_employee_number: data.employment_employee_number || null,
      employment_start_date: data.employment_start_date || null,
      gross_monthly_income: data.gross_monthly_income ?? null,
      other_income: data.other_income ?? null,
      total_gross_income: data.total_gross_income ?? null,
      net_take_home_pay: data.net_take_home_pay ?? null,
      emergency_contact_name: data.emergency_contact_name || null,
      emergency_contact_phone: data.emergency_contact_phone || null,
      preferred_contact_method: data.preferred_contact_method || 'email',
      status: data.status || 'active',
      latitude: data.latitude ?? null,
      longitude: data.longitude ?? null,
      title: data.title || null,
      gender: data.gender || null,
      bank_account_number: data.bank_account_number || null,
      bank_name: data.bank_name || null,
      bank_branch: data.bank_branch || null,
    });

  useEffect(() => {
    if (isOpen) {
      // Prevent body scroll when modal is open
      lockBodyScroll();
      
      if (client) {
        const parsedMainPhone = splitPhoneNumber(client.main_phone);
        const parsedHomePhone = splitPhoneNumber(client.home_phone);
        const parsedEmergencyPhone = splitPhoneNumber(client.emergency_contact_phone);

        const seededData: CreateClientData = {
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
          gross_monthly_income: client.gross_monthly_income ?? null,
          other_income: client.other_income ?? null,
          total_gross_income: client.total_gross_income ?? null,
          net_take_home_pay: client.net_take_home_pay ?? null,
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
        };
        setFormData(seededData);
        setInitialFormSnapshot(snapshotFormData(seededData));
        setMainPhoneCountryCode(getOptionValueByDialCode(parsedMainPhone.dialCode));
        setMainPhoneLocal(parsedMainPhone.localNumber);
        setHomePhoneCountryCode(getOptionValueByDialCode(parsedHomePhone.dialCode));
        setHomePhoneLocal(parsedHomePhone.localNumber);
        setEmergencyPhoneCountryCode(getOptionValueByDialCode(parsedEmergencyPhone.dialCode));
        setEmergencyPhoneLocal(parsedEmergencyPhone.localNumber);
      } else {
        const seededData: CreateClientData = {
          first_name: '',
          last_name: '',
          email: '',
          main_phone: '',
          home_phone: null,
          address: null,
          date_of_birth: null,
          nationality: 'Malawi',
          marital_status: null,
          dependents: 0,
          id_type: null,
          id_number: null,
          employment_company: null,
          employment_position: null,
          employment_employee_number: null,
          employment_start_date: null,
          gross_monthly_income: null,
          other_income: null,
          total_gross_income: null,
          net_take_home_pay: null,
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
        };
        setFormData(seededData);
        setInitialFormSnapshot(snapshotFormData(seededData));
        setMainPhoneCountryCode(getOptionValueByDialCode(DEFAULT_DIAL_CODE));
        setMainPhoneLocal('');
        setHomePhoneCountryCode(getOptionValueByDialCode(DEFAULT_DIAL_CODE));
        setHomePhoneLocal('');
        setEmergencyPhoneCountryCode(getOptionValueByDialCode(DEFAULT_DIAL_CODE));
        setEmergencyPhoneLocal('');
      }
      setErrors({});
      setIdAttachmentFile(null);
      setGeneratedUploadLink('');
      setGeneratedLinkExpiresAt(null);
      setCurrentStep(0);
    } else {
      // Restore body scroll when modal is closed
      unlockBodyScroll();
    }

    // Cleanup: restore scroll on unmount
    return () => {
      unlockBodyScroll();
    };
  }, [isOpen, client]);

  const handleGenerateIdUploadLink = async () => {
    if (!isEditMode || !client?.id) {
      toast.error('Save the client first before generating an upload link');
      return;
    }
    if (!formData.id_type) {
      toast.error('Select ID type before generating link');
      return;
    }

    setIsGeneratingLink(true);
    try {
      const { data, error } = await generateSecureDocumentUploadLink({
        entityType: 'client',
        entityId: client.id,
        documentType: 'id',
        idType: formData.id_type,
        description: 'Client ID attachment',
        expiresInSeconds: 300,
      });
      if (error || !data) {
        throw new Error(error?.message || 'Failed to generate upload link');
      }
      setGeneratedUploadLink(data.url);
      setGeneratedLinkExpiresAt(data.expiresAt);
      toast.success('Secure upload link generated');
    } catch (error: any) {
      toast.error(error?.message || 'Failed to generate upload link');
    } finally {
      setIsGeneratingLink(false);
    }
  };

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
        await onSubmit(updateData, { idAttachmentFile });
      } else {
        const createData: CreateClientData = {
          ...formData,
          status: 'active',
        };
        await onSubmit(createData, { idAttachmentFile });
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
  const hasChanges = isEditMode && (
    snapshotFormData(formData) !== initialFormSnapshot || !!idAttachmentFile
  );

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
      <Card className="w-[calc(100vw-1rem)] max-w-5xl h-[calc(100dvh-1rem)] sm:h-[92vh] overflow-hidden grid grid-rows-[auto_minmax(0,1fr)]" onClick={(e) => e.stopPropagation()}>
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
                  <button
                    key={step.id}
                    type="button"
                    onClick={() => {
                      if (isEditMode) {
                        setCurrentStep(index);
                      }
                    }}
                    disabled={isLoading || !isEditMode}
                    className={cn(
                      'inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium border transition-colors',
                      isEditMode ? 'cursor-pointer hover:border-primary/40' : 'cursor-default',
                      index < currentStep
                        ? 'bg-primary/10 text-primary border-primary/20'
                        : index === currentStep
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-background text-muted-foreground border-border'
                    )}
                  >
                    {index < currentStep ? 'Done' : `Step ${index + 1}`} · {step.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-6 py-5">
              <div className="space-y-4">
            {/* Personal Information Step */}
            {activeStepId === 'personal' && (
              <FieldGroup>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-4">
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

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-4">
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

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-4">
                  <Field>
                    <FieldLabel htmlFor="main_phone">Main Phone *</FieldLabel>
                    <div className="grid grid-cols-1 sm:grid-cols-[170px_minmax(0,1fr)] gap-2">
                      <SearchableSelect
                        options={COUNTRY_CODE_OPTIONS}
                        value={mainPhoneCountryCode}
                        onValueChange={(value) => {
                          setMainPhoneCountryCode(value);
                          applyPhoneValue('main_phone', value, mainPhoneLocal);
                        }}
                        placeholder="Country code"
                        searchPlaceholder="Search country or dial code..."
                        disabled={isLoading}
                        error={!!errors.main_phone}
                      />
                      <Input
                        id="main_phone"
                        value={mainPhoneLocal}
                        onChange={(e) => {
                          const phone = sanitizeLocalPhoneNumber(e.target.value);
                          setMainPhoneLocal(phone);
                          applyPhoneValue('main_phone', mainPhoneCountryCode, phone);
                        }}
                        placeholder="Phone number"
                        disabled={isLoading}
                        className={cn(errors.main_phone && 'border-destructive')}
                      />
                    </div>
                    {errors.main_phone && (
                      <p className="text-sm text-destructive">{errors.main_phone}</p>
                    )}
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="home_phone">Home Phone</FieldLabel>
                    <div className="grid grid-cols-1 sm:grid-cols-[170px_minmax(0,1fr)] gap-2">
                      <SearchableSelect
                        options={COUNTRY_CODE_OPTIONS}
                        value={homePhoneCountryCode}
                        onValueChange={(value) => {
                          setHomePhoneCountryCode(value);
                          applyPhoneValue('home_phone', value, homePhoneLocal);
                        }}
                        placeholder="Country code"
                        searchPlaceholder="Search country or dial code..."
                        disabled={isLoading}
                      />
                      <Input
                        id="home_phone"
                        value={homePhoneLocal}
                        onChange={(e) => {
                          const phone = sanitizeLocalPhoneNumber(e.target.value);
                          setHomePhoneLocal(phone);
                          applyPhoneValue('home_phone', homePhoneCountryCode, phone);
                        }}
                        placeholder="Phone number"
                        disabled={isLoading}
                      />
                    </div>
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

              </FieldGroup>
            )}

            {/* Date of Birth & Identity Step */}
            {activeStepId === 'dob' && (
              <FieldGroup>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-4">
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
                    <SearchableSelect
                      options={NATIONALITY_OPTIONS}
                      value={formData.nationality}
                      onValueChange={(value) => setFormData({ ...formData, nationality: value })}
                      placeholder="Select nationality"
                      searchPlaceholder="Search nationality..."
                      disabled={isLoading}
                    />
                  </Field>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-4">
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

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-4">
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

                <Field>
                  <FieldLabel htmlFor="id_attachment">ID Attachment</FieldLabel>
                  <div className="mb-2 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => idAttachmentInputRef.current?.click()}
                      disabled={isLoading}
                    >
                      <Paperclip className="h-3.5 w-3.5 mr-1" />
                      Choose File
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => idCameraInputRef.current?.click()}
                      disabled={isLoading}
                    >
                      <Camera className="h-3.5 w-3.5 mr-1" />
                      Open Camera
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleGenerateIdUploadLink()}
                      disabled={isLoading || isGeneratingLink}
                    >
                      <Link2 className="h-3.5 w-3.5 mr-1" />
                      {isGeneratingLink
                        ? 'Generating...'
                        : isEditMode
                          ? 'Generate Upload Link'
                          : 'Save Account First'}
                    </Button>
                  </div>
                  <Input
                    id="id_attachment"
                    ref={idAttachmentInputRef}
                    type="file"
                    accept=".pdf,image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;
                      setIdAttachmentFile(file);
                    }}
                    disabled={isLoading}
                  />
                  <input
                    ref={idCameraInputRef}
                    type="file"
                    className="hidden"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;
                      setIdAttachmentFile(file);
                    }}
                    disabled={isLoading}
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Attach ID document (PDF or image). Max size depends on storage limits.
                  </p>
                  {generatedUploadLink && (
                    <SecureUploadLinkCard url={generatedUploadLink} expiresAt={generatedLinkExpiresAt} />
                  )}
                </Field>
              </FieldGroup>
            )}

            {/* Banking Information Step */}
            {activeStepId === 'banking' && (
              <FieldGroup>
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

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-4">
                  <Field>
                    <FieldLabel htmlFor="gross_monthly_income">Gross Monthly Income (MWK)</FieldLabel>
                    <Input
                      id="gross_monthly_income"
                      type="number"
                      min="0"
                      step="0.01"
                      value={formData.gross_monthly_income ?? ''}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          gross_monthly_income: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                      disabled={isLoading}
                      placeholder="0.00"
                    />
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="other_income">Other Income (MWK)</FieldLabel>
                    <Input
                      id="other_income"
                      type="number"
                      min="0"
                      step="0.01"
                      value={formData.other_income ?? ''}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          other_income: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                      disabled={isLoading}
                      placeholder="0.00"
                    />
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="total_gross_income">Total Gross Income (MWK)</FieldLabel>
                    <Input
                      id="total_gross_income"
                      type="number"
                      min="0"
                      step="0.01"
                      value={formData.total_gross_income ?? ''}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          total_gross_income: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                      disabled={isLoading}
                      placeholder="0.00"
                    />
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="net_take_home_pay">Net Take Home Pay (MWK)</FieldLabel>
                    <Input
                      id="net_take_home_pay"
                      type="number"
                      min="0"
                      step="0.01"
                      value={formData.net_take_home_pay ?? ''}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          net_take_home_pay: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                      disabled={isLoading}
                      placeholder="0.00"
                    />
                  </Field>
                </div>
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
                  <div className="grid grid-cols-1 sm:grid-cols-[170px_minmax(0,1fr)] gap-2">
                    <SearchableSelect
                      options={COUNTRY_CODE_OPTIONS}
                      value={emergencyPhoneCountryCode}
                      onValueChange={(value) => {
                        setEmergencyPhoneCountryCode(value);
                        applyPhoneValue('emergency_contact_phone', value, emergencyPhoneLocal);
                      }}
                      placeholder="Country code"
                      searchPlaceholder="Search country or dial code..."
                      disabled={isLoading}
                    />
                    <Input
                      id="emergency_contact_phone"
                      value={emergencyPhoneLocal}
                      onChange={(e) => {
                        const phone = sanitizeLocalPhoneNumber(e.target.value);
                        setEmergencyPhoneLocal(phone);
                        applyPhoneValue('emergency_contact_phone', emergencyPhoneCountryCode, phone);
                      }}
                      placeholder="Phone number"
                      disabled={isLoading}
                    />
                  </div>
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

              </div>
            </div>

            <div className="shrink-0 flex flex-col gap-2 px-4 py-4 border-t bg-background sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div className="flex w-full gap-2 sm:w-auto">
                <Button
                  type="button"
                  variant="outline"
                  onClick={onClose}
                  disabled={isLoading}
                  className="w-full sm:w-auto"
                >
                  Cancel
                </Button>
              </div>
              <div className="flex w-full gap-2 sm:w-auto">
                {!isFirstStep && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handlePrevious}
                    disabled={isLoading}
                    className="w-full sm:w-auto"
                  >
                    Previous
                  </Button>
                )}
                {!isLastStep ? (
                  <Button
                    type="button"
                    onClick={handleNext}
                    disabled={isLoading}
                    className="w-full sm:w-auto"
                  >
                    Next
                  </Button>
                ) : !isEditMode ? (
                  <Button 
                    type="button"
                    onClick={handleSubmit}
                    disabled={isLoading}
                    className="w-full sm:w-auto"
                  >
                    {isLoading
                      ? 'Saving...'
                      : isEditMode
                      ? 'Update Client'
                      : 'Create Client'}
                  </Button>
                ) : null}
                {isEditMode && (
                  <Button
                    type="button"
                    onClick={handleSubmit}
                    disabled={isLoading || !hasChanges}
                    className="w-full sm:w-auto"
                  >
                    {isLoading ? 'Saving...' : 'Save Changes'}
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
