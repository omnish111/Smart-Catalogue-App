import mongoose, { type Document, Schema } from 'mongoose';
import {
  ALLOWED_LANGUAGE_CODES,
  MAX_DESCRIPTION_LENGTH,
  ORIGINAL_IMAGE_STORAGE_PROVIDERS,
  PRODUCT_GENDERS,
  PRODUCT_STATUSES,
  type AllowedLanguageCode,
  type OriginalImageStorageProvider,
  type ProductGender,
  type ProductStatus,
} from '../config/constants';

export interface IProductImage {
  id: string;
  imageUrl: string;
  imageStorageKey?: string | null;
  imageStorageProvider?: OriginalImageStorageProvider | null;
  originalImageUrl?: string | null;
  originalImageStorageKey?: string | null;
  originalImageStorageProvider?: OriginalImageStorageProvider | null;
  imageIsEnhanced: boolean;
  imagePreset?: string | null;
  imageModel?: string | null;
  isPrimary: boolean;
}

export interface IProductTranslation {
  languageCode: AllowedLanguageCode;
  name?: string;
  description: string;
  updatedAt: Date;
}

export interface IProduct extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  sku?: string;
  gender?: ProductGender;
  material?: string;
  category: string;
  description: string;
  priceCents: number;
  stock: number;
  status: ProductStatus;
  tags: string[];
  images: IProductImage[];
  imageUrl?: string;
  imageStorageKey?: string;
  imageStorageProvider?: OriginalImageStorageProvider;
  originalImageUrl?: string;
  originalImageStorageKey?: string;
  originalImageStorageProvider?: OriginalImageStorageProvider | null;
  imageIsEnhanced: boolean;
  imagePreset?: string | null;
  imageModel?: string | null;
  translations: IProductTranslation[];
  ownerId: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export interface SerializedProductImage {
  id: string;
  imageUrl: string;
  imageStorageKey?: string;
  imageStorageProvider?: OriginalImageStorageProvider;
  originalImageUrl?: string;
  originalImageStorageKey?: string;
  originalImageStorageProvider: OriginalImageStorageProvider | null;
  imageIsEnhanced: boolean;
  imagePreset: string | null;
  imageModel: string | null;
  isPrimary: boolean;
}

export interface SerializedProductTranslation {
  languageCode: AllowedLanguageCode;
  name?: string;
  description: string;
  updatedAt: string;
}

export interface SerializedProduct {
  id: string;
  name: string;
  sku?: string;
  gender: ProductGender | null;
  material: string | null;
  category: string;
  description: string;
  priceCents: number;
  stock: number;
  status: ProductStatus;
  tags: string[];
  images: SerializedProductImage[];
  imageUrl?: string;
  imageStorageKey?: string;
  imageStorageProvider?: OriginalImageStorageProvider;
  originalImageUrl?: string;
  originalImageStorageKey?: string;
  originalImageStorageProvider: OriginalImageStorageProvider | null;
  imageIsEnhanced: boolean;
  imagePreset: string | null;
  imageModel: string | null;
  translations: SerializedProductTranslation[];
  ownerId: string;
  ownerName?: string;
  ownerEmail?: string;
  createdAt: string;
  updatedAt: string;
}

const productImageSchema = new Schema<IProductImage>(
  {
    id: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    imageUrl: {
      type: String,
      required: true,
      trim: true,
    },
    imageStorageKey: {
      type: String,
      trim: true,
      default: null,
    },
    imageStorageProvider: {
      type: String,
      enum: ORIGINAL_IMAGE_STORAGE_PROVIDERS,
      default: null,
    },
    originalImageUrl: {
      type: String,
      trim: true,
      default: null,
    },
    originalImageStorageKey: {
      type: String,
      trim: true,
      default: null,
    },
    originalImageStorageProvider: {
      type: String,
      enum: ORIGINAL_IMAGE_STORAGE_PROVIDERS,
      default: null,
    },
    imageIsEnhanced: {
      type: Boolean,
      default: false,
      required: true,
    },
    imagePreset: {
      type: String,
      trim: true,
      maxlength: 64,
      default: null,
    },
    imageModel: {
      type: String,
      trim: true,
      maxlength: 120,
      default: null,
    },
    isPrimary: {
      type: Boolean,
      default: false,
      required: true,
    },
  },
  { _id: false },
);

