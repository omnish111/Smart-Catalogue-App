import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { API_BASE_URL, LANGUAGE_MAP } from "./constants";
import type {
  Product,
  ProductImageDraft,
  ProductImageItem,
  TranslationLanguageCode,
  User,
} from "./types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Formats non-negative integer paise cleanly as INR (₹) without floating-point errors.
 */
export function formatPriceCents(priceCents: number | null | undefined): string {
  const safeCents =
    typeof priceCents === "number" && Number.isFinite(priceCents)
      ? Math.round(priceCents)
      : 0;
  const isNegative = safeCents < 0;
  const absCents = Math.abs(safeCents);
  const rupees = Math.floor(absCents / 100);
  const paise = absCents % 100;
  const formattedRupees = new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 0,
  }).format(rupees);
  const formattedPaise = String(paise).padStart(2, "0");
  return `${isNegative ? "-" : ""}₹${formattedRupees}.${formattedPaise}`;
}

export function formatNumber(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "0";
  return new Intl.NumberFormat("en-IN").format(value);
}

/**
 * Converts integer paise into an editable decimal string (e.g. 149900 -> "1499.00").
 */
export function priceCentsToInputString(priceCents: number | null | undefined): string {
  if (typeof priceCents !== "number" || !Number.isFinite(priceCents)) return "0.00";
  const abs = Math.abs(Math.round(priceCents));
  const rupees = Math.floor(abs / 100);
  const paise = String(abs % 100).padStart(2, "0");
  return `${priceCents < 0 ? "-" : ""}${rupees}.${paise}`;
}

/**
 * Strictly parses a decimal INR price string (e.g. "1,499.00", "₹499", "12.5") into integer paise
 * using string arithmetic so float imprecision never occurs.
 * Returns null if invalid or negative.
 */
export function parsePriceToCents(raw: string): number | null {
  const cleaned = raw.trim().replace(/[₹$,\s]/g, "");
  if (!cleaned) return null;
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;
  const rupees = Number.parseInt(match[1], 10);
  const fracPart = (match[2] ?? "").padEnd(2, "0");
  const paise = Number.parseInt(fracPart, 10);
  if (!Number.isSafeInteger(rupees) || !Number.isSafeInteger(paise)) return null;
  const total = rupees * 100 + paise;
  if (!Number.isSafeInteger(total) || total < 0) return null;
  return total;
}

export function formatCurrencyPreview(raw: string): string | null {
  const cents = parsePriceToCents(raw);
  if (cents === null) return null;
  return formatPriceCents(cents);
}

/**
 * Resolves local relative backend upload paths (e.g. `/uploads/abc.png`) against API_BASE_URL,
 * while leaving app-hosted `/samples/...` illustrations and absolute/data/blob URLs intact.
 */
export function resolveImageUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("data:") ||
    trimmed.startsWith("blob:") ||
    trimmed.startsWith("/samples/")
  ) {
    return trimmed;
  }
  const normalizedPath = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return `${API_BASE_URL}${normalizedPath}`;
}

export interface ProductImageMeta {
  displayUrl: string | null;
  originalUrl: string | null;
  isEnhanced: boolean;
  hasBeforeAfter: boolean;
  preset: string | null;
  model: string | null;
}

export function getProductImageMeta(
  product: Partial<ProductImageDraft> | null | undefined
): ProductImageMeta {
  const imageUrl = product?.imageUrl ?? null;
  const originalImageUrl = product?.originalImageUrl ?? null;
  const hasBeforeAfter = Boolean(
    originalImageUrl && imageUrl && originalImageUrl !== imageUrl
  );
  return {
    displayUrl: resolveImageUrl(imageUrl),
    originalUrl: resolveImageUrl(originalImageUrl),
    isEnhanced: Boolean(product?.imageIsEnhanced),
    hasBeforeAfter,
    preset: product?.imagePreset ?? null,
    model: product?.imageModel ?? null,
  };
}

