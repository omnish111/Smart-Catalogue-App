import { z } from 'zod';

const emailField = z.string().trim().toLowerCase().email('Enter a valid email address.').max(160);
const passwordField = z
  .string()
  .min(8, 'Password must be at least 8 characters long.')
  .max(128, 'Password must not exceed 128 characters.');

export const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(100),
    email: emailField,
    password: passwordField,
  })
  .strip();

export const loginSchema = z
  .object({
    email: emailField,
    password: z.string().min(1, 'Password is required.').max(128),
  })
  .strip();

export const updateMeSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(100).optional(),
    email: emailField.optional(),
  })
  .strip()
  .refine((data) => data.name !== undefined || data.email !== undefined, {
    message: 'Provide at least one field to update.',
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required.').max(128),
    newPassword: passwordField,
  })
  .strip()
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: 'New password must be different from the current password.',
    path: ['newPassword'],
  });
