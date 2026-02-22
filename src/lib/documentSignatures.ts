import { getCurrentUserNetworkAware, supabase } from '@/lib/supabase';

export interface DocumentSignature {
  id: string;
  document_id: string;
  client_full_name: string;
  client_id_number: string | null;
  signature_data_url: string;
  signature_hash: string;
  captured_by_user_id: string | null;
  signed_at: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface UpsertDocumentSignatureInput {
  documentId: string;
  clientFullName: string;
  clientIdNumber?: string | null;
  signatureDataUrl: string;
  capturedByUserId?: string | null;
}

function normalizeClientName(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

function normalizeIdNumber(value?: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function normalizeSignatureDataUrl(value: string): string {
  return value.trim();
}

export async function computeSignatureHash(input: UpsertDocumentSignatureInput): Promise<string> {
  const normalizedPayload = {
    documentId: input.documentId,
    clientFullName: normalizeClientName(input.clientFullName),
    clientIdNumber: normalizeIdNumber(input.clientIdNumber),
    signatureDataUrl: normalizeSignatureDataUrl(input.signatureDataUrl),
  };

  const encoded = new TextEncoder().encode(JSON.stringify(normalizedPayload));
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export async function fetchDocumentSignature(documentId: string): Promise<{ data: DocumentSignature | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('document_signatures')
      .select('*')
      .eq('document_id', documentId)
      .is('deleted_at', null)
      .maybeSingle();

    return { data: data as DocumentSignature | null, error };
  } catch (error) {
    return { data: null, error };
  }
}

export async function hasActiveSignature(documentId: string): Promise<{ data: boolean; error: any }> {
  const { data, error } = await fetchDocumentSignature(documentId);
  return { data: Boolean(data), error };
}

export async function upsertDocumentSignature(
  input: UpsertDocumentSignatureInput
): Promise<{ data: DocumentSignature | null; error: any }> {
  try {
    const clientFullName = normalizeClientName(input.clientFullName);
    const clientIdNumber = normalizeIdNumber(input.clientIdNumber);
    const signatureDataUrl = normalizeSignatureDataUrl(input.signatureDataUrl);

    if (!clientFullName) {
      return { data: null, error: { message: 'Client full name is required' } };
    }

    if (!signatureDataUrl.startsWith('data:image/png;base64,')) {
      return { data: null, error: { message: 'Signature must be a PNG data URL' } };
    }

    const signatureHash = await computeSignatureHash({
      documentId: input.documentId,
      clientFullName,
      clientIdNumber,
      signatureDataUrl,
      capturedByUserId: input.capturedByUserId ?? null,
    });

    let capturedByUserId = input.capturedByUserId ?? null;
    if (!capturedByUserId) {
      const { user, error: userError } = await getCurrentUserNetworkAware();
      if (!userError && user) {
        capturedByUserId = user.id;
      }
    }

    const { data: existing, error: existingError } = await fetchDocumentSignature(input.documentId);
    if (existingError) {
      return { data: null, error: existingError };
    }

    if (existing) {
      const { data, error } = await supabase
        .from('document_signatures')
        .update({
          client_full_name: clientFullName,
          client_id_number: clientIdNumber,
          signature_data_url: signatureDataUrl,
          signature_hash: signatureHash,
          captured_by_user_id: capturedByUserId,
          signed_at: new Date().toISOString(),
          deleted_at: null,
        })
        .eq('id', existing.id)
        .select('*')
        .single();

      return { data: (data as DocumentSignature) ?? null, error };
    }

    const { data, error } = await supabase
      .from('document_signatures')
      .insert({
        document_id: input.documentId,
        client_full_name: clientFullName,
        client_id_number: clientIdNumber,
        signature_data_url: signatureDataUrl,
        signature_hash: signatureHash,
        captured_by_user_id: capturedByUserId,
      })
      .select('*')
      .single();

    return { data: (data as DocumentSignature) ?? null, error };
  } catch (error) {
    return { data: null, error };
  }
}
