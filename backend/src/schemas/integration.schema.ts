import { z } from 'zod';
import {
  ALLOWED_LANGUAGE_CODES,
  DESCRIPTION_LENGTHS,
  DESCRIPTION_TONES,
  ENHANCE_MODES,
  ENHANCE_PRESETS,
  PRODUCT_GENDERS,
} from '../config/constants';

export const allowedLanguageSchema = z.enum(ALLOWED_LANGUAGE_CODES, {
  errorMap: () => ({
    message: 'Only English (en), Gujarati (gu), Hindi (hi), Spanish (es), and French (fr) are supported.',
  }),
});

export const enhanceImageSchema = z
  .object({
    mode: z.enum(ENHANCE_MODES).optional().default('enhance'),
    imageUrl: z.string().trim().max(2048).optional(),
    preset: z.preprocess(
      (val) => (val === '' || val === 'Select' || val === '__none__' ? null : val),
      z.enum(ENHANCE_PRESETS).nullable().optional(),
    ),
    prompt: z.string().trim().max(600).optional(),
    productName: z.string().trim().max(200).optional(),
    category: z.string().trim().max(100).optional(),
  })
  .strip();

export const generateDescriptionSchema = z
  .object({
    name: z.string().trim().max(200).optional(),
    gender: z.enum(PRODUCT_GENDERS).optional(),
    material: z.string().trim().max(100).optional(),
    category: z.string().trim().max(100).optional(),
    imageUrl: z.string().trim().max(2048).optional(),
    keyFeatures: z
      .union([z.string().trim().max(1000), z.array(z.string().trim().max(120)).max(20)])
      .optional(),
    tone: z.enum(DESCRIPTION_TONES).optional().default('professional'),
    length: z.enum(DESCRIPTION_LENGTHS).optional().default('medium'),
    language: allowedLanguageSchema.optional().default('en'),
  })
  .strip()
  .refine(
    (data) => {
      const hasFeatures = Array.isArray(data.keyFeatures)
        ? data.keyFeatures.some((item) => item.trim().length > 0)
        : Boolean(data.keyFeatures && data.keyFeatures.trim().length > 0);
      return Boolean(
        (data.name && data.name.trim().length > 0) ||
          data.gender ||
          (data.material && data.material.trim().length > 0) ||
          (data.category && data.category.trim().length > 0) ||
          hasFeatures ||
          (data.imageUrl && data.imageUrl.trim().length > 0),
      );
    },
    {
      message: 'Provide product details or upload a JPG/PNG image to generate a description.',
    },
  );

export const generatedDescriptionOutputSchema = z.object({
  description: z.string().trim().min(1),
  suggestedTags: z.array(z.string().trim().min(1)).max(12),
});

export const translateSchema = z
  .object({
    text: z.string().trim().min(1).max(10000).optional(),
    name: z.string().trim().min(1).max(300).optional(),
    description: z.string().trim().min(1).max(10000).optional(),
    sourceLang: allowedLanguageSchema.optional(),
    targetLang: allowedLanguageSchema,
  })
  .strip()
  .refine(
    (data) => Boolean(data.text || data.name || data.description),
    {
      message: 'Provide at least one of text, name, or description to translate.',
    },
  );
