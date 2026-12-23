import type { CookieOptions } from 'express';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { AUTH_COOKIE_NAME, type UserRole } from '../config/constants';
import { env } from '../config/env';

export interface AuthTokenPayload {
  sub: string;
  role: UserRole;
  tv?: number;
  iat?: number;
  exp?: number;
}

export function signAuthToken(userId: string, role: UserRole, tokenVersion = 0): string {
  const options: SignOptions = {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
  };
  return jwt.sign({ sub: userId, role, tv: tokenVersion }, env.JWT_SECRET, options);
}

export function verifyAuthToken(token: string): AuthTokenPayload {
  const decoded = jwt.verify(token, env.JWT_SECRET);
  if (
    typeof decoded !== 'object' ||
    decoded === null ||
    typeof decoded.sub !== 'string' ||
    (decoded.role !== 'admin' && decoded.role !== 'user')
  ) {
    throw new Error('Malformed token payload');
  }
  return decoded as AuthTokenPayload;
}

function parseDurationMs(expiresIn: string): number {
  const match = /^(\d+)([smhd])$/.exec(expiresIn.trim());
  if (!match) {
    return 7 * 24 * 60 * 60 * 1000;
  }
  const value = Number(match[1]);
  const unit = match[2];
  const multipliers: Record<string, number> = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };
  return value * multipliers[unit];
}

export function getAuthCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.isProduction,
    path: '/',
    maxAge: parseDurationMs(env.JWT_EXPIRES_IN),
  };
}

export function getClearAuthCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.isProduction,
    path: '/',
  };
}

export { AUTH_COOKIE_NAME };
