import { useState } from 'react';
import { toast } from '@/lib/toast';
import { getDocumentUrl, type Document } from '@/lib/documents';
import {
  fetchDocumentSignature,
  upsertDocumentSignature,
  type DocumentSignature,
} from '@/lib/documentSignatures';
import { downloadStampedPdf, PDF_ONLY_ERROR_MESSAGE } from '@/lib/signedDocumentDownload';

interface UseDocumentSignedDownloadOptions {
  capturedByUserId?: string | null;
  capturedByDisplayName?: string | null;
}

interface SignaturePrefill {
  clientFullName?: string | null;
  clientIdNumber?: string | null;
}

interface DownloadRequest {
  document: Document;
  sourceUrl: string;
}

export function useDocumentSignedDownload(options?: UseDocumentSignedDownloadOptions) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalMode, setModalMode] = useState<'new' | 'confirm-existing'>('new');
  const [activeRequest, setActiveRequest] = useState<DownloadRequest | null>(null);
  const [existingSignature, setExistingSignature] = useState<DocumentSignature | null>(null);
  const [signaturePrefill, setSignaturePrefill] = useState<SignaturePrefill | null>(null);

  const resetState = () => {
    setIsModalOpen(false);
    setIsSubmitting(false);
    setModalMode('new');
    setActiveRequest(null);
    setExistingSignature(null);
    setSignaturePrefill(null);
  };

  const startSignedDownload = async (document: Document, prefill?: SignaturePrefill) => {
    if (document.mime_type !== 'application/pdf') {
      toast.error(PDF_ONLY_ERROR_MESSAGE);
      return;
    }

    try {
      const [{ data: signature, error: signatureError }, sourceUrl] = await Promise.all([
        fetchDocumentSignature(document.id),
        getDocumentUrl(document.file_path),
      ]);

      if (signatureError) {
        throw signatureError;
      }

      if (!sourceUrl) {
        throw new Error('Failed to get document URL');
      }

      setActiveRequest({ document, sourceUrl });
      setExistingSignature(signature);
      setSignaturePrefill(prefill ?? null);
      setModalMode(signature ? 'confirm-existing' : 'new');
      setIsModalOpen(true);
    } catch (error: any) {
      toast.error(error?.message || 'Failed to prepare signed download');
    }
  };

  const runStampedDownload = async (signature: DocumentSignature) => {
    if (!activeRequest) {
      return;
    }

    await downloadStampedPdf({
      document: activeRequest.document,
      signature,
      sourceUrl: activeRequest.sourceUrl,
      capturedByDisplayName: options?.capturedByDisplayName ?? null,
    });

    toast.success(`Downloading signed copy of ${activeRequest.document.name}...`);
    resetState();
  };

  const confirmExistingSignature = async () => {
    if (!existingSignature) {
      toast.error('No existing signature found for this document');
      return;
    }

    setIsSubmitting(true);
    try {
      await runStampedDownload(existingSignature);
    } catch (error: any) {
      toast.error(error?.message || 'Failed to download signed document');
    } finally {
      setIsSubmitting(false);
    }
  };

  const submitSignature = async (payload: {
    clientFullName: string;
    clientIdNumber?: string | null;
    signatureDataUrl: string;
  }) => {
    if (!activeRequest) {
      return;
    }

    setIsSubmitting(true);
    try {
      const { data, error } = await upsertDocumentSignature({
        documentId: activeRequest.document.id,
        clientFullName: payload.clientFullName,
        clientIdNumber: payload.clientIdNumber ?? null,
        signatureDataUrl: payload.signatureDataUrl,
        capturedByUserId: options?.capturedByUserId ?? null,
      });

      if (error || !data) {
        throw error ?? new Error('Failed to save signature');
      }

      await runStampedDownload(data);
    } catch (error: any) {
      toast.error(error?.message || 'Failed to save signature');
    } finally {
      setIsSubmitting(false);
    }
  };

  const closeModal = () => {
    if (isSubmitting) {
      return;
    }
    resetState();
  };

  return {
    isModalOpen,
    isSubmitting,
    modalMode,
    activeDocumentName: activeRequest?.document.name ?? '',
    existingSignature,
    defaultClientFullName: signaturePrefill?.clientFullName?.trim() || '',
    defaultClientIdNumber: signaturePrefill?.clientIdNumber?.trim() || '',
    startSignedDownload,
    closeModal,
    confirmExistingSignature,
    submitSignature,
  };
}
