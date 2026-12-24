import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import type { FilterQuery, SortOrder } from 'mongoose';
import {
  LOW_STOCK_THRESHOLD,
  MAX_PRODUCT_IMAGES,
  type AllowedLanguageCode,
  type OriginalImageStorageProvider,
  type ProductGender,
  type ProductSort,
  type ProductStatus,
  type StorageProvider,
} from '../config/constants';
import { ProductModel, serializeProduct, type IProduct, type IProductImage } from '../models/product.model';
import { UploadedAssetModel } from '../models/uploadedAsset.model';
import type { IUser } from '../models/user.model';
import { deleteImageBestEffort, saveImage } from '../services/storage.service';
import { AppError } from '../utils/appError';
import { asyncHandler } from '../utils/asyncHandler';

export interface ProductImageInput {
  id?: string;
  imageUrl: string;
  imageStorageKey?: string | null;
  imageStorageProvider?: OriginalImageStorageProvider | null;
  originalImageUrl?: string | null;
  originalImageStorageKey?: string | null;
  originalImageStorageProvider?: OriginalImageStorageProvider | null;
  imageIsEnhanced?: boolean;
  imagePreset?: string | null;
  imageModel?: string | null;
  isPrimary?: boolean;
}

export interface LegacyImageInput {
  imageUrl?: string | null;
  imageStorageKey?: string | null;
  imageStorageProvider?: OriginalImageStorageProvider | null;
  originalImageUrl?: string | null;
  originalImageStorageKey?: string | null;
  originalImageStorageProvider?: OriginalImageStorageProvider | null;
  imageIsEnhanced?: boolean;
  imagePreset?: string | null;
  imageModel?: string | null;
}

export function normalizeProductImages(
  imagesInput?: ProductImageInput[],
  legacyFields?: LegacyImageInput,
): { images: IProductImage[]; primary: IProductImage } {
  if (imagesInput && imagesInput.length > 0) {
    if (imagesInput.length > MAX_PRODUCT_IMAGES) {
      throw AppError.badRequest(
        `Maximum ${MAX_PRODUCT_IMAGES} images allowed.`,
        { images: `Maximum ${MAX_PRODUCT_IMAGES} images allowed.` },
        'VALIDATION_ERROR',
      );
    }
    const firstPrimaryIdx = imagesInput.findIndex((img) => Boolean(img.isPrimary));
    const primaryIdx = firstPrimaryIdx >= 0 ? firstPrimaryIdx : 0;

    const normalized: IProductImage[] = imagesInput.map((img, idx) => ({
      id: img.id?.trim() || crypto.randomUUID(),
      imageUrl: img.imageUrl,
      imageStorageKey: img.imageStorageKey?.trim() || null,
      imageStorageProvider: img.imageStorageProvider ?? null,
      originalImageUrl: img.originalImageUrl?.trim() || null,
      originalImageStorageKey: img.originalImageStorageKey?.trim() || null,
      originalImageStorageProvider: img.originalImageStorageProvider ?? null,
      imageIsEnhanced: Boolean(img.imageIsEnhanced),
      imagePreset: img.imagePreset?.trim() || null,
      imageModel: img.imageModel?.trim() || null,
      isPrimary: idx === primaryIdx,
    }));

    return { images: normalized, primary: normalized[primaryIdx] };
  }

  if (legacyFields?.imageUrl && legacyFields.imageUrl.trim().length > 0) {
    const single: IProductImage = {
      id: crypto.randomUUID(),
      imageUrl: legacyFields.imageUrl.trim(),
      imageStorageKey: legacyFields.imageStorageKey?.trim() || null,
      imageStorageProvider: legacyFields.imageStorageProvider ?? null,
      originalImageUrl: legacyFields.originalImageUrl?.trim() || null,
      originalImageStorageKey: legacyFields.originalImageStorageKey?.trim() || null,
      originalImageStorageProvider: legacyFields.originalImageStorageProvider ?? null,
      imageIsEnhanced: Boolean(legacyFields.imageIsEnhanced),
      imagePreset: legacyFields.imagePreset?.trim() || null,
      imageModel: legacyFields.imageModel?.trim() || null,
      isPrimary: true,
    };
    return { images: [single], primary: single };
  }

  throw AppError.badRequest(
    'At least one product image is required.',
    { images: 'At least one product image is required.' },
    'VALIDATION_ERROR',
  );
}

