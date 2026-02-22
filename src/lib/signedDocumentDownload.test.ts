import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { downloadStampedPdf, PDF_ONLY_ERROR_MESSAGE } from '@/lib/signedDocumentDownload';

describe('downloadStampedPdf', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects non-PDF inputs', async () => {
    await expect(
      downloadStampedPdf({
        document: {
          id: 'doc-1',
          name: 'Image',
          file_name: 'image.png',
          mime_type: 'image/png',
        },
        signature: {
          client_full_name: 'Jane Doe',
          client_id_number: null,
          signature_data_url: 'data:image/png;base64,ZmFrZQ==',
          signed_at: new Date().toISOString(),
        },
        sourceUrl: 'https://example.com/file',
      })
    ).rejects.toThrow(PDF_ONLY_ERROR_MESSAGE);
  });

  it('stamps and downloads a signed PDF without throwing', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage([600, 800]);
    const sourceBytes = await pdf.save();

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: async () => sourceBytes.buffer.slice(0),
      })
    );

    const createObjectUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob://signed-pdf');
    const revokeObjectUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    await expect(
      downloadStampedPdf({
        document: {
          id: 'doc-2',
          name: 'Contract',
          file_name: 'contract.pdf',
          mime_type: 'application/pdf',
        },
        signature: {
          client_full_name: 'Jane Doe',
          client_id_number: 'AB123',
          signature_data_url:
            'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/w8AAgMBgNQm6KsAAAAASUVORK5CYII=',
          signed_at: new Date().toISOString(),
        },
        sourceUrl: 'https://example.com/contract.pdf',
        capturedByDisplayName: 'Super Admin',
      })
    ).resolves.toBeUndefined();

    expect(createObjectUrlSpy).toHaveBeenCalledOnce();
    expect(clickSpy).toHaveBeenCalledOnce();
    expect(revokeObjectUrlSpy).toHaveBeenCalledOnce();
  });
});
