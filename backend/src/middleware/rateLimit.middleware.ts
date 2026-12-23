import rateLimit from 'express-rate-limit';
import { env } from '../config/env';

function rateLimitPayload(message: string) {
  return {
    error: {
      code: 'RATE_LIMITED',
      message,
      severity: 'warning' as const,
    },
  };
}

export const generalApiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 400,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.isTest,
  message: rateLimitPayload('Too many requests. Please slow down and try again shortly.'),
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.isTest,
  message: rateLimitPayload('Too many authentication attempts. Please try again in a few minutes.'),
});

export const integrationLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.isTest,
  message: rateLimitPayload('AI & translation rate limit reached. Please wait a minute and retry.'),
});
