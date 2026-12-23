import type {
  CopyLength,
  CopyTone,
  EnhancePreset,
  ProductSort,
  ProductStatus,
  TranslationLanguageCode,
} from "./types";

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000"
).replace(/\/+$/, "");

export const LOW_STOCK_THRESHOLD = 10;

export const ALLOWED_LANGUAGES: ReadonlyArray<{
  code: TranslationLanguageCode;
  name: string;
  nativeName: string;
}> = [
  { code: "en", name: "English", nativeName: "English" },
  { code: "gu", name: "Gujarati", nativeName: "ગુજરાતી" },
  { code: "hi", name: "Hindi", nativeName: "हिन्दी" },
  { code: "es", name: "Spanish", nativeName: "Español" },
  { code: "fr", name: "French", nativeName: "Français" },
] as const;

export const LANGUAGE_MAP = new Map<
  TranslationLanguageCode,
  { code: TranslationLanguageCode; name: string; nativeName: string }
>(ALLOWED_LANGUAGES.map((lang) => [lang.code, lang]));

export const LANGUAGE_CODES = ["en", "gu", "hi", "es", "fr"] as const;

export const ENHANCE_PRESETS: ReadonlyArray<{
  value: EnhancePreset;
  label: string;
  description: string;
}> = [
  {
    value: "studio_lighting",
    label: "Studio lighting",
    description: "Balanced editorial softbox lighting and subtle shadows",
  },
  {
    value: "clean_white_bg",
    label: "Clean white background",
    description: "Crisp seamless studio backdrop ready for storefronts",
  },
  {
    value: "lifestyle_upgrade",
    label: "Lifestyle upgrade",
    description: "Refined natural setting with warm material styling",
  },
  {
    value: "sharp_ecommerce",
    label: "Sharp e-commerce",
    description: "Enhanced clarity, surface detail, and color accuracy",
  },
] as const;

export const COPY_TONES: ReadonlyArray<{
  value: CopyTone;
  label: string;
  hint: string;
}> = [
  { value: "professional", label: "Professional", hint: "Clear, authoritative" },
  { value: "casual", label: "Casual", hint: "Friendly, approachable" },
  { value: "luxury", label: "Luxury", hint: "Refined, elevated" },
  { value: "concise", label: "Concise", hint: "Direct, scannable" },
] as const;

export const COPY_LENGTHS: ReadonlyArray<{
  value: CopyLength;
  label: string;
  hint: string;
}> = [
  { value: "short", label: "Short", hint: "1–2 sentences" },
  { value: "medium", label: "Medium", hint: "1 crisp paragraph" },
  { value: "detailed", label: "Detailed", hint: "Rich overview" },
] as const;

export const PRODUCT_STATUSES: ReadonlyArray<{
  value: ProductStatus;
  label: string;
}> = [
  { value: "active", label: "Active" },
  { value: "draft", label: "Draft" },
  { value: "archived", label: "Archived" },
] as const;

export const PRODUCT_SORT_OPTIONS: ReadonlyArray<{
  value: ProductSort;
  label: string;
}> = [
  { value: "newest", label: "Newest first" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "name_asc", label: "Name: A–Z" },
] as const;
