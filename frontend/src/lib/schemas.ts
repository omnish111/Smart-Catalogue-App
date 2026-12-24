import { z } from "zod";
import { MAX_DESCRIPTION_LENGTH } from "./constants";
import { parsePriceToCents } from "./utils";

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});
export type LoginFormValues = z.infer<typeof loginSchema>;

export const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters.")
    .max(80, "Name must be 80 characters or fewer."),
  email: z.string().trim().email("Enter a valid email address."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password is too long."),
});
export type RegisterFormValues = z.infer<typeof registerSchema>;

export const profileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters.")
    .max(80, "Name must be 80 characters or fewer."),
  email: z.string().trim().email("Enter a valid email address."),
});
export type ProfileFormValues = z.infer<typeof profileSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password."),
    newPassword: z
      .string()
      .min(8, "New password must be at least 8 characters.")
      .max(128, "Password is too long."),
    confirmPassword: z.string().min(1, "Confirm your new password."),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "New passwords do not match.",
    path: ["confirmPassword"],
  });
export type ChangePasswordFormValues = z.infer<typeof changePasswordSchema>;

export const userCreateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters.")
    .max(80, "Name must be 80 characters or fewer."),
  email: z.string().trim().email("Enter a valid email address."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password is too long."),
  role: z.enum(["admin", "user"]),
  isActive: z.boolean(),
});
export type UserCreateFormValues = z.infer<typeof userCreateSchema>;

export const userEditSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters.")
    .max(80, "Name must be 80 characters or fewer."),
  email: z.string().trim().email("Enter a valid email address."),
  password: z
    .string()
    .max(128, "Password is too long.")
    .refine((v) => v === "" || v.length >= 8, {
      message: "Leave blank to keep current password, or enter at least 8 characters.",
    }),
  role: z.enum(["admin", "user"]),
  isActive: z.boolean(),
});
export type UserEditFormValues = z.infer<typeof userEditSchema>;

export const productFormSchema = z.object({
  name: z
    .string()
    .trim()
    .refine((val) => val.length > 0, {
      message: "Product name is required.",
    })
    .refine((val) => val.length >= 2, {
      message: "Product name must be at least 2 characters.",
    })
    .refine((val) => val.length <= 120, {
      message: "Product name must be 120 characters or fewer.",
    }),
  sku: z
    .string()
    .trim()
    .max(64, "SKU must be 64 characters or fewer."),
  gender: z
    .string()
    .trim()
    .refine((val): boolean => val === "Male" || val === "Female", {
      message: "Gender is required.",
    }),
  material: z
    .string()
    .trim()
    .min(1, "Material is required.")
    .max(100, "Material must be 100 characters or fewer."),
  category: z
    .string()
    .trim()
    .min(1, "Category is required.")
    .max(100, "Category must be 100 characters or fewer."),
  price: z
    .string()
    .trim()
    .min(1, "Price is required.")
    .refine((val) => parsePriceToCents(val) !== null, {
      message:
        "Enter a valid non-negative INR price with up to 2 decimals (e.g. 1499.00).",
    }),
  stock: z
    .string()
    .trim()
    .min(1, "Stock is required.")
    .refine((val) => /^\d+$/.test(val), {
      message: "Stock must be a whole number (0 or greater).",
    }),
  status: z.enum(["active", "non_active", "archived"]),
  tagsInput: z.string().max(400, "Tags list is too long."),
  description: z
    .string()
    .trim()
    .min(1, "Description is required.")
    .max(
      MAX_DESCRIPTION_LENGTH,
      "Description must be 1,000 characters or fewer."
    ),
});
export type ProductFormValues = z.infer<typeof productFormSchema>;
