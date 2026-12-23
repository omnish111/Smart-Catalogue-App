import type { NextFunction, Request, Response } from 'express';
import { AUTH_COOKIE_NAME } from '../config/constants';
import { UserModel, type IUser } from '../models/user.model';
import { AppError } from '../utils/appError';
import { asyncHandler } from '../utils/asyncHandler';
import { verifyAuthToken } from '../utils/jwt';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: IUser;
    }
  }
}

export const requireAuth = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  const token = req.cookies?.[AUTH_COOKIE_NAME] as string | undefined;
  if (!token) {
    throw AppError.unauthorized('Please sign in to continue.', 'AUTH_REQUIRED');
  }

  let payload;
  try {
    payload = verifyAuthToken(token);
  } catch {
    throw AppError.unauthorized('Your session has expired or is invalid. Please sign in again.', 'INVALID_TOKEN');
  }

  const user = await UserModel.findById(payload.sub);
  if (!user) {
    throw AppError.unauthorized('Account not found. Please sign in again.', 'USER_NOT_FOUND');
  }
  if (!user.isActive) {
    throw AppError.forbidden('Your account has been deactivated. Contact an administrator.', 'ACCOUNT_INACTIVE');
  }
  if ((payload.tv ?? 0) !== (user.tokenVersion ?? 0)) {
    throw AppError.unauthorized('Your session has been invalidated. Please sign in again.', 'INVALID_TOKEN');
  }

  req.user = user;
  next();
});

export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user) {
    next(AppError.unauthorized('Please sign in to continue.', 'AUTH_REQUIRED'));
    return;
  }
  if (req.user.role !== 'admin') {
    next(AppError.forbidden('Administrator access is required for this action.', 'ADMIN_REQUIRED'));
    return;
  }
  next();
}