function collectImageKeys(
  images: Array<{
    imageStorageKey?: string | null;
    imageStorageProvider?: OriginalImageStorageProvider | StorageProvider | null;
    originalImageStorageKey?: string | null;
    originalImageStorageProvider?: OriginalImageStorageProvider | StorageProvider | null;
  }>,
  topLevel?: {
    imageStorageKey?: string | null;
    imageStorageProvider?: OriginalImageStorageProvider | StorageProvider | null;
    originalImageStorageKey?: string | null;
    originalImageStorageProvider?: OriginalImageStorageProvider | StorageProvider | null;
  },
): Map<string, OriginalImageStorageProvider | StorageProvider | null | undefined> {
  const keys = new Map<string, OriginalImageStorageProvider | StorageProvider | null | undefined>();

  const recordKey = (
    key: string | null | undefined,
    provider: OriginalImageStorageProvider | StorageProvider | null | undefined,
  ) => {
    if (!key) return;
    if (!keys.has(key) || !keys.get(key)) {
      keys.set(key, provider);
    }
  };

  for (const img of images) {
    recordKey(img.imageStorageKey, img.imageStorageProvider);
    recordKey(
      img.originalImageStorageKey,
      img.originalImageStorageProvider ?? img.imageStorageProvider,
    );
  }

  if (topLevel) {
    recordKey(topLevel.imageStorageKey, topLevel.imageStorageProvider);
    recordKey(
      topLevel.originalImageStorageKey,
      topLevel.originalImageStorageProvider ?? topLevel.imageStorageProvider,
    );
  }

  return keys;
}

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getSortOrder(sort: ProductSort): Record<string, SortOrder> {
  switch (sort) {
    case 'oldest':
      return { createdAt: 1 };
    case 'price_asc':
      return { priceCents: 1, createdAt: -1 };
    case 'price_desc':
      return { priceCents: -1, createdAt: -1 };
    case 'name_asc':
      return { name: 1, createdAt: -1 };
    case 'newest':
    default:
      return { createdAt: -1 };
  }
}

function assertOwnerOrAdmin(product: IProduct, req: Request): void {
  const user = req.user;
  if (!user) throw AppError.unauthorized();
  const isOwner = Boolean(product.ownerId && product.ownerId.equals(user._id));
  const isAdmin = user.role === 'admin';
  if (!isOwner && !isAdmin) {
    throw AppError.forbidden(
      'You can only modify or delete products that you own.',
      'PRODUCT_FORBIDDEN',
    );
  }
}

async function assertImageKeysAuthorized(
  user: IUser,
  keysToCheck: Array<{ key: string; provider?: OriginalImageStorageProvider | StorageProvider | null }>,
): Promise<void> {
  for (const { key, provider } of keysToCheck) {
    if (!key || provider === 'external') continue;
    const query: Record<string, unknown> = { storageKey: key };
    if (provider === 'local' || provider === 'imagekit') {
      query.provider = provider;
    }
    const asset = await UploadedAssetModel.findOne(query).lean();
    if (!asset) {
      throw AppError.forbidden(
        'Referenced image storage key is not recognized or has already been removed.',
        'IMAGE_KEY_FORBIDDEN',
      );
    }
    if (!asset.ownerId.equals(user._id) && user.role !== 'admin') {
      throw AppError.forbidden(
        'You do not have permission to attach an image uploaded by another user.',
        'IMAGE_KEY_FORBIDDEN',
      );
    }
  }
}

