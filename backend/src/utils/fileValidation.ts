import { ALLOWED_IMAGE_MIME_TYPES, type AllowedImageMimeType } from '../config/constants';
import { AppError } from './appError';

export function isAllowedImageMimeType(mime: string): mime is AllowedImageMimeType {
  return (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(mime);
}

export function detectImageMimeFromBuffer(buffer: Buffer): AllowedImageMimeType | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}

export function getExtensionForMime(mimeType: string): string {
  switch (mimeType.toLowerCase()) {
    case 'image/jpeg':
    case 'image/jpg':
      return '.jpg';
    case 'image/png':
      return '.png';
    case 'image/webp':
      return '.webp';
    default:
      return '.png';
  }
}

export function assertValidImageBuffer(buffer: Buffer, declaredMime?: string): AllowedImageMimeType {
  const detected = detectImageMimeFromBuffer(buffer);
  if (!detected) {
    throw AppError.badRequest(
      'Invalid image file. Only JPEG, PNG, and WebP images are supported.',
      undefined,
      'INVALID_FILE_TYPE',
    );
  }
  if (declaredMime && !isAllowedImageMimeType(declaredMime)) {
    throw AppError.badRequest(
      'Unsupported image MIME type. Only JPEG, PNG, and WebP are allowed.',
      undefined,
      'INVALID_FILE_TYPE',
    );
  }
  return detected;
}
