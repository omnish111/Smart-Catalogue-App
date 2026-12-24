export const AUTH_COOKIE_NAME = 'catalogue_token';

export const ALLOWED_LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'gu', name: 'Gujarati' },
  { code: 'hi', name: 'Hindi' },
  { code: 'es', name: 'Spanish' },
  { code: 'fr', name: 'French' },
] as const;

export type AllowedLanguageCode = (typeof ALLOWED_LANGUAGES)[number]['code'];

export const ALLOWED_LANGUAGE_CODES = ['en', 'gu', 'hi', 'es', 'fr'] as const;

export const LANGUAGE_NAME_MAP: Readonly<Record<AllowedLanguageCode, string>> = {
  en: 'English',
  gu: 'Gujarati',
  hi: 'Hindi',
  es: 'Spanish',
  fr: 'French',
};

export function isAllowedLanguageCode(code: string): code is AllowedLanguageCode {
  return ALLOWED_LANGUAGE_CODES.includes(code as AllowedLanguageCode);
}

export const USER_ROLES = ['admin', 'user'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const PRODUCT_STATUSES = ['active', 'non_active', 'archived'] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const PRODUCT_GENDERS = ['Male', 'Female'] as const;
export type ProductGender = (typeof PRODUCT_GENDERS)[number];

export const PRODUCT_SORTS = ['newest', 'oldest', 'price_asc', 'price_desc', 'name_asc'] as const;
export type ProductSort = (typeof PRODUCT_SORTS)[number];

export const ENHANCE_PRESETS = [
  'studio_lighting',
  'clean_white_bg',
  'lifestyle_upgrade',
  'sharp_ecommerce',
] as const;
export type EnhancePreset = (typeof ENHANCE_PRESETS)[number];

export const ENHANCE_MODES = ['enhance'] as const;
export type EnhanceMode = (typeof ENHANCE_MODES)[number];

export const DESCRIPTION_TONES = ['professional', 'casual', 'luxury', 'concise'] as const;
export type DescriptionTone = (typeof DESCRIPTION_TONES)[number];

export const DESCRIPTION_LENGTHS = ['short', 'medium', 'detailed'] as const;
export type DescriptionLength = (typeof DESCRIPTION_LENGTHS)[number];

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_PRODUCT_IMAGES = 10;
export const MAX_DESCRIPTION_LENGTH = 1000;
export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png'] as const;
export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

export const LOW_STOCK_THRESHOLD = 10;
export const STORAGE_PROVIDERS = ['local', 'imagekit'] as const;
export type StorageProvider = (typeof STORAGE_PROVIDERS)[number];

export const ORIGINAL_IMAGE_STORAGE_PROVIDERS = ['local', 'imagekit', 'external'] as const;
export type OriginalImageStorageProvider = (typeof ORIGINAL_IMAGE_STORAGE_PROVIDERS)[number];
