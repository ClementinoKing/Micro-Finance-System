import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  computeSignatureHash,
  upsertDocumentSignature,
} from '@/lib/documentSignatures';
import { getCurrentUserNetworkAware, supabase } from '@/lib/supabase';

vi.mock('@/lib/supabase', () => ({
  getCurrentUserNetworkAware: vi.fn(),
  supabase: {
    from: vi.fn(),
  },
}));

describe('documentSignatures', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCurrentUserNetworkAware).mockResolvedValue({
      user: { id: 'capturer-user-id' } as any,
      error: null,
    });
  });

  it('computes a stable hash for the same signature payload', async () => {
    const input = {
      documentId: 'doc-1',
      clientFullName: ' Jane   Doe ',
      clientIdNumber: 'AB-123',
      signatureDataUrl: 'data:image/png;base64,ZmFrZQ==',
    };

    const hashA = await computeSignatureHash(input);
    const hashB = await computeSignatureHash(input);

    expect(hashA).toBe(hashB);
    expect(hashA).toHaveLength(64);
  });

  it('creates a new signature when none exists', async () => {
    const fetchChain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    };

    const inserted = {
      id: 'sig-new',
      document_id: 'doc-2',
      client_full_name: 'Jane Doe',
      client_id_number: null,
      signature_data_url: 'data:image/png;base64,ZmFrZQ==',
      signature_hash: 'hash',
      captured_by_user_id: 'capturer-user-id',
      signed_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      deleted_at: null,
    };

    const insertSingle = vi.fn().mockResolvedValue({ data: inserted, error: null });
    const insertSelect = vi.fn().mockReturnValue({ single: insertSingle });
    const insertChain = {
      insert: vi.fn().mockReturnValue({ select: insertSelect }),
    };

    vi.mocked(supabase.from)
      .mockReturnValueOnce(fetchChain as any)
      .mockReturnValueOnce(insertChain as any);

    const result = await upsertDocumentSignature({
      documentId: 'doc-2',
      clientFullName: 'Jane Doe',
      clientIdNumber: null,
      signatureDataUrl: 'data:image/png;base64,ZmFrZQ==',
    });

    expect(result.error).toBeNull();
    expect(result.data?.id).toBe('sig-new');
    expect(insertChain.insert).toHaveBeenCalledOnce();
  });

  it('updates the existing signature when one already exists', async () => {
    const existing = {
      id: 'sig-existing',
      document_id: 'doc-3',
      client_full_name: 'Old Name',
      client_id_number: null,
      signature_data_url: 'data:image/png;base64,b2xk',
      signature_hash: 'old-hash',
      captured_by_user_id: 'old-user',
      signed_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      deleted_at: null,
    };

    const fetchChain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: existing, error: null }),
    };

    const updated = {
      ...existing,
      client_full_name: 'New Name',
      signature_data_url: 'data:image/png;base64,bmV3',
      captured_by_user_id: 'capturer-user-id',
    };

    const updateSingle = vi.fn().mockResolvedValue({ data: updated, error: null });
    const updateSelect = vi.fn().mockReturnValue({ single: updateSingle });
    const updateEq = vi.fn().mockReturnValue({ select: updateSelect });
    const updateChain = {
      update: vi.fn().mockReturnValue({ eq: updateEq }),
    };

    vi.mocked(supabase.from)
      .mockReturnValueOnce(fetchChain as any)
      .mockReturnValueOnce(updateChain as any);

    const result = await upsertDocumentSignature({
      documentId: 'doc-3',
      clientFullName: 'New Name',
      signatureDataUrl: 'data:image/png;base64,bmV3',
    });

    expect(result.error).toBeNull();
    expect(result.data?.id).toBe('sig-existing');
    expect(updateChain.update).toHaveBeenCalledOnce();
  });
});
