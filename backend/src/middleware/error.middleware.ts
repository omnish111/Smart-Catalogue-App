import type { ErrorRequestHandler } from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import { ZodError } from 'zod';
import { env } from '../config/env';
import { AppError, type ErrorPayload } from '../utils/appError';

interface MongoDuplicateError {
  code?: number;
  keyPattern?: Record<string, unknown>;
  keyValue?: Record<string, unknown>;
}

function sendError(res: Parameters<ErrorRequestHandler>[2], status: number, payload: ErrorPayload): void {
  if (res.headersSent) return;
  res.status(status).json(payload);
}

export const errorMiddleware: ErrorRequestHandler = (err, _req, res, _next) => {
  // Operational AppError
  if (err instanceof AppError) {
    sendError(res, err.statusCode, {
      error: {
        code: err.code,
        message: err.message,
        severity: err.severity,
        ...(err.fieldErrors ? { fieldErrors: err.fieldErrors } : {}),
      },
    });
    return;
  }

  // Zod validation error
  if (err instanceof ZodError) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of err.issues) {
      const key = issue.path.length > 0 ? issue.path.join('.') : '_root';
      if (!fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }
    sendError(res, 400, {
      error: {
        code: 'VALIDATION_ERROR',
        message: err.issues[0]?.message ?? 'Invalid request input.',
        severity: 'error',
        fieldErrors,
      },
    });
    return;
  }

  // Multer upload errors
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      sendError(res, 413, {
        error: {
          code: 'FILE_TOO_LARGE',
          message: 'Uploaded image exceeds the 10 MB size limit.',
          severity: 'error',
        },
      });
      return;
    }
    sendError(res, 400, {
      error: {
        code: 'UPLOAD_ERROR',
        message: 'Invalid file upload request.',
        severity: 'error',
      },
    });
    return;
  }

  // Body-parser payload too large (e.g., JSON body > 1 MB)
  if (
    typeof err === 'object' &&
    err !== null &&
    (('type' in err && (err as { type?: unknown }).type === 'entity.too.large') ||
      ('status' in err && (err as { status?: unknown }).status === 413) ||
      ('statusCode' in err && (err as { statusCode?: unknown }).statusCode === 413))
  ) {
    sendError(res, 413, {
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request payload exceeds the maximum allowed size.',
        severity: 'error',
      },
    });
    return;
  }

  // Malformed JSON body
  if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
    sendError(res, 400, {
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON in request body.',
        severity: 'error',
      },
    });
    return;
  }

  // Mongoose invalid ObjectId / CastError
  if (err instanceof mongoose.Error.CastError) {
    sendError(res, 400, {
      error: {
        code: 'INVALID_ID',
        message: `Invalid value for ${err.path}.`,
        severity: 'error',
      },
    });
    return;
  }

  // Mongoose validation error
  if (err instanceof mongoose.Error.ValidationError) {
    const fieldErrors: Record<string, string> = {};
    for (const [key, val] of Object.entries(err.errors)) {
      fieldErrors[key] = val.message;
    }
    sendError(res, 400, {
      error: {
        code: 'VALIDATION_ERROR',
        message: Object.values(fieldErrors)[0] ?? 'Validation failed.',
        severity: 'error',
        fieldErrors,
      },
    });
    return;
  }

  // MongoDB duplicate key error (11000)
  const mongoErr = err as MongoDuplicateError | undefined;
  if (mongoErr?.code === 11000) {
    const key = mongoErr.keyPattern ? Object.keys(mongoErr.keyPattern)[0] : undefined;
    const message =
      key === 'email'
        ? 'An account with this email address already exists.'
        : key === 'sku'
          ? 'A product with this SKU already exists.'
          : 'A record with this unique value already exists.';
    sendError(res, 409, {
      error: {
        code: 'DUPLICATE_KEY',
        message,
        severity: 'error',
        ...(key ? { fieldErrors: { [key]: message } } : {}),
      },
    });
    return;
  }

  // JWT errors
  if (err instanceof Error && (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError')) {
    sendError(res, 401, {
      error: {
        code: 'INVALID_TOKEN',
        message: 'Your session has expired or is invalid. Please sign in again.',
        severity: 'error',
      },
    });
    return;
  }

  // Unknown error: log server-side safely (never leak stack/secrets to client)
  if (!env.isTest) {
    console.error('[UnhandledError]', err instanceof Error ? err.message : 'Unknown error');
  }

  sendError(res, 500, {
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred. Please try again later.',
      severity: 'error',
    },
  });
};
