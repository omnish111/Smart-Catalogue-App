export type ErrorSeverity = 'warning' | 'error';

export interface ErrorPayload {
  error: {
    code: string;
    message: string;
    severity: ErrorSeverity;
    fieldErrors?: Record<string, string>;
  };
}

export interface AppErrorOptions {
  statusCode: number;
  code: string;
  message: string;
  severity?: ErrorSeverity;
  fieldErrors?: Record<string, string>;
  cause?: unknown;
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly severity: ErrorSeverity;
  public readonly fieldErrors?: Record<string, string>;
  public readonly isOperational = true;

  constructor(options: AppErrorOptions) {
    super(options.message);
    this.name = 'AppError';
    this.statusCode = options.statusCode;
    this.code = options.code;
    this.severity =
      options.severity ??
      (options.statusCode === 503 || options.statusCode === 429 ? 'warning' : 'error');
    this.fieldErrors = options.fieldErrors;
    if (options.cause !== undefined) {
      (this as Error & { cause?: unknown }).cause = options.cause;
    }
    Error.captureStackTrace?.(this, this.constructor);
  }

  static badRequest(message: string, fieldErrors?: Record<string, string>, code = 'BAD_REQUEST') {
    return new AppError({ statusCode: 400, code, message, severity: 'error', fieldErrors });
  }

  static unauthorized(message = 'Authentication required.', code = 'UNAUTHORIZED') {
    return new AppError({ statusCode: 401, code, message, severity: 'error' });
  }

  static forbidden(message = 'You do not have permission to perform this action.', code = 'FORBIDDEN') {
    return new AppError({ statusCode: 403, code, message, severity: 'error' });
  }

  static notFound(message = 'The requested resource was not found.', code = 'NOT_FOUND') {
    return new AppError({ statusCode: 404, code, message, severity: 'error' });
  }

  static conflict(message: string, code = 'CONFLICT', fieldErrors?: Record<string, string>) {
    return new AppError({ statusCode: 409, code, message, severity: 'error', fieldErrors });
  }

  static payloadTooLarge(message = 'Uploaded file exceeds the 10 MB size limit.', code = 'FILE_TOO_LARGE') {
    return new AppError({ statusCode: 413, code, message, severity: 'error' });
  }

  static tooManyRequests(message = 'Too many requests. Please wait a moment and try again.', code = 'RATE_LIMITED') {
    return new AppError({ statusCode: 429, code, message, severity: 'warning' });
  }

  static badGateway(message: string, code = 'UPSTREAM_ERROR', cause?: unknown) {
    return new AppError({ statusCode: 502, code, message, severity: 'error', cause });
  }

  static serviceUnavailable(message: string, code = 'INTEGRATION_NOT_CONFIGURED') {
    return new AppError({ statusCode: 503, code, message, severity: 'warning' });
  }

  static gatewayTimeout(message: string, code = 'UPSTREAM_TIMEOUT', cause?: unknown) {
    return new AppError({ statusCode: 504, code, message, severity: 'error', cause });
  }
}
