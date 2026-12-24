import type {
  EnhancePreset,
  ProductGender,
  ProductSort,
  ProductStatus,
  TranslationLanguageCode,
} from "./types";

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000"
).replace(/\/+$/, "");

export const LOW_STOCK_THRESHOLD = 10;

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_PRODUCT_IMAGES = 10;
export const MAX_DESCRIPTION_LENGTH = 1000;

export const ALLOWED_IMAGE_MIME_TYPES = ["image/jpeg", "image/png"] as const;

export const CUSTOM_OPTION_VALUE = "__custom__";
export const SELECT_NONE_VALUE = "__none__";

export const PRODUCT_GENDERS: ReadonlyArray<ProductGender> = [
  "Male",
  "Female",
] as const;

export const GARMENT_MATERIALS: ReadonlyArray<string> = [
  "Cotton",
  "Linen",
  "Silk",
  "Wool",
  "Polyester",
  "Denim",
  "Rayon",
  "Viscose",
  "Chiffon",
  "Georgette",
  "Velvet",
  "Satin",
  "Nylon",
  "Cashmere",
  "Fleece",
  "Fabric",
  "Cotton Blend",
] as const;

export const CLOTHING_CATEGORIES: ReadonlyArray<string> = [
  "T-shirt",
  "Shirt",
  "Dress",
  "Saris",
  "Childwear",
  "Kurta",
  "Lehenga",
  "Trousers",
  "Jeans",
  "Jacket",
  "Sweater",
  "Skirt",
  "Activewear",
  "Ethnic Wear",
] as const;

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

export const PRODUCT_STATUSES: ReadonlyArray<{
  value: ProductStatus;
  label: string;
}> = [
  { value: "active", label: "Active" },
  { value: "non_active", label: "Non active" },
  { value: "archived", label: "Archive" },
] as const;

export const PRODUCT_SORT_OPTIONS: ReadonlyArray<{
  value: ProductSort;
  label: string;
}> = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "name_asc", label: "Name: A–Z" },
] as const;
