// @ts-ignore - browser-image-compression may not have type definitions
import imageCompression from 'browser-image-compression';
import { PDFDocument } from 'pdf-lib';

/**
 * Compression options for different file types
 */
interface CompressionOptions {
  maxSizeMB?: number;
  maxWidthOrHeight?: number;
  useWebWorker?: boolean;
  fileType?: string;
  initialQuality?: number;
  maxIteration?: number;
  alwaysKeepResolution?: boolean;
}

/**
 * Check if a file is an image that can be compressed
 */
export function isImageFile(file: File): boolean {
  const imageTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];
  return imageTypes.includes(file.type.toLowerCase());
}

/**
 * Check if a file is a PDF
 */
export function isPdfFile(file: File): boolean {
  return file.type.toLowerCase() === 'application/pdf';
}

/**
 * Compress an image file
 * Uses browser-image-compression to reduce file size while maintaining quality
 */
export async function compressImage(
  file: File,
  options: CompressionOptions = {}
): Promise<File> {
  const {
    maxSizeMB = 0.75, // Higher compression target for better storage savings
    maxWidthOrHeight = 1600, // Resize large images to practical document-review dimensions
    useWebWorker = true,
    initialQuality = 0.82, // Maintain readability while compressing aggressively
    maxIteration = 12,
    alwaysKeepResolution = false,
  } = options;

  try {
    const compressedFile = await imageCompression(file, {
      maxSizeMB,
      maxWidthOrHeight,
      useWebWorker,
      fileType: file.type,
      initialQuality,
      maxIteration,
      alwaysKeepResolution,
    });

    // Keep original when compression did not improve size materially.
    if (compressedFile.size >= file.size * 0.98) {
      return file;
    }

    return compressedFile;
  } catch (error) {
    console.error('Error compressing image:', error);
    // Return original file if compression fails
    return file;
  }
}

/**
 * Compress a PDF file
 * Uses pdf-lib to rewrite PDF objects with object streams and normalized metadata.
 * This is best-effort and may not reduce size for already-optimized PDFs.
 */
export async function compressPdf(
  file: File,
  options: CompressionOptions = {}
): Promise<File> {
  const { maxSizeMB = 8 } = options;

  try {
    const bytes = await file.arrayBuffer();
    const pdfDoc = await PDFDocument.load(bytes, {
      ignoreEncryption: true,
      updateMetadata: false,
    });

    const optimizedBytes = await pdfDoc.save({
      useObjectStreams: true,
      addDefaultPage: false,
      updateFieldAppearances: false,
    });

    const optimizedPayload = Uint8Array.from(optimizedBytes);

    const optimizedFile = new File([optimizedPayload], file.name, {
      type: 'application/pdf',
      lastModified: Date.now(),
    });

    const targetBytes = maxSizeMB * 1024 * 1024;
    const meaningfulImprovement = optimizedFile.size <= file.size * 0.98;
    const aboveTarget = file.size > targetBytes;

    if (!meaningfulImprovement && !aboveTarget) {
      return file;
    }

    // Keep original if rewrite unexpectedly increased size.
    if (optimizedFile.size >= file.size) {
      return file;
    }

    return optimizedFile;
  } catch (error) {
    console.error('Error compressing PDF:', error);
    return file;
  }
}

/**
 * Compress a file based on its type
 * - Images: Compressed using browser-image-compression
 * - PDFs: Compressed using pdf-lib rewrite (best-effort)
 * - Other files: Returned as-is
 */
export async function compressFile(
  file: File,
  options: CompressionOptions = {}
): Promise<File> {
  // Compress images
  if (isImageFile(file)) {
    return await compressImage(file, options);
  }

  if (isPdfFile(file)) {
    return await compressPdf(file, options);
  }

  // Other file types (Word, Excel, etc.) are returned as-is
  return file;
}

/**
 * Get compression statistics
 * Returns the original size, compressed size, and compression ratio
 */
export function getCompressionStats(originalFile: File, compressedFile: File): {
  originalSize: number;
  compressedSize: number;
  compressionRatio: number;
  savedBytes: number;
  savedPercentage: number;
} {
  const originalSize = originalFile.size;
  const compressedSize = compressedFile.size;
  const savedBytes = originalSize - compressedSize;
  const compressionRatio = compressedSize / originalSize;
  const savedPercentage = (savedBytes / originalSize) * 100;

  return {
    originalSize,
    compressedSize,
    compressionRatio,
    savedBytes,
    savedPercentage,
  };
}
