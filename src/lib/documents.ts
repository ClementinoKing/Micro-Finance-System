import { supabase } from './supabase';

export interface Document {
  id: string;
  entity_type: 'client' | 'application' | 'loan';
  entity_id: string;
  document_type: 'id' | 'payslip' | 'verification' | 'psm' | 'business_certificate' | 
                'bank_statement' | 'lpo' | 'mou' | 'collateral' | 'other';
  name: string;
  file_path: string;
  file_name: string;
  file_size: number;
  mime_type: string | null;
  uploaded_by_user_id: string | null;
  description: string | null;
  created_at: string;
  deleted_at: string | null;
  expiry_date: string | null;
}

export interface CreateDocumentData {
  entity_type: 'client' | 'application' | 'loan';
  entity_id: string;
  document_type: Document['document_type'];
  name: string;
  file_path: string;
  file_name: string;
  file_size: number;
  mime_type?: string | null;
  description?: string | null;
  expiry_date?: string | null;
}

/**
 * Upload document for client (entity_type='client')
 * Step 1 of lifecycle: Client onboarding - Upload ID and supporting docs
 */
export async function uploadClientDocument(
  clientId: string,
  documentData: Omit<CreateDocumentData, 'entity_type' | 'entity_id'>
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
 * Upload document for application (entity_type='application')
 */
export async function uploadApplicationDocument(
  applicationId: string,
  documentData: Omit<CreateDocumentData, 'entity_type' | 'entity_id'>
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
        entity_type: 'application',
        entity_id: applicationId,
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
 * Upload document for loan (entity_type='loan')
 */
export async function uploadLoanDocument(
  loanId: string,
  documentData: Omit<CreateDocumentData, 'entity_type' | 'entity_id'>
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