const translationSchema = new Schema<IProductTranslation>(
  {
    languageCode: {
      type: String,
      enum: ALLOWED_LANGUAGE_CODES,
      required: true,
    },
    name: {
      type: String,
      trim: true,
      maxlength: 200,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 5000,
    },
    updatedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false },
);

const productSchema = new Schema<IProduct>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 200,
    },
    sku: {
      type: String,
      trim: true,
      maxlength: 64,
    },
    gender: {
      type: String,
      enum: PRODUCT_GENDERS,
    },
    material: {
      type: String,
      trim: true,
      maxlength: 100,
    },
    category: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: MAX_DESCRIPTION_LENGTH,
    },
    priceCents: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: (value: number) => Number.isInteger(value) && value >= 0,
        message: 'priceCents must be a non-negative integer.',
      },
    },
    stock: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: {
        validator: (value: number) => Number.isInteger(value) && value >= 0,
        message: 'stock must be a non-negative integer.',
      },
    },
    status: {
      type: String,
      enum: PRODUCT_STATUSES,
      default: 'active',
      required: true,
    },
    tags: {
      type: [String],
      default: [],
    },
    images: {
      type: [productImageSchema],
      default: [],
    },
    imageUrl: {
      type: String,
      trim: true,
    },
    imageStorageKey: {
      type: String,
      trim: true,
    },
    imageStorageProvider: {
      type: String,
      enum: ORIGINAL_IMAGE_STORAGE_PROVIDERS,
    },
    originalImageUrl: {
      type: String,
      trim: true,
    },
    originalImageStorageKey: {
      type: String,
      trim: true,
    },
    originalImageStorageProvider: {
      type: String,
      enum: ORIGINAL_IMAGE_STORAGE_PROVIDERS,
      default: null,
    },
    imageIsEnhanced: {
      type: Boolean,
      default: false,
      required: true,
    },
    imagePreset: {
      type: String,
      trim: true,
      maxlength: 64,
      default: null,
    },
    imageModel: {
      type: String,
      trim: true,
      maxlength: 120,
      default: null,
    },
    translations: {
      type: [translationSchema],
      default: [],
    },
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
  },
  {
    timestamps: true,
  },
);

productSchema.index({ sku: 1 }, { unique: true, sparse: true });
productSchema.index({ category: 1, status: 1 });
productSchema.index({ gender: 1, status: 1 });
productSchema.index({ createdAt: -1 });
productSchema.index({ priceCents: 1 });
productSchema.index({ name: 1 });

interface PopulatedOwner {
  _id: mongoose.Types.ObjectId;
  name?: string;
  email?: string;
}

function serializeImageItem(img: IProductImage, isPrimary: boolean): SerializedProductImage {
  return {
    id: img.id,
    imageUrl: img.imageUrl,
    ...(img.imageStorageKey ? { imageStorageKey: img.imageStorageKey } : {}),
    ...(img.imageStorageProvider ? { imageStorageProvider: img.imageStorageProvider } : {}),
    ...(img.originalImageUrl ? { originalImageUrl: img.originalImageUrl } : {}),
    ...(img.originalImageStorageKey ? { originalImageStorageKey: img.originalImageStorageKey } : {}),
    originalImageStorageProvider: img.originalImageStorageProvider ?? null,
    imageIsEnhanced: Boolean(img.imageIsEnhanced),
    imagePreset: img.imagePreset ?? null,
    imageModel: img.imageModel ?? null,
    isPrimary,
  };
}

