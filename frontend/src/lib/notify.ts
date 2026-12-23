"use client";

import { toast } from "sonner";
import type { ErrorSeverity } from "./types";

export interface NotifyOptions {
  description?: string;
  id?: string | number;
  duration?: number;
}

export interface StructuredApiErrorLike {
  status?: number;
  code?: string;
  message: string;
  severity?: ErrorSeverity;
  fieldErrors?: Record<string, string | string[]>;
}

/**
 * Centralized notification helper mapping exact semantic colors via Sonner:
 * - Green: success
 * - Amber: warning (missing API key / 503, rate limit 429, unsaved changes)
 * - Red: error (failed requests, validation, auth, network/server failures)
 */
export const notify = {
  success(title: string, options?: NotifyOptions) {
    return toast.success(title, {
      description: options?.description,
      id: options?.id,
      duration: options?.duration ?? 3800,
    });
  },

  warning(title: string, options?: NotifyOptions) {
    return toast.warning(title, {
      description: options?.description,
      id: options?.id,
      duration: options?.duration ?? 5500,
    });
  },

  error(title: string, options?: NotifyOptions) {
    return toast.error(title, {
      description: options?.description,
      id: options?.id,
      duration: options?.duration ?? 5500,
    });
  },

  fromApiError(error: unknown, fallbackMessage = "Something went wrong. Please try again.") {
    if (!error || typeof error !== "object") {
      return toast.error(fallbackMessage, { id: `api-err:${fallbackMessage}` });
    }

    const err = error as Partial<StructuredApiErrorLike>;
    const message =
      typeof err.message === "string" && err.message.trim().length > 0
        ? err.message
        : fallbackMessage;

    const codeKey =
      typeof err.code === "string" && err.code.trim().length > 0 ? err.code : "ERROR";
    const toastId = `api-err:${codeKey}:${message}`;

    const severity: ErrorSeverity =
      err.severity ??
      (err.status === 503 || err.status === 429 ? "warning" : "error");

    const firstFieldError = err.fieldErrors
      ? Object.values(err.fieldErrors)
          .flatMap((v) => (Array.isArray(v) ? v : [v]))
          .find((v) => typeof v === "string" && v.trim().length > 0)
      : undefined;

    if (severity === "warning") {
      const title =
        err.status === 503
          ? "Integration not configured"
          : err.status === 429
            ? "Rate limit reached"
            : "Attention required";
      return toast.warning(title, {
        id: toastId,
        description: message,
        duration: 6000,
      });
    }

    return toast.error(message, {
      id: toastId,
      description:
        firstFieldError && firstFieldError !== message ? firstFieldError : undefined,
      duration: 5500,
    });
  },
};
