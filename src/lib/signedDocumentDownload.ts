import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { Document } from '@/lib/documents';
import type { DocumentSignature } from '@/lib/documentSignatures';

export const PDF_ONLY_ERROR_MESSAGE =
  'Signed download currently supports PDF only. Please use a PDF document.';

interface DownloadStampedPdfParams {
  document: Pick<Document, 'id' | 'name' | 'file_name' | 'mime_type'>;
  signature: Pick<DocumentSignature, 'client_full_name' | 'client_id_number' | 'signature_data_url' | 'signed_at'>;
  sourceUrl: string;
  capturedByDisplayName?: string | null;
}

interface SignaturePlacement {
  x: number;
  yFromTop: number;
  width: number;
  height: number;
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const prefix = 'data:image/png;base64,';
  if (!dataUrl.startsWith(prefix)) {
    throw new Error('Invalid signature image format');
  }

  const base64 = dataUrl.slice(prefix.length);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toSignedFileName(fileName: string): string {
  if (fileName.toLowerCase().endsWith('.pdf')) {
    return `${fileName.slice(0, -4)}-signed.pdf`;
  }
  return `${fileName}-signed.pdf`;
}

function formatSignedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString();
}

function triggerDownload(blob: Blob, filename: string): void {
  const href = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(href);
}

function getInlineSignaturePlacements(fileName: string): SignaturePlacement[] {
  const normalized = fileName.toUpperCase();

  if (normalized.startsWith('LOAN-APPLICATION-FORM') || normalized.startsWith('GROUP-LOAN-APPLICATION-FORM')) {
    return [{ x: 306, yFromTop: 106, width: 98, height: 28 }];
  }
  if (normalized.startsWith('FACILITY-OFFER-LETTER')) {
    return [{ x: 150, yFromTop: 640, width: 102, height: 28 }];
  }
  if (normalized.startsWith('LOAN-AGREEMENT-FORM')) {
    return [{ x: 170, yFromTop: 620, width: 102, height: 28 }];
  }
  if (normalized.startsWith('LOAN-ACKNOWLEDGEMENT-FORM')) {
    return [{ x: 112, yFromTop: 718, width: 102, height: 28 }];
  }
  if (normalized.startsWith('PLEDGE-OF-SURETY')) {
    return [{ x: 118, yFromTop: 622, width: 108, height: 28 }];
  }
  if (normalized.startsWith('COLLATERAL-HANDOVER-COLLECTION-NOTE')) {
    return [{ x: 110, yFromTop: 326, width: 108, height: 28 }];
  }

  return [];
}

function drawSignatureOnFormLine(
  page: ReturnType<PDFDocument['getPages']>[number],
  signatureImage: Awaited<ReturnType<PDFDocument['embedPng']>>,
  placement: SignaturePlacement
): void {
  const { height } = page.getSize();
  page.drawImage(signatureImage, {
    x: placement.x,
    y: height - placement.yFromTop - placement.height,
    width: placement.width,
    height: placement.height,
    opacity: 0.98,
  });
}

export async function downloadStampedPdf({
  document,
  signature,
  sourceUrl,
  capturedByDisplayName,
}: DownloadStampedPdfParams): Promise<void> {
  if (document.mime_type !== 'application/pdf') {
    throw new Error(PDF_ONLY_ERROR_MESSAGE);
  }

  const response = await fetch(sourceUrl);
  if (!response.ok) {
    throw new Error('Unable to fetch the source PDF');
  }

  const sourceBytes = new Uint8Array(await response.arrayBuffer());
  const pdfDoc = await PDFDocument.load(sourceBytes);
  const pages = pdfDoc.getPages();
  if (!pages.length) {
    throw new Error('Invalid PDF document');
  }

  const page = pages[pages.length - 1];
  const { width, height } = page.getSize();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const signatureImage = await pdfDoc.embedPng(dataUrlToUint8Array(signature.signature_data_url));
  const inlinePlacements = getInlineSignaturePlacements(document.file_name);
  if (inlinePlacements.length) {
    for (const placement of inlinePlacements) {
      drawSignatureOnFormLine(page, signatureImage, placement);
    }
  }

  // Add a dedicated certificate page so verification metadata never overlays form content.
  const certPage = pdfDoc.addPage([width, height]);
  certPage.drawRectangle({
    x: 40,
    y: 40,
    width: width - 80,
    height: height - 80,
    borderColor: rgb(0.75, 0.75, 0.75),
    borderWidth: 1,
    color: rgb(0.995, 0.995, 0.995),
  });

  certPage.drawText('Digital Signature Certificate', {
    x: 56,
    y: height - 88,
    size: 18,
    font: boldFont,
    color: rgb(0.12, 0.12, 0.12),
  });

  certPage.drawText('This document was electronically signed and verified.', {
    x: 56,
    y: height - 112,
    size: 10,
    font,
    color: rgb(0.35, 0.35, 0.35),
  });

  certPage.drawLine({
    start: { x: 56, y: height - 122 },
    end: { x: width - 56, y: height - 122 },
    thickness: 1,
    color: rgb(0.82, 0.82, 0.82),
  });

  let textY = height - 154;
  const lineHeight = 24;
  const lines = [
    `Document Name: ${document.file_name}`,
    `Digitally signed by: ${signature.client_full_name}`,
    signature.client_id_number ? `Client ID: ${signature.client_id_number}` : null,
    `Captured by: ${capturedByDisplayName || 'System User'}`,
    `Signed at: ${formatSignedAt(signature.signed_at)}`,
    `Document Ref: ${document.id}`,
  ].filter((line): line is string => Boolean(line));

  for (const line of lines) {
    certPage.drawText(line, {
      x: 56,
      y: textY,
      size: 11,
      font,
      color: rgb(0.17, 0.17, 0.17),
    });
    textY -= lineHeight;
  }

  const imageMaxWidth = 180;
  const imageMaxHeight = 56;
  const imgScale = Math.min(
    imageMaxWidth / signatureImage.width,
    imageMaxHeight / signatureImage.height,
    1
  );
  const imgWidth = signatureImage.width * imgScale;
  const imgHeight = signatureImage.height * imgScale;

  const signatureLabelX = width - imageMaxWidth - 88;
  const signatureLabelY = height - 210;
  certPage.drawText('Client Signature Specimen', {
    x: signatureLabelX,
    y: signatureLabelY,
    size: 10,
    font,
    color: rgb(0.3, 0.3, 0.3),
  });

  certPage.drawImage(signatureImage, {
    x: signatureLabelX,
    y: signatureLabelY - imgHeight - 10,
    width: imgWidth,
    height: imgHeight,
  });

  const signedBytes = await pdfDoc.save();
  const signedBytesCopy = new Uint8Array(signedBytes.length);
  signedBytesCopy.set(signedBytes);
  const signedBlob = new Blob([signedBytesCopy], { type: 'application/pdf' });
  triggerDownload(signedBlob, toSignedFileName(document.file_name));
}
