import multer from 'multer';
import type { NextFunction, Request, Response } from 'express';
import { MAX_IMAGE_BYTES } from '../config/constants';
import { AppError } from '../utils/appError';
import { isAllowedImageMimeType } from '../utils/fileValidation';

const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (!isAllowedImageMimeType(file.mimetype)) {
      cb(
        AppError.badRequest(
          'Unsupported image file type. Please upload a JPEG, PNG, or WebP image.',
          { image: 'Only JPEG, PNG, and WebP files are allowed.' },
          'INVALID_FILE_TYPE',
        ),
      );
      return;
    }
    cb(null, true);
  },
});

export const uploadSingleImage = imageUpload.single('image');

/**
 * Accepts either multipart/form-data (with optional `image` file) or JSON requests.
 */
export function maybeUploadSingleImage(req: Request, res: Response, next: NextFunction): void {
  if (req.is('multipart/form-data')) {
    uploadSingleImage(req, res, next);
    return;
  }
  next();
}
