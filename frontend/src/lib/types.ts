export type UserRole = "admin" | "user";

export type ProductStatus = "active" | "non_active" | "archived";

export type ProductGender = "Male" | "Female";

export type TranslationLanguageCode = "en" | "gu" | "hi" | "es" | "fr";

export type StorageProvider = "local" | "imagekit";

export type ImageStorageProvider = "local" | "imagekit" | "external";

export type EnhancePreset =
  | "studio_lighting"
  | "clean_white_bg"
  | "lifestyle_upgrade"
  | "sharp_ecommerce";

export type ProductSort = "newest" | "oldest" | "price_asc" | "price_desc" | "name_asc";

export type ErrorSeverity = "error" | "warning" | "info";

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    severity?: ErrorSeverity;
    fieldErrors?: Record<string, string | string[]>;
  };
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProductTranslation {
  languageCode: TranslationLanguageCode;
  languageName?: string;
  name?: string;
  description: string;
  updatedAt?: string;
}

export interface ProductImageDraft {
  imageUrl: string | null;
  imageStorageKey: string | null;
  imageStorageProvider: ImageStorageProvider | null;
  originalImageUrl: string | null;
  originalImageStorageKey: string | null;
  originalImageStorageProvider: ImageStorageProvider | null;
  imageIsEnhanced: boolean;
  imagePreset: string | null;
  imageModel: string | null;
}

export interface ProductImageItem extends ProductImageDraft {
  id: string;
  isPrimary: boolean;
}

export interface Product extends ProductImageDraft {
  id: string;
  name: string;
  sku?: string | null;
  gender: ProductGender | null;
  material: string | null;
  category: string;
  description: string;
  priceCents: number;
  stock: number;
  status: ProductStatus;
  tags: string[];
  images: ProductImageItem[];
  translations: ProductTranslation[];
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage?: boolean;
  hasPrevPage?: boolean;
}

export interface ProductStats {
  total: number;
  active: number;
  lowStock: number;
  translated: number;
}

export interface ProductsListResponse {
  items: Product[];
  pagination: Pagination;
  stats: ProductStats;
}

export interface UsersListResponse {
  items: User[];
  pagination: Pagination;
}

export interface IntegrationStatus {
  configured: boolean;
  model?: string;
}

export interface HealthResponse {
  status: string;
  database: string;
  storageProvider: StorageProvider;
  integrations: {
    geminiImage: IntegrationStatus;
    geminiText: IntegrationStatus;
    azureTranslator: { configured: boolean };
    imagekit: { configured: boolean };
  };
}

export interface UploadImageResponse {
  url: string;
  storageKey: string;
  storageProvider: StorageProvider;
}

export interface EnhanceImageResponse {
  originalUrl: string | null;
  enhancedUrl: string;
  storageProvider: StorageProvider;
  storageKey: string | null;
  enhancedStorageKey: string | null;
  preset: string | null;
  model: string;
  provider: string;
}

export interface GenerateDescriptionResponse {
  description: string;
  suggestedTags: string[];
  model: string;
  provider: string;
}

export interface TranslateResponse {
  sourceLang: string;
  targetLang: TranslationLanguageCode;
  languageName: string;
  translatedText?: string;
  translatedName?: string;
  translatedDescription?: string;
  provider: string;
}