export function isSvgSampleUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim().toLowerCase();
  if (trimmed.startsWith("data:image/svg+xml")) return true;
  if (/\/samples\/[^/?#]+\.svg(?:[?#]|$)/.test(trimmed)) return true;
  return false;
}

export function emptyProductImageDraft(): ProductImageDraft {
  return {
    imageUrl: null,
    imageStorageKey: null,
    imageStorageProvider: null,
    originalImageUrl: null,
    originalImageStorageKey: null,
    originalImageStorageProvider: null,
    imageIsEnhanced: false,
    imagePreset: null,
    imageModel: null,
  };
}

export function getProductGalleryImages(
  product: Partial<Product> | null | undefined
): ProductImageItem[] {
  if (!product) return [];
  const rawImages = Array.isArray(product.images)
    ? product.images.filter((img) => Boolean(img?.imageUrl))
    : [];

  if (rawImages.length > 0) {
    let foundPrimary = false;
    const normalized = rawImages.map((img, idx) => {
      const isPrimary = Boolean(img.isPrimary) && !foundPrimary;
      if (isPrimary) foundPrimary = true;
      return {
        id: img.id || `img-${idx}`,
        imageUrl: img.imageUrl ?? null,
        imageStorageKey: img.imageStorageKey ?? null,
        imageStorageProvider: img.imageStorageProvider ?? null,
        originalImageUrl: img.originalImageUrl ?? img.imageUrl ?? null,
        originalImageStorageKey:
          img.originalImageStorageKey ?? img.imageStorageKey ?? null,
        originalImageStorageProvider:
          img.originalImageStorageProvider ?? img.imageStorageProvider ?? null,
        imageIsEnhanced: Boolean(img.imageIsEnhanced),
        imagePreset: img.imagePreset ?? null,
        imageModel: img.imageModel ?? null,
        isPrimary,
      };
    });
    if (!foundPrimary && normalized.length > 0) {
      normalized[0] = { ...normalized[0], isPrimary: true };
    }
    return normalized;
  }

  if (product.imageUrl) {
    return [
      {
        id: "legacy-0",
        imageUrl: product.imageUrl,
        imageStorageKey: product.imageStorageKey ?? null,
        imageStorageProvider: product.imageStorageProvider ?? null,
        originalImageUrl: product.originalImageUrl ?? product.imageUrl,
        originalImageStorageKey:
          product.originalImageStorageKey ?? product.imageStorageKey ?? null,
        originalImageStorageProvider:
          product.originalImageStorageProvider ??
          product.imageStorageProvider ??
          null,
        imageIsEnhanced: Boolean(product.imageIsEnhanced),
        imagePreset: product.imagePreset ?? null,
        imageModel: product.imageModel ?? null,
        isPrimary: true,
      },
    ];
  }

  return [];
}

export function getPrimaryProductImage(
  product: Partial<Product> | null | undefined
): ProductImageItem | null {
  const gallery = getProductGalleryImages(product);
  if (gallery.length === 0) return null;
  return gallery.find((img) => img.isPrimary) ?? gallery[0];
}

export function getEntityId(entity: { id?: string } | null | undefined): string {
  return entity?.id ?? "";
}

export function getLanguageLabel(code: string): string {
  const info = LANGUAGE_MAP.get(code as TranslationLanguageCode);
  return info ? info.name : code.toUpperCase();
}

export function getLanguageNativeLabel(code: string): string {
  const info = LANGUAGE_MAP.get(code as TranslationLanguageCode);
  return info ? `${info.name} (${info.nativeName})` : code.toUpperCase();
}

export function formatProductStatus(status: string): string {
  if (status === "active") return "Active";
  if (status === "non_active" || status === "draft") return "Non active";
  if (status === "archived") return "Archive";
  return status;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function canManageProduct(
  user: User | null | undefined,
  product: Product | null | undefined
): boolean {
  if (!user || !product) return false;
  if (user.role === "admin") return true;
  return Boolean(user.id && product.ownerId && user.id === product.ownerId);
}

export function getInitials(name: string | null | undefined): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
