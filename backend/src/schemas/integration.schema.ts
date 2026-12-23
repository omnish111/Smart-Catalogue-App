import { z } from 'zod';
import {
  ALLOWED_LANGUAGE_CODES,
  DESCRIPTION_LENGTHS,
  DESCRIPTION_TONES,
  ENHANCE_MODES,
  ENHANCE_PRESETS,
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
    preset: z.enum(ENHANCE_PRESETS).optional().default('studio_lighting'),
    prompt: z.string().trim().max(600).optional(),
    productName: z.string().trim().max(200).optional(),
    category: z.string().trim().max(100).optional(),
  })
  .strip();

export const generateDescriptionSchema = z
  .object({
    name: z.string().trim().min(2, 'Product name must be at least 2 characters.').max(200),
    category: z.string().trim().max(100).optional(),
    keyFeatures: z
      .union([z.string().trim().max(1000), z.array(z.string().trim().max(120)).max(20)])
      .optional(),
    tone: z.enum(DESCRIPTION_TONES).optional().default('professional'),
    length: z.enum(DESCRIPTION_LENGTHS).optional().default('medium'),
    language: allowedLanguageSchema.optional().default('en'),
  })
  .strip();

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
