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
import { Checkbox } from '@/components/ui/checkbox';
import { X, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import type {
  LoanApplication,
  CreateLoanApplicationData,
  UpdateLoanApplicationData,
} from '@/lib/loanApplications';
import { createLoanApplication, calculateLoanTerms } from '@/lib/loanApplications';
import { fetchClients, type Client } from '@/lib/clients';
import { fetchLoanProducts, type LoanProduct } from '@/lib/loanProducts';

interface LoanApplicationFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CreateLoanApplicationData | UpdateLoanApplicationData) => Promise<void>;
  application?: LoanApplication | null;
  isLoading?: boolean;
}

type StepType = 'product' | 'client' | 'amount' | 'details' | 'review';

const STEPS: { id: StepType; label: string }[] = [
  { id: 'product', label: 'Product Selection' },
  { id: 'client', label: 'Client Selection' },
  { id: 'amount', label: 'Amount & Terms' },
  { id: 'details', label: 'Additional Details' },
  { id: 'review', label: 'Review & Submit' },
];

export function LoanApplicationFormModal({
  isOpen,
  onClose,
  onSubmit,
  application,
  isLoading = false,
}: LoanApplicationFormModalProps) {
  const isEditMode = !!application;
  const [currentStep, setCurrentStep] = useState<number>(0);
  const [clients, setClients] = useState<Client[]>([]);
  const [products, setProducts] = useState<LoanProduct[]>([]);
  const [clientSearchQuery, setClientSearchQuery] = useState<string>('');
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<LoanProduct | null>(null);
  const [amountDisplay, setAmountDisplay] = useState<string>('');
  
  // Group loan members (for group loans only)
  interface GroupMember {
    id: string; // temporary ID for React keys
    client: Client;
    amount: number;
    amountDisplay: string;
  }
  const [groupMembers, setGroupMembers] = useState<GroupMember[]>([]);
  const [groupClientSearchQuery, setGroupClientSearchQuery] = useState<string>('');

  const [formData, setFormData] = useState<CreateLoanApplicationData>({
    client_id: '',
    product_id: '',
    amount: 0,
    term: 0,
    interest_rate: 0,
    processing_fee: 0,
    monthly_payment: 0,
    total_interest: 0,
    total_amount: 0,
    employee_number: null,
    national_id: null,
    psm_verified: null,
    payroll_deduction: null,
    employer_id: null,
    disbursement_destination: 'cheque',
    collateral_type: null,
    collateral_value: null,
    group_deposit: null,
    group_name: null,
    status: 'draft',
    notes: null,
    internal_notes: null,
  });

  const [errors, setErrors] = useState<Record<string, string>>({});

  // Load clients and products
  useEffect(() => {
    if (isOpen) {
      loadClients();
      loadProducts();
    }
  }, [isOpen]);

  // Load form data when editing
  useEffect(() => {
    if (isOpen && application) {
      setFormData({
        client_id: application.client_id,
        product_id: application.product_id,
        amount: application.amount,
        term: application.term,
        interest_rate: application.interest_rate,
        processing_fee: application.processing_fee,
        monthly_payment: application.monthly_payment,
        total_interest: application.total_interest,
        total_amount: application.total_amount,
        employee_number: application.employee_number,
        national_id: application.national_id,
        psm_verified: application.psm_verified,
        payroll_deduction: application.payroll_deduction,
        employer_id: application.employer_id,
        disbursement_destination: application.disbursement_destination,
        collateral_type: application.collateral_type,
        collateral_value: application.collateral_value,
        group_deposit: application.group_deposit,
        group_name: application.group_name || null,
        status: application.status,
        notes: application.notes,
        internal_notes: application.internal_notes,
      });
      setAmountDisplay(application.amount > 0 ? application.amount.toLocaleString('en-US') : '');

      // Set selected client and product if available
      if (application.client) {
        const client = application.client;
        setSelectedClient(client);
        // Auto-fill national ID from client
        if (client.id_number) {
          setFormData(prev => ({ ...prev, national_id: client.id_number }));
        }
      }
      if (application.product) {
        setSelectedProduct(application.product);
      }
    } else if (isOpen) {
      // Reset form for new application
      setFormData({
        client_id: '',
        product_id: '',
        amount: 0,
        term: 0,
        interest_rate: 0,
        processing_fee: 0,
        monthly_payment: 0,
        total_interest: 0,
        total_amount: 0,
        employee_number: null,
        national_id: null,
        psm_verified: null,
        payroll_deduction: null,
        employer_id: null,
        disbursement_destination: 'cheque',
        collateral_type: null,
        collateral_value: null,
        group_deposit: null,
        group_name: null,
        status: 'draft',
        notes: null,
        internal_notes: null,
      });
      setAmountDisplay('');
      setSelectedClient(null);
      setSelectedProduct(null);
      setClientSearchQuery('');
      setGroupMembers([]);
      setGroupClientSearchQuery('');
    }
    setErrors({});
    setCurrentStep(0);
  }, [isOpen, application]);

  // Reset group members when product changes (if switching away from group loan)
  useEffect(() => {
    if (!selectedProduct) return;
    
    if (!selectedProduct.requires_group && groupMembers.length > 0) {
      // Switching away from group loan - clear group members
      setGroupMembers([]);
    } else if (selectedProduct.requires_group && selectedClient && groupMembers.length === 0) {
      // If switching to group loan and we have a selected client, add them to group
      setGroupMembers([{
        id: `temp-${Date.now()}`,
        client: selectedClient,
        amount: formData.amount,
        amountDisplay: amountDisplay || '0',
      }]);
      setSelectedClient(null);
      setFormData(prev => ({ ...prev, client_id: '', amount: 0 }));
      setAmountDisplay('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProduct?.id, selectedProduct?.requires_group]);

  // Prevent body scroll when modal is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = '';
      };
    }
  }, [isOpen]);

  const loadClients = async () => {
    const { data } = await fetchClients();
    if (data) {
      setClients(data);
    }
  };

  const loadProducts = async () => {
    const { data } = await fetchLoanProducts({ status: 'active' });
    if (data) {
      setProducts(data);
    }
  };

  // Filter clients based on search
  const filteredClients = clients.filter(
    (client) =>
      `${client.first_name} ${client.last_name}`.toLowerCase().includes(clientSearchQuery.toLowerCase()) ||
      client.email.toLowerCase().includes(clientSearchQuery.toLowerCase()) ||
      client.main_phone.includes(clientSearchQuery)
  );

  // Filter clients for group selection (exclude already added members)
  const filteredGroupClients = clients.filter(
    (client) => {
      const isAlreadyAdded = groupMembers.some(m => m.client.id === client.id);
      if (isAlreadyAdded) return false;
      return (
        `${client.first_name} ${client.last_name}`.toLowerCase().includes(groupClientSearchQuery.toLowerCase()) ||
        client.email.toLowerCase().includes(groupClientSearchQuery.toLowerCase()) ||
        client.main_phone.includes(groupClientSearchQuery)
      );
    }
  );

  // Add client to group
  const addClientToGroup = (client: Client) => {
    const newMember: GroupMember = {
      id: `temp-${Date.now()}-${Math.random()}`,
      client,
      amount: 0,
      amountDisplay: '',
    };
    setGroupMembers([...groupMembers, newMember]);
    setGroupClientSearchQuery('');
  };

  // Remove client from group
  const removeClientFromGroup = (memberId: string) => {
    setGroupMembers(groupMembers.filter(m => m.id !== memberId));
  };

  // Update group member amount
  const updateGroupMemberAmount = (memberId: string, value: string) => {
    const rawValue = value.replace(/[^\d.]/g, '');
    const parts = rawValue.split('.');
    const formattedValue = parts.length > 2 
      ? parts[0] + '.' + parts.slice(1).join('')
      : rawValue;
    const numericValue = parseFloat(formattedValue) || 0;

    setGroupMembers(groupMembers.map(m => {
      if (m.id === memberId) {
        let displayValue = '';
        if (formattedValue === '' || formattedValue === '.') {
          displayValue = formattedValue;
        } else {
          const [intPart, decPart] = formattedValue.split('.');
          const formattedInt = intPart ? parseInt(intPart, 10).toLocaleString('en-US') : '';
          displayValue = decPart !== undefined 
            ? `${formattedInt}.${decPart}` 
            : formattedInt;
        }
        return { ...m, amount: numericValue, amountDisplay: displayValue };
      }
      return m;
    }));
  };

  // Calculate loan terms when product, amount, or term changes
  useEffect(() => {
    if (selectedProduct && formData.amount > 0 && formData.term > 0) {
      const terms = calculateLoanTerms(
        formData.amount,
        formData.term,
        selectedProduct.interest_rate,
        selectedProduct.processing_fee
      );
      setFormData((prev) => ({
        ...prev,
        interest_rate: selectedProduct.interest_rate,
        processing_fee: selectedProduct.processing_fee,
        monthly_payment: terms.monthly_payment,
        total_interest: terms.total_interest,
        total_amount: terms.total_amount,
      }));
    }
  }, [selectedProduct, formData.amount, formData.term]);

  const validateStep = (step: number): boolean => {
    const newErrors: Record<string, string> = {};
    const stepId = STEPS[step]?.id;

    if (stepId === 'product') {
      if (!formData.product_id) {
        newErrors.product_id = 'Please select a loan product';
      }
    } else if (stepId === 'client') {
      if (selectedProduct?.requires_group) {
        // Group loan validation
        if (groupMembers.length === 0) {
          newErrors.group_members = 'Please add at least one client to the group';
        } else if (selectedProduct.min_group_size && groupMembers.length < selectedProduct.min_group_size) {
          newErrors.group_members = `Group must have at least ${selectedProduct.min_group_size} members`;
        } else if (selectedProduct.max_group_size && groupMembers.length > selectedProduct.max_group_size) {
          newErrors.group_members = `Group cannot have more than ${selectedProduct.max_group_size} members`;
        }
        // Validate each member has an amount
        groupMembers.forEach((member, index) => {
          if (!member.amount || member.amount <= 0) {
            newErrors[`group_member_${index}_amount`] = 'Amount is required for each member';
          } else if (selectedProduct) {
            if (member.amount < selectedProduct.min_amount) {
              newErrors[`group_member_${index}_amount`] = `Amount must be at least ${selectedProduct.min_amount.toLocaleString()}`;
            } else if (member.amount > selectedProduct.max_amount) {
              newErrors[`group_member_${index}_amount`] = `Amount must not exceed ${selectedProduct.max_amount.toLocaleString()}`;
            }
          }
        });
      } else {
        // Single client validation
        if (!formData.client_id) {
          newErrors.client_id = 'Please select a client';
        }
      }
    } else if (stepId === 'amount') {
      // For group loans, amounts are validated in the client step
      // Only validate amount for non-group loans
      if (!selectedProduct?.requires_group) {
        if (!formData.amount || formData.amount <= 0) {
          newErrors.amount = 'Amount must be greater than 0';
        } else if (selectedProduct) {
          if (formData.amount < selectedProduct.min_amount) {
            newErrors.amount = `Amount must be at least ${selectedProduct.min_amount.toLocaleString()}`;
          } else if (formData.amount > selectedProduct.max_amount) {
            newErrors.amount = `Amount must not exceed ${selectedProduct.max_amount.toLocaleString()}`;
          }
        }
      }
      // Validate term for both group and single loans
      if (!formData.term || formData.term <= 0) {
        newErrors.term = 'Term must be greater than 0';
      } else if (selectedProduct) {
        if (formData.term < selectedProduct.min_term) {
          newErrors.term = `Term must be at least ${selectedProduct.min_term} months`;
        } else if (formData.term > selectedProduct.max_term) {
          newErrors.term = `Term must not exceed ${selectedProduct.max_term} months`;
        }
      }
    } else if (stepId === 'details') {
      // Validate based on product requirements
      if (selectedProduct) {
        if (selectedProduct.requires_group) {
          // Group loan: validate group_name is required
          if (!formData.group_name || !formData.group_name.trim()) {
            newErrors.group_name = 'Group name is required for group loans';
          }
        }
        if (selectedProduct.requires_employee_number && !formData.employee_number) {
          newErrors.employee_number = 'Employee number is required for this product';
        }
        if (selectedProduct.requires_psm_verification && formData.psm_verified !== true) {
          newErrors.psm_verified = 'PSM verification is required for this product';
        }
        if (selectedProduct.requires_collateral) {
          if (!formData.collateral_type) {
            newErrors.collateral_type = 'Collateral type is required for this product';
          }
          if (!formData.collateral_value || formData.collateral_value <= 0) {
            newErrors.collateral_value = 'Collateral value is required for this product';
          } else if (selectedProduct.collateral_threshold && formData.collateral_value < selectedProduct.collateral_threshold) {
            newErrors.collateral_value = `Collateral value must be at least ${selectedProduct.collateral_threshold.toLocaleString()}`;
          }
        }
        if (selectedProduct.requires_deposit) {
          if (selectedProduct.requires_group) {
            // Group loan: validate deposit based on total group amount (10%)
            const totalGroupAmount = groupMembers.reduce((sum, member) => sum + member.amount, 0);
            const requiredDeposit = (totalGroupAmount * 10) / 100; // Fixed 10% for group loans
            // For group loans, deposit is auto-calculated, so we just need to ensure it's valid
            if (requiredDeposit <= 0) {
              newErrors.group_deposit = 'Deposit calculation error: please check group member amounts';
            }
          } else {
            // Single loan: validate deposit based on loan amount
            if (!formData.group_deposit || formData.group_deposit <= 0) {
              newErrors.group_deposit = 'Deposit is required for this product';
            } else if (selectedProduct.deposit_percentage) {
              const requiredDeposit = (formData.amount * selectedProduct.deposit_percentage) / 100;
              if (formData.group_deposit < requiredDeposit) {
                newErrors.group_deposit = `Deposit must be at least ${requiredDeposit.toLocaleString()} (${selectedProduct.deposit_percentage}% of loan amount)`;
              }
            }
          }
        }
      }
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateStep(currentStep)) {
      return;
    }

    try {
      if (isEditMode) {
        // Editing: single application
        const updateData: UpdateLoanApplicationData = {
          ...formData,
        };
        await onSubmit(updateData);
      } else {
        // Creating: handle group loans vs single loans
        if (selectedProduct?.requires_group && groupMembers.length > 0) {
          // Create ONE application for group loan
          // Calculate total group amount and deposit
          const totalGroupAmount = groupMembers.reduce((sum, member) => sum + member.amount, 0);
          let groupDeposit: number | null = null;
          if (selectedProduct.requires_deposit) {
            groupDeposit = (totalGroupAmount * 10) / 100; // Fixed 10% for group loans
          }
          
          // Calculate terms based on total group amount
          const terms = calculateLoanTerms(
            totalGroupAmount,
            formData.term,
            selectedProduct.interest_rate,
            selectedProduct.processing_fee
          );
          
          // Prepare group members data for insertion
          const membersToInsert = groupMembers.map((member) => ({
            name: `${member.client.first_name} ${member.client.last_name}`,
            national_id: member.client.id_number || '',
            amount: member.amount,
          }));
          
          // Create single application with group_name and group members
          const createData: CreateLoanApplicationData = {
            client_id: groupMembers[0].client.id, // Use first member's client_id
            product_id: formData.product_id,
            amount: totalGroupAmount,
            term: formData.term,
            interest_rate: selectedProduct.interest_rate,
            processing_fee: selectedProduct.processing_fee,
            monthly_payment: terms.monthly_payment,
            total_interest: terms.total_interest,
            total_amount: terms.total_amount,
            employee_number: formData.employee_number,
            national_id: groupMembers[0].client.id_number || null,
            psm_verified: formData.psm_verified,
            payroll_deduction: null, // Group loans don't have payroll deduction
            employer_id: null, // Group loans don't have employer ID
            disbursement_destination: formData.disbursement_destination,
            collateral_type: formData.collateral_type,
            collateral_value: formData.collateral_value,
            group_deposit: groupDeposit,
            group_name: formData.group_name,
            status: formData.status,
            notes: formData.notes,
            internal_notes: formData.internal_notes,
          };
          
          // Call createLoanApplication directly with group members
          const { error } = await createLoanApplication(createData, membersToInsert);
          if (error) {
            throw new Error(error.message || 'Failed to create group loan application');
          }
        } else {
          // Single application
          const createData: CreateLoanApplicationData = {
            ...formData,
          };
          await onSubmit(createData);
        }
      }
      onClose();
    } catch (error: any) {
      console.error('Form submission error:', error);
      setErrors({ submit: error.message || 'Failed to submit application' });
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

  if (!isOpen) return null;

  const activeStepId = STEPS[currentStep]?.id;
  const isFirstStep = currentStep === 0;
  const isLastStep = currentStep === STEPS.length - 1;

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && !isLoading) {
      onClose();
    }
  };

  const modalContent = (
    <div
      className="fixed top-0 left-0 right-0 bottom-0 w-screen h-screen z-[9999] flex items-center justify-center bg-black/50"
      style={{ margin: 0, padding: 0, position: 'fixed', top: 0, left: 0, right: 0, bottom: 0 }}
      onClick={handleBackdropClick}
    >
      <Card className="w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col" onClick={(e) => e.stopPropagation()}>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>{isEditMode ? 'Edit Application' : 'Create Loan Application'}</CardTitle>
              <CardDescription>
                {isEditMode ? 'Update loan application information' : 'Create a new loan application'}
              </CardDescription>
            </div>
            <Button variant="ghost" size="icon" onClick={onClose} disabled={isLoading}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="flex-1 overflow-y-auto">
          {/* Step Progress Indicator */}
          <div className="mb-6">
            <div className="flex items-center justify-between mb-2">
              {STEPS.map((step, index) => (
                <div key={step.id} className="flex items-center flex-1">
                  <div className="flex flex-col items-center flex-1">
                    <div
                      className={cn(
                        'w-10 h-10 rounded-full flex items-center justify-center text-sm font-medium transition-colors',
                        index < currentStep
                          ? 'bg-primary text-primary-foreground'
                          : index === currentStep
                          ? 'bg-primary text-primary-foreground ring-2 ring-primary ring-offset-2'
                          : 'bg-muted text-muted-foreground'
                      )}
                    >
                      {index < currentStep ? '✓' : index + 1}
                    </div>
                    <span
                      className={cn(
                        'mt-2 text-xs text-center',
                        index <= currentStep ? 'text-foreground' : 'text-muted-foreground'
                      )}
                    >
                      {step.label}
                    </span>
                  </div>
                  {index < STEPS.length - 1 && (
                    <div
                      className={cn(
                        'h-0.5 flex-1 mx-2 transition-colors',
                        index < currentStep ? 'bg-primary' : 'bg-muted'
                      )}
                    />
                  )}
                </div>
              ))}
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
            }}
          >
            {/* Step 1: Product Selection */}
            {activeStepId === 'product' && (
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="product_id">Loan Product *</FieldLabel>
                  <Select
                    value={formData.product_id}
                    onValueChange={(value) => {
                      const product = products.find((p) => p.id === value);
                      setSelectedProduct(product || null);
                      setFormData({
                        ...formData,
                        product_id: value,
                        interest_rate: product?.interest_rate || 0,
                        processing_fee: product?.processing_fee || 0,
                        // Reset amount and term when product changes
                        amount: 0,
                        term: 0,
                        monthly_payment: 0,
                        total_interest: 0,
                        total_amount: 0,
                      });
                      setAmountDisplay('');
                      setErrors({ ...errors, product_id: '' });
                    }}
                    disabled={isLoading}
                  >
                    <SelectTrigger id="product_id" className={cn(errors.product_id && 'border-destructive')}>
                      <SelectValue placeholder="Select a loan product" />
                    </SelectTrigger>
                    <SelectContent className="z-[10000]">
                      {products.map((product) => (
                        <SelectItem key={product.id} value={product.id}>
                          {product.name} ({product.code}) - {product.type}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {errors.product_id && (
                    <p className="text-sm text-destructive">{errors.product_id}</p>
                  )}
                  {selectedProduct && (
                    <div className="mt-2 p-3 bg-muted rounded-md text-sm space-y-1">
                      <div><strong>Type:</strong> {selectedProduct.type}</div>
                      <div><strong>Interest Rate:</strong> {selectedProduct.interest_rate}%</div>
                      <div><strong>Processing Fee:</strong> {selectedProduct.processing_fee.toLocaleString()}</div>
                      <div>
                        <strong>Amount Range:</strong> {selectedProduct.min_amount.toLocaleString()} - {selectedProduct.max_amount.toLocaleString()}
                      </div>
                      <div>
                        <strong>Term Range:</strong> {selectedProduct.min_term} - {selectedProduct.max_term} months
                      </div>
                      {selectedProduct.requires_group && (
                        <div className="mt-2 pt-2 border-t">
                          <div className="text-amber-600 font-medium">
                            Group Loan: Requires {selectedProduct.min_group_size || 0} - {selectedProduct.max_group_size || 0} members
                          </div>
                        </div>
                      )}
                      {selectedProduct.requires_psm_verification && (
                        <div className="mt-2 pt-2 border-t">
                          <div className="text-amber-600 font-medium">
                            PSM Verification Required
                          </div>
                        </div>
                      )}
                      {selectedProduct.requires_employee_number && (
                        <div className="mt-2 pt-2 border-t">
                          <div className="text-amber-600 font-medium">
                            Employee Number Required
                          </div>
                        </div>
                      )}
                      {selectedProduct.requires_collateral && (
                        <div className="mt-2 pt-2 border-t">
                          <div className="text-amber-600 font-medium">
                            Collateral Required
                            {selectedProduct.collateral_threshold && ` (Minimum: ${selectedProduct.collateral_threshold.toLocaleString()})`}
                          </div>
                        </div>
                      )}
                      {selectedProduct.requires_deposit && (
                        <div className="mt-2 pt-2 border-t">
                          <div className="text-amber-600 font-medium">
                            Deposit Required
                            {selectedProduct.deposit_percentage && ` (${selectedProduct.deposit_percentage}% of loan amount)`}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </Field>
              </FieldGroup>
            )}

            {/* Step 2: Client Selection */}
            {activeStepId === 'client' && (
              <FieldGroup>
                {selectedProduct?.requires_group ? (
                  // Group Loan: Multiple Clients
                  <div className="space-y-4">
                    <div className="p-3 bg-blue-50 border border-blue-200 rounded-md text-sm text-blue-800">
                      <strong>Group Loan:</strong> Add {selectedProduct.min_group_size || 0} - {selectedProduct.max_group_size || 0} members. Each member will have their own loan.
                    </div>

                    {/* Existing Group Members */}
                    {groupMembers.length > 0 && (
                      <div className="space-y-3">
                        <FieldLabel>Group Members ({groupMembers.length})</FieldLabel>
                        {groupMembers.map((member, index) => (
                          <div key={member.id} className="p-4 border rounded-md bg-muted/50">
                            <div className="flex items-start justify-between mb-2">
                              <div className="flex-1">
                                <div className="font-medium">
                                  {member.client.first_name} {member.client.last_name}
                                </div>
                                <div className="text-sm text-muted-foreground">
                                  {member.client.email} • {member.client.main_phone}
                                </div>
                              </div>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => removeClientFromGroup(member.id)}
                                className="text-destructive hover:text-destructive"
                              >
                                <X className="h-4 w-4" />
                              </Button>
                            </div>
                            <Field>
                              <FieldLabel htmlFor={`group_member_${index}_amount`}>
                                Loan Amount for {member.client.first_name} *
                              </FieldLabel>
                              <Input
                                id={`group_member_${index}_amount`}
                                type="text"
                                inputMode="numeric"
                                value={member.amountDisplay}
                                onChange={(e) => updateGroupMemberAmount(member.id, e.target.value)}
                                onBlur={() => {
                                  if (member.amount > 0) {
                                    updateGroupMemberAmount(member.id, member.amount.toString());
                                  }
                                }}
                                placeholder="0"
                                className={cn(errors[`group_member_${index}_amount`] && 'border-destructive')}
                              />
                              {errors[`group_member_${index}_amount`] && (
                                <p className="text-sm text-destructive">{errors[`group_member_${index}_amount`]}</p>
                              )}
                            </Field>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Add New Member */}
                    <div className="border-t pt-4">
                      <Field>
                        <FieldLabel htmlFor="group_client_search">Search Client to Add</FieldLabel>
                        <div className="relative">
                          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                          <Input
                            id="group_client_search"
                            placeholder="Search by name, email, or phone..."
                            value={groupClientSearchQuery}
                            onChange={(e) => setGroupClientSearchQuery(e.target.value)}
                            className="pl-10"
                          />
                        </div>
                      </Field>

                      {groupClientSearchQuery && (
                        <Field>
                          <FieldLabel>Select Client to Add</FieldLabel>
                          <div className="border rounded-md max-h-60 overflow-y-auto">
                            {filteredGroupClients.length === 0 ? (
                              <div className="p-4 text-center text-muted-foreground">
                                No clients found
                              </div>
                            ) : (
                              filteredGroupClients.map((client) => (
                                <button
                                  key={client.id}
                                  type="button"
                                  onClick={() => addClientToGroup(client)}
                                  className="w-full text-left p-3 hover:bg-muted transition-colors border-b last:border-b-0"
                                >
                                  <div className="font-medium">
                                    {client.first_name} {client.last_name}
                                  </div>
                                  <div className="text-sm text-muted-foreground">
                                    {client.email} • {client.main_phone}
                                  </div>
                                </button>
                              ))
                            )}
                          </div>
                        </Field>
                      )}
                    </div>

                    {errors.group_members && (
                      <p className="text-sm text-destructive">{errors.group_members}</p>
                    )}
                  </div>
                ) : (
                  // Single Client Selection
                  <>
                    <Field>
                      <FieldLabel htmlFor="client_search">Search Client</FieldLabel>
                      <div className="relative">
                        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input
                          id="client_search"
                          placeholder="Search by name, email, or phone..."
                          value={clientSearchQuery}
                          onChange={(e) => setClientSearchQuery(e.target.value)}
                          className="pl-10"
                        />
                      </div>
                    </Field>

                    <Field>
                      <FieldLabel>Select Client *</FieldLabel>
                      <div className="border rounded-md max-h-60 overflow-y-auto">
                        {filteredClients.length === 0 ? (
                          <div className="p-4 text-center text-muted-foreground">
                            No clients found
                          </div>
                        ) : (
                          filteredClients.map((client) => (
                            <button
                              key={client.id}
                              type="button"
                          onClick={() => {
                            setSelectedClient(client);
                            setFormData({ 
                              ...formData, 
                              client_id: client.id,
                              // Auto-fill national ID from client
                              national_id: client.id_number || formData.national_id
                            });
                            setErrors({ ...errors, client_id: '' });
                          }}
                              className={cn(
                                'w-full text-left p-3 hover:bg-muted transition-colors border-b last:border-b-0',
                                selectedClient?.id === client.id && 'bg-primary/10 border-primary'
                              )}
                            >
                              <div className="font-medium">
                                {client.first_name} {client.last_name}
                              </div>
                              <div className="text-sm text-muted-foreground">
                                {client.email} • {client.main_phone}
                              </div>
                            </button>
                          ))
                        )}
                      </div>
                      {errors.client_id && (
                        <p className="text-sm text-destructive">{errors.client_id}</p>
                      )}
                    </Field>
                  </>
                )}
              </FieldGroup>
            )}

            {/* Step 3: Amount & Terms */}
            {activeStepId === 'amount' && (
              <FieldGroup>
                {selectedProduct && (
                  <div className="mb-4 p-3 bg-primary/5 rounded-md text-sm">
                    <div><strong>Selected Product:</strong> {selectedProduct.name} ({selectedProduct.code})</div>
                    {selectedProduct.requires_group ? (
                      <div className="mt-1">
                        <strong>Group Loan:</strong> {groupMembers.length} member(s) added
                      </div>
                    ) : (
                      <>
                        <div className="mt-1">
                          <strong>Amount Range:</strong> {selectedProduct.min_amount.toLocaleString()} - {selectedProduct.max_amount.toLocaleString()}
                        </div>
                        <div>
                          <strong>Term Range:</strong> {selectedProduct.min_term} - {selectedProduct.max_term} months
                        </div>
                      </>
                    )}
                  </div>
                )}

                {selectedProduct?.requires_group ? (
                  // Group loan: show term only (amounts are set per member)
                  <Field>
                    <FieldLabel htmlFor="term">Term (months) *</FieldLabel>
                    <Input
                      id="term"
                      type="number"
                      min="0"
                      value={formData.term || ''}
                      onChange={(e) => {
                        const value = parseInt(e.target.value) || 0;
                        setFormData({ ...formData, term: value });
                        setErrors({ ...errors, term: '' });
                      }}
                      disabled={isLoading}
                      className={cn(errors.term && 'border-destructive')}
                    />
                    {errors.term && (
                      <p className="text-sm text-destructive">{errors.term}</p>
                    )}
                    {selectedProduct && (
                      <p className="text-xs text-muted-foreground mt-1">
                        Term Range: {selectedProduct.min_term} - {selectedProduct.max_term} months
                      </p>
                    )}
                  </Field>
                ) : (
                  // Single loan: show amount and term
                  <div className="grid grid-cols-2 gap-4">
                    <Field>
                      <FieldLabel htmlFor="amount">Loan Amount *</FieldLabel>
                    <Input
                      id="amount"
                      type="text"
                      inputMode="numeric"
                      value={amountDisplay}
                      onChange={(e) => {
                        // Remove all non-digit characters except decimal point
                        const rawValue = e.target.value.replace(/[^\d.]/g, '');
                        
                        // Only allow one decimal point
                        const parts = rawValue.split('.');
                        const formattedValue = parts.length > 2 
                          ? parts[0] + '.' + parts.slice(1).join('')
                          : rawValue;
                        
                        // Parse the numeric value
                        const numericValue = parseFloat(formattedValue) || 0;
                        
                        // Update the numeric value in formData
                        setFormData({ ...formData, amount: numericValue });
                        setErrors({ ...errors, amount: '' });
                        
                        // Format the display value with commas
                        if (formattedValue === '' || formattedValue === '.') {
                          setAmountDisplay(formattedValue);
                        } else {
                          // Format integer part with commas, keep decimal part as is
                          const [intPart, decPart] = formattedValue.split('.');
                          const formattedInt = intPart ? parseInt(intPart, 10).toLocaleString('en-US') : '';
                          const displayValue = decPart !== undefined 
                            ? `${formattedInt}.${decPart}` 
                            : formattedInt;
                          setAmountDisplay(displayValue);
                        }
                      }}
                      onBlur={() => {
                        // On blur, ensure the display is properly formatted
                        if (formData.amount > 0) {
                          setAmountDisplay(formData.amount.toLocaleString('en-US'));
                        }
                      }}
                      disabled={isLoading}
                      className={cn(errors.amount && 'border-destructive')}
                      placeholder="0"
                    />
                    {errors.amount && (
                      <p className="text-sm text-destructive">{errors.amount}</p>
                    )}
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="term">Term (months) *</FieldLabel>
                    <Input
                      id="term"
                      type="number"
                      min="0"
                      value={formData.term || ''}
                      onChange={(e) => {
                        const value = parseInt(e.target.value) || 0;
                        setFormData({ ...formData, term: value });
                        setErrors({ ...errors, term: '' });
                      }}
                      disabled={isLoading}
                      className={cn(errors.term && 'border-destructive')}
                    />
                    {errors.term && (
                      <p className="text-sm text-destructive">{errors.term}</p>
                    )}
                  </Field>
                  </div>
                )}

                {!selectedProduct?.requires_group && formData.monthly_payment > 0 && (
                  <div className="mt-4 p-4 bg-primary/5 rounded-md">
                    <h4 className="font-medium mb-2">Loan Summary</h4>
                    <div className="grid grid-cols-2 gap-2 text-sm">
                      <div>Monthly Payment:</div>
                      <div className="font-medium">{formData.monthly_payment.toLocaleString()}</div>
                      <div>Total Interest:</div>
                      <div className="font-medium">{formData.total_interest.toLocaleString()}</div>
                      <div>Total Amount:</div>
                      <div className="font-medium">{formData.total_amount.toLocaleString()}</div>
                    </div>
                  </div>
                )}

                {selectedProduct?.requires_group && groupMembers.length > 0 && (
                  <div className="mt-4 p-4 bg-primary/5 rounded-md">
                    <h4 className="font-medium mb-2">Group Loan Summary</h4>
                    <div className="space-y-2 text-sm">
                      {groupMembers.map((member) => {
                        const terms = calculateLoanTerms(
                          member.amount,
                          formData.term,
                          selectedProduct.interest_rate,
                          selectedProduct.processing_fee
                        );
                        return (
                          <div key={member.id} className="border-b pb-2 last:border-b-0">
                            <div className="font-medium">{member.client.first_name} {member.client.last_name}</div>
                            <div className="grid grid-cols-2 gap-2 mt-1 text-xs">
                              <div>Amount:</div>
                              <div>{member.amount.toLocaleString()}</div>
                              <div>Monthly Payment:</div>
                              <div>{terms.monthly_payment.toLocaleString()}</div>
                              <div>Total Amount:</div>
                              <div>{terms.total_amount.toLocaleString()}</div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </FieldGroup>
            )}

            {/* Step 4: Additional Details - Conditional based on product */}
            {activeStepId === 'details' && (
              <FieldGroup>
                {selectedProduct && (
                  <div className="mb-4 p-3 bg-muted rounded-md text-sm">
                    <div><strong>Product Requirements:</strong></div>
                    <ul className="list-disc list-inside mt-1 space-y-1">
                      {selectedProduct.requires_employee_number && <li>Employee Number Required</li>}
                      {selectedProduct.requires_psm_verification && <li>PSM Verification Required</li>}
                      {selectedProduct.requires_business_certificate && <li>Business Certificate Required</li>}
                      {selectedProduct.requires_mou && <li>MOU Required</li>}
                      {selectedProduct.requires_collateral && (
                        <li>Collateral Required{selectedProduct.collateral_threshold && ` (Min: ${selectedProduct.collateral_threshold.toLocaleString()})`}</li>
                      )}
                      {selectedProduct.requires_group && (
                        <li>Group Loan: {selectedProduct.min_group_size || 0} - {selectedProduct.max_group_size || 0} members</li>
                      )}
                      {selectedProduct.requires_deposit && (
                        <li>Deposit Required{selectedProduct.deposit_percentage && ` (${selectedProduct.deposit_percentage}% of loan amount)`}</li>
                      )}
                    </ul>
                  </div>
                )}

                {/* Employee Number - Required if product requires it */}
                {(selectedProduct?.requires_employee_number || formData.employee_number) && (
                  <Field>
                    <FieldLabel htmlFor="employee_number">
                      Employee Number {selectedProduct?.requires_employee_number && '*'}
                    </FieldLabel>
                    <Input
                      id="employee_number"
                      value={formData.employee_number || ''}
                      onChange={(e) =>
                        setFormData({ ...formData, employee_number: e.target.value || null })
                      }
                      disabled={isLoading}
                      className={cn(errors.employee_number && 'border-destructive')}
                    />
                    {errors.employee_number && (
                      <p className="text-sm text-destructive">{errors.employee_number}</p>
                    )}
                  </Field>
                )}

                {/* National ID - Auto-filled from client(s) */}
                {selectedProduct?.requires_group ? (
                  // Group loan: show array of national IDs
                  <Field>
                    <FieldLabel>National IDs (from group members)</FieldLabel>
                    <div className="space-y-2">
                      {groupMembers.map((member) => (
                        <div key={member.id} className="p-3 border rounded-md bg-muted/50">
                          <div className="text-sm font-medium mb-1">
                            {member.client.first_name} {member.client.last_name}
                          </div>
                          <Input
                            value={member.client.id_number || 'Not provided'}
                            disabled
                            className="bg-background"
                          />
                        </div>
                      ))}
                    </div>
                  </Field>
                ) : (
                  // Single loan: show single national ID (auto-filled)
                  <Field>
                    <FieldLabel htmlFor="national_id">National ID</FieldLabel>
                    <Input
                      id="national_id"
                      value={formData.national_id || ''}
                      onChange={(e) =>
                        setFormData({ ...formData, national_id: e.target.value || null })
                      }
                      disabled={isLoading}
                      placeholder={selectedClient?.id_number ? selectedClient.id_number : 'Auto-filled from client'}
                    />
                    {selectedClient?.id_number && (
                      <p className="text-xs text-muted-foreground mt-1">
                        Auto-filled from client record
                      </p>
                    )}
                  </Field>
                )}

                {/* PSM Verification - Required if product requires it */}
                {(selectedProduct?.requires_psm_verification || formData.psm_verified !== null) && (
                  <Field>
                    <div className="flex items-center space-x-2">
                      <Checkbox
                        id="psm_verified"
                        checked={formData.psm_verified === true}
                        onCheckedChange={(checked) =>
                          setFormData({ ...formData, psm_verified: checked ? true : null })
                        }
                        disabled={isLoading}
                        className={cn(errors.psm_verified && 'border-destructive')}
                      />
                      <FieldLabel htmlFor="psm_verified" className="cursor-pointer">
                        PSM Verified {selectedProduct?.requires_psm_verification && '*'}
                      </FieldLabel>
                    </div>
                    {errors.psm_verified && (
                      <p className="text-sm text-destructive">{errors.psm_verified}</p>
                    )}
                  </Field>
                )}

                {/* Business Certificate - Show if required */}
                {selectedProduct?.requires_business_certificate && (
                  <Field>
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-md text-sm text-amber-800">
                      <strong>Note:</strong> Business Certificate is required for this product. Please ensure the client has provided the certificate.
                    </div>
                  </Field>
                )}

                {/* MOU - Show if required */}
                {selectedProduct?.requires_mou && (
                  <Field>
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-md text-sm text-amber-800">
                      <strong>Note:</strong> MOU (Memorandum of Understanding) is required for this product. Please ensure the MOU has been signed.
                    </div>
                  </Field>
                )}

                {/* Payroll Deduction - Not available for group loans */}
                {!selectedProduct?.requires_group && (
                  <Field>
                    <div className="flex items-center space-x-2">
                      <Checkbox
                        id="payroll_deduction"
                        checked={formData.payroll_deduction === true}
                        onCheckedChange={(checked) =>
                          setFormData({ ...formData, payroll_deduction: checked ? true : null })
                        }
                        disabled={isLoading}
                      />
                      <FieldLabel htmlFor="payroll_deduction" className="cursor-pointer">
                        Payroll Deduction
                      </FieldLabel>
                    </div>
                  </Field>
                )}

                {/* Employer ID - Show if payroll deduction is checked */}
                {formData.payroll_deduction && (
                  <Field>
                    <FieldLabel htmlFor="employer_id">Employer ID</FieldLabel>
                    <Input
                      id="employer_id"
                      value={formData.employer_id || ''}
                      onChange={(e) =>
                        setFormData({ ...formData, employer_id: e.target.value || null })
                      }
                      disabled={isLoading}
                    />
                  </Field>
                )}

                {/* Disbursement Destination - Always available */}
                <Field>
                  <FieldLabel htmlFor="disbursement_destination">Disbursement Destination</FieldLabel>
                  <Select
                    value={formData.disbursement_destination || 'cheque'}
                    onValueChange={(value) =>
                      setFormData({ ...formData, disbursement_destination: value || 'cheque' })
                    }
                    disabled={isLoading}
                  >
                    <SelectTrigger id="disbursement_destination">
                      <SelectValue placeholder="Select disbursement destination" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="bank_account">Bank Account</SelectItem>
                      <SelectItem value="mobile_money_airtel">Mobile Money - Airtel Money</SelectItem>
                      <SelectItem value="mobile_money_tnm">Mobile Money - TNM Mpamba</SelectItem>
                      <SelectItem value="cash">Cash</SelectItem>
                      <SelectItem value="cheque">Cheque</SelectItem>
                      <SelectItem value="other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>

                {/* Collateral - Required if product requires it */}
                {(selectedProduct?.requires_collateral || formData.collateral_type || formData.collateral_value) && (
                  <div className="grid grid-cols-2 gap-4">
                    <Field>
                      <FieldLabel htmlFor="collateral_type">
                        Collateral Type {selectedProduct?.requires_collateral && '*'}
                      </FieldLabel>
                      <Input
                        id="collateral_type"
                        value={formData.collateral_type || ''}
                        onChange={(e) =>
                          setFormData({ ...formData, collateral_type: e.target.value || null })
                        }
                        disabled={isLoading}
                        className={cn(errors.collateral_type && 'border-destructive')}
                      />
                      {errors.collateral_type && (
                        <p className="text-sm text-destructive">{errors.collateral_type}</p>
                      )}
                    </Field>

                    <Field>
                      <FieldLabel htmlFor="collateral_value">
                        Collateral Value {selectedProduct?.requires_collateral && '*'}
                      </FieldLabel>
                      <Input
                        id="collateral_value"
                        type="number"
                        min="0"
                        step="0.01"
                        value={formData.collateral_value || ''}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            collateral_value: parseFloat(e.target.value) || null,
                          })
                        }
                        disabled={isLoading}
                        className={cn(errors.collateral_value && 'border-destructive')}
                      />
                      {errors.collateral_value && (
                        <p className="text-sm text-destructive">{errors.collateral_value}</p>
                      )}
                      {selectedProduct?.collateral_threshold && (
                        <p className="text-xs text-muted-foreground mt-1">
                          Minimum: {selectedProduct.collateral_threshold.toLocaleString()}
                        </p>
                      )}
                    </Field>
                  </div>
                )}

                {/* Group Name - Required for group loans */}
                {selectedProduct?.requires_group && (
                  <Field>
                    <FieldLabel htmlFor="group_name">
                      Group Name *
                    </FieldLabel>
                    <Input
                      id="group_name"
                      type="text"
                      value={formData.group_name || ''}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          group_name: e.target.value,
                        })
                      }
                      placeholder="Enter group loan name"
                      disabled={isLoading}
                      className={cn(errors.group_name && 'border-destructive')}
                    />
                    {errors.group_name && (
                      <p className="text-sm text-destructive">{errors.group_name}</p>
                    )}
                  </Field>
                )}

                {/* Group Deposit - Required if product requires deposit */}
                {(selectedProduct?.requires_deposit || formData.group_deposit) && (
                  <Field>
                    <FieldLabel htmlFor="group_deposit">
                      Deposit Amount {selectedProduct?.requires_deposit && '*'}
                      {selectedProduct?.requires_deposit && (
                        <span className="text-muted-foreground text-sm ml-2">
                          ({selectedProduct.requires_group ? '10%' : selectedProduct.deposit_percentage + '%'} of {selectedProduct.requires_group ? 'total group amount' : 'loan amount'})
                        </span>
                      )}
                    </FieldLabel>
                    {selectedProduct?.requires_group && selectedProduct?.requires_deposit ? (
                      // Group loan: auto-calculate deposit from total group amount (10%)
                      <>
                        <Input
                          id="group_deposit"
                          type="text"
                          value={(() => {
                            const totalGroupAmount = groupMembers.reduce((sum, member) => sum + member.amount, 0);
                            const calculatedDeposit = (totalGroupAmount * 10) / 100; // Fixed 10% for group loans
                            return calculatedDeposit > 0 ? calculatedDeposit.toLocaleString('en-US') : '';
                          })()}
                          disabled
                          className="bg-muted"
                          readOnly
                        />
                        <p className="text-xs text-muted-foreground mt-1">
                          Auto-calculated from total group amount: {groupMembers.reduce((sum, member) => sum + member.amount, 0).toLocaleString()} × 10%
                        </p>
                        {errors.group_deposit && (
                          <p className="text-sm text-destructive">{errors.group_deposit}</p>
                        )}
                      </>
                    ) : (
                      // Single loan: manual entry
                      <>
                        <Input
                          id="group_deposit"
                          type="number"
                          min="0"
                          step="0.01"
                          value={formData.group_deposit || ''}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              group_deposit: parseFloat(e.target.value) || null,
                            })
                          }
                          disabled={isLoading}
                          className={cn(errors.group_deposit && 'border-destructive')}
                        />
                        {selectedProduct?.deposit_percentage && formData.amount > 0 && (
                          <p className="text-xs text-muted-foreground mt-1">
                            Suggested: {(formData.amount * selectedProduct.deposit_percentage / 100).toLocaleString()} ({selectedProduct.deposit_percentage}% of {formData.amount.toLocaleString()})
                          </p>
                        )}
                        {errors.group_deposit && (
                          <p className="text-sm text-destructive">{errors.group_deposit}</p>
                        )}
                      </>
                    )}
                  </Field>
                )}

                {/* Group Loan Info - Show if product requires group */}
                {selectedProduct?.requires_group && (
                  <Field>
                    <div className="p-3 bg-blue-50 border border-blue-200 rounded-md text-sm text-blue-800">
                      <strong>Group Loan Requirements:</strong>
                      <ul className="list-disc list-inside mt-1">
                        <li>Minimum {selectedProduct.min_group_size || 0} members</li>
                        <li>Maximum {selectedProduct.max_group_size || 0} members</li>
                        <li>All members must be registered clients</li>
                      </ul>
                      <p className="mt-2 text-xs">
                        Note: This application is for the primary client. Additional group members should be added separately or through group management.
                      </p>
                    </div>
                  </Field>
                )}

                {/* Notes - Always available */}
                <Field>
                  <FieldLabel htmlFor="notes">Notes</FieldLabel>
                  <Input
                    id="notes"
                    value={formData.notes || ''}
                    onChange={(e) =>
                      setFormData({ ...formData, notes: e.target.value || null })
                    }
                    disabled={isLoading}
                  />
                </Field>

                {/* Internal Notes - Always available */}
                <Field>
                  <FieldLabel htmlFor="internal_notes">Internal Notes</FieldLabel>
                  <Input
                    id="internal_notes"
                    value={formData.internal_notes || ''}
                    onChange={(e) =>
                      setFormData({ ...formData, internal_notes: e.target.value || null })
                    }
                    disabled={isLoading}
                  />
                </Field>
              </FieldGroup>
            )}

            {/* Step 4: Review & Submit */}
            {activeStepId === 'review' && (
              <FieldGroup>
                <div className="space-y-4">
                  {selectedProduct?.requires_group ? (
                    <div className="p-4 bg-muted rounded-md">
                      <h4 className="font-medium mb-2">Group Members ({groupMembers.length})</h4>
                      {groupMembers.length > 0 ? (
                        <div className="space-y-2 text-sm">
                          {groupMembers.map((member) => {
                            const terms = calculateLoanTerms(
                              member.amount,
                              formData.term,
                              selectedProduct.interest_rate,
                              selectedProduct.processing_fee
                            );
                            return (
                              <div key={member.id} className="border-b pb-2 last:border-b-0">
                                <div><strong>{member.client.first_name} {member.client.last_name}</strong></div>
                                <div className="text-muted-foreground">{member.client.email} • {member.client.main_phone}</div>
                                <div className="mt-1 grid grid-cols-2 gap-2">
                                  <div>Loan Amount:</div>
                                  <div>{member.amount.toLocaleString()}</div>
                                  <div>Monthly Payment:</div>
                                  <div>{terms.monthly_payment.toLocaleString()}</div>
                                  <div>Total Amount:</div>
                                  <div>{terms.total_amount.toLocaleString()}</div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="text-sm text-muted-foreground">No members added</div>
                      )}
                    </div>
                  ) : (
                    <div className="p-4 bg-muted rounded-md">
                      <h4 className="font-medium mb-2">Client Information</h4>
                      {selectedClient ? (
                        <div className="text-sm">
                          <div>
                            <strong>Name:</strong> {selectedClient.first_name} {selectedClient.last_name}
                          </div>
                          <div>
                            <strong>Email:</strong> {selectedClient.email}
                          </div>
                          <div>
                            <strong>Phone:</strong> {selectedClient.main_phone}
                          </div>
                        </div>
                      ) : (
                        <div className="text-sm text-muted-foreground">No client selected</div>
                      )}
                    </div>
                  )}

                  <div className="p-4 bg-muted rounded-md">
                    <h4 className="font-medium mb-2">Loan Details</h4>
                    {selectedProduct && (
                      <div className="text-sm space-y-1">
                        <div>
                          <strong>Product:</strong> {selectedProduct.name} ({selectedProduct.code})
                        </div>
                        <div>
                          <strong>Product Type:</strong> {selectedProduct.type}
                        </div>
                        <div>
                          <strong>Amount:</strong> {formData.amount.toLocaleString()}
                        </div>
                        <div>
                          <strong>Term:</strong> {formData.term} months
                        </div>
                        <div>
                          <strong>Interest Rate:</strong> {formData.interest_rate}%
                        </div>
                        <div>
                          <strong>Processing Fee:</strong> {formData.processing_fee.toLocaleString()}
                        </div>
                        <div>
                          <strong>Monthly Payment:</strong> {formData.monthly_payment.toLocaleString()}
                        </div>
                        <div>
                          <strong>Total Interest:</strong> {formData.total_interest.toLocaleString()}
                        </div>
                        <div>
                          <strong>Total Amount:</strong> {formData.total_amount.toLocaleString()}
                        </div>
                      </div>
                    )}
                  </div>

                  {selectedProduct && (
                    <div className="p-4 bg-muted rounded-md">
                      <h4 className="font-medium mb-2">Product Requirements</h4>
                      <div className="text-sm space-y-1">
                        {selectedProduct.requires_employee_number && (
                          <div>
                            <strong>Employee Number:</strong> {formData.employee_number || <span className="text-destructive">Missing</span>}
                          </div>
                        )}
                        {selectedProduct.requires_psm_verification && (
                          <div>
                            <strong>PSM Verified:</strong> {formData.psm_verified === true ? 'Yes' : <span className="text-destructive">No</span>}
                          </div>
                        )}
                        {selectedProduct.requires_collateral && (
                          <>
                            <div>
                              <strong>Collateral Type:</strong> {formData.collateral_type || <span className="text-destructive">Missing</span>}
                            </div>
                            <div>
                              <strong>Collateral Value:</strong> {formData.collateral_value ? formData.collateral_value.toLocaleString() : <span className="text-destructive">Missing</span>}
                            </div>
                          </>
                        )}
                        {selectedProduct.requires_deposit && (
                          <div>
                            <strong>Deposit:</strong> {formData.group_deposit ? formData.group_deposit.toLocaleString() : <span className="text-destructive">Missing</span>}
                          </div>
                        )}
                        {selectedProduct.requires_group && (
                          <div>
                            <strong>Group Loan:</strong> Requires {selectedProduct.min_group_size || 0} - {selectedProduct.max_group_size || 0} members
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {formData.employee_number && !selectedProduct?.requires_employee_number && (
                    <div className="p-4 bg-muted rounded-md">
                      <h4 className="font-medium mb-2">Additional Information</h4>
                      <div className="text-sm space-y-1">
                        <div>
                          <strong>Employee Number:</strong> {formData.employee_number}
                        </div>
                        {formData.national_id && (
                          <div>
                            <strong>National ID:</strong> {formData.national_id}
                          </div>
                        )}
                        {formData.psm_verified === true && (
                          <div>
                            <strong>PSM Verified:</strong> Yes
                          </div>
                        )}
                        {formData.payroll_deduction === true && (
                          <div>
                            <strong>Payroll Deduction:</strong> Yes
                            {formData.employer_id && (
                              <span> (Employer ID: {formData.employer_id})</span>
                            )}
                          </div>
                        )}
                        {formData.disbursement_destination && (
                          <div>
                            <strong>Disbursement:</strong> {formData.disbursement_destination}
                          </div>
                        )}
                        {formData.collateral_type && !selectedProduct?.requires_collateral && (
                          <div>
                            <strong>Collateral:</strong> {formData.collateral_type} ({formData.collateral_value?.toLocaleString()})
                          </div>
                        )}
                        {formData.group_deposit && !selectedProduct?.requires_deposit && (
                          <div>
                            <strong>Deposit:</strong> {formData.group_deposit.toLocaleString()}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {formData.notes && (
                    <div className="p-4 bg-muted rounded-md">
                      <h4 className="font-medium mb-2">Notes</h4>
                      <div className="text-sm">{formData.notes}</div>
                    </div>
                  )}
                </div>
              </FieldGroup>
            )}

            <div className="flex justify-between gap-2 mt-6 pt-6 border-t">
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
                  <Button type="button" onClick={handleNext} disabled={isLoading}>
                    Next
                  </Button>
                ) : (
                  <Button
                    type="button"
                    onClick={handleSubmit}
                    disabled={isLoading}
                  >
                    {isLoading ? 'Saving...' : isEditMode ? 'Update Application' : 'Create Application'}
                  </Button>
                )}
              </div>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : null;
}

