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
import { FieldGroup, FieldLabel } from '@/components/ui/field';
import { Checkbox } from '@/components/ui/checkbox';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { lockBodyScroll, unlockBodyScroll } from '@/lib/scrollLock';
import type { LoanProduct, CreateLoanProductData, UpdateLoanProductData } from '@/lib/loanProducts';

interface ProductFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CreateLoanProductData | UpdateLoanProductData) => Promise<void>;
  product?: LoanProduct | null;
  isLoading?: boolean;
}

type TabType = 'basic' | 'terms' | 'penalties' | 'requirements';

const TABS: { id: TabType; label: string }[] = [
  { id: 'basic', label: 'Basic Information' },
  { id: 'terms', label: 'Terms & Rates' },
  { id: 'penalties', label: 'Penalties' },
  { id: 'requirements', label: 'Requirements' },
];

export function ProductFormModal({
  isOpen,
  onClose,
  onSubmit,
  product,
  isLoading = false,
}: ProductFormModalProps) {
  const isEditMode = !!product;
  const [activeTab, setActiveTab] = useState<TabType>('basic');
  
  const [formData, setFormData] = useState<CreateLoanProductData>({
    type: 'civil',
    name: '',
    code: '',
    interest_rate: 0,
    processing_fee: 5,
    interest_method: 'simple_compound',
    min_amount: 0,
    max_amount: 0,
    min_term: 0,
    max_term: 0,
    repayment_start_delay: 1,
    penalty_rate: 5,
    grace_period_days: 5,
    status: 'active',
    requires_employee_number: false,
    requires_psm_verification: false,
    requires_business_certificate: false,
    requires_mou: false,
    requires_collateral: false,
    collateral_threshold: null,
    requires_group: false,
    min_group_size: null,
    max_group_size: null,
    requires_deposit: false,
    deposit_percentage: null,
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [collateralThresholdDisplay, setCollateralThresholdDisplay] = useState<string>('');
  const [interestRateInput, setInterestRateInput] = useState<string>('0');
  const [penaltyRateInput, setPenaltyRateInput] = useState<string>('5');

  useEffect(() => {
    if (isOpen) {
      // Prevent body scroll when modal is open
      lockBodyScroll();
      
      if (product) {
        setFormData({
          type: product.type,
          name: product.name,
          code: product.code,
          interest_rate: product.interest_rate,
          processing_fee: product.processing_fee,
          interest_method: product.interest_method,
          min_amount: product.min_amount,
          max_amount: product.max_amount,
          min_term: product.min_term,
          max_term: product.max_term,
          repayment_start_delay: product.repayment_start_delay,
          penalty_rate: product.penalty_rate ?? 5,
          grace_period_days: product.grace_period_days ?? 5,
          status: product.status,
          requires_employee_number: product.requires_employee_number,
          requires_psm_verification: product.requires_psm_verification,
          requires_business_certificate: product.requires_business_certificate,
          requires_mou: product.requires_mou,
          requires_collateral: product.requires_collateral,
          collateral_threshold: product.collateral_threshold,
          requires_group: product.requires_group,
          min_group_size: product.min_group_size,
          max_group_size: product.max_group_size,
          requires_deposit: product.requires_deposit,
          deposit_percentage: product.deposit_percentage,
        });
        setInterestRateInput(String(product.interest_rate ?? 0));
        setPenaltyRateInput(String(product.penalty_rate ?? 5));
        setCollateralThresholdDisplay(
          product.collateral_threshold != null
            ? product.collateral_threshold.toLocaleString('en-US')
            : ''
        );
      } else {
        setFormData({
          type: 'civil',
          name: '',
          code: '',
          interest_rate: 0,
          processing_fee: 5,
          interest_method: 'simple_compound',
          min_amount: 0,
          max_amount: 0,
          min_term: 0,
          max_term: 0,
          repayment_start_delay: 1,
          penalty_rate: 5,
          grace_period_days: 5,
          status: 'active',
          requires_employee_number: false,
          requires_psm_verification: false,
          requires_business_certificate: false,
          requires_mou: false,
          requires_collateral: false,
          collateral_threshold: null,
          requires_group: false,
          min_group_size: null,
          max_group_size: null,
          requires_deposit: false,
          deposit_percentage: null,
        });
        setInterestRateInput('0');
        setPenaltyRateInput('5');
        setCollateralThresholdDisplay('');
      }
      setErrors({});
      setActiveTab('basic');
    } else {
      // Restore body scroll when modal is closed
      unlockBodyScroll();
    }

    // Cleanup: restore scroll on unmount
    return () => {
      unlockBodyScroll();
    };
  }, [isOpen, product]);

  const validate = (candidate: CreateLoanProductData = formData): boolean => {
    const newErrors: Record<string, string> = {};

    if (!candidate.type) {
      newErrors.type = 'Type is required';
    }

    if (!candidate.name.trim()) {
      newErrors.name = 'Name is required';
    }

    if (!candidate.code.trim()) {
      newErrors.code = 'Code is required';
    }

    if (candidate.interest_rate < 0 || candidate.interest_rate > 100) {
      newErrors.interest_rate = 'Interest rate must be between 0 and 100';
    }

    if (candidate.processing_fee < 0 || candidate.processing_fee > 100) {
      newErrors.processing_fee = 'Processing fee rate must be between 0 and 100';
    }

    if (!candidate.interest_method) {
      newErrors.interest_method = 'Interest method is required';
    }

    if ((candidate.penalty_rate ?? 0) < 0 || (candidate.penalty_rate ?? 0) > 100) {
      newErrors.penalty_rate = 'Penalty rate must be between 0 and 100';
    } else if (Math.abs((candidate.penalty_rate ?? 0) * 10 - Math.round((candidate.penalty_rate ?? 0) * 10)) > 1e-9) {
      newErrors.penalty_rate = 'Penalty rate supports up to 1 decimal place';
    }

    if ((candidate.grace_period_days ?? 0) < 0) {
      newErrors.grace_period_days = 'Grace period days cannot be negative';
    }

    if (candidate.min_amount <= 0) {
      newErrors.min_amount = 'Min amount must be greater than 0';
    }

    if (candidate.max_amount <= 0) {
      newErrors.max_amount = 'Max amount must be greater than 0';
    } else if (candidate.max_amount < candidate.min_amount) {
      newErrors.max_amount = 'Max amount must be greater than or equal to min amount';
    }

    if (candidate.min_term <= 0) {
      newErrors.min_term = 'Min term must be greater than 0';
    }

    if (candidate.max_term < candidate.min_term) {
      newErrors.max_term = 'Max term must be greater than or equal to min term';
    }

    if (candidate.requires_collateral && (!candidate.collateral_threshold || candidate.collateral_threshold <= 0)) {
      newErrors.collateral_threshold = 'Collateral threshold is required when collateral is required';
    }

    if (candidate.requires_group) {
      if (!candidate.min_group_size || candidate.min_group_size <= 0) {
        newErrors.min_group_size = 'Min group size is required when group is required';
      }
      if (!candidate.max_group_size || candidate.max_group_size < (candidate.min_group_size || 0)) {
        newErrors.max_group_size = 'Max group size must be greater than or equal to min group size';
      }
    }

    if (candidate.requires_deposit && (!candidate.deposit_percentage || candidate.deposit_percentage < 0 || candidate.deposit_percentage > 100)) {
      newErrors.deposit_percentage = 'Deposit percentage must be between 0 and 100 when deposit is required';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const parsedInterestRate = Number.parseFloat(interestRateInput);
    const normalizedInterestRate = Number.isFinite(parsedInterestRate) ? parsedInterestRate : 0;
    const parsedPenaltyRate = Number.parseFloat(penaltyRateInput);
    const roundedPenaltyRate = Number.isFinite(parsedPenaltyRate)
      ? Math.round((parsedPenaltyRate + Number.EPSILON) * 10) / 10
      : 0;
    const nextFormData = {
      ...formData,
      interest_rate: normalizedInterestRate,
      penalty_rate: roundedPenaltyRate,
    };
    setFormData(nextFormData);
    
    if (
      normalizedInterestRate < 0 ||
      normalizedInterestRate > 100
    ) {
      setErrors((prev) => ({
        ...prev,
        interest_rate: 'Interest rate must be between 0 and 100',
      }));
      return;
    }

    if (roundedPenaltyRate < 0 || roundedPenaltyRate > 100) {
      setErrors((prev) => ({
        ...prev,
        penalty_rate: 'Penalty rate must be between 0 and 100',
      }));
      return;
    }

    if (!validate(nextFormData)) {
      return;
    }

    try {
      if (isEditMode) {
        const updateData: UpdateLoanProductData = {
          ...nextFormData,
        };
        await onSubmit(updateData);
      } else {
        const createData: CreateLoanProductData = {
          ...nextFormData,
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

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center p-2 sm:items-center sm:p-4">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/50"
        onClick={onClose}
      />

      {/* Modal */}
      <Card className="relative z-50 w-[calc(100vw-1rem)] max-w-4xl max-h-[95dvh] overflow-hidden flex flex-col sm:max-h-[90vh]">
        <CardHeader className="flex-shrink-0">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>
                {isEditMode ? 'Edit Product' : 'Create Product'}
              </CardTitle>
              <CardDescription>
                {isEditMode
                  ? 'Update loan product information'
                  : 'Add a new loan product to the system'}
              </CardDescription>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={onClose}
              disabled={isLoading}
              className="h-8 w-8"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>

        <CardContent className="flex-1 overflow-y-auto">
          {/* Tabs */}
          <div className="flex border-b mb-6">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'px-4 py-2 text-sm font-medium border-b-2 transition-colors',
                  activeTab === tab.id
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              // Prevent form submission on Enter key - only allow explicit button click
            }}
            className="space-y-6"
          >
            {/* Basic Information Tab */}
            {activeTab === 'basic' && (
              <div className="space-y-4">
                <FieldGroup>
                  <FieldLabel htmlFor="type">Type *</FieldLabel>
                  <Select
                    value={formData.type}
                    onValueChange={(value) =>
                      setFormData({ ...formData, type: value as any })
                    }
                  >
                    <SelectTrigger id="type">
                      <SelectValue placeholder="Select type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="civil">Civil</SelectItem>
                      <SelectItem value="business">Business</SelectItem>
                      <SelectItem value="contract">Contract</SelectItem>
                      <SelectItem value="private_employee">Private Employee</SelectItem>
                      <SelectItem value="group">Group</SelectItem>
                    </SelectContent>
                  </Select>
                  {errors.type && (
                    <p className="text-sm text-destructive mt-1">{errors.type}</p>
                  )}
                </FieldGroup>

                <FieldGroup>
                  <FieldLabel htmlFor="name">Name *</FieldLabel>
                  <Input
                    id="name"
                    value={formData.name}
                    onChange={(e) =>
                      setFormData({ ...formData, name: e.target.value })
                    }
                    placeholder="Enter product name"
                  />
                  {errors.name && (
                    <p className="text-sm text-destructive mt-1">{errors.name}</p>
                  )}
                </FieldGroup>

                <FieldGroup>
                  <FieldLabel htmlFor="code">Code *</FieldLabel>
                  <Input
                    id="code"
                    value={formData.code}
                    onChange={(e) =>
                      setFormData({ ...formData, code: e.target.value.toUpperCase() })
                    }
                    placeholder="Enter product code"
                    disabled={isEditMode}
                  />
                  {errors.code && (
                    <p className="text-sm text-destructive mt-1">{errors.code}</p>
                  )}
                </FieldGroup>

                <FieldGroup>
                  <FieldLabel htmlFor="status">Status *</FieldLabel>
                  <Select
                    value={formData.status}
                    onValueChange={(value) =>
                      setFormData({ ...formData, status: value as any })
                    }
                  >
                    <SelectTrigger id="status">
                      <SelectValue placeholder="Select status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="inactive">Inactive</SelectItem>
                    </SelectContent>
                  </Select>
                  {errors.status && (
                    <p className="text-sm text-destructive mt-1">{errors.status}</p>
                  )}
                </FieldGroup>
              </div>
            )}

            {/* Terms & Rates Tab */}
            {activeTab === 'terms' && (
              <div className="space-y-4">
                <FieldGroup>
                  <FieldLabel htmlFor="interest_rate">Monthly Flat Interest Rate (%) *</FieldLabel>
                  <Input
                    id="interest_rate"
                    type="text"
                    inputMode="decimal"
                    step="0.0001"
                    min="0"
                    max="100"
                    value={interestRateInput}
                    onChange={(e) => {
                      const nextValue = e.target.value.replace(/,/g, '');
                      if (/^\d*\.?\d*$/.test(nextValue) || nextValue === '') {
                        setInterestRateInput(nextValue);
                        if (errors.interest_rate) {
                          setErrors((prev) => {
                            const clone = { ...prev };
                            delete clone.interest_rate;
                            return clone;
                          });
                        }
                      }
                    }}
                    onBlur={() => {
                      const parsed = Number.parseFloat(interestRateInput);
                      const normalized = Number.isFinite(parsed) ? parsed : 0;
                      setFormData((prev) => ({ ...prev, interest_rate: normalized }));
                      setInterestRateInput(interestRateInput === '' ? '0' : interestRateInput);
                    }}
                    placeholder="0.0000"
                  />
                  {errors.interest_rate && (
                    <p className="text-sm text-destructive mt-1">{errors.interest_rate}</p>
                  )}
                </FieldGroup>

                <FieldGroup>
                  <FieldLabel htmlFor="processing_fee">Processing Fee Rate (%) *</FieldLabel>
                  <Input
                    id="processing_fee"
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    value={formData.processing_fee || ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        processing_fee: parseFloat(e.target.value) || 0,
                      })
                    }
                    placeholder="5.00"
                  />
                  {errors.processing_fee && (
                    <p className="text-sm text-destructive mt-1">{errors.processing_fee}</p>
                  )}
                </FieldGroup>

                <FieldGroup>
                  <FieldLabel htmlFor="interest_method">Interest Method *</FieldLabel>
                  <Select
                    value={formData.interest_method}
                    onValueChange={(value) =>
                      setFormData({ ...formData, interest_method: value as any })
                    }
                  >
                    <SelectTrigger id="interest_method">
                      <SelectValue placeholder="Select interest method" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="simple_compound">Simple Compound</SelectItem>
                      <SelectItem value="true_compound">True Compound</SelectItem>
                      <SelectItem value="reducing_balance">Reducing Balance</SelectItem>
                    </SelectContent>
                  </Select>
                  {errors.interest_method && (
                    <p className="text-sm text-destructive mt-1">{errors.interest_method}</p>
                  )}
                </FieldGroup>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-4">
                  <FieldGroup>
                    <FieldLabel htmlFor="min_amount">Min Amount *</FieldLabel>
                    <Input
                      id="min_amount"
                      type="number"
                      step="0.01"
                      min="0"
                      value={formData.min_amount || ''}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          min_amount: parseFloat(e.target.value) || 0,
                        })
                      }
                      placeholder="0.00"
                    />
                    {errors.min_amount && (
                      <p className="text-sm text-destructive mt-1">{errors.min_amount}</p>
                    )}
                  </FieldGroup>

                  <FieldGroup>
                    <FieldLabel htmlFor="max_amount">Max Amount *</FieldLabel>
                    <Input
                      id="max_amount"
                      type="number"
                      step="0.01"
                      min="0"
                      value={formData.max_amount || ''}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          max_amount: parseFloat(e.target.value) || 0,
                        })
                      }
                      placeholder="0.00"
                    />
                    {errors.max_amount && (
                      <p className="text-sm text-destructive mt-1">{errors.max_amount}</p>
                    )}
                  </FieldGroup>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-4">
                  <FieldGroup>
                    <FieldLabel htmlFor="min_term">Min Term (months) *</FieldLabel>
                    <Input
                      id="min_term"
                      type="number"
                      min="1"
                      value={formData.min_term || ''}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          min_term: parseInt(e.target.value) || 0,
                        })
                      }
                      placeholder="0"
                    />
                    {errors.min_term && (
                      <p className="text-sm text-destructive mt-1">{errors.min_term}</p>
                    )}
                  </FieldGroup>

                  <FieldGroup>
                    <FieldLabel htmlFor="max_term">Max Term (months) *</FieldLabel>
                    <Input
                      id="max_term"
                      type="number"
                      min="1"
                      value={formData.max_term || ''}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          max_term: parseInt(e.target.value) || 0,
                        })
                      }
                      placeholder="0"
                    />
                    {errors.max_term && (
                      <p className="text-sm text-destructive mt-1">{errors.max_term}</p>
                    )}
                  </FieldGroup>
                </div>

                <FieldGroup>
                  <FieldLabel htmlFor="repayment_start_delay">Repayment Start Delay (months)</FieldLabel>
                  <Input
                    id="repayment_start_delay"
                    type="number"
                    min="1"
                    value={formData.repayment_start_delay || 1}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        repayment_start_delay: parseInt(e.target.value) || 1,
                      })
                    }
                    placeholder="1"
                  />
                </FieldGroup>

              </div>
            )}

            {/* Penalties Tab */}
            {activeTab === 'penalties' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-4">
                  <FieldGroup>
                    <FieldLabel htmlFor="penalty_rate">Penalty Rate (%)</FieldLabel>
                    <Input
                      id="penalty_rate"
                      type="text"
                      inputMode="decimal"
                      min="0"
                      max="100"
                      value={penaltyRateInput}
                      onChange={(e) => {
                        const nextValue = e.target.value.replace(/,/g, '');
                        if (/^\d*\.?\d?$/.test(nextValue) || nextValue === '') {
                          setPenaltyRateInput(nextValue);
                          if (errors.penalty_rate) {
                            setErrors((prev) => {
                              const clone = { ...prev };
                              delete clone.penalty_rate;
                              return clone;
                            });
                          }
                        }
                      }}
                      onBlur={() => {
                        const parsed = Number.parseFloat(penaltyRateInput);
                        const normalized = Number.isFinite(parsed)
                          ? Math.round((parsed + Number.EPSILON) * 10) / 10
                          : 0;
                        setFormData((prev) => ({ ...prev, penalty_rate: normalized }));
                        setPenaltyRateInput(penaltyRateInput === '' ? '0' : penaltyRateInput);
                      }}
                      placeholder="5.0"
                    />
                    {errors.penalty_rate && (
                      <p className="text-sm text-destructive mt-1">{errors.penalty_rate}</p>
                    )}
                  </FieldGroup>

                  <FieldGroup>
                    <FieldLabel htmlFor="grace_period_days">Grace Period (days)</FieldLabel>
                    <Input
                      id="grace_period_days"
                      type="number"
                      min="0"
                      value={formData.grace_period_days ?? 5}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          grace_period_days: parseInt(e.target.value, 10) || 0,
                        })
                      }
                      placeholder="5"
                    />
                    {errors.grace_period_days && (
                      <p className="text-sm text-destructive mt-1">{errors.grace_period_days}</p>
                    )}
                  </FieldGroup>
                </div>
              </div>
            )}

            {/* Requirements Tab */}
            {activeTab === 'requirements' && (
              <div className="space-y-4">
                <div className="space-y-4">
                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="requires_employee_number"
                      checked={formData.requires_employee_number}
                      onCheckedChange={(checked) =>
                        setFormData({
                          ...formData,
                          requires_employee_number: checked === true,
                        })
                      }
                    />
                    <FieldLabel htmlFor="requires_employee_number" className="cursor-pointer">
                      Requires Employee Number
                    </FieldLabel>
                  </div>

                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="requires_psm_verification"
                      checked={formData.requires_psm_verification}
                      onCheckedChange={(checked) =>
                        setFormData({
                          ...formData,
                          requires_psm_verification: checked === true,
                        })
                      }
                    />
                    <FieldLabel htmlFor="requires_psm_verification" className="cursor-pointer">
                      Requires PSM Verification
                    </FieldLabel>
                  </div>

                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="requires_business_certificate"
                      checked={formData.requires_business_certificate}
                      onCheckedChange={(checked) =>
                        setFormData({
                          ...formData,
                          requires_business_certificate: checked === true,
                        })
                      }
                    />
                    <FieldLabel htmlFor="requires_business_certificate" className="cursor-pointer">
                      Requires Business Certificate
                    </FieldLabel>
                  </div>

                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="requires_mou"
                      checked={formData.requires_mou}
                      onCheckedChange={(checked) =>
                        setFormData({
                          ...formData,
                          requires_mou: checked === true,
                        })
                      }
                    />
                    <FieldLabel htmlFor="requires_mou" className="cursor-pointer">
                      Requires MOU
                    </FieldLabel>
                  </div>

                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="requires_collateral"
                      checked={formData.requires_collateral}
                      onCheckedChange={(checked) =>
                        setFormData({
                          ...formData,
                          requires_collateral: checked === true,
                        })
                      }
                    />
                    <FieldLabel htmlFor="requires_collateral" className="cursor-pointer">
                      Requires Collateral
                    </FieldLabel>
                  </div>

                  {formData.requires_collateral && (
                    <FieldGroup>
                      <FieldLabel htmlFor="collateral_threshold">Collateral Threshold</FieldLabel>
                      <Input
                        id="collateral_threshold"
                        type="text"
                        inputMode="decimal"
                        value={collateralThresholdDisplay}
                        onChange={(e) => {
                          const rawValue = e.target.value.replace(/,/g, '').replace(/[^\d.]/g, '');
                          const parts = rawValue.split('.');
                          const normalizedValue = parts.length > 2
                            ? `${parts[0]}.${parts.slice(1).join('')}`
                            : rawValue;

                          const [intPart, decPart] = normalizedValue.split('.');
                          const formattedInt = intPart ? parseInt(intPart, 10).toLocaleString('en-US') : '';
                          const formattedDisplay = decPart !== undefined
                            ? `${formattedInt}.${decPart}`
                            : formattedInt;

                          setCollateralThresholdDisplay(normalizedValue === '.' ? '0.' : formattedDisplay);
                          setFormData({
                            ...formData,
                            collateral_threshold: parseFloat(normalizedValue) || null,
                          });
                        }}
                        onBlur={() => {
                          if (formData.collateral_threshold != null) {
                            setCollateralThresholdDisplay(formData.collateral_threshold.toLocaleString('en-US'));
                          } else {
                            setCollateralThresholdDisplay('');
                          }
                        }}
                        placeholder="0.00"
                      />
                      {errors.collateral_threshold && (
                        <p className="text-sm text-destructive mt-1">{errors.collateral_threshold}</p>
                      )}
                    </FieldGroup>
                  )}

                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="requires_group"
                      checked={formData.requires_group}
                      onCheckedChange={(checked) =>
                        setFormData({
                          ...formData,
                          requires_group: checked === true,
                        })
                      }
                    />
                    <FieldLabel htmlFor="requires_group" className="cursor-pointer">
                      Requires Group
                    </FieldLabel>
                  </div>

                  {formData.requires_group && (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-4">
                      <FieldGroup>
                        <FieldLabel htmlFor="min_group_size">Min Group Size</FieldLabel>
                        <Input
                          id="min_group_size"
                          type="number"
                          min="1"
                          value={formData.min_group_size || ''}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              min_group_size: parseInt(e.target.value) || null,
                            })
                          }
                          placeholder="0"
                        />
                        {errors.min_group_size && (
                          <p className="text-sm text-destructive mt-1">{errors.min_group_size}</p>
                        )}
                      </FieldGroup>

                      <FieldGroup>
                        <FieldLabel htmlFor="max_group_size">Max Group Size</FieldLabel>
                        <Input
                          id="max_group_size"
                          type="number"
                          min="1"
                          value={formData.max_group_size || ''}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              max_group_size: parseInt(e.target.value) || null,
                            })
                          }
                          placeholder="0"
                        />
                        {errors.max_group_size && (
                          <p className="text-sm text-destructive mt-1">{errors.max_group_size}</p>
                        )}
                      </FieldGroup>
                    </div>
                  )}

                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="requires_deposit"
                      checked={formData.requires_deposit}
                      onCheckedChange={(checked) =>
                        setFormData({
                          ...formData,
                          requires_deposit: checked === true,
                        })
                      }
                    />
                    <FieldLabel htmlFor="requires_deposit" className="cursor-pointer">
                      Requires Deposit
                    </FieldLabel>
                  </div>

                  {formData.requires_deposit && (
                    <FieldGroup>
                      <FieldLabel htmlFor="deposit_percentage">Deposit Percentage (%)</FieldLabel>
                      <Input
                        id="deposit_percentage"
                        type="number"
                        step="0.0001"
                        min="0"
                        max="100"
                        value={formData.deposit_percentage || ''}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            deposit_percentage: parseFloat(e.target.value) || null,
                          })
                        }
                        placeholder="0.0000"
                      />
                      {errors.deposit_percentage && (
                        <p className="text-sm text-destructive mt-1">{errors.deposit_percentage}</p>
                      )}
                    </FieldGroup>
                  )}
                </div>
              </div>
            )}

            {/* Form Actions */}
            <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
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
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  handleSubmit(e as any);
                }}
                disabled={isLoading}
                className="w-full sm:w-auto"
              >
                {isLoading
                  ? 'Saving...'
                  : isEditMode
                  ? 'Update Product'
                  : 'Create Product'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>,
    document.body
  );
}
