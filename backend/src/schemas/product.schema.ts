import { z } from 'zod';
import {
  ALLOWED_LANGUAGE_CODES,
  ORIGINAL_IMAGE_STORAGE_PROVIDERS,
  PRODUCT_SORTS,
  PRODUCT_STATUSES,
  STORAGE_PROVIDERS,
} from '../config/constants';
import { objectIdSchema } from './user.schema';

const SAMPLE_SVG_PATH_PATTERN = /^\/samples\/[a-z0-9-]+\.svg$/;
const UPLOAD_PATH_PATTERN = /^\/uploads\/[a-zA-Z0-9._-]+$/;

const safeImageUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .refine(
    (val) => {
      if (val === '') return true;
      if (val.startsWith('http://') || val.startsWith('https://')) return true;
      if (UPLOAD_PATH_PATTERN.test(val) && !val.includes('..')) return true;
      if (SAMPLE_SVG_PATH_PATTERN.test(val)) return true;
      return false;
    },
    { message: 'Image URL must be an http(s) URL, an /uploads/<file> path, or a valid /samples/<slug>.svg path.' },
  );

const optionalSkuSchema = z
  .string()
  .trim()
  .max(64)
  .optional()
  .transform((v) => (v && v.length > 0 ? v : undefined));

export const productIdParamSchema = z.object({
  id: objectIdSchema,
});

export const translationLangParamSchema = z.object({
  id: objectIdSchema,
  lang: z.enum(ALLOWED_LANGUAGE_CODES, {
    errorMap: () => ({
      message: 'Language code must be one of: en, gu, hi, es, fr.',
    }),
  }),
});

export const listProductsQuerySchema = z.object({
  search: z.string().trim().max(120).optional().default(''),
  category: z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  status: z
    .union([z.enum(PRODUCT_STATUSES), z.literal('')])
    .optional()
    .transform((v) => (v ? v : undefined)),
  sort: z.enum(PRODUCT_SORTS).optional().default('newest'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(12),
});

export const createProductSchema = z
  .object({
    name: z.string().trim().min(2, 'Product name must be at least 2 characters.').max(200),
    sku: optionalSkuSchema,
    category: z.string().trim().min(1, 'Category is required.').max(100),
    description: z.string().trim().min(1, 'Description is required.').max(5000),
    priceCents: z
      .number({ required_error: 'priceCents is required.' })
      .int('priceCents must be an integer.')
      .min(0, 'priceCents cannot be negative.')
      .max(1_000_000_000),
    stock: z
      .number()
      .int('stock must be an integer.')
      .min(0, 'stock cannot be negative.')
      .max(10_000_000)
      .default(0),
    status: z.enum(PRODUCT_STATUSES).default('active'),
    tags: z
      .array(z.string().trim().min(1).max(40))
      .max(20)
      .optional()
      .default([])
      .transform((tags) => Array.from(new Set(tags))),
    imageUrl: safeImageUrlSchema.optional().transform((v) => (v === '' ? undefined : v)),
    imageStorageKey: z.string().trim().max(300).optional(),
    imageStorageProvider: z.enum(STORAGE_PROVIDERS).optional(),
    originalImageUrl: safeImageUrlSchema.optional().transform((v) => (v === '' ? undefined : v)),
    originalImageStorageKey: z.string().trim().max(300).optional(),
    originalImageStorageProvider: z.enum(ORIGINAL_IMAGE_STORAGE_PROVIDERS).nullable().optional(),
    imageIsEnhanced: z.boolean().optional().default(false),
    imagePreset: z.string().trim().max(64).nullable().optional(),
    imageModel: z.string().trim().max(120).nullable().optional(),
  })
  .strip();

export const updateProductSchema = z
  .object({
    name: z.string().trim().min(2).max(200).optional(),
    sku: z.string().trim().max(64).nullable().optional(),
    category: z.string().trim().min(1).max(100).optional(),
    description: z.string().trim().min(1).max(5000).optional(),
    priceCents: z.number().int('priceCents must be an integer.').min(0).max(1_000_000_000).optional(),
    stock: z.number().int('stock must be an integer.').min(0).max(10_000_000).optional(),
    status: z.enum(PRODUCT_STATUSES).optional(),
    tags: z
      .array(z.string().trim().min(1).max(40))
      .max(20)
      .optional()
      .transform((tags) => (tags ? Array.from(new Set(tags)) : undefined)),
    imageUrl: safeImageUrlSchema.nullable().optional(),
    imageStorageKey: z.string().trim().max(300).nullable().optional(),
    imageStorageProvider: z.enum(STORAGE_PROVIDERS).nullable().optional(),
    originalImageUrl: safeImageUrlSchema.nullable().optional(),
    originalImageStorageKey: z.string().trim().max(300).nullable().optional(),
    originalImageStorageProvider: z.enum(ORIGINAL_IMAGE_STORAGE_PROVIDERS).nullable().optional(),
    imageIsEnhanced: z.boolean().optional(),
    imagePreset: z.string().trim().max(64).nullable().optional(),
    imageModel: z.string().trim().max(120).nullable().optional(),
  })
  .strip()
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'Provide at least one field to update.',
  });

export const upsertTranslationSchema = z
  .object({
    languageCode: z.enum(ALLOWED_LANGUAGE_CODES, {
      errorMap: () => ({
        message: 'Language code must be one of: en, gu, hi, es, fr.',
      }),
    }),
    name: z.string().trim().max(200).optional(),
    description: z.string().trim().min(1, 'Translated description is required.').max(5000),
  })
  .strip();
