import { supabase } from './supabase';
import { compressFile, isImageFile, getCompressionStats } from './fileCompression';

export interface Document {
  id: string;
  entity_type: 'client' | 'application' | 'loan';
  entity_id: string;
  application_id: string | null; // Always linked to an application to prevent data loss
  document_type: 'id' | 'payslip' | 'verification' | 'psm' | 'business_certificate' | 
                'bank_statement' | 'lpo' | 'mou' | 'collateral' | 'loan_application_form' |
                'facility_offer_letter' | 'loan_agreement_form' | 'loan_acknowledgement_form' |
                'pledge_of_surety' | 'other';
  name: string;
  file_path: string;
  file_name: string;
  file_size: number;
  mime_type: string | null;
  uploaded_by_user_id: string | null;
  description: string | null;
  id_type: 'national_id' | 'passport' | 'drivers_license' | null; // Only for ID documents
  expiry_date: string | null; // For ID documents and business certificates
  created_at: string;
  deleted_at: string | null;
}

export interface CreateDocumentData {
  entity_type: 'client' | 'application' | 'loan';
  entity_id: string;
  application_id?: string | null; // Optional - will be auto-populated by trigger if not provided
  document_type: Document['document_type'];
  name: string;
  file_path: string;
  file_name: string;
  file_size: number;
  mime_type?: string | null;
  description?: string | null;
  id_type?: 'national_id' | 'passport' | 'drivers_license' | null; // Only for ID documents
  expiry_date?: string | null; // For ID documents and business certificates
}

/**
 * Upload document for client (entity_type='client')
 * Step 1 of lifecycle: Client onboarding - Upload ID and supporting docs
 * Note: application_id will be auto-populated by trigger based on client's latest application
 */
