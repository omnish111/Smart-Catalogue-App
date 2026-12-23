import mongoose, { type Document, Schema } from 'mongoose';
import {
  ALLOWED_LANGUAGE_CODES,
  ORIGINAL_IMAGE_STORAGE_PROVIDERS,
  PRODUCT_STATUSES,
  STORAGE_PROVIDERS,
  type AllowedLanguageCode,
  type OriginalImageStorageProvider,
  type ProductStatus,
  type StorageProvider,
} from '../config/constants';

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
  category: string;
  description: string;
  priceCents: number;
  stock: number;
  status: ProductStatus;
  tags: string[];
  imageUrl?: string;
  imageStorageKey?: string;
  imageStorageProvider?: StorageProvider;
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
  category: string;
  description: string;
  priceCents: number;
  stock: number;
  status: ProductStatus;
  tags: string[];
  imageUrl?: string;
  imageStorageKey?: string;
  imageStorageProvider?: StorageProvider;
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
      maxlength: 5000,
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
      enum: STORAGE_PROVIDERS,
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
productSchema.index({ createdAt: -1 });
productSchema.index({ priceCents: 1 });
productSchema.index({ name: 1 });

interface PopulatedOwner {
  _id: mongoose.Types.ObjectId;
  name?: string;
  email?: string;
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

  return {
    id: product._id.toString(),
    name: product.name,
    ...(product.sku ? { sku: product.sku } : {}),
    category: product.category,
    description: product.description,
    priceCents: product.priceCents,
    stock: product.stock,
    status: product.status,
    tags: product.tags ?? [],
    ...(product.imageUrl ? { imageUrl: product.imageUrl } : {}),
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
