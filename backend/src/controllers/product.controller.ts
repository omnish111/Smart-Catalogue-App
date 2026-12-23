import type { Request, Response } from 'express';
import type { FilterQuery, SortOrder } from 'mongoose';
import {
  LOW_STOCK_THRESHOLD,
  type AllowedLanguageCode,
  type OriginalImageStorageProvider,
  type ProductSort,
  type ProductStatus,
  type StorageProvider,
} from '../config/constants';
import { ProductModel, serializeProduct, type IProduct } from '../models/product.model';
import { UploadedAssetModel } from '../models/uploadedAsset.model';
import type { IUser } from '../models/user.model';
import { deleteImageBestEffort, saveImage } from '../services/storage.service';
import { AppError } from '../utils/appError';
import { asyncHandler } from '../utils/asyncHandler';

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getSortOrder(sort: ProductSort): Record<string, SortOrder> {
  switch (sort) {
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
  const { search, category, status, sort, page, limit } = req.query as unknown as {
    search: string;
    category?: string;
    status?: ProductStatus;
    sort: ProductSort;
    page: number;
    limit: number;
  };

  const filter: FilterQuery<IProduct> = {};
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    filter.$or = [
      { name: regex },
      { sku: regex },
      { category: regex },
      { description: regex },
      { tags: regex },
    ];
  }
  if (category) {
    filter.category = category;
  }
  if (status) {
    filter.status = status;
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
  res.status(200).json({ product: serializeProduct(product) });
});

export const createProduct = asyncHandler(async (req: Request, res: Response) => {
  const user = req.user;
  if (!user) throw AppError.unauthorized();

  const body = req.body as {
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
    imageIsEnhanced?: boolean;
    imagePreset?: string | null;
    imageModel?: string | null;
  };

  const newKeys: Array<{ key: string; provider?: OriginalImageStorageProvider | StorageProvider | null }> = [];
  if (body.imageStorageKey) {
    newKeys.push({ key: body.imageStorageKey, provider: body.imageStorageProvider });
  }
  if (body.originalImageStorageKey) {
    newKeys.push({
      key: body.originalImageStorageKey,
      provider: body.originalImageStorageProvider ?? body.imageStorageProvider,
    });
  }
  if (newKeys.length > 0) {
    await assertImageKeysAuthorized(user, newKeys);
  }

  const product = await ProductModel.create({
    ...body,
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

  const prevImageKey = product.imageStorageKey;
  const prevImageProvider = product.imageStorageProvider;
  const prevOriginalKey = product.originalImageStorageKey;
  const prevOriginalProvider = product.originalImageStorageProvider ?? product.imageStorageProvider;

  const updates = req.body as Record<string, unknown>;

  // Verify ownership for any storage keys newly introduced on this product
  const existingKeys = new Set<string>(
    [prevImageKey, prevOriginalKey].filter((k): k is string => Boolean(k)),
  );
  const newKeys: Array<{ key: string; provider?: OriginalImageStorageProvider | StorageProvider | null }> = [];
  const nextImageKey =
    typeof updates.imageStorageKey === 'string' ? updates.imageStorageKey : undefined;
  const nextOriginalKey =
    typeof updates.originalImageStorageKey === 'string' ? updates.originalImageStorageKey : undefined;

  if (nextImageKey && !existingKeys.has(nextImageKey)) {
    newKeys.push({
      key: nextImageKey,
      provider: (updates.imageStorageProvider as StorageProvider | undefined) ?? undefined,
    });
  }
  if (nextOriginalKey && !existingKeys.has(nextOriginalKey)) {
    newKeys.push({
      key: nextOriginalKey,
      provider:
        (updates.originalImageStorageProvider as OriginalImageStorageProvider | undefined) ??
        (updates.imageStorageProvider as StorageProvider | undefined) ??
        undefined,
    });
  }
  if (newKeys.length > 0) {
    await assertImageKeysAuthorized(user, newKeys);
  }

  const nullableFields = [
    'sku',
    'imageUrl',
    'imageStorageKey',
    'imageStorageProvider',
    'originalImageUrl',
    'originalImageStorageKey',
    'originalImageStorageProvider',
    'imagePreset',
    'imageModel',
  ] as const;

  const setDoc: Record<string, unknown> = {};
  const unsetDoc: Record<string, 1> = {};

  for (const [key, value] of Object.entries(updates)) {
    if (value === undefined) continue;
    if ((nullableFields as readonly string[]).includes(key) && (value === null || value === '')) {
      unsetDoc[key] = 1;
    } else {
      setDoc[key] = value;
    }
  }

  const updateQuery: Record<string, unknown> = {};
  if (Object.keys(setDoc).length > 0) updateQuery.$set = setDoc;
  if (Object.keys(unsetDoc).length > 0) updateQuery.$unset = unsetDoc;

  const updated = await ProductModel.findByIdAndUpdate(product._id, updateQuery, {
    new: true,
    runValidators: true,
  }).populate('ownerId', 'name email');

  if (!updated) {
    throw AppError.notFound('Product not found.', 'PRODUCT_NOT_FOUND');
  }

  // Best-effort cleanup for replaced/removed image storage keys no longer referenced on this product
  const stillReferenced = new Set<string>(
    [updated.imageStorageKey, updated.originalImageStorageKey].filter((k): k is string => Boolean(k)),
  );
  const cleanupTasks: Promise<void>[] = [];
  if (prevImageKey && !stillReferenced.has(prevImageKey)) {
    cleanupTasks.push(deleteImageBestEffort(prevImageKey, prevImageProvider));
  }
  if (prevOriginalKey && prevOriginalKey !== prevImageKey && !stillReferenced.has(prevOriginalKey)) {
    cleanupTasks.push(deleteImageBestEffort(prevOriginalKey, prevOriginalProvider));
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

  const imageKey = product.imageStorageKey;
  const imageProvider = product.imageStorageProvider;
  const originalKey = product.originalImageStorageKey;
  const originalProvider = product.originalImageStorageProvider ?? product.imageStorageProvider;

  await product.deleteOne();

  // Best-effort cleanup of stored media files using each key's stored provider
  const cleanupTasks: Promise<void>[] = [];
  if (imageKey) {
    cleanupTasks.push(deleteImageBestEffort(imageKey, imageProvider));
  }
  if (originalKey && originalKey !== imageKey) {
    cleanupTasks.push(deleteImageBestEffort(originalKey, originalProvider));
  }
  await Promise.all(cleanupTasks);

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
