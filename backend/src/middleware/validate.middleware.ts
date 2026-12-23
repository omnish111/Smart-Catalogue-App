import type { NextFunction, Request, Response } from 'express';
import { type ZodTypeAny, ZodError } from 'zod';
import { AppError } from '../utils/appError';

function formatZodFieldErrors(err: ZodError): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of err.issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : '_root';
    if (!fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  return fieldErrors;
}

export function validateBody<T extends ZodTypeAny>(schema: T) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) {
      const fieldErrors = formatZodFieldErrors(result.error);
      const firstMessage = result.error.issues[0]?.message ?? 'Invalid request body.';
      next(AppError.badRequest(firstMessage, fieldErrors, 'VALIDATION_ERROR'));
      return;
    }
    req.body = result.data;
    next();
  };
}

export function validateQuery<T extends ZodTypeAny>(schema: T) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.query ?? {});
    if (!result.success) {
      const fieldErrors = formatZodFieldErrors(result.error);
      const firstMessage = result.error.issues[0]?.message ?? 'Invalid query parameters.';
      next(AppError.badRequest(firstMessage, fieldErrors, 'VALIDATION_ERROR'));
      return;
    }
    // Express 4 allows assigning req.query; use defineProperty fallback for Express 5 safety.
    Object.defineProperty(req, 'query', {
      value: result.data,
      writable: true,
      configurable: true,
      enumerable: true,
    });
    next();
  };
}

export function validateParams<T extends ZodTypeAny>(schema: T) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.params ?? {});
    if (!result.success) {
      const fieldErrors = formatZodFieldErrors(result.error);
      const firstMessage = result.error.issues[0]?.message ?? 'Invalid route parameters.';
      next(AppError.badRequest(firstMessage, fieldErrors, 'VALIDATION_ERROR'));
      return;
    }
    req.params = result.data;
    next();
  };
}
