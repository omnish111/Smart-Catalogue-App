import bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';
import type { FilterQuery } from 'mongoose';
import type { UserRole } from '../config/constants';
import { UserModel, serializeUser, type IUser } from '../models/user.model';
import { AppError } from '../utils/appError';
import { asyncHandler } from '../utils/asyncHandler';

const BCRYPT_ROUNDS = 12;

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const listUsers = asyncHandler(async (req: Request, res: Response) => {
  const { search, role, isActive, page, limit } = req.query as unknown as {
    search: string;
    role?: UserRole;
    isActive?: boolean;
    page: number;
    limit: number;
  };

  const filter: FilterQuery<IUser> = {};
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: regex }, { email: regex }];
  }
  if (role) {
    filter.role = role;
  }
  if (typeof isActive === 'boolean') {
    filter.isActive = isActive;
  }

  const skip = (page - 1) * limit;
  const [users, total] = await Promise.all([
    UserModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    UserModel.countDocuments(filter),
  ]);

  res.status(200).json({
    items: users.map(serializeUser),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
});

export const getUserById = asyncHandler(async (req: Request, res: Response) => {
  const user = await UserModel.findById(req.params.id);
  if (!user) {
    throw AppError.notFound('User not found.', 'USER_NOT_FOUND');
  }
  res.status(200).json({ user: serializeUser(user) });
});

export const createUser = asyncHandler(async (req: Request, res: Response) => {
  const { name, email, password, role, isActive } = req.body as {
    name: string;
    email: string;
    password: string;
    role: UserRole;
    isActive: boolean;
  };

  const existing = await UserModel.findOne({ email }).lean();
  if (existing) {
    throw AppError.conflict('An account with this email address already exists.', 'EMAIL_IN_USE', {
      email: 'This email is already registered.',
    });
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const user = await UserModel.create({
    name,
    email,
    passwordHash,
    role,
    isActive,
  });

  res.status(201).json({ user: serializeUser(user) });
});

export const updateUser = asyncHandler(async (req: Request, res: Response) => {
  const actor = req.user;
  if (!actor) throw AppError.unauthorized();

  const target = await UserModel.findById(req.params.id);
  if (!target) {
    throw AppError.notFound('User not found.', 'USER_NOT_FOUND');
  }

  const { name, email, password, role, isActive } = req.body as {
    name?: string;
    email?: string;
    password?: string;
    role?: UserRole;
    isActive?: boolean;
  };

  const isSelf = target._id.equals(actor._id);

  if (isSelf && role !== undefined && role !== 'admin') {
    throw new AppError({
      statusCode: 403,
      code: 'SELF_DEMOTE_BLOCKED',
      severity: 'warning',
      message: 'You cannot demote your own administrator account.',
    });
  }
  if (isSelf && isActive === false) {
    throw new AppError({
      statusCode: 403,
      code: 'SELF_DEACTIVATE_BLOCKED',
      severity: 'warning',
      message: 'You cannot deactivate your own account.',
    });
  }

  const prevRole = target.role;
  const prevIsActive = target.isActive;
  const wouldLoseAdminAccess =
    prevRole === 'admin' &&
    prevIsActive &&
    ((role !== undefined && role !== 'admin') || isActive === false);

  if (wouldLoseAdminAccess) {
    const otherActiveAdmins = await UserModel.countDocuments({
      _id: { $ne: target._id },
      role: 'admin',
      isActive: true,
    });
    if (otherActiveAdmins === 0) {
      throw new AppError({
        statusCode: 409,
        code: 'LAST_ADMIN_PROTECTED',
        severity: 'warning',
        message: 'Cannot remove or deactivate the last active administrator account.',
      });
    }
  }

  if (email !== undefined && email !== target.email) {
    const existing = await UserModel.findOne({ email, _id: { $ne: target._id } }).lean();
    if (existing) {
      throw AppError.conflict('An account with this email address already exists.', 'EMAIL_IN_USE', {
        email: 'This email is already registered.',
      });
    }
    target.email = email;
  }

  if (name !== undefined) target.name = name;
  if (role !== undefined) target.role = role;
  if (isActive !== undefined) target.isActive = isActive;
  if (password !== undefined) {
    target.passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  }

  await target.save();

  // Post-write re-check to mitigate concurrent demotion/deactivation races on standalone MongoDB
  if (wouldLoseAdminAccess) {
    const remainingActiveAdmins = await UserModel.countDocuments({
      role: 'admin',
      isActive: true,
    });
    if (remainingActiveAdmins === 0) {
      await UserModel.updateOne(
        { _id: target._id },
        { $set: { role: prevRole, isActive: prevIsActive } },
      );
      throw new AppError({
        statusCode: 409,
        code: 'LAST_ADMIN_PROTECTED',
        severity: 'warning',
        message: 'Cannot remove or deactivate the last active administrator account.',
      });
    }
  }

  res.status(200).json({ user: serializeUser(target) });
});

export const deleteUser = asyncHandler(async (req: Request, res: Response) => {
  const actor = req.user;
  if (!actor) throw AppError.unauthorized();

  const target = await UserModel.findById(req.params.id).select('+passwordHash');
  if (!target) {
    throw AppError.notFound('User not found.', 'USER_NOT_FOUND');
  }

  if (target._id.equals(actor._id)) {
    throw new AppError({
      statusCode: 403,
      code: 'SELF_DELETE_BLOCKED',
      severity: 'warning',
      message: 'You cannot delete your own account.',
    });
  }

  const wasActiveAdmin = target.role === 'admin' && target.isActive;
  if (wasActiveAdmin) {
    const otherActiveAdmins = await UserModel.countDocuments({
      _id: { $ne: target._id },
      role: 'admin',
      isActive: true,
    });
    if (otherActiveAdmins === 0) {
      throw new AppError({
        statusCode: 409,
        code: 'LAST_ADMIN_PROTECTED',
        severity: 'warning',
        message: 'Cannot delete the last active administrator account.',
      });
    }
  }

  const snapshot = wasActiveAdmin ? target.toObject() : null;
  await target.deleteOne();

  // Post-delete re-check to mitigate concurrent last-admin deletion races on standalone MongoDB
  if (wasActiveAdmin && snapshot) {
    const remainingActiveAdmins = await UserModel.countDocuments({
      role: 'admin',
      isActive: true,
    });
    if (remainingActiveAdmins === 0) {
      await UserModel.collection.insertOne(snapshot).catch(() => undefined);
      throw new AppError({
        statusCode: 409,
        code: 'LAST_ADMIN_PROTECTED',
        severity: 'warning',
        message: 'Cannot delete the last active administrator account.',
      });
    }
  }

  res.status(200).json({ message: 'User deleted.' });
});
