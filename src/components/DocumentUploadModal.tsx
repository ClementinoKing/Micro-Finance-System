import { useState, useRef, useEffect, useCallback } from 'react';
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
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Upload, X, FileText, Loader2, Camera, Link2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { lockBodyScroll, unlockBodyScroll } from '@/lib/scrollLock';
import type { Document } from '@/lib/documents';
import { generateSecureDocumentUploadLink } from '@/lib/documents';
import { toast } from '@/lib/toast';
import { SecureUploadLinkCard } from '@/components/SecureUploadLinkCard';
import { supabase } from '@/lib/supabase';
import { normalizeToMainAppDomain } from '@/lib/appDomain';

interface DocumentUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  entityType: 'client' | 'application' | 'loan';
  entityId: string;
  applicationId?: string | null;
  onUpload: (
    files: File[],
    documentType: Document['document_type'], 
    description?: string,
    idType?: 'national_id' | 'passport' | 'drivers_license' | null,
    expiryDate?: string | null
  ) => Promise<void>;
  onGenerateUploadLink?: (input: {
    entityType: 'client' | 'application' | 'loan';
    entityId: string;
    applicationId?: string | null;
    documentType: Document['document_type'];
    description?: string | null;
    idType?: 'national_id' | 'passport' | 'drivers_license' | null;
    expiryDate?: string | null;
    expiresInSeconds?: number;
  }) => Promise<{ linkId?: string; url: string; expiresAt: string }>;
  onSecureUploadComplete?: () => Promise<void> | void;
  isLoading?: boolean;
}

const DOCUMENT_TYPES: { value: Document['document_type']; label: string }[] = [
  { value: 'loan_application_form', label: 'Loan Application Form' },
  { value: 'facility_offer_letter', label: 'Facility Offer Letter' },
  { value: 'loan_agreement_form', label: 'Loan Agreement Form' },
  { value: 'loan_acknowledgement_form', label: 'Loan Acknowledgement Form' },
  { value: 'pledge_of_surety', label: 'Pledge of Surety' },
  { value: 'id', label: 'ID Document' },
  { value: 'payslip', label: 'Payslip' },
  { value: 'verification', label: 'Verification Document' },
  { value: 'psm', label: 'PSM Document' },
  { value: 'business_certificate', label: 'Business Certificate' },
  { value: 'bank_statement', label: 'Bank Statement' },
  { value: 'lpo', label: 'LPO' },
  { value: 'mou', label: 'MOU' },
  { value: 'collateral', label: 'Collateral Document' },
  { value: 'other', label: 'Other' },
];

