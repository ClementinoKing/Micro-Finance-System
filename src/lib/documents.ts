import { getCurrentUserNetworkAware, supabase } from './supabase';
import { compressFile, isImageFile, isPdfFile, getCompressionStats } from './fileCompression';
import { normalizeToMainAppDomain } from './appDomain';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;

export interface GenerateSecureUploadLinkPayload {
  entityType: 'client' | 'application' | 'loan';
  entityId: string;
  applicationId?: string | null;
  documentType: Document['document_type'];
  description?: string | null;
  idType?: 'national_id' | 'passport' | 'drivers_license' | null;
  expiryDate?: string | null;
  expiresInSeconds?: number;
}

export interface SecureUploadLinkResponse {
  linkId: string;
  url: string;
  expiresAt: string;
  expiresInSeconds: number;
}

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
    const { user, error: userError } = await getCurrentUserNetworkAware();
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
 * Upload an ID document file for a client.
 * Handles file storage upload and creates a documents row with document_type='id'.
 */
export async function uploadClientIdDocument(
  clientId: string,
  file: File,
  idType?: 'national_id' | 'passport' | 'drivers_license' | null,
  description?: string
): Promise<{ data: Document | null; error: any }> {
  try {
    // Generate unique file path
    const timestamp = Date.now();
    const sanitizedFileName = file.name.replace(/[^a-zA-Z0-9.-]/g, '_');
    const filePath = `clients/${clientId}/${timestamp}_${sanitizedFileName}`;

    // Upload file to storage (with compression for images)
    const { data: uploadData, error: uploadError } = await uploadFileToStorage(
      file,
      'documents',
      filePath,
      true
    );

    if (uploadError || !uploadData) {
      return { data: null, error: uploadError ?? { message: 'Upload failed' } };
    }

    const finalFileSize = uploadData.compressedSize || file.size;

    return await uploadClientDocument(clientId, {
      document_type: 'id',
      name: file.name,
      file_path: uploadData.path,
      file_name: file.name,
      file_size: finalFileSize,
      mime_type: file.type || null,
      description: description || null,
      id_type: idType || null,
      expiry_date: null,
    });
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Upload file to Cloudflare R2 through Supabase Edge Function
 * Secrets stay server-side in function environment variables.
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

    // Compress file if enabled and it's an image or PDF
    if (compress && (isImageFile(file) || isPdfFile(file))) {
      fileToUpload = await compressFile(file, {
        maxSizeMB: isPdfFile(file) ? 8 : 0.75,
        maxWidthOrHeight: 1600,
        useWebWorker: true,
        initialQuality: 0.82,
        maxIteration: 12,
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

    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !sessionData.session?.access_token) {
      return { data: null, error: sessionError ?? { message: 'User session not found' } };
    }

    const formData = new FormData();
    formData.append('file', fileToUpload);
    formData.append('key', path);
    formData.append('bucket', bucket);

    const response = await fetch(`${supabaseUrl}/functions/v1/r2-document-upload`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${sessionData.session.access_token}`,
      },
      body: formData,
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      return { data: null, error: { message: result?.error || 'R2 upload failed' } };
    }

    const uploadedPath = result?.key || path;
    if (!uploadedPath) {
      return { data: null, error: { message: 'Upload succeeded but key was not returned' } };
    }

    const compressedSizeFromResponse = Number(result?.size);
    const compressedSizeFinal = Number.isFinite(compressedSizeFromResponse)
      ? compressedSizeFromResponse
      : compressedSize;

    return {
      data: {
        path: uploadedPath,
        originalSize,
        compressedSize: compressedSizeFinal,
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
    const { user, error: userError } = await getCurrentUserNetworkAware();
    if (userError || !user) {
      return { data: null, error: { message: 'User not authenticated' } };
    }

    const { data: applicationRow, error: applicationError } = await supabase
      .from('loan_applications')
      .select('id, created_by_user_id, deleted_at')
      .eq('id', applicationId)
      .maybeSingle();

    if (applicationError || !applicationRow || applicationRow.deleted_at !== null) {
      return { data: null, error: { message: applicationError?.message || 'Application not found' } };
    }

    const { data: actorProfile, error: actorError } = await supabase
      .from('users')
      .select('role, status, deleted_at')
      .eq('id', user.id)
      .maybeSingle();

    if (actorError || !actorProfile || actorProfile.deleted_at !== null || actorProfile.status !== 'active') {
      return { data: null, error: { message: actorError?.message || 'Unable to verify uploader role' } };
    }

    const canUploadForApplication =
      applicationRow.created_by_user_id === user.id ||
      actorProfile.role === 'super_admin' ||
      actorProfile.role === 'admin' ||
      actorProfile.role === 'head_of_credit';
    if (!canUploadForApplication) {
      return { data: null, error: { message: 'Only the creator, super admin, admin, or head of credit can upload application documents' } };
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
 * Get signed URL for a document.
 * Falls back to Supabase public URL for legacy files.
 */
export async function getDocumentUrl(filePath: string): Promise<string | null> {
  try {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (!sessionError && sessionData.session?.access_token) {
      const response = await fetch(`${supabaseUrl}/functions/v1/r2-document-signed-url`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${sessionData.session.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          key: filePath,
          expiresInSeconds: 900,
        }),
      });

      const result = await response.json().catch(() => ({}));
      if (response.ok && result?.url) {
        return result.url as string;
      }
    }

    // Backward compatibility for existing documents in Supabase Storage
    const { data } = await supabase.storage.from('documents').getPublicUrl(filePath);
    return data.publicUrl || null;
  } catch (error) {
    return null;
  }
}

/**
 * Generate a one-time secure upload link for external document upload.
 */
export async function generateSecureDocumentUploadLink(
  payload: GenerateSecureUploadLinkPayload
): Promise<{ data: SecureUploadLinkResponse | null; error: any }> {
  try {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !sessionData.session?.access_token) {
      return { data: null, error: sessionError ?? { message: 'User session not found' } };
    }

    const response = await fetch(`${supabaseUrl}/functions/v1/r2-generate-upload-link`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${sessionData.session.access_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result?.url) {
      return { data: null, error: { message: result?.error || 'Failed to generate secure upload link' } };
    }

    return {
      data: {
        linkId: result.linkId,
        url: normalizeToMainAppDomain(String(result.url)),
        expiresAt: result.expiresAt,
        expiresInSeconds: Number(result.expiresInSeconds || 300),
      },
      error: null,
    };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Upload a file to a one-time secure upload link token.
 */
export async function uploadViaSecureLink(
  token: string,
  file: File
): Promise<{ data: { success: boolean; documentId?: string } | null; error: any }> {
  try {
    let fileToUpload = file;
    if (isImageFile(file) || isPdfFile(file)) {
      fileToUpload = await compressFile(file, {
        maxSizeMB: isPdfFile(file) ? 8 : 0.75,
        maxWidthOrHeight: 1600,
        useWebWorker: true,
        initialQuality: 0.82,
        maxIteration: 12,
      });
    }

    const form = new FormData();
    form.append('token', token);
    form.append('file', fileToUpload);

    const response = await fetch(`${supabaseUrl}/functions/v1/r2-public-upload-by-link`, {
      method: 'POST',
      body: form,
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      return { data: null, error: { message: result?.error || 'Upload failed' } };
    }

    return { data: { success: true, documentId: result?.documentId }, error: null };
  } catch (error) {
    return { data: null, error };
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
    const { user, error: userError } = await getCurrentUserNetworkAware();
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
 * Upload a document file for a loan and create a documents row.
 */
export async function uploadLoanDocumentFile(
  loanId: string,
  file: File,
  documentType: Document['document_type'] = 'other',
  description?: string,
  idType?: 'national_id' | 'passport' | 'drivers_license' | null,
  expiryDate?: string | null
): Promise<{ data: Document | null; error: any }> {
  try {
    const { user, error: userError } = await getCurrentUserNetworkAware();
    if (userError || !user) {
      return { data: null, error: { message: 'User not authenticated' } };
    }

    const timestamp = Date.now();
    const sanitizedFileName = file.name.replace(/[^a-zA-Z0-9.-]/g, '_');
    const filePath = `loans/${loanId}/${timestamp}_${sanitizedFileName}`;

    const { data: uploadData, error: uploadError } = await uploadFileToStorage(
      file,
      'documents',
      filePath,
      true
    );

    if (uploadError || !uploadData) {
      return { data: null, error: uploadError ?? { message: 'Upload failed' } };
    }

    const finalFileSize = uploadData.compressedSize || file.size;

    const { data, error } = await supabase
      .from('documents')
      .insert({
        entity_type: 'loan',
        entity_id: loanId,
        application_id: null,
        document_type: documentType,
        name: file.name,
        file_path: uploadData.path,
        file_name: file.name,
        file_size: finalFileSize,
        mime_type: file.type || null,
        uploaded_by_user_id: user.id,
        description: description || null,
        id_type: idType || null,
        expiry_date: expiryDate || null,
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
 * Fetch a single document by id
 */
export async function fetchDocumentById(
  documentId: string
): Promise<{ data: Document | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('documents')
      .select('*')
      .eq('id', documentId)
      .is('deleted_at', null)
      .single();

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
    // Include all application-linked documents plus client ID documents
    // so ID uploads done at client level are visible in application/review flows.
    let clientId: string | null = null;
    const { data: applicationRow, error: applicationError } = await supabase
      .from('loan_applications')
      .select('client_id')
      .eq('id', applicationId)
      .is('deleted_at', null)
      .maybeSingle();

    if (!applicationError) {
      clientId = applicationRow?.client_id || null;
    }

    const query = supabase
      .from('documents')
      .select('*')
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    const { data, error } = clientId
      ? await query.or(
          `application_id.eq.${applicationId},and(entity_type.eq.client,entity_id.eq.${clientId},document_type.eq.id)`
        )
      : await query.eq('application_id', applicationId);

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