export const listProducts = asyncHandler(async (req: Request, res: Response) => {
  const { search, category, gender, status, ownerId, mine, sort, page, limit } =
    req.query as unknown as {
      search: string;
      category?: string;
      gender?: ProductGender;
      status?: ProductStatus;
      ownerId?: string;
      mine?: boolean;
      sort: ProductSort;
      page: number;
      limit: number;
    };

  const isAdmin = req.user?.role === 'admin';
  const filter: FilterQuery<IProduct> = {};
  if (mine) {
    if (!req.user) throw AppError.unauthorized();
    filter.ownerId = req.user._id;
    if (status) {
      filter.status = status;
    }
  } else if (isAdmin) {
    // Admins see all products across all statuses and can filter by status and owner
    if (status) {
      filter.status = status;
    }
    if (ownerId) {
      filter.ownerId = ownerId;
    }
  } else {
    // Regular users on main catalogue see ONLY active products
    filter.status = 'active';
  }
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    filter.$or = [
      { name: regex },
      { sku: regex },
      { category: regex },
      { gender: regex },
      { material: regex },
      { description: regex },
      { tags: regex },
    ];
  }
  if (category) {
    filter.category = category;
  }
  if (gender) {
    filter.gender = gender;
  }

  const skip = (page - 1) * limit;
  const sortOrder = getSortOrder(sort);

  const [products, total, statsAgg] = await Promise.all([
    ProductModel.find(filter)
      .sort(sortOrder)
      .skip(skip)
      .limit(limit)
      .populate('ownerId', 'name email'),
    ProductModel.countDocuments(filter),
    ProductModel.aggregate<{
      total: Array<{ count: number }>;
      active: Array<{ count: number }>;
      lowStock: Array<{ count: number }>;
      translated: Array<{ count: number }>;
    }>([
      ...(mine && req.user
        ? [{ $match: { ownerId: req.user._id } }]
        : isAdmin
          ? []
          : [{ $match: { status: 'active' } }]),
      {
        $facet: {
          total: [{ $count: 'count' }],
          active: [{ $match: { status: 'active' } }, { $count: 'count' }],
          lowStock: [
            { $match: { status: { $ne: 'archived' }, stock: { $lte: LOW_STOCK_THRESHOLD } } },
            { $count: 'count' },
          ],
          translated: [
            { $match: { 'translations.0': { $exists: true } } },
            { $count: 'count' },
          ],
        },
      },
    ]),
  ]);

  const facet = statsAgg[0];
  const stats = {
    total: facet?.total[0]?.count ?? 0,
    active: facet?.active[0]?.count ?? 0,
    lowStock: facet?.lowStock[0]?.count ?? 0,
    translated: facet?.translated[0]?.count ?? 0,
  };

  res.status(200).json({
    items: products.map(serializeProduct),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
    stats,
  });
});

export const getCategories = asyncHandler(async (_req: Request, res: Response) => {
  const categories = await ProductModel.distinct('category');
  const sorted = categories
    .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
    .sort((a, b) => a.localeCompare(b));
  res.status(200).json({ categories: sorted });
});

export const getProductById = asyncHandler(async (req: Request, res: Response) => {
  const product = await ProductModel.findById(req.params.id).populate('ownerId', 'name email');
  if (!product) {
    throw AppError.notFound('Product not found.', 'PRODUCT_NOT_FOUND');
  }
  // Hide non-active and archived products from users who are neither owner nor admin
  if (product.status !== 'active') {
    const user = req.user;
    const isAdmin = user?.role === 'admin';
    const rawOwner = product.ownerId as unknown as { _id?: { equals?: (id: unknown) => boolean } } | null;
    const isOwner = Boolean(
      user &&
        rawOwner &&
        typeof rawOwner === 'object' &&
        (rawOwner._id?.equals
          ? rawOwner._id.equals(user._id)
          : String((rawOwner as { _id?: unknown })._id ?? rawOwner) === user._id.toString()),
    );
    if (!isAdmin && !isOwner) {
      throw AppError.notFound('Product not found.', 'PRODUCT_NOT_FOUND');
    }
  }
  res.status(200).json({ product: serializeProduct(product) });
});

export const createProduct = asyncHandler(async (req: Request, res: Response) => {
  const user = req.user;
  if (!user) throw AppError.unauthorized();

  const body = req.body as {
    name: string;
    sku?: string;
    gender: ProductGender;
    material: string;
    category: string;
    description: string;
    priceCents: number;
    stock: number;
    status: ProductStatus;
    tags: string[];
    images?: ProductImageInput[];
    imageUrl?: string;
    imageStorageKey?: string;
    imageStorageProvider?: OriginalImageStorageProvider;
    originalImageUrl?: string;
    originalImageStorageKey?: string;
    originalImageStorageProvider?: OriginalImageStorageProvider | null;
    imageIsEnhanced?: boolean;
    imagePreset?: string | null;
    imageModel?: string | null;
  };

  const { images, primary } = normalizeProductImages(body.images, body);
  const keyMap = collectImageKeys(images);
  const newKeys = Array.from(keyMap.entries()).map(([key, provider]) => ({ key, provider }));

  if (newKeys.length > 0) {
    await assertImageKeysAuthorized(user, newKeys);
  }

  const product = await ProductModel.create({
    name: body.name,
    ...(body.sku ? { sku: body.sku } : {}),
    gender: body.gender,
    material: body.material,
    category: body.category,
    description: body.description,
    priceCents: body.priceCents,
    stock: body.stock,
    status: body.status,
    tags: body.tags,
    images,
    imageUrl: primary.imageUrl,
    ...(primary.imageStorageKey ? { imageStorageKey: primary.imageStorageKey } : {}),
    ...(primary.imageStorageProvider ? { imageStorageProvider: primary.imageStorageProvider } : {}),
    ...(primary.originalImageUrl ? { originalImageUrl: primary.originalImageUrl } : {}),
    ...(primary.originalImageStorageKey
      ? { originalImageStorageKey: primary.originalImageStorageKey }
      : {}),
    originalImageStorageProvider: primary.originalImageStorageProvider ?? null,
    imageIsEnhanced: Boolean(primary.imageIsEnhanced),
    imagePreset: primary.imagePreset ?? null,
    imageModel: primary.imageModel ?? null,
    ownerId: user._id,
  });
  await product.populate('ownerId', 'name email');

  res.status(201).json({ product: serializeProduct(product) });
});

