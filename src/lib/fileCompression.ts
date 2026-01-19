// @ts-ignore - browser-image-compression may not have type definitions
import imageCompression from 'browser-image-compression';

/**
 * Compression options for different file types
 */
interface CompressionOptions {
  maxSizeMB?: number;
  maxWidthOrHeight?: number;
  useWebWorker?: boolean;
  fileType?: string;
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
    maxSizeMB = 1, // Default: compress to max 1MB
    maxWidthOrHeight = 1920, // Default: max dimension 1920px
    useWebWorker = true,
  } = options;

  try {
    const compressedFile = await imageCompression(file, {
      maxSizeMB,
      maxWidthOrHeight,
      useWebWorker,
      fileType: file.type,
    });

    return compressedFile;
  } catch (error) {
    console.error('Error compressing image:', error);
    // Return original file if compression fails
    return file;
  }
}

/**
 * Compress a file based on its type
 * - Images: Compressed using browser-image-compression
 * - PDFs: Currently not compressed (PDF compression requires server-side processing)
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

  // PDF compression would require server-side processing or a library like pdf-lib
  // For now, PDFs are returned as-is
  // TODO: Consider adding PDF compression using pdf-lib or server-side processing
  if (isPdfFile(file)) {
    // PDF compression is complex and typically requires server-side processing
    // or advanced client-side libraries. For now, return as-is.
    console.log('PDF compression not implemented yet. File uploaded as-is.');
    return file;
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
