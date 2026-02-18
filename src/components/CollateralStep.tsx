import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Plus, Edit2, Trash2, X, Check } from 'lucide-react';
import type { LoanProduct } from '@/lib/loanProducts';

export interface CollateralFormData {
  id?: string; // Temporary ID for form state
  collateral_type: string;
  description: string;
  assessed_value: number;
  location: string;
  registration_number: string;
  endorsed: boolean;
  endorsement_date: string;
}

interface CollateralStepProps {
  collaterals: CollateralFormData[];
  onCollateralsChange: (collaterals: CollateralFormData[]) => void;
  errors: Record<string, string>;
  product: LoanProduct | null;
}

const COLLATERAL_TYPES = [
  { value: 'vehicle', label: 'Vehicle' },
  { value: 'property', label: 'Property' },
  { value: 'equipment', label: 'Equipment' },
  { value: 'other', label: 'Other' },
];

export function CollateralStep({
  collaterals,
  onCollateralsChange,
  errors,
  product,
}: CollateralStepProps) {
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [assessedValueDisplay, setAssessedValueDisplay] = useState('');
  const [formData, setFormData] = useState<CollateralFormData>({
    collateral_type: '',
    description: '',
    assessed_value: 0,
    location: '',
    registration_number: '',
    endorsed: false,
    endorsement_date: '',
  });

  const resetForm = () => {
    setFormData({
      collateral_type: '',
      description: '',
      assessed_value: 0,
      location: '',
      registration_number: '',
      endorsed: false,
      endorsement_date: '',
    });
    setShowAddForm(false);
    setEditingIndex(null);
    setAssessedValueDisplay('');
  };

  useEffect(() => {
    setAssessedValueDisplay(
      formData.assessed_value && formData.assessed_value > 0
        ? formData.assessed_value.toLocaleString('en-US')
        : ''
    );
  }, [formData.assessed_value]);

  const handleAdd = () => {
    if (!formData.collateral_type || !formData.assessed_value || formData.assessed_value <= 0) {
      return;
    }

    const newCollateral: CollateralFormData = {
      ...formData,
      id: `temp-${Date.now()}-${Math.random()}`,
    };

    onCollateralsChange([...collaterals, newCollateral]);
    resetForm();
  };

  const handleEdit = (index: number) => {
    setFormData(collaterals[index]);
    setEditingIndex(index);
    setShowAddForm(true);
  };

  const handleUpdate = () => {
    if (editingIndex === null) return;

    if (!formData.collateral_type || !formData.assessed_value || formData.assessed_value <= 0) {
      return;
    }

    const updated = [...collaterals];
    updated[editingIndex] = { ...formData, id: updated[editingIndex].id };
    onCollateralsChange(updated);
    resetForm();
  };

  const handleDelete = (index: number) => {
    if (confirm('Are you sure you want to remove this collateral?')) {
      const updated = collaterals.filter((_, i) => i !== index);
      onCollateralsChange(updated);
    }
  };

  const totalAssessedValue = collaterals.reduce((sum, c) => sum + (c.assessed_value || 0), 0);

  return (
    <FieldGroup>
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-semibold">Collateral Information</h3>
            <p className="text-sm text-muted-foreground">
              Add collateral details for this loan application
            </p>
          </div>
          {!showAddForm && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowAddForm(true)}
            >
              <Plus className="h-4 w-4 mr-2" />
              Add Collateral
            </Button>
          )}
        </div>

        {product?.requires_collateral && collaterals.length === 0 && (
          <div className="p-4 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-md">
            <p className="text-sm text-yellow-800 dark:text-yellow-200">
              This product requires collateral. Please add at least one collateral item.
            </p>
          </div>
        )}

        {showAddForm && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {editingIndex !== null ? 'Edit Collateral' : 'Add Collateral'}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Field>
                <FieldLabel>
                  Collateral Type <span className="text-destructive">*</span>
                </FieldLabel>
                <Select
                  value={formData.collateral_type}
                  onValueChange={(value) =>
                    setFormData({
                      ...formData,
                      collateral_type: value,
                      registration_number: value === 'vehicle' ? formData.registration_number : '',
                    })
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select collateral type" />
                  </SelectTrigger>
                  <SelectContent>
                    {COLLATERAL_TYPES.map((type) => (
                      <SelectItem key={type.value} value={type.value}>
                        {type.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {errors.collateral_type && (
                  <p className="text-sm text-destructive mt-1">{errors.collateral_type}</p>
                )}
              </Field>

              <Field>
                <FieldLabel>Description</FieldLabel>
                <textarea
                  className="flex min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                  value={formData.description}
                  onChange={(e) =>
                    setFormData({ ...formData, description: e.target.value })
                  }
                  placeholder="Describe the collateral..."
                />
              </Field>

              <Field>
                <FieldLabel>
                  Assessed Value <span className="text-destructive">*</span>
                </FieldLabel>
                <Input
                  type="text"
                  inputMode="decimal"
                  value={assessedValueDisplay}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/,/g, '');
                    if (raw === '') {
                      setAssessedValueDisplay('');
                      setFormData({
                        ...formData,
                        assessed_value: 0,
                      });
                      return;
                    }

                    if (!/^\d*\.?\d*$/.test(raw)) return;

                    const parsed = Number(raw);
                    setFormData({
                      ...formData,
                      assessed_value: Number.isFinite(parsed) ? parsed : 0,
                    });
                    setAssessedValueDisplay(raw);
                  }}
                  onBlur={() => {
                    if (!formData.assessed_value || formData.assessed_value <= 0) {
                      setAssessedValueDisplay('');
                      return;
                    }
                    setAssessedValueDisplay(formData.assessed_value.toLocaleString('en-US'));
                  }}
                  placeholder="0.00"
                />
                {errors.assessed_value && (
                  <p className="text-sm text-destructive mt-1">{errors.assessed_value}</p>
                )}
              </Field>

              <Field>
                <FieldLabel>Location</FieldLabel>
                <Input
                  value={formData.location}
                  onChange={(e) =>
                    setFormData({ ...formData, location: e.target.value })
                  }
                  placeholder="Physical location of collateral"
                />
              </Field>

              {formData.collateral_type === 'vehicle' && (
                <Field>
                  <FieldLabel>Registration Number</FieldLabel>
                  <Input
                    value={formData.registration_number}
                    onChange={(e) =>
                      setFormData({ ...formData, registration_number: e.target.value })
                    }
                    placeholder="Vehicle registration number"
                  />
                </Field>
              )}

              <div className="flex items-center space-x-2">
                <Checkbox
                  id="endorsed"
                  checked={formData.endorsed}
                  onCheckedChange={(checked) =>
                    setFormData({
                      ...formData,
                      endorsed: checked === true,
                      endorsement_date: checked ? new Date().toISOString().split('T')[0] : '',
                    })
                  }
                />
                <label
                  htmlFor="endorsed"
                  className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                >
                  Endorsed
                </label>
              </div>

              {formData.endorsed && (
                <Field>
                  <FieldLabel>Endorsement Date</FieldLabel>
                  <Input
                    type="date"
                    value={formData.endorsement_date}
                    onChange={(e) =>
                      setFormData({ ...formData, endorsement_date: e.target.value })
                    }
                  />
                </Field>
              )}

              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={resetForm}
                >
                  <X className="h-4 w-4 mr-2" />
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={editingIndex !== null ? handleUpdate : handleAdd}
                >
                  <Check className="h-4 w-4 mr-2" />
                  {editingIndex !== null ? 'Update' : 'Add'}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {collaterals.length > 0 && (
          <div className="space-y-3">
            <h4 className="font-medium">Collaterals ({collaterals.length})</h4>
            {collaterals.map((collateral, index) => (
              <Card key={collateral.id || index}>
                <CardContent className="pt-4">
                  <div className="flex items-start justify-between">
                    <div className="flex-1 space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="font-medium capitalize">
                          {COLLATERAL_TYPES.find((t) => t.value === collateral.collateral_type)?.label || collateral.collateral_type}
                        </span>
                        {collateral.endorsed && (
                          <span className="inline-flex items-center rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-800 dark:bg-green-900 dark:text-green-200">
                            Endorsed
                          </span>
                        )}
                      </div>
                      {collateral.description && (
                        <p className="text-sm text-muted-foreground">{collateral.description}</p>
                      )}
                      <div className="grid grid-cols-2 gap-4 text-sm">
                        <div>
                          <span className="text-muted-foreground">Assessed Value: </span>
                          <span className="font-medium">
                            {collateral.assessed_value.toLocaleString()}
                          </span>
                        </div>
                        {collateral.location && (
                          <div>
                            <span className="text-muted-foreground">Location: </span>
                            <span>{collateral.location}</span>
                          </div>
                        )}
                        {collateral.collateral_type === 'vehicle' && collateral.registration_number && (
                          <div>
                            <span className="text-muted-foreground">Registration: </span>
                            <span>{collateral.registration_number}</span>
                          </div>
                        )}
                        {collateral.endorsement_date && (
                          <div>
                            <span className="text-muted-foreground">Endorsed: </span>
                            <span>{new Date(collateral.endorsement_date).toLocaleDateString()}</span>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex gap-2 ml-4">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => handleEdit(index)}
                      >
                        <Edit2 className="h-4 w-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDelete(index)}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {collaterals.length > 0 && (
          <div className="p-4 bg-muted rounded-md">
            <div className="flex justify-between items-center">
              <span className="font-medium">Total Assessed Value:</span>
              <span className="text-lg font-semibold">
                {totalAssessedValue.toLocaleString()}
              </span>
            </div>
          </div>
        )}
      </div>
    </FieldGroup>
  );
}