export const updateProduct = asyncHandler(async (req: Request, res: Response) => {
  const user = req.user;
  if (!user) throw AppError.unauthorized();

  const product = await ProductModel.findById(req.params.id);
  if (!product) {
    throw AppError.notFound('Product not found.', 'PRODUCT_NOT_FOUND');
  }
  assertOwnerOrAdmin(product, req);

  const prevKeys = collectImageKeys(product.images ?? [], {
    imageStorageKey: product.imageStorageKey,
    imageStorageProvider: product.imageStorageProvider,
    originalImageStorageKey: product.originalImageStorageKey,
    originalImageStorageProvider: product.originalImageStorageProvider,
  });

  const updates = req.body as Record<string, unknown>;
  const setDoc: Record<string, unknown> = {};
  const unsetDoc: Record<string, 1> = {};

  const hasImagesArray = updates.images !== undefined;
  const hasLegacyImageUrl = !hasImagesArray && updates.imageUrl !== undefined;

  if (hasImagesArray || hasLegacyImageUrl) {
    if (hasLegacyImageUrl && (updates.imageUrl === null || updates.imageUrl === '')) {
      throw AppError.badRequest(
        'At least one product image is required.',
        { images: 'At least one product image is required.' },
        'VALIDATION_ERROR',
      );
    }

    const { images: normalizedImages, primary } = normalizeProductImages(
      hasImagesArray ? (updates.images as ProductImageInput[]) : undefined,
      hasLegacyImageUrl ? (updates as LegacyImageInput) : undefined,
    );

    const nextKeyMap = collectImageKeys(normalizedImages);
    const newKeys: Array<{
      key: string;
      provider?: OriginalImageStorageProvider | StorageProvider | null;
    }> = [];
    for (const [key, provider] of nextKeyMap.entries()) {
      if (!prevKeys.has(key)) {
        newKeys.push({ key, provider });
      }
    }
    if (newKeys.length > 0) {
      await assertImageKeysAuthorized(user, newKeys);
    }

    setDoc.images = normalizedImages;
    setDoc.imageUrl = primary.imageUrl;
    setDoc.imageIsEnhanced = Boolean(primary.imageIsEnhanced);
    setDoc.originalImageStorageProvider = primary.originalImageStorageProvider ?? null;
    setDoc.imagePreset = primary.imagePreset ?? null;
    setDoc.imageModel = primary.imageModel ?? null;

    if (primary.imageStorageKey) {
      setDoc.imageStorageKey = primary.imageStorageKey;
    } else {
      unsetDoc.imageStorageKey = 1;
    }

    if (primary.imageStorageProvider) {
      setDoc.imageStorageProvider = primary.imageStorageProvider;
    } else {
      unsetDoc.imageStorageProvider = 1;
    }

    if (primary.originalImageUrl) {
      setDoc.originalImageUrl = primary.originalImageUrl;
    } else {
      unsetDoc.originalImageUrl = 1;
    }

    if (primary.originalImageStorageKey) {
      setDoc.originalImageStorageKey = primary.originalImageStorageKey;
    } else {
      unsetDoc.originalImageStorageKey = 1;
    }
  }

  const nonImageFields = [
    'name',
    'sku',
    'gender',
    'material',
    'category',
    'description',
    'priceCents',
    'stock',
    'status',
    'tags',
  ] as const;

  for (const field of nonImageFields) {
    const value = updates[field];
    if (value === undefined) continue;
    if (field === 'sku' && (value === null || value === '')) {
      unsetDoc.sku = 1;
    } else {
      setDoc[field] = value;
    }
  }

  const updateQuery: Record<string, unknown> = {};
  if (Object.keys(setDoc).length > 0) updateQuery.$set = setDoc;
  if (Object.keys(unsetDoc).length > 0) updateQuery.$unset = unsetDoc;

  if (Object.keys(updateQuery).length === 0) {
    await product.populate('ownerId', 'name email');
    res.status(200).json({ product: serializeProduct(product) });
    return;
  }

  const updated = await ProductModel.findByIdAndUpdate(product._id, updateQuery, {
    new: true,
    runValidators: true,
  }).populate('ownerId', 'name email');

  if (!updated) {
    throw AppError.notFound('Product not found.', 'PRODUCT_NOT_FOUND');
  }

  // Best-effort cleanup for replaced/removed image storage keys no longer referenced on this product
  const stillReferenced = collectImageKeys(updated.images ?? [], {
    imageStorageKey: updated.imageStorageKey,
    imageStorageProvider: updated.imageStorageProvider,
    originalImageStorageKey: updated.originalImageStorageKey,
    originalImageStorageProvider: updated.originalImageStorageProvider,
  });

  const cleanupTasks: Promise<void>[] = [];
  for (const [prevKey, prevProvider] of prevKeys.entries()) {
    if (!stillReferenced.has(prevKey)) {
      cleanupTasks.push(deleteImageBestEffort(prevKey, prevProvider));
    }
  }
  if (cleanupTasks.length > 0) {
    await Promise.all(cleanupTasks);
  }

  res.status(200).json({ product: serializeProduct(updated) });
});