export async function uploadClientDocument(
  clientId: string,
  documentData: Omit<CreateDocumentData, 'entity_type' | 'entity_id'>,
  applicationId?: string | null
): Promise<{ data: Document | null; error: any }> {
  try {
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return { data: null, error: { message: 'User not authenticated' } };
    }

    const { data, error } = await supabase
      .from('documents')
      .insert({
        ...documentData,
        entity_type: 'client',
        entity_id: clientId,
        application_id: applicationId || null, // Will be auto-populated by trigger if null
        uploaded_by_user_id: user.id,
      })
      .select()
      .single();

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Upload file to Supabase Storage
 * Automatically compresses files before uploading to save storage space
 */
async function uploadFileToStorage(
  file: File,
  bucket: string,
  path: string,
  compress: boolean = true
): Promise<{ data: { path: string; originalSize?: number; compressedSize?: number } | null; error: any }> {
  try {
    let fileToUpload = file;
    let originalSize = file.size;
    let compressedSize = file.size;

    // Compress file if enabled and it's an image
    if (compress && isImageFile(file)) {
      fileToUpload = await compressFile(file, {
        maxSizeMB: 1, // Compress images to max 1MB
        maxWidthOrHeight: 1920, // Max dimension 1920px
        useWebWorker: true,
      });
      compressedSize = fileToUpload.size;

      // Log compression stats in development
      if (import.meta.env.DEV) {
        const stats = getCompressionStats(file, fileToUpload);
        console.log(`File compressed: ${file.name}`, {
          original: `${(stats.originalSize / 1024).toFixed(2)} KB`,
          compressed: `${(stats.compressedSize / 1024).toFixed(2)} KB`,
          saved: `${stats.savedPercentage.toFixed(1)}%`,
        });
      }
    }

    const { data, error } = await supabase.storage
      .from(bucket)
      .upload(path, fileToUpload, {
        cacheControl: '3600',
        upsert: false,
      });

    if (error) {
      return { data: null, error };
    }

    return {
      data: {
        path: data.path,
        originalSize,
        compressedSize,
      },
      error: null,
    };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Upload document for application (entity_type='application')
 * Handles file upload to storage and document record creation
 * application_id is automatically set by database trigger, but we include it for clarity
 */
export async function uploadApplicationDocument(
  applicationId: string,
  file: File,
  documentType: Document['document_type'],
  description?: string,
  idType?: 'national_id' | 'passport' | 'drivers_license' | null,
  expiryDate?: string | null
): Promise<{ data: Document | null; error: any }> {
  try {
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return { data: null, error: { message: 'User not authenticated' } };
    }

    // Generate unique file path
    const timestamp = Date.now();
    const sanitizedFileName = file.name.replace(/[^a-zA-Z0-9.-]/g, '_');
    const filePath = `applications/${applicationId}/${timestamp}_${sanitizedFileName}`;

    // Upload file to storage (with compression)
    const { data: uploadData, error: uploadError } = await uploadFileToStorage(
      file,
      'documents',
      filePath,
      true // Enable compression
    );

    if (uploadError || !uploadData) {
      return { data: null, error: uploadError ?? { message: 'Upload failed' } };
    }

    // Use compressed size if available, otherwise use original size
    const finalFileSize = uploadData.compressedSize || file.size;

    // Create document record
    // Note: application_id will be auto-populated by trigger if not provided
    const { data, error } = await supabase
      .from('documents')
      .insert({
        entity_type: 'application',
        entity_id: applicationId,
        application_id: applicationId, // Explicitly set - trigger will also set it
        document_type: documentType,
        name: file.name,
        file_path: uploadData.path,
        file_name: file.name,
        file_size: finalFileSize, // Store compressed size
        mime_type: file.type,
        uploaded_by_user_id: user.id,
        description: description || null,
        id_type: idType || null, // Only set for ID documents
        expiry_date: expiryDate || null, // Set for ID documents and business certificates
      })
      .select()
      .single();

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Get public URL for a document
 */
export async function getDocumentUrl(filePath: string): Promise<string | null> {
  try {
    const { data } = await supabase.storage
      .from('documents')
      .getPublicUrl(filePath);

    return data.publicUrl;
  } catch (error) {
    return null;
  }
}

/**
 * Upload document for loan (entity_type='loan')
 * Note: application_id will be auto-populated by trigger based on loan's application_id
 */
export async function uploadLoanDocument(
  loanId: string,
  documentData: Omit<CreateDocumentData, 'entity_type' | 'entity_id'>,
  applicationId?: string | null
): Promise<{ data: Document | null; error: any }> {
  try {
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return { data: null, error: { message: 'User not authenticated' } };
    }

    const { data, error } = await supabase
      .from('documents')
      .insert({
        ...documentData,
        entity_type: 'loan',
        entity_id: loanId,
        application_id: applicationId || null, // Will be auto-populated by trigger if null
        uploaded_by_user_id: user.id,
      })
      .select()
      .single();

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch documents for an entity
 */
export async function fetchDocuments(
  entityType: 'client' | 'application' | 'loan',
  entityId: string
): Promise<{ data: Document[] | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('documents')
      .select('*')
      .eq('entity_type', entityType)
      .eq('entity_id', entityId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch documents for an application
 * This is the primary way to fetch documents since all documents are linked to applications
 */
export async function fetchDocumentsByApplication(
  applicationId: string
): Promise<{ data: Document[] | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('documents')
      .select('*')
      .eq('application_id', applicationId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch all documents (for Documents page)
 * Fetches all non-deleted documents with optional filters
 */
export async function fetchAllDocuments(
  filters?: {
    documentType?: Document['document_type'];
    entityType?: Document['entity_type'];
    applicationId?: string;
  }
): Promise<{ data: Document[] | null; error: any }> {
  try {
    let query = supabase
      .from('documents')
      .select('*')
      .is('deleted_at', null);

    if (filters?.documentType) {
      query = query.eq('document_type', filters.documentType);
    }

    if (filters?.entityType) {
      query = query.eq('entity_type', filters.entityType);
    }

    if (filters?.applicationId) {
      query = query.eq('application_id', filters.applicationId);
    }

    const { data, error } = await query.order('created_at', { ascending: false });

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Delete a document (soft delete)
 */
export async function deleteDocument(
  documentId: string
): Promise<{ error: any }> {
  try {
    const { error } = await supabase
      .from('documents')
      .update({
        deleted_at: new Date().toISOString(),
      })
      .eq('id', documentId);

    return { error };
  } catch (error) {
    return { error };
  }
}