export function serializeProduct(product: IProduct): SerializedProduct {
  const ownerField = product.ownerId as unknown as
    | PopulatedOwner
    | mongoose.Types.ObjectId
    | null
    | undefined;
  const isPopulated =
    typeof ownerField === 'object' &&
    ownerField !== null &&
    '_id' in ownerField &&
    !(ownerField instanceof mongoose.Types.ObjectId);

  const ownerId =
    ownerField == null
      ? ''
      : isPopulated
        ? ownerField._id.toString()
        : ownerField.toString();
  const ownerName =
    ownerField == null ? 'Deleted user' : isPopulated ? ownerField.name : undefined;
  const ownerEmail = isPopulated ? ownerField.email : undefined;

  const rawImages = Array.isArray(product.images) ? product.images.filter((img) => Boolean(img?.imageUrl)) : [];
  let serializedImages: SerializedProductImage[] = [];

  if (rawImages.length > 0) {
    const firstPrimaryIdx = rawImages.findIndex((img) => Boolean(img.isPrimary));
    const activePrimaryIdx = firstPrimaryIdx >= 0 ? firstPrimaryIdx : 0;
    serializedImages = rawImages.map((img, idx) => serializeImageItem(img, idx === activePrimaryIdx));
  } else if (product.imageUrl) {
    serializedImages = [
      {
        id: 'legacy-0',
        imageUrl: product.imageUrl,
        ...(product.imageStorageKey ? { imageStorageKey: product.imageStorageKey } : {}),
        ...(product.imageStorageProvider ? { imageStorageProvider: product.imageStorageProvider } : {}),
        ...(product.originalImageUrl ? { originalImageUrl: product.originalImageUrl } : {}),
        ...(product.originalImageStorageKey
          ? { originalImageStorageKey: product.originalImageStorageKey }
          : {}),
        originalImageStorageProvider: product.originalImageStorageProvider ?? null,
        imageIsEnhanced: Boolean(product.imageIsEnhanced),
        imagePreset: product.imagePreset ?? null,
        imageModel: product.imageModel ?? null,
        isPrimary: true,
      },
    ];
  }

  const primary = serializedImages.find((img) => img.isPrimary) ?? serializedImages[0];

  const topImageUrl = primary?.imageUrl ?? product.imageUrl;
  const topImageStorageKey = primary ? primary.imageStorageKey : product.imageStorageKey;
  const topImageStorageProvider = primary ? primary.imageStorageProvider : product.imageStorageProvider;
  const topOriginalImageUrl = primary ? primary.originalImageUrl : product.originalImageUrl;
  const topOriginalImageStorageKey = primary
    ? primary.originalImageStorageKey
    : product.originalImageStorageKey;
  const topOriginalImageStorageProvider = primary
    ? primary.originalImageStorageProvider
    : (product.originalImageStorageProvider ?? null);
  const topImageIsEnhanced = primary ? primary.imageIsEnhanced : Boolean(product.imageIsEnhanced);
  const topImagePreset = primary ? primary.imagePreset : (product.imagePreset ?? null);
  const topImageModel = primary ? primary.imageModel : (product.imageModel ?? null);

  return {
    id: product._id.toString(),
    name: product.name,
    ...(product.sku ? { sku: product.sku } : {}),
    gender: product.gender ?? null,
    material: product.material ?? null,
    category: product.category,
    description: product.description,
    priceCents: product.priceCents,
    stock: product.stock,
    status: (String(product.status) === 'draft' ? 'non_active' : product.status) as ProductStatus,
    tags: product.tags ?? [],
    images: serializedImages,
    ...(topImageUrl ? { imageUrl: topImageUrl } : {}),
    ...(topImageStorageKey ? { imageStorageKey: topImageStorageKey } : {}),
    ...(topImageStorageProvider ? { imageStorageProvider: topImageStorageProvider } : {}),
    ...(topOriginalImageUrl ? { originalImageUrl: topOriginalImageUrl } : {}),
    ...(topOriginalImageStorageKey ? { originalImageStorageKey: topOriginalImageStorageKey } : {}),
    originalImageStorageProvider: topOriginalImageStorageProvider,
    imageIsEnhanced: topImageIsEnhanced,
    imagePreset: topImagePreset,
    imageModel: topImageModel,
    translations: (product.translations ?? []).map((t) => ({
      languageCode: t.languageCode,
      ...(t.name ? { name: t.name } : {}),
      description: t.description,
      updatedAt: t.updatedAt instanceof Date ? t.updatedAt.toISOString() : String(t.updatedAt),
    })),
    ownerId,
    ...(ownerName ? { ownerName } : {}),
    ...(ownerEmail ? { ownerEmail } : {}),
    createdAt: product.createdAt instanceof Date ? product.createdAt.toISOString() : String(product.createdAt),
    updatedAt: product.updatedAt instanceof Date ? product.updatedAt.toISOString() : String(product.updatedAt),
  };
}

export const ProductModel = mongoose.models.Product
  ? (mongoose.models.Product as mongoose.Model<IProduct>)
  : mongoose.model<IProduct>('Product', productSchema);