export const deleteProduct = asyncHandler(async (req: Request, res: Response) => {
  const product = await ProductModel.findById(req.params.id);
  if (!product) {
    throw AppError.notFound('Product not found.', 'PRODUCT_NOT_FOUND');
  }
  assertOwnerOrAdmin(product, req);

  const keysToDelete = collectImageKeys(product.images ?? [], {
    imageStorageKey: product.imageStorageKey,
    imageStorageProvider: product.imageStorageProvider,
    originalImageStorageKey: product.originalImageStorageKey,
    originalImageStorageProvider: product.originalImageStorageProvider,
  });

  await product.deleteOne();

  // Best-effort cleanup of stored media files across all gallery images using each key's stored provider
  const cleanupTasks: Promise<void>[] = [];
  for (const [key, provider] of keysToDelete.entries()) {
    cleanupTasks.push(deleteImageBestEffort(key, provider));
  }
  if (cleanupTasks.length > 0) {
    await Promise.all(cleanupTasks);
  }

  res.status(200).json({ message: 'Product deleted.' });
});

export const upsertProductTranslation = asyncHandler(async (req: Request, res: Response) => {
  const product = await ProductModel.findById(req.params.id);
  if (!product) {
    throw AppError.notFound('Product not found.', 'PRODUCT_NOT_FOUND');
  }
  assertOwnerOrAdmin(product, req);

  const { languageCode, name, description } = req.body as {
    languageCode: AllowedLanguageCode;
    name?: string;
    description: string;
  };

  const existingIndex = product.translations.findIndex((t) => t.languageCode === languageCode);
  const entry = {
    languageCode,
    ...(name ? { name } : {}),
    description,
    updatedAt: new Date(),
  };

  if (existingIndex >= 0) {
    product.translations[existingIndex] = entry;
  } else {
    product.translations.push(entry);
  }

  await product.save();
  await product.populate('ownerId', 'name email');

  res.status(200).json({ product: serializeProduct(product) });
});

export const deleteProductTranslation = asyncHandler(async (req: Request, res: Response) => {
  const product = await ProductModel.findById(req.params.id);
  if (!product) {
    throw AppError.notFound('Product not found.', 'PRODUCT_NOT_FOUND');
  }
  assertOwnerOrAdmin(product, req);

  const lang = req.params.lang as AllowedLanguageCode;
  product.translations = product.translations.filter((t) => t.languageCode !== lang);

  await product.save();
  await product.populate('ownerId', 'name email');

  res.status(200).json({ product: serializeProduct(product) });
});

export const uploadProductImage = asyncHandler(async (req: Request, res: Response) => {
  const user = req.user;
  if (!user) throw AppError.unauthorized();

  if (!req.file) {
    throw AppError.badRequest(
      'Please attach an image file in the "image" field.',
      { image: 'Image file is required.' },
      'IMAGE_REQUIRED',
    );
  }

  const saved = await saveImage(req.file.buffer, req.file.mimetype, { prefix: 'prod' });
  await UploadedAssetModel.create({
    storageKey: saved.storageKey,
    provider: saved.storageProvider,
    ownerId: user._id,
    url: saved.url,
  });

  res.status(200).json(saved);
});
