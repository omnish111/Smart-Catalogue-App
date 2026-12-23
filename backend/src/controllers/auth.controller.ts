import bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';
import { UserModel, serializeUser } from '../models/user.model';
import { AppError } from '../utils/appError';
import { asyncHandler } from '../utils/asyncHandler';
import {
  AUTH_COOKIE_NAME,
  getAuthCookieOptions,
  getClearAuthCookieOptions,
  signAuthToken,
} from '../utils/jwt';

const BCRYPT_ROUNDS = 12;

export const register = asyncHandler(async (req: Request, res: Response) => {
  const { name, email, password } = req.body as {
    name: string;
    email: string;
    password: string;
  };

  const existing = await UserModel.findOne({ email }).lean();
  if (existing) {
    throw AppError.conflict('An account with this email address already exists.', 'EMAIL_IN_USE', {
      email: 'This email is already registered.',
    });
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  // Always enforce role="user" and isActive=true on self-registration.
  const user = await UserModel.create({
    name,
    email,
    passwordHash,
    role: 'user',
    isActive: true,
  });

  const token = signAuthToken(user._id.toString(), user.role, user.tokenVersion ?? 0);
  res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());

  res.status(201).json({ user: serializeUser(user) });
});

export const login = asyncHandler(async (req: Request, res: Response) => {
  const { email, password } = req.body as { email: string; password: string };

  const user = await UserModel.findOne({ email }).select('+passwordHash');
  if (!user) {
    throw AppError.notFound('No account found with this email address.', 'USER_NOT_FOUND');
  }

  const passwordMatch = await bcrypt.compare(password, user.passwordHash);
  if (!passwordMatch) {
    throw AppError.unauthorized('Incorrect password. Please try again.', 'INVALID_PASSWORD');
  }

  if (!user.isActive) {
    throw AppError.forbidden(
      'Your account has been deactivated. Contact an administrator.',
      'ACCOUNT_INACTIVE',
    );
  }

  const token = signAuthToken(user._id.toString(), user.role, user.tokenVersion ?? 0);
  res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());

  res.status(200).json({ user: serializeUser(user) });
});

export const logout = asyncHandler(async (_req: Request, res: Response) => {
  res.clearCookie(AUTH_COOKIE_NAME, getClearAuthCookieOptions());
  res.status(200).json({ message: 'Signed out successfully.' });
});

export const getMe = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) {
    throw AppError.unauthorized();
  }
  res.status(200).json({ user: serializeUser(req.user) });
});

export const updateMe = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) {
    throw AppError.unauthorized();
  }
  const { name, email } = req.body as { name?: string; email?: string };

  if (email && email !== req.user.email) {
    const existing = await UserModel.findOne({ email, _id: { $ne: req.user._id } }).lean();
    if (existing) {
      throw AppError.conflict('An account with this email address already exists.', 'EMAIL_IN_USE', {
        email: 'This email is already in use.',
      });
    }
    req.user.email = email;
  }

  if (name !== undefined) {
    req.user.name = name;
  }

  await req.user.save();
  res.status(200).json({ user: serializeUser(req.user) });
});

export const changePassword = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) {
    throw AppError.unauthorized();
  }
  const { currentPassword, newPassword } = req.body as {
    currentPassword: string;
    newPassword: string;
  };

  const user = await UserModel.findById(req.user._id).select('+passwordHash');
  if (!user) {
    throw AppError.notFound('Account not found.');
  }

  const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!isMatch) {
    throw AppError.badRequest('Current password is incorrect.', {
      currentPassword: 'Incorrect current password.',
    }, 'INVALID_CURRENT_PASSWORD');
  }

  user.passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  user.tokenVersion = (user.tokenVersion ?? 0) + 1;
  await user.save();

  // Re-issue cookie for the current caller so this browser stays signed in while older sessions are invalidated.
  const freshToken = signAuthToken(user._id.toString(), user.role, user.tokenVersion);
  res.cookie(AUTH_COOKIE_NAME, freshToken, getAuthCookieOptions());

  res.status(200).json({ message: 'Password updated successfully.' });
});