export function DocumentUploadModal({
  isOpen,
  onClose,
  entityType,
  entityId,
  applicationId = null,
  onUpload,
  onGenerateUploadLink,
  onSecureUploadComplete,
  isLoading = false,
}: DocumentUploadModalProps) {
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [documentType, setDocumentType] = useState<Document['document_type']>('other');
  const [description, setDescription] = useState('');
  const [idType, setIdType] = useState<'national_id' | 'passport' | 'drivers_license' | null>(null);
  const [expiryDate, setExpiryDate] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [generatedUploadLink, setGeneratedUploadLink] = useState('');
  const [generatedLinkExpiresAt, setGeneratedLinkExpiresAt] = useState<string | null>(null);
  const [generatedLinkId, setGeneratedLinkId] = useState<string | null>(null);
  const [generatedLinkContext, setGeneratedLinkContext] = useState<{
    entityType: 'client' | 'application' | 'loan';
    entityId: string;
    applicationId: string | null;
    documentType: Document['document_type'];
  } | null>(null);
  const [isGeneratingLink, setIsGeneratingLink] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = (files: File[]) => {
    const validFiles = files.filter((file) => file.size <= 10 * 1024 * 1024);
    if (validFiles.length !== files.length) {
      alert('Some files were skipped because they exceed 10MB');
    }
    setSelectedFiles(validFiles);
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) {
      handleFileSelect(files);
    }
  };

  const handleCameraInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) {
      handleFileSelect(files);
    }
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    const files = Array.from(e.dataTransfer.files || []);
    if (files.length > 0) {
      handleFileSelect(files);
    }
  };

  const handleUpload = async () => {
    if (selectedFiles.length === 0) return;

    // Only include idType if document type is 'id'
    const finalIdType = documentType === 'id' ? idType : null;
    
    // Include expiryDate for 'id' and 'business_certificate' document types
    const finalExpiryDate = (documentType === 'id' || documentType === 'business_certificate') 
      ? (expiryDate || null) 
      : null;

    await onUpload(
      selectedFiles,
      documentType, 
      description || undefined,
      finalIdType || undefined,
      finalExpiryDate || undefined
    );
    
    // Reset form
    setSelectedFiles([]);
    setDocumentType('other');
    setDescription('');
    setIdType(null);
    setExpiryDate('');
    setGeneratedUploadLink('');
    setGeneratedLinkExpiresAt(null);
    setGeneratedLinkId(null);
    setGeneratedLinkContext(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    if (cameraInputRef.current) {
      cameraInputRef.current.value = '';
    }
  };

  const handleGenerateLink = async () => {
    if (!entityId || !entityType) return;
    if (documentType === 'id' && !idType) {
      toast.error('Select ID type before generating link');
      return;
    }
    if (documentType === 'id' && !expiryDate) {
      toast.error('Set ID expiry date before generating link');
      return;
    }

    setIsGeneratingLink(true);
    try {
      if (onGenerateUploadLink) {
        const result = await onGenerateUploadLink({
          entityType,
          entityId,
          applicationId,
          documentType,
          description: description || null,
          idType: documentType === 'id' ? idType : null,
          expiryDate: (documentType === 'id' || documentType === 'business_certificate') ? (expiryDate || null) : null,
          expiresInSeconds: 300,
        });
        setGeneratedUploadLink(normalizeToMainAppDomain(result.url));
        setGeneratedLinkExpiresAt(result.expiresAt);
        setGeneratedLinkId(result.linkId || null);
        setGeneratedLinkContext({
          entityType,
          entityId,
          applicationId: applicationId || null,
          documentType,
        });
      } else {
        const { data, error } = await generateSecureDocumentUploadLink({
          entityType,
          entityId,
          applicationId,
          documentType,
          description: description || null,
          idType: documentType === 'id' ? idType : null,
          expiryDate: (documentType === 'id' || documentType === 'business_certificate') ? (expiryDate || null) : null,
          expiresInSeconds: 300,
        });
        if (error || !data) {
          throw new Error(error?.message || 'Failed to generate upload link');
        }
        setGeneratedUploadLink(data.url);
        setGeneratedLinkExpiresAt(data.expiresAt);
        setGeneratedLinkId(data.linkId);
        setGeneratedLinkContext({
          entityType,
          entityId,
          applicationId: applicationId || null,
          documentType,
        });
      }
      toast.success('Secure upload link generated');
    } catch (error: any) {
      toast.error(error?.message || 'Failed to generate upload link');
    } finally {
      setIsGeneratingLink(false);
    }
  };

  const handleClose = useCallback(() => {
    if (!isLoading) {
      setSelectedFiles([]);
      setDocumentType('other');
      setDescription('');
      setIdType(null);
      setExpiryDate('');
      setGeneratedUploadLink('');
      setGeneratedLinkExpiresAt(null);
      setGeneratedLinkId(null);
      setGeneratedLinkContext(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      if (cameraInputRef.current) {
        cameraInputRef.current.value = '';
      }
      onClose();
    }
  }, [isLoading, onClose]);

  useEffect(() => {
    if (!isOpen || !generatedLinkId || !generatedLinkContext) return;

    let handled = false;
    const channel = supabase
      .channel(`secure-upload-link-status-${generatedLinkId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'document_upload_links',
          filter: `id=eq.${generatedLinkId}`,
        },
        async (payload: any) => {
          if (handled) return;
          const row = payload?.new;
          if (!row || row.status !== 'used') return;

          handled = true;
          try {
            await onSecureUploadComplete?.();
          } finally {
            toast.success('Secure document uploaded');
            handleClose();
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'documents',
          filter: `entity_type=eq.${generatedLinkContext.entityType}`,
        },
        async (payload: any) => {
          if (handled) return;
          const row = payload?.new;
          if (!row) return;

          const matchesEntity = String(row.entity_id || '') === generatedLinkContext.entityId;
          const matchesApplication = generatedLinkContext.applicationId
            ? String(row.application_id || '') === generatedLinkContext.applicationId
            : true;
          const matchesDocumentType =
            String(row.document_type || '') === generatedLinkContext.documentType;

          if (!matchesEntity || !matchesApplication || !matchesDocumentType) {
            return;
          }

          handled = true;
          try {
            await onSecureUploadComplete?.();
          } finally {
            toast.success('Secure document uploaded');
            handleClose();
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [
    isOpen,
    generatedLinkId,
    generatedLinkContext,
    onSecureUploadComplete,
    handleClose,
  ]);

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
  };

  useEffect(() => {
    if (isOpen) {
      lockBodyScroll();
    } else {
      unlockBodyScroll();
    }
    return () => {
      unlockBodyScroll();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const modalContent = (
    <div 
      className="fixed top-0 left-0 right-0 bottom-0 w-screen h-screen z-[9999] flex items-start justify-center bg-black/50 p-2 sm:items-center sm:p-4" 
      onClick={handleClose}
    >
      <Card 
        className="w-[calc(100vw-1rem)] max-w-[500px] max-h-[95dvh] overflow-y-auto sm:max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Upload Document</CardTitle>
              <CardDescription>
                Upload a document for this loan application. Supported formats: PDF, Images, Word, Excel.
              </CardDescription>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleClose}
              disabled={isLoading}
              className="h-8 w-8 p-0"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <FieldGroup>
          <Field>
            <FieldLabel>Document Type *</FieldLabel>
            <Select
              value={documentType}
              onValueChange={(value) => setDocumentType(value as Document['document_type'])}
              disabled={isLoading}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select document type" />
              </SelectTrigger>
              <SelectContent>
                {DOCUMENT_TYPES.map((type) => (
                  <SelectItem key={type.value} value={type.value}>
                    {type.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <Field>
            <FieldLabel>File *</FieldLabel>
            <div className="mb-2 flex w-full gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => !isLoading && cameraInputRef.current?.click()}
                disabled={isLoading}
                className="flex-1"
              >
                <Camera className="h-4 w-4 mr-1" />
                Open Camera
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleGenerateLink()}
                disabled={isLoading || isGeneratingLink}
                className="flex-1"
              >
                <Link2 className="h-4 w-4 mr-1" />
                {isGeneratingLink ? 'Generating...' : 'Generate Upload Link'}
              </Button>
            </div>
            <div
              className={cn(
                'border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition-colors',
                dragActive
                  ? 'border-blue-500 bg-blue-50'
                  : 'border-gray-300 hover:border-gray-400',
                isLoading && 'opacity-50 cursor-not-allowed'
              )}
              onDragEnter={handleDrag}
              onDragLeave={handleDrag}
              onDragOver={handleDrag}
              onDrop={handleDrop}
              onClick={() => !isLoading && fileInputRef.current?.click()}
            >
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                onChange={handleFileInputChange}
                multiple
                accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.gif"
                disabled={isLoading}
              />
              <input
                ref={cameraInputRef}
                type="file"
                className="hidden"
                onChange={handleCameraInputChange}
                capture="environment"
                multiple
                accept="image/*"
                disabled={isLoading}
              />
              {selectedFiles.length > 0 ? (
                <div className="space-y-2">
                  <FileText className="h-8 w-8 mx-auto text-blue-600" />
                  <p className="text-sm font-medium">
                    {selectedFiles.length} file{selectedFiles.length > 1 ? 's' : ''} selected
                  </p>
                  <div className="max-h-24 overflow-y-auto space-y-1">
                    {selectedFiles.map((file) => (
                      <p key={`${file.name}-${file.size}`} className="text-xs text-muted-foreground">
                        {file.name} ({formatFileSize(file.size)})
                      </p>
                    ))}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedFiles([]);
                      if (fileInputRef.current) {
                        fileInputRef.current.value = '';
                      }
                    }}
                    disabled={isLoading}
                  >
                    <X className="h-4 w-4 mr-1" />
                    Remove
                  </Button>
                </div>
              ) : (
                <div className="space-y-2">
                  <Upload className="h-8 w-8 mx-auto text-gray-400" />
                  <p className="text-sm text-gray-600">
                    Click to upload or drag and drop multiple files
                  </p>
                  <p className="text-xs text-gray-500">
                    PDF, Images, Word, Excel (Max 10MB)
                  </p>
                </div>
              )}
            </div>
            {generatedUploadLink && (
              <SecureUploadLinkCard url={generatedUploadLink} expiresAt={generatedLinkExpiresAt} />
            )}
          </Field>

          {/* ID Type - Only show for ID documents */}
          {documentType === 'id' && (
            <Field>
              <FieldLabel>ID Type *</FieldLabel>
              <Select
                value={idType || ''}
                onValueChange={(value) => setIdType(value as 'national_id' | 'passport' | 'drivers_license' | null)}
                disabled={isLoading}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select ID type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="national_id">National ID</SelectItem>
                  <SelectItem value="passport">Passport</SelectItem>
                  <SelectItem value="drivers_license">Driver's License</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          )}

          {/* Expiry Date - Show for ID documents and Business Certificates */}
          {(documentType === 'id' || documentType === 'business_certificate') && (
            <Field>
              <FieldLabel>Expiry Date {documentType === 'id' ? '*' : '(Optional)'}</FieldLabel>
              <Input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                disabled={isLoading}
              />
            </Field>
          )}

          <Field>
            <FieldLabel>Description (Optional)</FieldLabel>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Add a description for this document..."
              disabled={isLoading}
              rows={3}
            />
          </Field>

          <div className="flex flex-col-reverse gap-2 pt-4 sm:flex-row sm:justify-end">
            <Button
              variant="outline"
              onClick={handleClose}
              disabled={isLoading}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button
              onClick={handleUpload}
              disabled={
                selectedFiles.length === 0 ||
                isLoading || 
                (documentType === 'id' && !idType) ||
                (documentType === 'id' && !expiryDate)
              }
              className="w-full bg-blue-600 hover:bg-blue-700 sm:w-auto"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Uploading...
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4 mr-2" />
                  Upload {selectedFiles.length > 1 ? `${selectedFiles.length} Files` : 'File'}
                </>
              )}
            </Button>
          </div>
        </FieldGroup>
        </CardContent>
      </Card>
    </div>
  );

  return createPortal(modalContent, document.body);
}
