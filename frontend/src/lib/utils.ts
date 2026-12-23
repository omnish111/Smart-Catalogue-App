import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { API_BASE_URL, LANGUAGE_MAP } from "./constants";
import type {
  Product,
  ProductImageDraft,
  TranslationLanguageCode,
  User,
} from "./types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Formats non-negative integer cents cleanly as USD without floating-point errors.
 */
export function formatPriceCents(priceCents: number | null | undefined): string {
  const safeCents =
    typeof priceCents === "number" && Number.isFinite(priceCents)
      ? Math.round(priceCents)
      : 0;
  const isNegative = safeCents < 0;
  const absCents = Math.abs(safeCents);
  const dollars = Math.floor(absCents / 100);
  const cents = absCents % 100;
  const formattedDollars = new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 0,
  }).format(dollars);
  const formattedCents = String(cents).padStart(2, "0");
  return `${isNegative ? "-" : ""}$${formattedDollars}.${formattedCents}`;
}

export function formatNumber(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "0";
  return new Intl.NumberFormat("en-US").format(value);
}

/**
 * Converts integer cents into an editable decimal string (e.g. 1999 -> "19.99").
 */
export function priceCentsToInputString(priceCents: number | null | undefined): string {
  if (typeof priceCents !== "number" || !Number.isFinite(priceCents)) return "0.00";
  const abs = Math.abs(Math.round(priceCents));
  const dollars = Math.floor(abs / 100);
  const cents = String(abs % 100).padStart(2, "0");
  return `${priceCents < 0 ? "-" : ""}${dollars}.${cents}`;
}

/**
 * Strictly parses a decimal price string (e.g. "29.95", "100", "12.5") into integer cents
 * using string arithmetic so float imprecision (e.g. 19.99 * 100 = 1998.9999999999998) never occurs.
 * Returns null if invalid or negative.
 */
export function parsePriceToCents(raw: string): number | null {
  const cleaned = raw.trim().replace(/[$,\s]/g, "");
  if (!cleaned) return null;
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;
  const dollars = Number.parseInt(match[1], 10);
  const fracPart = (match[2] ?? "").padEnd(2, "0");
  const cents = Number.parseInt(fracPart, 10);
  if (!Number.isSafeInteger(dollars) || !Number.isSafeInteger(cents)) return null;
  const total = dollars * 100 + cents;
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
