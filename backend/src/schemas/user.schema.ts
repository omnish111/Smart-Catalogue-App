import { z } from 'zod';
import { USER_ROLES } from '../config/constants';

export const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, 'Invalid identifier format.');

export const userIdParamSchema = z.object({
  id: objectIdSchema,
});

export const listUsersQuerySchema = z.object({
  search: z.string().trim().max(100).optional().default(''),
  role: z
    .union([z.enum(USER_ROLES), z.literal('')])
    .optional()
    .transform((v) => (v ? v : undefined)),
  isActive: z
    .enum(['true', 'false', ''])
    .optional()
    .transform((v) => (v === 'true' ? true : v === 'false' ? false : undefined)),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

export const createUserSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(100),
    email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(160),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters long.')
      .max(128),
    role: z.enum(USER_ROLES).default('user'),
    isActive: z.boolean().default(true),
  })
  .strip();

export const updateUserSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(100).optional(),
    email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(160).optional(),
    password: z.string().min(8, 'Password must be at least 8 characters long.').max(128).optional(),
    role: z.enum(USER_ROLES).optional(),
    isActive: z.boolean().optional(),
  })
  .strip()
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'Provide at least one field to update.',
  });
